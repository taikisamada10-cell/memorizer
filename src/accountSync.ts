import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from "./firebase";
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
let unsubFirebaseAuth: (() => void) | null = null;
let syncDebounceTimer: number | null = null;
let pageHideListener: (() => void) | null = null;

let accountApiBase = "/api/account";
let memoryAuthToken: string | null = null;
let pendingSync = false;

let state: AccountState = {
  status: "signed_out",
  uid: null,
  username: null,
  email: null,
  photoURL: null,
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
    name: cleanName.slice(0, 32),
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
    email: null,
    photoURL: null,
    providerId: "server",
    syncing: false,
    lastSyncedAt: typeof res.updatedAt === "number" ? res.updatedAt : Date.now(),
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

function sanitizeGoogleDisplayName(user: User): string {
  const raw = user.displayName || user.email?.split("@")[0] || "Explorer";
  const trimmed = raw.trim().slice(0, 48);
  return trimmed || "Explorer";
}

function sanitizeFirestoreMeta(meta: Partial<ProfileMeta>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: String(meta.name || "Explorer").slice(0, 32),
    avatar: String(meta.avatar || "🌍").slice(0, 64),
    homeCode: String(meta.homeCode || "").slice(0, 4),
    bio: String(meta.bio || "").slice(0, 120),
  };
  if (meta.character && typeof meta.character === "object") {
    out.character = meta.character;
  }
  return out;
}

