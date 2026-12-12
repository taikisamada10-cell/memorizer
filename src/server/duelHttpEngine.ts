import {
  DUEL_COUNTDOWN_MS,
  DUEL_MAX_PLAYERS,
  DUEL_ROUND_LIMIT_MS,
  DUEL_ROUND_PAUSE_MS,
  DUEL_WRONG_COOLDOWN_MS,
  type DuelCategory,
  type DuelInputMode,
  type DuelRoomState,
  type DuelRound,
  type DuelStatus,
  type OpenRoomSummary,
  type RoundHistoryEntry,
  buildDuelRounds,
  generateDuelRoomCode,
  normalizeDuelRoomCode,
  parseDuelInputMode,
  parseDuelMode,
  parseDuelRegion,
  parseDuelRounds,
  validateRoundGuess,
} from "../data/duelLogic.ts";
import type { Lang, RegionId } from "../types.ts";

export interface StoredEntry<T> {
  data: T;
  etag: string;
}

export interface DuelStoreAdapter {
  getWithEtag<T>(key: string): Promise<StoredEntry<T> | null>;
  setNew<T>(key: string, value: T): Promise<{ modified: boolean; etag?: string }>;
  setIfMatch<T>(key: string, value: T, etag: string): Promise<{ modified: boolean; etag?: string }>;
  deleteKey(key: string): Promise<void>;
}

interface StoredPlayer {
  id: string;
  name: string;
  avatar: string;
  score: number;
  correctCount: number;
  fastestMs: number | null;
  totalReactionMs: number;
  ready: boolean;
  connected: boolean;
  lastWrongAt: number;
  typingUntil: number;
  lastSeenAt: number;
}

interface StoredRoom {
  code: string;
  hostId: string;
  isPublic: boolean;
  status: DuelStatus;
  mode: DuelCategory;
  inputMode: DuelInputMode;
  region: "ALL" | RegionId;
  totalRounds: number;
  roundIdx: number;
  rounds: DuelRound[];
  roundStartedAt: number;
  roundDeadlineAt: number;
  roundEndAt: number;
  countdownEndsAt: number;
  roundWinnerId: string | null;
  roundWinnerName: string | null;
  roundWinnerMs: number | null;
  roundHistory: RoundHistoryEntry[];
  players: StoredPlayer[];
  createdAt: number;
  updatedAt: number;
}

interface OpenRoomIndexItem extends OpenRoomSummary {
  updatedAt: number;
}

interface OpenRoomsIndex {
  rooms: OpenRoomIndexItem[];
}

const OPEN_ROOMS_KEY = "open-rooms";
const ROOM_PREFIX = "room/";
const STALE_LOBBY_MS = 15 * 60 * 1000;
const PLAYER_IDLE_EVICT_MS = 90_000;
const TOUCH_INTERVAL_MS = 10_000;
const MAX_CAS_RETRIES = 6;

export class InMemoryDuelStore implements DuelStoreAdapter {
  private map = new Map<string, { json: string; etag: string }>();
  private seq = 0;

  async getWithEtag<T>(key: string): Promise<StoredEntry<T> | null> {
    const entry = this.map.get(key);
    if (!entry) return null;
    return { data: JSON.parse(entry.json) as T, etag: entry.etag };
  }

  async setNew<T>(key: string, value: T): Promise<{ modified: boolean; etag?: string }> {
    if (this.map.has(key)) return { modified: false };
    const etag = `mem-${++this.seq}`;
    this.map.set(key, { json: JSON.stringify(value), etag });
    return { modified: true, etag };
  }

  async setIfMatch<T>(
    key: string,
    value: T,
    etag: string
  ): Promise<{ modified: boolean; etag?: string }> {
    const existing = this.map.get(key);
    if (!existing || existing.etag !== etag) return { modified: false };
    const nextEtag = `mem-${++this.seq}`;
    this.map.set(key, { json: JSON.stringify(value), etag: nextEtag });
    return { modified: true, etag: nextEtag };
  }

