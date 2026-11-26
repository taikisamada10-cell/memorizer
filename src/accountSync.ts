import {
  applyCloudProfileBundle,
  captureCurrentProfileData,
  getActiveProfileMeta,
  sanitizeDataBundle,
  subscribeStorageMutations,
  switchToGuestProfile,
} from "./storage";
import type { AccountState, ProfileDataBundle, ProfileMeta } from "./types";

interface NetlifyGeoSnapshot {
  version: number;
  updatedAt: number;
  meta: Partial<ProfileMeta>;
  data: Required<ProfileDataBundle>;
}

export interface NetlifyIdentityUser {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    avatar_url?: string;
    geoSnapshot?: NetlifyGeoSnapshot;
    [key: string]: unknown;
  };
  update?: (attributes: { data?: Record<string, unknown> }) => Promise<NetlifyIdentityUser>;
}

export interface NetlifyIdentityWidget {
  init: (opts?: { APIUrl?: string; locale?: string }) => void;
  open: (tabName?: "login" | "signup") => void;
  close: () => void;
  logout: () => Promise<void> | void;
  currentUser: () => NetlifyIdentityUser | null;
  on: (
    event: "init" | "login" | "logout" | "error" | "open" | "close",
    callback: (arg?: unknown) => void
  ) => void;
  off?: (
    event: "init" | "login" | "logout" | "error" | "open" | "close",
    callback?: (arg?: unknown) => void
  ) => void;
}

declare global {
  interface Window {
    netlifyIdentity?: NetlifyIdentityWidget;
  }
}

const ACCOUNTS_KEY = "worldGeoAccountsV1";
const SESSION_KEY = "worldGeoActiveAccountV1";
const NETLIFY_CACHE_PREFIX = "worldGeoNetlifyCacheV1_";
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

interface LocalAccountRecord {
  version: number;
  uid: string;
  username: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
  updatedAt: number;
  meta: Partial<ProfileMeta>;
  data: Required<ProfileDataBundle>;
}

const listeners = new Set<(s: AccountState) => void>();
let onDataLoadedCallback: (() => void) | null = null;
let initialized = false;
let unsubStorage: (() => void) | null = null;
let netlifySyncTimer: number | null = null;
let netlifyUnavailable = false;
let netlifyListenersBound = false;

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

export function isNetlifyIdentityReady(): boolean {
  return typeof window !== "undefined" && Boolean(window.netlifyIdentity) && !netlifyUnavailable;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

function deriveNetlifyDisplayName(user: NetlifyIdentityUser): string {
  const full = user.user_metadata?.full_name;
  if (typeof full === "string" && full.trim()) return full.trim();
  if (user.email && user.email.includes("@")) return user.email.split("@")[0];
  return user.email || "explorer";
}

function readNetlifyCache(uid: string): NetlifyGeoSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${NETLIFY_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NetlifyGeoSnapshot>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
      meta: parsed.meta && typeof parsed.meta === "object" ? parsed.meta : {},
      data: sanitizeDataBundle(parsed.data),
    };
  } catch {
    return null;
  }
}

function writeNetlifyCache(uid: string, snap: NetlifyGeoSnapshot): boolean {
  try {
    window.localStorage.setItem(`${NETLIFY_CACHE_PREFIX}${uid}`, JSON.stringify(snap));
    return true;
  } catch {
    return false;
  }
}

function buildCurrentSnapshot(fallbackName: string): NetlifyGeoSnapshot {
  const activeMeta = getActiveProfileMeta();
  const cleanName =
    activeMeta.name === "Explorer" || activeMeta.name === "探検家"
      ? fallbackName
      : activeMeta.name;
  return {
    version: 1,
    updatedAt: Date.now(),
    meta: {
      name: cleanName,
      avatar: activeMeta.avatar || "🌍",
      character: activeMeta.character,
      homeCode: activeMeta.homeCode || "",
      bio: activeMeta.bio || "",
    },
    data: captureCurrentProfileData(),
  };
}

async function pushSnapshotToNetlifyUser(user: NetlifyIdentityUser, snap: NetlifyGeoSnapshot): Promise<boolean> {
  writeNetlifyCache(user.id, snap);
  if (typeof user.update !== "function") return true;
  try {
    await user.update({ data: { geoSnapshot: snap } });
    return true;
  } catch {
    // Still cached locally; cloud metadata update only works when Netlify Identity API responds
    return false;
  }
}

