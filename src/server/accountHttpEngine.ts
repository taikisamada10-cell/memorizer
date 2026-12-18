import crypto from "node:crypto";
import type { DuelStoreAdapter } from "./duelHttpEngine.ts";
import type { ProfileDataBundle, ProfileMeta } from "../types.ts";

export type AccountStoreAdapter = DuelStoreAdapter;

interface StoredAccountRecord {
  version: 1;
  uid: string;
  username: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
  updatedAt: number;
  meta: Partial<ProfileMeta>;
  data: Partial<ProfileDataBundle>;
}

interface StoredSessionRecord {
  username: string;
  uid: string;
  createdAt: number;
  expiresAt: number;
}

export interface AccountHttpResponse {
  status: number;
  body: Record<string, unknown>;
  setCookie?: string;
}

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const SESSION_COOKIE_NAME = "georize_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_CAS_RETRIES = 6;
const USER_PREFIX = "user/";
const SESSION_PREFIX = "session/";

function userKey(username: string): string {
  return `${USER_PREFIX}${username}`;
}

function sessionKey(tokenHash: string): string {
  return `${SESSION_PREFIX}${tokenHash}`;
}

export function normalizeAccountUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function sanitizeMetaInput(raw: unknown, fallbackName: string): Partial<ProfileMeta> {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const name =
    typeof obj.name === "string" && obj.name.trim()
      ? obj.name.trim().slice(0, 32)
      : fallbackName;
  const out: Partial<ProfileMeta> = {
    name,
    avatar:
      typeof obj.avatar === "string" && obj.avatar.trim()
        ? obj.avatar.trim().slice(0, 64)
        : "🌍",
    homeCode:
      typeof obj.homeCode === "string" ? obj.homeCode.trim().toUpperCase().slice(0, 4) : "",
    bio: typeof obj.bio === "string" ? obj.bio.trim().slice(0, 120) : "",
  };
  if (obj.character && typeof obj.character === "object" && !Array.isArray(obj.character)) {
    out.character = obj.character as ProfileMeta["character"];
  }
  return out;
}

function sanitizeDataInput(raw: unknown): Partial<ProfileDataBundle> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const allowedKeys: (keyof ProfileDataBundle)[] = [
    "lang",
    "mapStyle",
    "listMode",
    "startPrefs",
    "history",
    "learn",
    "flagLearn",
    "capLearn",
    "capStats",
    "currLearn",
    "currStats",
    "dlLearn",
    "dlStats",
    "geoLearn",
    "geoStats",
    "usLearn",
    "usStats",
    "acLearn",
    "acStats",
    "bonesLearn",
    "bonesStats",
    "musclesLearn",
    "musclesStats",
    "duelStats",
  ];
  const out: Record<string, unknown> = {};
  for (const k of allowedKeys) {
    if (src[k] !== undefined) {
      out[k] = src[k];
    }
  }
  return out as Partial<ProfileDataBundle>;
}

function parseCookies(cookieHeader: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function getHeader(headers: Record<string, string | string[] | undefined>, name: string): string {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== target) continue;
    if (Array.isArray(v)) return v[0] || "";
    return v || "";
  }
  return "";
}