  async deleteKey(key: string): Promise<void> {
    this.map.delete(key);
  }
}

function roomKey(code: string): string {
  return `${ROOM_PREFIX}${code}`;
}

function clampStr(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== "string") return fallback;
  const clean = val.trim().replace(/\s+/g, " ");
  return clean ? clean.slice(0, maxLen) : fallback;
}

function clampPlayerId(val: unknown): string {
  if (typeof val !== "string") return "";
  const clean = val.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return clean.length >= 6 ? clean : "";
}

function sanitizeRoomState(room: StoredRoom, now: number): DuelRoomState {
  const currentRound =
    (room.status === "playing" || room.status === "round_end") &&
    room.rounds[room.roundIdx]
      ? room.rounds[room.roundIdx]
      : null;

  return {
    code: room.code,
    hostId: room.hostId,
    isPublic: room.isPublic,
    status: room.status,
    mode: room.mode,
    inputMode: room.inputMode,
    region: room.region,
    totalRounds: room.totalRounds,
    roundIdx: room.roundIdx,
    serverNow: now,
    updatedAt: room.updatedAt,
    countdownEndsAt: room.countdownEndsAt,
    roundStartedAt: room.roundStartedAt,
    roundDeadlineAt: room.roundDeadlineAt,
    roundEndAt: room.roundEndAt,
    roundWinnerId: room.roundWinnerId,
    roundWinnerName: room.roundWinnerName,
    roundWinnerMs: room.roundWinnerMs,
    currentRound: currentRound
      ? {
          kind: currentRound.kind,
          code: currentRound.code,
          options: currentRound.options,
        }
      : null,
    roundHistory: room.roundHistory,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      correctCount: p.correctCount,
      fastestMs: p.fastestMs,
      avgMs: p.correctCount > 0 ? Math.round(p.totalReactionMs / p.correctCount) : null,
      ready: p.ready,
      connected: p.connected,
      isTyping: p.connected && p.typingUntil > now,
    })),
  };
}

function bumpRoomUpdatedAt(room: StoredRoom, now: number): void {
  room.updatedAt = Math.max(room.updatedAt + 1, now);
}

function startCountdownInRoom(room: StoredRoom, now: number): void {
  room.status = "countdown";
  room.roundIdx = 0;
  room.roundHistory = [];
  room.rounds = buildDuelRounds({
    mode: room.mode,
    inputMode: room.inputMode,
    region: room.region,
    totalRounds: room.totalRounds,
  });
  room.roundWinnerId = null;
  room.roundWinnerName = null;
  room.roundWinnerMs = null;
  room.roundEndAt = 0;
  room.countdownEndsAt = now + DUEL_COUNTDOWN_MS;
  for (const p of room.players) {
    p.score = 0;
    p.correctCount = 0;
    p.fastestMs = null;
    p.totalReactionMs = 0;
    p.lastWrongAt = 0;
    p.typingUntil = 0;
  }
  bumpRoomUpdatedAt(room, now);
}

function startRoundAt(room: StoredRoom, startAt: number): void {
  if (room.roundIdx >= room.rounds.length) {
    room.status = "finished";
    bumpRoomUpdatedAt(room, startAt);
    return;
  }
  room.status = "playing";
  room.roundStartedAt = startAt;
  room.roundDeadlineAt = startAt + DUEL_ROUND_LIMIT_MS;
  room.roundWinnerId = null;
  room.roundWinnerName = null;
  room.roundWinnerMs = null;
  room.roundEndAt = 0;
  for (const p of room.players) {
    p.typingUntil = 0;
  }
  bumpRoomUpdatedAt(room, startAt);
}