function handleNetlifyUserLogin(user: NetlifyIdentityUser): void {
  const displayName = deriveNetlifyDisplayName(user);
  const remoteSnap = user.user_metadata?.geoSnapshot;
  const localSnap = readNetlifyCache(user.id);

  let chosenMeta: Partial<ProfileMeta> = { name: displayName };
  let chosenData: Required<ProfileDataBundle> = captureCurrentProfileData();
  let updatedAt = Date.now();

  const remoteTs = remoteSnap && typeof remoteSnap.updatedAt === "number" ? remoteSnap.updatedAt : 0;
  const localTs = localSnap ? localSnap.updatedAt : 0;

  if (remoteSnap && remoteTs >= localTs && remoteSnap.data) {
    chosenMeta = remoteSnap.meta || { name: displayName };
    chosenData = sanitizeDataBundle(remoteSnap.data);
    updatedAt = remoteTs || updatedAt;
  } else if (localSnap) {
    chosenMeta = localSnap.meta || { name: displayName };
    chosenData = localSnap.data;
    updatedAt = localTs || updatedAt;
  } else {
    const initial = buildCurrentSnapshot(displayName);
    chosenMeta = initial.meta;
    chosenData = initial.data;
    updatedAt = initial.updatedAt;
    writeNetlifyCache(user.id, initial);
  }

  applyCloudProfileBundle(user.id, chosenMeta, chosenData);
  state = {
    status: "signed_in",
    uid: user.id,
    username: displayName,
    providerId: "netlify",
    syncing: false,
    lastSyncedAt: updatedAt,
    errorKey: null,
  };
  onDataLoadedCallback?.();
  notify();
}