async function handleGoogleUserSession(user: User): Promise<void> {
  const uid = user.uid;
  const displayName = sanitizeGoogleDisplayName(user);
  const email = (user.email || "").trim().slice(0, 128);
  const photoURL = (user.photoURL || "").trim().slice(0, 512);
  const profilePath = `user_profiles/${uid}`;
  const docRef = doc(db, "user_profiles", uid);

  state = {
    ...state,
    syncing: true,
    errorKey: null,
  };
  notify();

  let snapData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      snapData = snap.data() as Record<string, unknown>;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (snapData) {
    const remoteMeta =
      snapData.meta && typeof snapData.meta === "object"
        ? (snapData.meta as Partial<ProfileMeta>)
        : { name: displayName.slice(0, 32) };
    const cleanData = sanitizeDataBundle(snapData.data);
    applyCloudProfileBundle(`google_${uid}`, remoteMeta, cleanData);
  } else {
    const { meta, data } = buildSyncPayload(displayName.slice(0, 32));
    const cleanMeta = sanitizeFirestoreMeta(meta);
    try {
      await setDoc(docRef, {
        uid,
        displayName,
        email,
        photoURL,
        meta: cleanMeta,
        data: data as unknown as Record<string, unknown>,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, profilePath);
    }
    applyCloudProfileBundle(`google_${uid}`, meta, data);
  }

  state = {
    status: "signed_in",
    uid,
    username: displayName,
    email: email || null,
    photoURL: photoURL || null,
    providerId: "google",
    syncing: false,
    lastSyncedAt: Date.now(),
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

async function pushSyncToGoogleFirestore(): Promise<boolean> {
  const user = auth.currentUser;
  if (state.status !== "signed_in" || state.providerId !== "google" || !user) {
    return false;
  }

  const displayName = sanitizeGoogleDisplayName(user);
  const email = (user.email || "").trim().slice(0, 128);
  const photoURL = (user.photoURL || "").trim().slice(0, 512);
  const { meta, data } = buildSyncPayload(displayName.slice(0, 32));
  const profilePath = `user_profiles/${user.uid}`;
  const docRef = doc(db, "user_profiles", user.uid);

  try {
    await updateDoc(docRef, {
      displayName,
      email,
      photoURL,
      meta: sanitizeFirestoreMeta(meta),
      data: data as unknown as Record<string, unknown>,
      updatedAt: serverTimestamp(),
    });
    state.lastSyncedAt = Date.now();
    state.errorKey = null;
    pendingSync = false;
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, profilePath);
  }
}

async function restoreSessionFromServer(): Promise<void> {
  if (state.status === "signed_in" || auth.currentUser) return;
  const { ok, data } = await callAccountApi("GET", undefined, "?action=session");
  if ((state.status as string) === "signed_in" || auth.currentUser) return;
  if (!ok || !data.ok || !data.signedIn || !data.username) {
    return;
  }
  applySignedInResponse(data);
}

async function pushSyncToServer(keepalive = false): Promise<boolean> {
  if (state.status !== "signed_in" || state.providerId !== "server" || !state.username) {
    return false;
  }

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
      email: null,
      photoURL: null,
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

function scheduleCloudSync(): void {
  if (state.status !== "signed_in") return;
  pendingSync = true;
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
  }
  const delayMs = state.providerId === "google" ? 1100 : 750;
  syncDebounceTimer = window.setTimeout(() => {
    syncDebounceTimer = null;
    void syncNowToCloud();
  }, delayMs);
}

export function initAccountSync(onDataLoaded?: () => void): void {
  onDataLoadedCallback = onDataLoaded || null;
  if (initialized) return;
  initialized = true;

  let firstAuthCheckDone = false;
  unsubFirebaseAuth = onAuthStateChanged(auth, (user) => {
    if (user) {
      if (state.status === "signed_in" && state.providerId === "google" && state.uid === user.uid) {
        return;
      }
      void handleGoogleUserSession(user).catch((err) => {
        console.error("Google account sync failed:", err);
        state.syncing = false;
        state.errorKey = "accErrGoogle";
        notify();
      });
    } else if (!firstAuthCheckDone) {
      firstAuthCheckDone = true;
      void restoreSessionFromServer();
    } else if (state.status === "signed_in" && state.providerId === "google") {
      switchToGuestProfile();
      state = {
        status: "signed_out",
        uid: null,
        username: null,
        email: null,
        photoURL: null,
        providerId: null,
        syncing: false,
        lastSyncedAt: null,
        errorKey: null,
      };
      onDataLoadedCallback?.();
      notify();
    }
    firstAuthCheckDone = true;
  });

  unsubStorage = subscribeStorageMutations(() => {
    if (state.status !== "signed_in") return;
    scheduleCloudSync();
  });

  pageHideListener = () => {
    if (!pendingSync || state.status !== "signed_in") return;
    pendingSync = false;
    if (state.providerId === "google") {
      void pushSyncToGoogleFirestore().catch(() => {});
    } else {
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
  unsubFirebaseAuth?.();
  unsubFirebaseAuth = null;
  listeners.clear();
  onDataLoadedCallback = null;
  initialized = false;
}

export async function signInWithGoogle(): Promise<{ ok: boolean; errorKey?: string }> {
  state.syncing = true;
  state.errorKey = null;
  notify();

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    await handleGoogleUserSession(cred.user);
    return { ok: true };
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      state.syncing = false;
      state.errorKey = null;
      notify();
      return { ok: false };
    }
    const errorKey = code === "auth/popup-blocked" ? "accErrPopupBlocked" : "accErrGoogle";
    state.syncing = false;
    state.errorKey = errorKey;
    notify();
    return { ok: false, errorKey };
  }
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
    if (state.providerId === "google") {
      await pushSyncToGoogleFirestore().catch(() => {});
    } else {
      await pushSyncToServer(false).catch(() => {});
    }
  }
  if (state.providerId === "google" || auth.currentUser) {
    await signOut(auth).catch(() => {});
  }
  if (state.providerId === "server" || memoryAuthToken) {
    await callAccountApi("POST", { action: "logout" }).catch(() => {});
  }

  memoryAuthToken = null;
  switchToGuestProfile();
  state = {
    status: "signed_out",
    uid: null,
    username: null,
    email: null,
    photoURL: null,
    providerId: null,
    syncing: false,
    lastSyncedAt: null,
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

export async function syncNowToCloud(): Promise<boolean> {
  if (state.status !== "signed_in") return false;
  if (syncDebounceTimer !== null) {
    window.clearTimeout(syncDebounceTimer);
    syncDebounceTimer = null;
  }

  state.syncing = true;
  notify();

  let ok = false;
  try {
    if (state.providerId === "google") {
      ok = await pushSyncToGoogleFirestore();
    } else {
      ok = await pushSyncToServer(false);
    }
  } catch {
    ok = false;
  }

  state.syncing = false;
  if (!ok && state.status === "signed_in") {
    state.errorKey = "accErrNetwork";
  }
  notify();
  return ok;
}