function reconcileRoom(room: StoredRoom, now: number, activePlayerId?: string): boolean {
  let changed = false;

  if (activePlayerId) {
    const me = room.players.find((p) => p.id === activePlayerId);
    if (me) {
      if (!me.connected) {
        me.connected = true;
        me.lastSeenAt = now;
        changed = true;
      } else if (now - me.lastSeenAt >= TOUCH_INTERVAL_MS) {
        me.lastSeenAt = now;
        changed = true;
      }
    }
  }

  // Evict disconnected/closed tabs that haven't polled in > 90s
  if (room.status === "lobby" || room.status === "countdown" || room.status === "playing") {
    const stale = room.players.filter((p) => now - p.lastSeenAt > PLAYER_IDLE_EVICT_MS);
    if (stale.length > 0) {
      if (room.status === "lobby") {
        room.players = room.players.filter((p) => now - p.lastSeenAt <= PLAYER_IDLE_EVICT_MS);
        changed = true;
      } else if (stale.length < room.players.length) {
        for (const p of room.players) {
          if (now - p.lastSeenAt > PLAYER_IDLE_EVICT_MS && p.connected) {
            p.connected = false;
            p.typingUntil = 0;
            changed = true;
          }
        }
      }
      if (changed) {
        const remainingActive = room.players.filter((p) => p.connected);
        if (remainingActive.length > 0 && !remainingActive.some((p) => p.id === room.hostId)) {
          room.hostId = remainingActive[0].id;
        }
        bumpRoomUpdatedAt(room, now);
      }
    }
  }

  // Advance server-authoritative timers cleanly across state transitions
  if (room.status === "countdown" && now >= room.countdownEndsAt) {
    startRoundAt(room, now);
    changed = true;
  } else if (room.status === "playing" && !room.roundWinnerId && now >= room.roundDeadlineAt) {
    const round = room.rounds[room.roundIdx];
    room.status = "round_end";
    room.roundWinnerId = null;
    room.roundWinnerName = null;
    room.roundWinnerMs = null;
    room.roundEndAt = now;
    for (const p of room.players) p.typingUntil = 0;
    if (round) {
      room.roundHistory.push({
        round: room.roundIdx + 1,
        kind: round.kind,
        code: round.code,
        winnerId: null,
        winnerName: null,
        reactionMs: null,
      });
    }
    bumpRoomUpdatedAt(room, now);
    changed = true;
  } else if (
    room.status === "round_end" &&
    room.roundEndAt > 0 &&
    now >= room.roundEndAt + DUEL_ROUND_PAUSE_MS
  ) {
    if (room.roundIdx + 1 >= room.rounds.length) {
      room.status = "finished";
      bumpRoomUpdatedAt(room, now);
    } else {
      room.roundIdx += 1;
      startRoundAt(room, now);
    }
    changed = true;
  }

  return changed;
}

async function mutateRoomWithCas(
  store: DuelStoreAdapter,
  code: string,
  mutator: (room: StoredRoom, now: number) => {
    save: boolean;
    deleteRoom?: boolean;
    result?: Record<string, unknown>;
    error?: { status: number; code: string; message: string };
  }
): Promise<{
  status: number;
  body: Record<string, unknown>;
  room?: StoredRoom | null;
}> {
  const key = roomKey(code);
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const existing = await store.getWithEtag<StoredRoom>(key);
    if (!existing) {
      return {
        status: 404,
        body: { ok: false, code: "ROOM_NOT_FOUND", message: "Room not found." },
      };
    }

    const now = Date.now();
    const room = existing.data;
    const reconciled = reconcileRoom(room, now);
    const out = mutator(room, now);
    if (out.error) {
      if (out.deleteRoom) {
        await store.deleteKey(key);
      } else if (reconciled) {
        await store.setIfMatch(key, room, existing.etag);
      }
      return {
        status: out.error.status,
        body: { ok: false, code: out.error.code, message: out.error.message },
      };
    }

    if (out.deleteRoom) {
      await store.deleteKey(key);
      return {
        status: 200,
        body: { ok: true, serverNow: now, ...(out.result || {}) },
        room: null,
      };
    }

    if (!out.save && !reconciled) {
      return {
        status: 200,
        body: {
          ok: true,
          serverNow: now,
          ...(out.result || {}),
          room: sanitizeRoomState(room, now),
        },
        room,
      };
    }

    const write = await store.setIfMatch(key, room, existing.etag);
    if (write.modified) {
      return {
        status: 200,
        body: {
          ok: true,
          serverNow: now,
          ...(out.result || {}),
          room: sanitizeRoomState(room, now),
        },
        room,
      };
    }
  }

  return {
    status: 409,
    body: { ok: false, code: "CONFLICT", message: "Room busy, please retry." },
  };
}

