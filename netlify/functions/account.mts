import { getStore } from "@netlify/blobs";
import type { Context } from "@netlify/functions";
import {
  type AccountStoreAdapter,
  handleAccountHttpRequest,
} from "../../src/server/accountHttpEngine.ts";
import type { StoredEntry } from "../../src/server/duelHttpEngine.ts";

function createAccountsBlobsAdapter(): AccountStoreAdapter {
  const store = getStore({ name: "georize-accounts" });

  return {
    async getWithEtag<T>(key: string): Promise<StoredEntry<T> | null> {
      let res;
      try {
        res = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
      } catch (err) {
        if (err instanceof Error && err.name === "BlobsConsistencyError") {
          res = await store.getWithMetadata(key, { type: "json" });
        } else {
          throw err;
        }
      }
      if (!res) return null;
      return {
        data: res.data as T,
        etag: res.etag || "",
      };
    },
    async setNew<T>(key: string, value: T): Promise<{ modified: boolean; etag?: string }> {
      return store.setJSON(key, value, { onlyIfNew: true });
    },
    async setIfMatch<T>(
      key: string,
      value: T,
      etag: string
    ): Promise<{ modified: boolean; etag?: string }> {
      return store.setJSON(key, value, { onlyIfMatch: etag });
    },
    async deleteKey(key: string): Promise<void> {
      await store.delete(key);
    },
  };
}

function headersToRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((val, key) => {
    out[key] = val;
  });
  return out;
}

export default async (req: Request, _context: Context): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, authorization, x-requested-with",
      },
    });
  }

  let body: unknown = null;
  if (req.method === "POST") {
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { ok: false, message: "Invalid JSON payload." },
        { status: 400, headers: { "cache-control": "no-store" } }
      );
    }
  }

  try {
    const store = createAccountsBlobsAdapter();
    const out = await handleAccountHttpRequest(
      req.method,
      new URL(req.url),
      body,
      headersToRecord(req.headers),
      store
    );
    const respHeaders = new Headers({ "cache-control": "no-store" });
    if (out.setCookie) {
      respHeaders.set("set-cookie", out.setCookie);
    }
    return Response.json(out.body, {
      status: out.status,
      headers: respHeaders,
    });
  } catch (err) {
    console.error("Netlify Account Function error:", err);
    const errName = err instanceof Error ? err.name : "UnknownError";
    const errMsg = err instanceof Error ? err.message : "Account service error.";
    return Response.json(
      { ok: false, code: errName, message: errMsg },
      { status: 500, headers: { "cache-control": "no-store" } }
    );
  }
};