function extractSessionToken(headers: Record<string, string | string[] | undefined>): {
  token: string;
  viaCookie: boolean;
} {
  const auth = getHeader(headers, "authorization").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    const bearer = auth.slice(7).trim();
    if (/^[a-f0-9]{32,128}$/i.test(bearer)) {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookies = parseCookies(getHeader(headers, "cookie"));
  const cookieTok = (cookies[SESSION_COOKIE_NAME] || "").trim();
  if (/^[a-f0-9]{32,128}$/i.test(cookieTok)) {
    return { token: cookieTok, viaCookie: true };
  }
  return { token: "", viaCookie: false };
}

function buildSessionSetCookie(token: string, clear = false): string {
  if (clear) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${SESSION_TTL_SEC}`;
}

function passesMutationCsrfCheck(headers: Record<string, string | string[] | undefined>): boolean {
  if (getHeader(headers, "x-requested-with")) return true;
  const origin = getHeader(headers, "origin");
  const host = getHeader(headers, "x-forwarded-host") || getHeader(headers, "host");
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function createServerSession(
  store: AccountStoreAdapter,
  username: string,
  uid: string,
  now: number
): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const rec: StoredSessionRecord = {
    username,
    uid,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  await store.setNew(sessionKey(hashSessionToken(token)), rec);
  return token;
}

async function resolveSession(
  store: AccountStoreAdapter,
  token: string,
  now: number
): Promise<StoredSessionRecord | null> {
  if (!token) return null;
  const key = sessionKey(hashSessionToken(token));
  const entry = await store.getWithEtag<StoredSessionRecord>(key);
  if (!entry?.data) return null;
  if (entry.data.expiresAt <= now) {
    await store.deleteKey(key).catch(() => {});
    return null;
  }
  return entry.data;
}

export async function handleAccountHttpRequest(
  method: string,
  url: URL,
  rawBody: unknown,
  headers: Record<string, string | string[] | undefined>,
  store: AccountStoreAdapter
): Promise<AccountHttpResponse> {
  const now = Date.now();
  const { token, viaCookie } = extractSessionToken(headers);

  if (method === "GET") {
    const action = url.searchParams.get("action") || "session";
    if (action !== "session") {
      return { status: 400, body: { ok: false, message: "Unknown action." } };
    }

    const sess = await resolveSession(store, token, now);
    if (!sess) {
      return { status: 200, body: { ok: true, signedIn: false } };
    }

    const userEntry = await store.getWithEtag<StoredAccountRecord>(userKey(sess.username));
    if (!userEntry?.data) {
      return {
        status: 200,
        body: { ok: true, signedIn: false },
        setCookie: buildSessionSetCookie("", true),
      };
    }

    const u = userEntry.data;
    return {
      status: 200,
      body: {
        ok: true,
        signedIn: true,
        uid: u.uid,
        username: u.username,
        updatedAt: u.updatedAt,
        meta: u.meta,
        data: u.data,
      },
    };
  }

  if (method !== "POST") {
    return { status: 405, body: { ok: false, message: "Method not allowed." } };
  }

  const msg =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};
  const action = typeof msg.action === "string" ? msg.action : "";

  if (viaCookie && !passesMutationCsrfCheck(headers)) {
    return { status: 403, body: { ok: false, code: "FORBIDDEN", message: "Missing request verification." } };
  }

  switch (action) {
    case "signup": {
      const username = normalizeAccountUsername(msg.username);
      const password = typeof msg.password === "string" ? msg.password : "";
      if (!USERNAME_RE.test(username)) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_USERNAME", errorKey: "accErrUsername", message: "Invalid username." },
        };
      }
      if (password.length < 6 || password.length > 64) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_PASSWORD", errorKey: "accErrPassword", message: "Invalid password." },
        };
      }

      const salt = crypto.randomBytes(16).toString("hex");
      const passwordHash = hashPassword(password, salt);
      const uid = `srv_${username}`;
      const meta = sanitizeMetaInput(msg.meta, username);
      const data = sanitizeDataInput(msg.data);

      const rec: StoredAccountRecord = {
        version: 1,
        uid,
        username,
        salt,
        passwordHash,
        createdAt: now,
        updatedAt: now,
        meta,
        data,
      };

      const wr = await store.setNew(userKey(username), rec);
      if (!wr.modified) {
        return {
          status: 409,
          body: { ok: false, code: "USERNAME_TAKEN", errorKey: "accErrTaken", message: "Username already taken." },
        };
      }

      const newToken = await createServerSession(store, username, uid, now);
      return {
        status: 200,
        setCookie: buildSessionSetCookie(newToken),
        body: {
          ok: true,
          token: newToken,
          uid,
          username,
          updatedAt: now,
          meta,
          data,
        },
      };
    }

    case "login": {
      const username = normalizeAccountUsername(msg.username);
      const password = typeof msg.password === "string" ? msg.password : "";
      if (!USERNAME_RE.test(username)) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_USERNAME", errorKey: "accErrUsername", message: "Invalid username." },
        };
      }
      if (!password) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_PASSWORD", errorKey: "accErrPassword", message: "Password required." },
        };
      }

      const userEntry = await store.getWithEtag<StoredAccountRecord>(userKey(username));
      if (!userEntry?.data || !verifyPassword(password, userEntry.data.salt, userEntry.data.passwordHash)) {
        return {
          status: 401,
          body: {
            ok: false,
            code: "INVALID_CREDENTIALS",
            errorKey: "accErrInvalidCreds",
            message: "Incorrect username or password.",
          },
        };
      }

      const u = userEntry.data;
      const newToken = await createServerSession(store, u.username, u.uid, now);
      return {
        status: 200,
        setCookie: buildSessionSetCookie(newToken),
        body: {
          ok: true,
          token: newToken,
          uid: u.uid,
          username: u.username,
          updatedAt: u.updatedAt,
          meta: u.meta,
          data: u.data,
        },
      };
    }

    case "sync": {
      const sess = await resolveSession(store, token, now);
      if (!sess) {
        return {
          status: 401,
          body: { ok: false, code: "UNAUTHORIZED", message: "Session expired or invalid." },
        };
      }

      const key = userKey(sess.username);
      const cleanMeta = sanitizeMetaInput(msg.meta, sess.username);
      const cleanData = sanitizeDataInput(msg.data);

      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
        const cur = await store.getWithEtag<StoredAccountRecord>(key);
        if (!cur?.data) {
          return {
            status: 404,
            body: { ok: false, code: "NOT_FOUND", message: "Account not found." },
          };
        }
        const nextRec: StoredAccountRecord = {
          ...cur.data,
          meta: cleanMeta,
          data: cleanData,
          updatedAt: Date.now(),
        };
        const wr = await store.setIfMatch(key, nextRec, cur.etag);
        if (wr.modified) {
          return {
            status: 200,
            body: { ok: true, updatedAt: nextRec.updatedAt },
          };
        }
      }

      return {
        status: 409,
        body: { ok: false, code: "CONFLICT", message: "Sync conflict, please retry." },
      };
    }

    case "logout": {
      if (token) {
        await store.deleteKey(sessionKey(hashSessionToken(token))).catch(() => {});
      }
      return {
        status: 200,
        setCookie: buildSessionSetCookie("", true),
        body: { ok: true },
      };
    }

    default:
      return { status: 400, body: { ok: false, message: "Unknown account action." } };
  }
}