async function syncOpenRoomIndex(
  store: DuelStoreAdapter,
  room: StoredRoom | null,
  removeCode?: string
): Promise<void> {
  const now = Date.now();
  const cutoff = now - STALE_LOBBY_MS;

  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const cur = await store.getWithEtag<OpenRoomsIndex>(OPEN_ROOMS_KEY);
    const prevList = cur?.data?.rooms || [];
    const nextList = prevList.filter((item) => {
      if (item.updatedAt < cutoff) return false;
      if (removeCode && item.code === removeCode) return false;
      if (room && item.code === room.code) return false;
      return true;
    });

    if (room && room.isPublic && room.status === "lobby") {
      const connectedPlayers = room.players.filter((p) => p.connected);
      if (connectedPlayers.length > 0 && connectedPlayers.length < DUEL_MAX_PLAYERS) {
        const host = connectedPlayers.find((p) => p.id === room.hostId) || connectedPlayers[0];
        nextList.unshift({
          code: room.code,
          hostName: host.name,
          mode: room.mode,
          inputMode: room.inputMode,
          region: room.region,
          totalRounds: room.totalRounds,
          playerCount: connectedPlayers.length,
          updatedAt: room.updatedAt,
        });
      }
    }

    const payload: OpenRoomsIndex = { rooms: nextList.slice(0, 20) };
    if (!cur) {
      const wr = await store.setNew(OPEN_ROOMS_KEY, payload);
      if (wr.modified) return;
    } else {
      const wr = await store.setIfMatch(OPEN_ROOMS_KEY, payload, cur.etag);
      if (wr.modified) return;
    }
  }
}

async function getOpenRooms(store: DuelStoreAdapter): Promise<OpenRoomSummary[]> {
  const cur = await store.getWithEtag<OpenRoomsIndex>(OPEN_ROOMS_KEY);
  if (!cur?.data?.rooms) return [];
  const cutoff = Date.now() - STALE_LOBBY_MS;
  return cur.data.rooms
    .filter((r) => r.updatedAt >= cutoff && r.playerCount > 0 && r.playerCount < DUEL_MAX_PLAYERS)
    .slice(0, 12)
    .map(({ updatedAt: _u, ...summary }) => summary);
}