function readAccountsMap(): Record<string, LocalAccountRecord> {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, LocalAccountRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeAccountsMap(map: Record<string, LocalAccountRecord>): boolean {
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

function readActiveSessionUsername(): string | null {
  try {
    const v = window.localStorage.getItem(SESSION_KEY);
    return v ? normalizeUsername(v) : null;
  } catch {
    return null;
  }
}

function writeActiveSessionUsername(username: string | null): void {
  try {
    if (username) window.localStorage.setItem(SESSION_KEY, username);
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function generateSalt(): string {
  try {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
  }
}

function sha256FallbackHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

async function hashPassword(salt: string, password: string): Promise<string> {
  const payload = `${salt}:${password}`;
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    try {
      const digest = await window.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(payload)
      );
      return Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0")
      ).join("");
    } catch {
      // fall back to pure JS SHA-256
    }
  }
  return sha256FallbackHex(payload);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function persistCurrentAccountRecord(): boolean {
  if (state.status !== "signed_in" || !state.username) return false;

  if (state.providerId === "netlify" && state.uid) {
    const snap = buildCurrentSnapshot(state.username);
    const cached = writeNetlifyCache(state.uid, snap);
    if (cached) state.lastSyncedAt = snap.updatedAt;
    const user = window.netlifyIdentity?.currentUser();
    if (user) {
      if (netlifySyncTimer) window.clearTimeout(netlifySyncTimer);
      netlifySyncTimer = window.setTimeout(() => {
        pushSnapshotToNetlifyUser(user, snap).catch(() => {});
      }, 800);
    }
    return cached;
  }

  const accounts = readAccountsMap();
  const existing = accounts[state.username];
  if (!existing) return false;
  const now = Date.now();
  const activeMeta = getActiveProfileMeta();
  existing.meta = {
    name: activeMeta.name,
    avatar: activeMeta.avatar,
    character: activeMeta.character,
    homeCode: activeMeta.homeCode,
    bio: activeMeta.bio,
  };
  existing.data = captureCurrentProfileData();
  existing.updatedAt = now;
  const ok = writeAccountsMap(accounts);
  if (ok) {
    state.lastSyncedAt = now;
  }
  return ok;
}

function bindNetlifyIdentity(): void {
  const widget = typeof window !== "undefined" ? window.netlifyIdentity : undefined;
  if (!widget || netlifyListenersBound) return;
  netlifyListenersBound = true;

  widget.on("init", (u) => {
    netlifyUnavailable = false;
    const user = u as NetlifyIdentityUser | null;
    if (user && user.id) {
      handleNetlifyUserLogin(user);
    }
    notify();
  });

  widget.on("login", (u) => {
    netlifyUnavailable = false;
    const user = u as NetlifyIdentityUser | null;
    if (user && user.id) {
      writeActiveSessionUsername(null);
      handleNetlifyUserLogin(user);
    }
    try {
      widget.close();
    } catch {
      // ignore close errors
    }
  });

  widget.on("logout", () => {
    if (state.providerId === "netlify") {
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
  });

  widget.on("error", () => {
    // Expected outside Netlify hosting if /.netlify/identity is not configured
    netlifyUnavailable = true;
    state.syncing = false;
    notify();
  });

  try {
    widget.init();
    const existing = widget.currentUser();
    if (existing && existing.id) {
      handleNetlifyUserLogin(existing);
    }
  } catch {
    netlifyUnavailable = true;
  }
}

export function openNetlifyAuthModal(tab: "signup" | "login" = "login"): boolean {
  const widget = typeof window !== "undefined" ? window.netlifyIdentity : undefined;
  if (!widget || netlifyUnavailable) {
    state.errorKey = "accNetlifyUnavailable";
    notify();
    return false;
  }
  clearAccountError();
  try {
    widget.open(tab);
    return true;
  } catch {
    state.errorKey = "accNetlifyUnavailable";
    notify();
    return false;
  }
}

export function initAccountSync(onDataLoaded?: () => void): void {
  onDataLoadedCallback = onDataLoaded || null;
  if (initialized) return;
  initialized = true;

  bindNetlifyIdentity();

  if (state.status !== "signed_in") {
    const sessionUser = readActiveSessionUsername();
    if (sessionUser) {
      const accounts = readAccountsMap();
      const rec = accounts[sessionUser];
      if (rec) {
        applyCloudProfileBundle(rec.uid, rec.meta || { name: rec.username }, rec.data);
        state = {
          status: "signed_in",
          uid: rec.uid,
          username: rec.username,
          providerId: "local",
          syncing: false,
          lastSyncedAt: rec.updatedAt || Date.now(),
          errorKey: null,
        };
        onDataLoadedCallback?.();
        notify();
      } else {
        writeActiveSessionUsername(null);
        state = {
          status: "signed_out",
          uid: null,
          username: null,
          providerId: null,
          syncing: false,
          lastSyncedAt: null,
          errorKey: null,
        };
        notify();
      }
    }
  }

  unsubStorage = subscribeStorageMutations(() => {
    if (state.status !== "signed_in" || !state.username) return;
    if (persistCurrentAccountRecord()) {
      notify();
    }
  });
}

export function teardownAccountSync(): void {
  if (netlifySyncTimer) {
    window.clearTimeout(netlifySyncTimer);
    netlifySyncTimer = null;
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

  const accounts = readAccountsMap();
  if (accounts[username]) {
    state.errorKey = "accErrTaken";
    notify();
    return { ok: false, errorKey: "accErrTaken" };
  }

  state.syncing = true;
  state.errorKey = null;
  notify();

  try {
    const salt = generateSalt();
    const passwordHash = await hashPassword(salt, password);
    const now = Date.now();
    const uid = `acct_${username}`;
    const currentMeta = getActiveProfileMeta();
    const cleanName =
      currentMeta.name === "Explorer" || currentMeta.name === "探検家"
        ? username
        : currentMeta.name;
    const metaPatch: Partial<ProfileMeta> = {
      name: cleanName,
      avatar: currentMeta.avatar || "🌍",
      character: currentMeta.character,
      homeCode: currentMeta.homeCode || "",
      bio: currentMeta.bio || "",
    };
    const data = captureCurrentProfileData();

    accounts[username] = {
      version: 1,
      uid,
      username,
      salt,
      passwordHash,
      createdAt: now,
      updatedAt: now,
      meta: metaPatch,
      data,
    };

    if (!writeAccountsMap(accounts)) {
      state.syncing = false;
      state.errorKey = "accErrNetwork";
      notify();
      return { ok: false, errorKey: "accErrNetwork" };
    }

    writeActiveSessionUsername(username);
    applyCloudProfileBundle(uid, metaPatch, data);
    state = {
      status: "signed_in",
      uid,
      username,
      providerId: "local",
      syncing: false,
      lastSyncedAt: now,
      errorKey: null,
    };
    onDataLoadedCallback?.();
    notify();
    return { ok: true };
  } catch {
    state.syncing = false;
    state.errorKey = "accErrGeneric";
    notify();
    return { ok: false, errorKey: "accErrGeneric" };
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
    const accounts = readAccountsMap();
    const rec = accounts[username];
    if (!rec) {
      state.syncing = false;
      state.errorKey = "accErrInvalidCreds";
      notify();
      return { ok: false, errorKey: "accErrInvalidCreds" };
    }
    const candidateHash = await hashPassword(rec.salt, password);
    if (!constantTimeEquals(candidateHash, rec.passwordHash)) {
      state.syncing = false;
      state.errorKey = "accErrInvalidCreds";
      notify();
      return { ok: false, errorKey: "accErrInvalidCreds" };
    }

    const cleanData = sanitizeDataBundle(rec.data);
    writeActiveSessionUsername(username);
    applyCloudProfileBundle(rec.uid, rec.meta || { name: rec.username }, cleanData);

    state = {
      status: "signed_in",
      uid: rec.uid,
      username: rec.username,
      providerId: "local",
      syncing: false,
      lastSyncedAt: rec.updatedAt || Date.now(),
      errorKey: null,
    };
    onDataLoadedCallback?.();
    notify();
    return { ok: true };
  } catch {
    state.syncing = false;
    state.errorKey = "accErrGeneric";
    notify();
    return { ok: false, errorKey: "accErrGeneric" };
  }
}

export async function signOutAccount(): Promise<void> {
  persistCurrentAccountRecord();
  if (state.providerId === "netlify" && window.netlifyIdentity) {
    try {
      await window.netlifyIdentity.logout();
    } catch {
      // ignore widget logout errors
    }
  }
  writeActiveSessionUsername(null);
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
  state.syncing = true;
  notify();

  let ok = false;
  if (state.providerId === "netlify" && state.uid) {
    const snap = buildCurrentSnapshot(state.username);
    const localOk = writeNetlifyCache(state.uid, snap);
    const user = window.netlifyIdentity?.currentUser();
    if (user) {
      await pushSnapshotToNetlifyUser(user, snap);
    }
    if (localOk) state.lastSyncedAt = snap.updatedAt;
    ok = localOk;
  } else {
    ok = persistCurrentAccountRecord();
  }

  state.syncing = false;
  if (!ok) state.errorKey = "accErrNetwork";
  notify();
  return ok;
}
