import { getStore } from "@netlify/blobs";
import type { Context } from "@netlify/functions";
import {
  type DuelStoreAdapter,
  type StoredEntry,
  handleDuelHttpRequest,
} from "../../src/server/duelHttpEngine.ts";

function createBlobsAdapter(): DuelStoreAdapter {
  const store = getStore({ name: "georize-duel" });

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

export default async (req: Request, _context: Context): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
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
    const store = createBlobsAdapter();
    const out = await handleDuelHttpRequest(req.method, new URL(req.url), body, store);
    return Response.json(out.body, {
      status: out.status,
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    console.error("Netlify Duel Function error:", err);
    const errName = err instanceof Error ? err.name : "UnknownError";
    const errMsg = err instanceof Error ? err.message : "Duel matchmaking service error.";
    return Response.json(
      { ok: false, code: errName, message: errMsg },
      { status: 500, headers: { "cache-control": "no-store" } }
    );
  }
};