async function createRoomCore(
  store: DuelStoreAdapter,
  opts: {
    playerId: string;
    name: string;
    avatar: string;
    isPublic: boolean;
    mode: DuelCategory;
    inputMode: DuelInputMode;
    region: "ALL" | RegionId;
    totalRounds: number;
  }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const now = Date.now();
  const mode = parseDuelMode(opts.mode);
  const region = mode === "us" || mode === "ac" ? "ALL" : parseDuelRegion(opts.region);

  for (let attempt = 0; attempt < 16; attempt++) {
    const code = generateDuelRoomCode();
    const room: StoredRoom = {
      code,
      hostId: opts.playerId,
      isPublic: opts.isPublic,
      status: "lobby",
      mode,
      inputMode: parseDuelInputMode(opts.inputMode),
      region,
      totalRounds: parseDuelRounds(opts.totalRounds),
      roundIdx: 0,
      rounds: [],
      roundStartedAt: 0,
      roundDeadlineAt: 0,
      roundEndAt: 0,
      countdownEndsAt: 0,
      roundWinnerId: null,
      roundWinnerName: null,
      roundWinnerMs: null,
      roundHistory: [],
      players: [
        {
          id: opts.playerId,
          name: opts.name,
          avatar: opts.avatar,
          score: 0,
          correctCount: 0,
          fastestMs: null,
          totalReactionMs: 0,
          ready: false,
          connected: true,
          lastWrongAt: 0,
          typingUntil: 0,
          lastSeenAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const wr = await store.setNew(roomKey(code), room);
    if (wr.modified) {
      if (room.isPublic) {
        await syncOpenRoomIndex(store, room);
      }
      return {
        status: 200,
        body: {
          ok: true,
          serverNow: now,
          playerId: opts.playerId,
          room: sanitizeRoomState(room, now),
        },
      };
    }
  }

  return {
    status: 503,
    body: { ok: false, code: "CREATE_FAILED", message: "Could not allocate a room code." },
  };
}

async function joinRoomCore(
  store: DuelStoreAdapter,
  code: string,
  player: { id: string; name: string; avatar: string }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await mutateRoomWithCas(store, code, (room, now) => {
    const existing = room.players.find((p) => p.id === player.id);
    if (existing) {
      existing.name = player.name;
      existing.avatar = player.avatar;
      existing.connected = true;
      existing.lastSeenAt = now;
      bumpRoomUpdatedAt(room, now);
      return { save: true, result: { playerId: player.id } };
    }

    const connectedCount = room.players.filter((p) => p.connected).length;
    if (connectedCount === 0) {
      return {
        save: true,
        deleteRoom: true,
        error: { status: 404, code: "ROOM_NOT_FOUND", message: "Room closed." },
      };
    }
    if (connectedCount >= DUEL_MAX_PLAYERS) {
      return { save: false, error: { status: 409, code: "ROOM_FULL", message: "Room is full." } };
    }
    if (room.status !== "lobby" && room.status !== "finished") {
      return {
        save: false,
        error: { status: 409, code: "MATCH_IN_PROGRESS", message: "Match already in progress." },
      };
    }

    if (room.status === "finished") {
      room.status = "lobby";
      room.roundIdx = 0;
      room.roundHistory = [];
      room.rounds = [];
      room.roundEndAt = 0;
      room.roundWinnerId = null;
      room.roundWinnerName = null;
      room.roundWinnerMs = null;
      for (const p of room.players) {
        p.score = 0;
        p.correctCount = 0;
        p.fastestMs = null;
        p.totalReactionMs = 0;
        p.ready = false;
        p.typingUntil = 0;
      }
    }

    room.players.push({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      score: 0,
      correctCount: 0,
      fastestMs: null,
      totalReactionMs: 0,
      ready: false,
      connected: true,
      lastWrongAt: 0,
      typingUntil: 0,
      lastSeenAt: now,
    });
    bumpRoomUpdatedAt(room, now);
    return { save: true, result: { playerId: player.id } };
  });

  if (res.status === 200 && res.room) {
    await syncOpenRoomIndex(store, res.room);
  } else if (res.status === 404) {
    await syncOpenRoomIndex(store, null, code);
  }
  return { status: res.status, body: res.body };
}

export async function handleDuelHttpRequest(
  method: string,
  url: URL,
  rawBody: unknown,
  store: DuelStoreAdapter
): Promise<{ status: number; body: Record<string, unknown> }> {
  const now = Date.now();

  if (method === "GET") {
    const action = url.searchParams.get("action") || "rooms";
    if (action === "rooms") {
      const rooms = await getOpenRooms(store);
      return { status: 200, body: { ok: true, serverNow: now, rooms } };
    }

    if (action === "state") {
      const code = normalizeDuelRoomCode(url.searchParams.get("code") || "");
      const playerId = clampPlayerId(url.searchParams.get("playerId") || "");
      if (code.length !== 6) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_CODE", message: "Invalid room code." },
        };
      }

      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
        const existing = await store.getWithEtag<StoredRoom>(roomKey(code));
        if (!existing) {
          return {
            status: 404,
            body: { ok: false, code: "ROOM_NOT_FOUND", message: "Room not found." },
          };
        }

        const tNow = Date.now();
        const room = existing.data;
        const prevPlayersCount = room.players.length;
        const prevStatus = room.status;
        const dirty = reconcileRoom(room, tNow, playerId || undefined);

        if (!dirty) {
          return {
            status: 200,
            body: { ok: true, serverNow: tNow, room: sanitizeRoomState(room, tNow) },
          };
        }

        const remainingConnected = room.players.filter((p) => p.connected);
        if (remainingConnected.length === 0) {
          await store.deleteKey(roomKey(code));
          await syncOpenRoomIndex(store, null, code);
          return {
            status: 404,
            body: { ok: false, code: "ROOM_NOT_FOUND", message: "Room closed." },
          };
        }

        const wr = await store.setIfMatch(roomKey(code), room, existing.etag);
        if (wr.modified) {
          if (room.isPublic && room.status !== "lobby") {
            await syncOpenRoomIndex(store, null, code);
          } else if (
            room.isPublic &&
            room.status === "lobby" &&
            (prevPlayersCount !== room.players.length || prevStatus !== room.status)
          ) {
            await syncOpenRoomIndex(store, room);
          }
          return {
            status: 200,
            body: { ok: true, serverNow: tNow, room: sanitizeRoomState(room, tNow) },
          };
        }
      }

      // Fallback read if CAS contended across all retries
      const latest = await store.getWithEtag<StoredRoom>(roomKey(code));
      if (!latest) {
        return {
          status: 404,
          body: { ok: false, code: "ROOM_NOT_FOUND", message: "Room not found." },
        };
      }
      const fNow = Date.now();
      return {
        status: 200,
        body: { ok: true, serverNow: fNow, room: sanitizeRoomState(latest.data, fNow) },
      };
    }

    return { status: 400, body: { ok: false, message: "Unknown action." } };
  }

  if (method !== "POST") {
    return { status: 405, body: { ok: false, message: "Method not allowed." } };
  }

  const msg =
    rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};
  const action = typeof msg.action === "string" ? msg.action : "";
  const playerId = clampPlayerId(msg.playerId);
  const name = clampStr(msg.name, 28, "Explorer");
  const avatar = clampStr(msg.avatar, 64, "🌍");

  if (!playerId) {
    return { status: 400, body: { ok: false, code: "INVALID_PLAYER", message: "Missing player session ID." } };
  }

  switch (action) {
    case "create_room": {
      return createRoomCore(store, {
        playerId,
        name,
        avatar,
        isPublic: Boolean(msg.isPublic),
        mode: parseDuelMode(msg.mode),
        inputMode: parseDuelInputMode(msg.inputMode),
        region: parseDuelRegion(msg.region),
        totalRounds: parseDuelRounds(msg.totalRounds),
      });
    }

    case "join_room": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return {
          status: 400,
          body: { ok: false, code: "INVALID_CODE", message: "Enter a valid room code." },
        };
      }
      return joinRoomCore(store, code, { id: playerId, name, avatar });
    }

    case "quick_match": {
      const desiredMode = parseDuelMode(msg.mode);
      const desiredInput = parseDuelInputMode(msg.inputMode);
      const openList = await getOpenRooms(store);
      const candidates = [...openList].sort((a, b) => {
        const sA = (a.mode === desiredMode ? 2 : 0) + (a.inputMode === desiredInput ? 1 : 0);
        const sB = (b.mode === desiredMode ? 2 : 0) + (b.inputMode === desiredInput ? 1 : 0);
        return sB - sA;
      });

      for (const cand of candidates) {
        const joined = await joinRoomCore(store, cand.code, { id: playerId, name, avatar });
        if (joined.status === 200) {
          return joined;
        }
      }

      return createRoomCore(store, {
        playerId,
        name,
        avatar,
        isPublic: true,
        mode: desiredMode,
        inputMode: desiredInput,
        region: parseDuelRegion(msg.region),
        totalRounds: parseDuelRounds(msg.totalRounds),
      });
    }

    case "update_settings": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return { status: 400, body: { ok: false, message: "Invalid room code." } };
      }
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.hostId !== playerId || room.status !== "lobby") {
          return { save: false };
        }
        if (msg.mode !== undefined) room.mode = parseDuelMode(msg.mode);
        if (msg.inputMode !== undefined) room.inputMode = parseDuelInputMode(msg.inputMode);
        if (msg.region !== undefined) room.region = parseDuelRegion(msg.region);
        if (room.mode === "us" || room.mode === "ac") room.region = "ALL";
        if (msg.totalRounds !== undefined) room.totalRounds = parseDuelRounds(msg.totalRounds);
        if (msg.isPublic !== undefined) room.isPublic = Boolean(msg.isPublic);
        for (const p of room.players) p.ready = false;
        const hostP = room.players.find((x) => x.id === playerId);
        if (hostP) hostP.lastSeenAt = tNow;
        bumpRoomUpdatedAt(room, tNow);
        return { save: true };
      });
      if (res.status === 200 && res.room) {
        await syncOpenRoomIndex(store, res.room);
      }
      return { status: res.status, body: res.body };
    }

    case "toggle_ready": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return { status: 400, body: { ok: false, message: "Invalid room code." } };
      }
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.status !== "lobby") return { save: false };
        const p = room.players.find((x) => x.id === playerId);
        if (!p) return { save: false };
        p.ready = msg.ready !== undefined ? Boolean(msg.ready) : !p.ready;
        p.lastSeenAt = tNow;
        bumpRoomUpdatedAt(room, tNow);
        const connected = room.players.filter((x) => x.connected);
        if (connected.length >= 2 && connected.every((x) => x.ready)) {
          startCountdownInRoom(room, tNow);
        }
        return { save: true };
      });
      if (res.status === 200 && res.room && res.room.status !== "lobby") {
        await syncOpenRoomIndex(store, null, code);
      }
      return { status: res.status, body: res.body };
    }

    case "start_game": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return { status: 400, body: { ok: false, message: "Invalid room code." } };
      }
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.hostId !== playerId || room.status !== "lobby") {
          return { save: false };
        }
        const connected = room.players.filter((p) => p.connected);
        if (connected.length < 2) {
          return {
            save: false,
            error: {
              status: 400,
              code: "NEED_OPPONENT",
              message: "Need at least 2 players to start a duel.",
            },
          };
        }
        startCountdownInRoom(room, tNow);
        return { save: true };
      });
      if (res.status === 200 && res.room) {
        await syncOpenRoomIndex(store, null, code);
      }
      return { status: res.status, body: res.body };
    }

    case "typing": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) return { status: 200, body: { ok: true } };
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.status !== "playing") return { save: false };
        const p = room.players.find((x) => x.id === playerId);
        if (!p || !p.connected) return { save: false };
        p.typingUntil = tNow + 1800;
        p.lastSeenAt = tNow;
        bumpRoomUpdatedAt(room, tNow);
        return { save: true };
      });
      return { status: res.status, body: res.body };
    }

    case "guess": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return { status: 400, body: { ok: false, message: "Invalid room code." } };
      }
      const answer = clampStr(msg.answer, 80, "");
      const lang: Lang = msg.lang === "ja" ? "ja" : "en";
      if (!answer) {
        return { status: 200, body: { ok: true, matched: false } };
      }

      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.status !== "playing" || room.roundWinnerId) {
          return { save: false, result: { matched: false, roundEnded: true } };
        }
        const p = room.players.find((x) => x.id === playerId);
        if (!p || !p.connected) return { save: false };
        p.lastSeenAt = tNow;

        if (tNow - p.lastWrongAt < DUEL_WRONG_COOLDOWN_MS) {
          return {
            save: false,
            result: {
              matched: false,
              cooldownMs: DUEL_WRONG_COOLDOWN_MS - (tNow - p.lastWrongAt),
            },
          };
        }

        const round = room.rounds[room.roundIdx];
        if (!round) return { save: false };

        const matched = validateRoundGuess(round.kind, round.code, answer, room.inputMode, lang);
        if (!matched) {
          p.lastWrongAt = tNow;
          bumpRoomUpdatedAt(room, tNow);
          return {
            save: true,
            result: { matched: false, cooldownMs: DUEL_WRONG_COOLDOWN_MS },
          };
        }

        const reactionMs = Math.max(50, tNow - room.roundStartedAt);
        room.status = "round_end";
        room.roundEndAt = tNow;
        room.roundWinnerId = p.id;
        room.roundWinnerName = p.name;
        room.roundWinnerMs = reactionMs;

        p.score += 1;
        p.correctCount += 1;
        p.totalReactionMs += reactionMs;
        p.fastestMs = p.fastestMs === null ? reactionMs : Math.min(p.fastestMs, reactionMs);
        p.typingUntil = 0;

        room.roundHistory.push({
          round: room.roundIdx + 1,
          kind: round.kind,
          code: round.code,
          winnerId: p.id,
          winnerName: p.name,
          reactionMs,
        });
        bumpRoomUpdatedAt(room, tNow);
        return { save: true, result: { matched: true, reactionMs } };
      });
      return { status: res.status, body: res.body };
    }

    case "rematch": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        return { status: 400, body: { ok: false, message: "Invalid room code." } };
      }
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        if (room.status !== "finished") return { save: false };
        const caller = room.players.find((p) => p.id === playerId);
        if (!caller) return { save: false };
        caller.lastSeenAt = tNow;
        room.status = "lobby";
        room.roundIdx = 0;
        room.roundHistory = [];
        room.rounds = [];
        room.roundEndAt = 0;
        room.roundWinnerId = null;
        room.roundWinnerName = null;
        room.roundWinnerMs = null;
        room.players = room.players.filter((p) => p.connected);
        for (const p of room.players) {
          p.score = 0;
          p.correctCount = 0;
          p.fastestMs = null;
          p.totalReactionMs = 0;
          p.ready = false;
          p.typingUntil = 0;
        }
        bumpRoomUpdatedAt(room, tNow);
        return { save: true };
      });
      if (res.status === 200 && res.room) {
        await syncOpenRoomIndex(store, res.room);
      }
      return { status: res.status, body: res.body };
    }

    case "leave_room": {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) return { status: 200, body: { ok: true } };
      const res = await mutateRoomWithCas(store, code, (room, tNow) => {
        const idx = room.players.findIndex((p) => p.id === playerId);
        if (idx === -1) return { save: false };

        if (room.status === "lobby" || room.status === "finished") {
          room.players.splice(idx, 1);
        } else {
          room.players[idx].connected = false;
          room.players[idx].typingUntil = 0;
        }

        const remainingConnected = room.players.filter((p) => p.connected);
        if (remainingConnected.length === 0) {
          return { save: true, deleteRoom: true };
        }
        if (room.hostId === playerId) {
          room.hostId = remainingConnected[0].id;
        }
        bumpRoomUpdatedAt(room, tNow);
        return { save: true };
      });
      if (res.room === null) {
        await syncOpenRoomIndex(store, null, code);
      } else if (res.room) {
        await syncOpenRoomIndex(store, res.room);
      }
      return { status: res.status, body: res.body };
    }

    default:
      return { status: 400, body: { ok: false, message: "Unknown duel action." } };
  }
}
