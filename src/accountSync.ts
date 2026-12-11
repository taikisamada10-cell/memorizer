import {
  applyCloudProfileBundle,
  captureCurrentProfileData,
  getActiveProfileMeta,
  sanitizeDataBundle,
  subscribeStorageMutations,
  switchToGuestProfile,
} from "./storage";
import type { AccountState, ProfileDataBundle, ProfileMeta } from "./types";

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

interface AccountApiResponse {
  ok?: boolean;
  signedIn?: boolean;
  token?: string;
  uid?: string;
  username?: string;
  updatedAt?: number;
  meta?: Partial<ProfileMeta>;
  data?: unknown;
  errorKey?: string;
  code?: string;
  message?: string;
}

const listeners = new Set<(s: AccountState) => void>();
let onDataLoadedCallback: (() => void) | null = null;
let initialized = false;
let unsubStorage: (() => void) | null = null;
let syncDebounceTimer: number | null = null;
let pageHideListener: (() => void) | null = null;

let accountApiBase = "/api/account";
let memoryAuthToken: string | null = null;
let pendingSync = false;

let state: AccountState = {
  status: "signed_out",
  uid: null,
  username: null,
  providerId: null,
  syncing: false,
  lastSyncedAt: null,
  errorKey: null,
};

function notify(): void {
  const snap = { ...state };
  for (const cb of listeners) {
    try {
      cb(snap);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getAccountState(): AccountState {
  return { ...state };
}

export function subscribeAccountState(cb: (s: AccountState) => void): () => void {
  listeners.add(cb);
  cb(getAccountState());
  return () => {
    listeners.delete(cb);
  };
}

export function clearAccountError(): void {
  if (state.errorKey) {
    state.errorKey = null;
    notify();
  }
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

function buildCurrentMeta(fallbackName: string): Partial<ProfileMeta> {
  const activeMeta = getActiveProfileMeta();
  const cleanName =
    activeMeta.name === "Explorer" || activeMeta.name === "探検家"
      ? fallbackName
      : activeMeta.name;
  return {
    name: cleanName,
    avatar: activeMeta.avatar || "🌍",
    character: activeMeta.character,
    homeCode: activeMeta.homeCode || "",
    bio: activeMeta.bio || "",
  };
}

function buildSyncPayload(fallbackName: string): {
  meta: Partial<ProfileMeta>;
  data: Required<ProfileDataBundle>;
} {
  return {
    meta: buildCurrentMeta(fallbackName),
    data: captureCurrentProfileData(),
  };
}

function buildAuthHeaders(isJsonPost = false): Record<string, string> {
  const headers: Record<string, string> = {
    "x-requested-with": "Georize",
  };
  if (isJsonPost) {
    headers["content-type"] = "application/json";
  }
  if (memoryAuthToken) {
    headers["authorization"] = `Bearer ${memoryAuthToken}`;
  }
  return headers;
}

async function callAccountApi(
  method: "GET" | "POST",
  body?: Record<string, unknown>,
  query = "?action=session"
): Promise<{ ok: boolean; status: number; data: AccountApiResponse }> {
  const candidates =
    accountApiBase === "/.netlify/functions/account"
      ? ["/.netlify/functions/account", "/api/account"]
      : ["/api/account", "/.netlify/functions/account"];

  for (const base of candidates) {
    const url = method === "GET" ? `${base}${query}` : base;
    try {
      const resp = await fetch(url, {
        method,
        headers: buildAuthHeaders(method === "POST"),
        credentials: "same-origin",
        cache: "no-store",
        body: method === "POST" ? JSON.stringify(body || {}) : undefined,
      });
      const ctype = (resp.headers.get("content-type") || "").toLowerCase();
      if (!ctype.includes("application/json")) {
        continue;
      }
      const data = (await resp.json().catch(() => null)) as AccountApiResponse | null;
      if (!data || typeof data !== "object") {
        continue;
      }
      if (resp.ok || resp.status < 500) {
        accountApiBase = base;
      }
      return { ok: resp.ok, status: resp.status, data };
    } catch {
      // try next candidate
    }
  }

  return {
    ok: false,
    status: 0,
    data: { ok: false, errorKey: "accErrNetwork" },
  };
}

function applySignedInResponse(res: AccountApiResponse): void {
  const uid = typeof res.uid === "string" && res.uid ? res.uid : `srv_${res.username || "user"}`;
  const username = typeof res.username === "string" ? res.username : "explorer";
  const metaPatch =
    res.meta && typeof res.meta === "object" ? res.meta : ({ name: username } as Partial<ProfileMeta>);
  const cleanData = sanitizeDataBundle(res.data);

  applyCloudProfileBundle(uid, metaPatch, cleanData);
  state = {
    status: "signed_in",
    uid,
    username,
    providerId: "server",
    syncing: false,
    lastSyncedAt: typeof res.updatedAt === "number" ? res.updatedAt : Date.now(),
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

async function restoreSessionFromServer(): Promise<void> {
  if (state.status === "signed_in") return;
  const { ok, data } = await callAccountApi("GET", undefined, "?action=session");
  if ((state.status as string) === "signed_in") return;
  if (!ok || !data.ok || !data.signedIn || !data.username) {
    return;
  }
  applySignedInResponse(data);
}

async function pushSyncToServer(keepalive = false): Promise<boolean> {
  if (state.status !== "signed_in" || !state.username) return false;

  const { meta, data } = buildSyncPayload(state.username);
  if (keepalive) {
    try {
      void fetch(accountApiBase, {
        method: "POST",
        headers: buildAuthHeaders(true),
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify({ action: "sync", meta, data }),
      }).catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  const res = await callAccountApi("POST", { action: "sync", meta, data });
  if (res.ok && res.data.ok) {
    state.lastSyncedAt =
      typeof res.data.updatedAt === "number" ? res.data.updatedAt : Date.now();
    state.errorKey = null;
    pendingSync = false;
    return true;
  }

  if (res.status === 401) {
    memoryAuthToken = null;
    state = {
      status: "signed_out",
      uid: null,
      username: null,
      providerId: null,
      syncing: false,
      lastSyncedAt: null,
      errorKey: null,
    };
    switchToGuestProfile();
    onDataLoadedCallback?.();
    notify();
  }
  return false;
}

function scheduleServerSync(): void {
  if (state.status !== "signed_in" || !state.username) return;
  pendingSync = true;
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
  }
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    void syncNowToCloud();
  }, 750);
}

export function initAccountSync(onDataLoaded?: () => void): void {
  onDataLoadedCallback = onDataLoaded || null;
  if (initialized) return;
  initialized = true;

  void restoreSessionFromServer();

  unsubStorage = subscribeStorageMutations(() => {
    if (state.status !== "signed_in" || !state.username) return;
    scheduleServerSync();
  });

  pageHideListener = () => {
    if (pendingSync && state.status === "signed_in") {
      pendingSync = false;
      void pushSyncToServer(true);
    }
  };
  window.addEventListener("pagehide", pageHideListener);
}

export function teardownAccountSync(): void {
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  if (pageHideListener) {
    window.removeEventListener("pagehide", pageHideListener);
    pageHideListener = null;
  }
  unsubStorage?.();
  unsubStorage = null;
  listeners.clear();
  onDataLoadedCallback = null;
  initialized = false;
}

export async function signUpWithUsername(
  usernameRaw: string,
  password: string,
  confirmPassword: string
): Promise<{ ok: boolean; errorKey?: string }> {
  const username = normalizeUsername(usernameRaw);
  if (!USERNAME_RE.test(username)) {
    state.errorKey = "accErrUsername";
    notify();
    return { ok: false, errorKey: "accErrUsername" };
  }
  if (password.length < 6 || password.length > 64) {
    state.errorKey = "accErrPassword";
    notify();
    return { ok: false, errorKey: "accErrPassword" };
  }
  if (password !== confirmPassword) {
    state.errorKey = "accErrMismatch";
    notify();
    return { ok: false, errorKey: "accErrMismatch" };
  }

  state.syncing = true;
  state.errorKey = null;
  notify();

  try {
    const { meta, data } = buildSyncPayload(username);
    const res = await callAccountApi("POST", {
      action: "signup",
      username,
      password,
      meta,
      data,
    });

    if (!res.ok || !res.data.ok) {
      const errKey =
        typeof res.data.errorKey === "string"
          ? res.data.errorKey
          : res.status === 0
            ? "accErrNetwork"
            : "accErrGeneric";
      state.syncing = false;
      state.errorKey = errKey;
      notify();
      return { ok: false, errorKey: errKey };
    }

    if (typeof res.data.token === "string") {
      memoryAuthToken = res.data.token;
    }
    applySignedInResponse(res.data);
    return { ok: true };
  } catch {
    state.syncing = false;
    state.errorKey = "accErrNetwork";
    notify();
    return { ok: false, errorKey: "accErrNetwork" };
  }
}

export async function signInWithUsername(
  usernameRaw: string,
  password: string
): Promise<{ ok: boolean; errorKey?: string }> {
  const username = normalizeUsername(usernameRaw);
  if (!USERNAME_RE.test(username)) {
    state.errorKey = "accErrUsername";
    notify();
    return { ok: false, errorKey: "accErrUsername" };
  }
  if (!password) {
    state.errorKey = "accErrPassword";
    notify();
    return { ok: false, errorKey: "accErrPassword" };
  }

  state.syncing = true;
  state.errorKey = null;
  notify();

  try {
    const res = await callAccountApi("POST", {
      action: "login",
      username,
      password,
    });

    if (!res.ok || !res.data.ok) {
      const errKey =
        typeof res.data.errorKey === "string"
          ? res.data.errorKey
          : res.status === 0
            ? "accErrNetwork"
            : "accErrGeneric";
      state.syncing = false;
      state.errorKey = errKey;
      notify();
      return { ok: false, errorKey: errKey };
    }

    if (typeof res.data.token === "string") {
      memoryAuthToken = res.data.token;
    }
    applySignedInResponse(res.data);
    return { ok: true };
  } catch {
    state.syncing = false;
    state.errorKey = "accErrNetwork";
    notify();
    return { ok: false, errorKey: "accErrNetwork" };
  }
}

export async function signOutAccount(): Promise<void> {
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }
  if (pendingSync && state.status === "signed_in") {
    pendingSync = false;
    await pushSyncToServer(false).catch(() => {});
  }
  await callAccountApi("POST", { action: "logout" }).catch(() => {});

  memoryAuthToken = null;
  switchToGuestProfile();
  state = {
    status: "signed_out",
    uid: null,
    username: null,
    providerId: null,
    syncing: false,
    lastSyncedAt: null,
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

export async function syncNowToCloud(): Promise<boolean> {
  if (state.status !== "signed_in" || !state.username) return false;
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }

  state.syncing = true;
  notify();

  const ok = await pushSyncToServer(false);
  state.syncing = false;
  if (!ok && state.status === "signed_in") {
    state.errorKey = "accErrNetwork";
  }
  notify();
  return ok;
}
