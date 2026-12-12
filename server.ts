import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { WebSocketServer, type WebSocket } from "ws";
import { AC_STATES } from "./src/data/areaCodes.ts";
import { COUNTRY_BY_CODE, SUBS, getActiveCountries } from "./src/data/countries.ts";
import { COUNTRY_FACTS } from "./src/data/countryFacts.ts";
import {
  type DuelCategory,
  type DuelInputMode,
  type RoundKind,
  buildDuelRounds,
  parseDuelMode,
  validateRoundGuess,
} from "./src/data/duelLogic.ts";
import { US_STATES } from "./src/data/usStates.ts";
import { norm } from "./src/i18n.ts";
import { handleAccountHttpRequest } from "./src/server/accountHttpEngine.ts";
import { InMemoryDuelStore, handleDuelHttpRequest } from "./src/server/duelHttpEngine.ts";
import type { Country, Lang, RegionId } from "./src/types.ts";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

type DuelMode = DuelCategory;
type DuelStatus = "lobby" | "countdown" | "playing" | "round_end" | "finished";

interface DuelRound {
  kind: RoundKind;
  code: string;
  options: string[];
}

interface RoundHistoryEntry {
  round: number;
  kind: RoundKind;
  code: string;
  winnerId: string | null;
  winnerName: string | null;
  reactionMs: number | null;
}

interface PlayerState {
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
  typingTimer: ReturnType<typeof setTimeout> | null;
  ws: WebSocket;
}

interface DuelRoom {
  code: string;
  hostId: string;
  isPublic: boolean;
  status: DuelStatus;
  mode: DuelMode;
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
  players: Map<string, PlayerState>;
  timer: ReturnType<typeof setTimeout> | null;
  createdAt: number;
  updatedAt: number;
}

interface ClientSession {
  playerId: string;
  name: string;
  avatar: string;
  roomCode: string | null;
  isAlive: boolean;
}

const VALID_REGIONS = new Set<string>([
  "ALL",
  "Africa",
  "Asia",
  "Europe",
  "North America",
  "South America",
  "Caribbean",
  "Oceania",
]);
const VALID_ROUNDS = new Set<number>([5, 7, 10, 15]);
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROUND_LIMIT_MS = 18_000;
const COUNTDOWN_MS = 3_000;
const ROUND_PAUSE_MS = 2_400;
const WRONG_COOLDOWN_MS = 650;
const MAX_PLAYERS = 6;

const rooms = new Map<string, DuelRoom>();
const sessions = new Map<WebSocket, ClientSession>();

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  const cleaned = val.trim().replace(/\s+/g, " ");
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function normalizeRoomCode(val: unknown): string {
  if (typeof val !== "string") return "";
  return val.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function parseInputMode(val: unknown): DuelInputMode {
  return val === "mc" ? "mc" : "type";
}

function parseRegion(val: unknown): "ALL" | RegionId {
  return typeof val === "string" && VALID_REGIONS.has(val) ? (val as "ALL" | RegionId) : "ALL";
}

function parseRounds(val: unknown): number {
  const n = typeof val === "number" ? val : Number(val);
  return VALID_ROUNDS.has(n) ? n : 7;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[bytes[i] % ROOM_CHARS.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

const ALL_AC_PAIRS: { code: string; stateId: string }[] = AC_STATES.flatMap((st) =>
  st.codes.map((code) => ({ code, stateId: st.id }))
);

function buildSingleRound(
  kind: RoundKind,
  inputMode: DuelInputMode,
  regionPool: Country[],
  allCountries: Country[],
  usedTargets: Set<string>
): DuelRound {
  if (kind === "us") {
    const fresh = shuffle(US_STATES.filter((s) => !usedTargets.has(`us:${s.id}`)));
    const st = (fresh.length > 0 ? fresh : shuffle(US_STATES))[0];
    usedTargets.add(`us:${st.id}`);
    let options: string[] = [];
    if (inputMode === "mc") {
      const dist = shuffle(US_STATES.filter((x) => x.id !== st.id))
        .slice(0, 3)
        .map((x) => x.id);
      options = shuffle([st.id, ...dist]);
    }
    return { kind, code: st.id, options };
  }

  if (kind === "ac") {
    const fresh = shuffle(ALL_AC_PAIRS.filter((p) => !usedTargets.has(`ac:${p.code}`)));
    const item = (fresh.length > 0 ? fresh : shuffle(ALL_AC_PAIRS))[0];
    usedTargets.add(`ac:${item.code}`);
    let options: string[] = [];
    if (inputMode === "mc") {
      const dist = shuffle(AC_STATES.filter((x) => x.id !== item.stateId))
        .slice(0, 3)
        .map((x) => x.id);
      options = shuffle([item.stateId, ...dist]);
    }
    return { kind, code: item.code, options };
  }

  const needsFact =
    kind === "curr" || kind === "dial" || kind === "lang" || kind === "tld" || kind === "drive";
  const isEligible = (c: Country): boolean => {
    if (kind === "cap" && !c.capEn) return false;
    if (needsFact && !COUNTRY_FACTS[c.code]) return false;
    return true;
  };

  const scopedEligible = regionPool.filter(isEligible);
  const allEligible = allCountries.filter(isEligible);
  const basePool = scopedEligible.length >= 4 ? scopedEligible : allEligible;
  const fresh = shuffle(basePool.filter((c) => !usedTargets.has(`${kind}:${c.code}`)));
  const country = (fresh.length > 0 ? fresh : shuffle(basePool))[0];
  usedTargets.add(`${kind}:${country.code}`);

  let options: string[] = [];
  if (kind === "drive") {
    options = ["L", "R"];
  } else if (inputMode === "mc") {
    if (kind === "sub") {
      const distSubs = shuffle(SUBS.filter((s) => s.id !== country.subRegion))
        .slice(0, 3)
        .map((s) => s.id);
      options = shuffle([country.subRegion, ...distSubs]);
    } else {
      const f = COUNTRY_FACTS[country.code];
      const sameReg = shuffle(
        basePool.filter((c) => c.code !== country.code && c.region === country.region)
      );
      const fallback = shuffle(allEligible.filter((c) => c.code !== country.code));
      const distractors: string[] = [];
      const seenLabels = new Set<string>();
      const targetToks = f
        ? new Set(f.langsEn.split(/[,/]/).map((s) => norm(s)).filter(Boolean))
        : new Set<string>();

      for (const cand of [...sameReg, ...fallback]) {
        if (distractors.includes(cand.code)) continue;
        const cf = COUNTRY_FACTS[cand.code];
        if (kind === "curr" && f && cf) {
          if (cf.currencyCode === f.currencyCode || norm(cf.currencyEn) === norm(f.currencyEn)) {
            continue;
          }
          if (seenLabels.has(cf.currencyCode)) continue;
          seenLabels.add(cf.currencyCode);
        } else if (kind === "dial" && f && cf) {
          if (cf.dialCode === f.dialCode || seenLabels.has(cf.dialCode)) continue;
          seenLabels.add(cf.dialCode);
        } else if (kind === "lang" && f && cf) {
          const candToks = cf.langsEn.split(/[,/]/).map((s) => norm(s)).filter(Boolean);
          if (candToks.some((tk) => targetToks.has(tk))) continue;
          const lbl = norm(cf.langsEn);
          if (seenLabels.has(lbl)) continue;
          seenLabels.add(lbl);
        }
        distractors.push(cand.code);
        if (distractors.length >= 3) break;
      }
      options = shuffle([country.code, ...distractors]);
    }
  }

  return {
    kind,
    code: country.code,
    options,
  };
}

function buildRounds(room: DuelRoom): DuelRound[] {
  return buildDuelRounds({
    mode: room.mode,
    inputMode: room.inputMode,
    region: room.region,
    totalRounds: room.totalRounds,
  });
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function sanitizeRoomState(room: DuelRoom) {
  const now = Date.now();
  const currentRound =
    room.status === "playing" || room.status === "round_end"
      ? room.rounds[room.roundIdx] || null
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
    players: Array.from(room.players.values()).map((p) => ({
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

function broadcastRoomState(room: DuelRoom): void {
  room.updatedAt = Math.max(room.updatedAt + 1, Date.now());
  const payload = { type: "room:state", room: sanitizeRoomState(room) };
  for (const p of room.players.values()) {
    if (p.connected) sendJson(p.ws, payload);
  }
}

function getOpenRoomsSummary() {
  const list: Array<{
    code: string;
    hostName: string;
    mode: DuelMode;
    inputMode: DuelInputMode;
    region: "ALL" | RegionId;
    totalRounds: number;
    playerCount: number;
  }> = [];
  for (const room of rooms.values()) {
    if (!room.isPublic || room.status !== "lobby") continue;
    const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
    if (connectedPlayers.length === 0 || connectedPlayers.length >= MAX_PLAYERS) continue;
    const host = room.players.get(room.hostId) || connectedPlayers[0];
    list.push({
      code: room.code,
      hostName: host.name,
      mode: room.mode,
      inputMode: room.inputMode,
      region: room.region,
      totalRounds: room.totalRounds,
      playerCount: connectedPlayers.length,
    });
  }
  return list.slice(0, 12);
}

function broadcastOpenRoomsToLobby(): void {
  const payload = { type: "rooms:public", rooms: getOpenRoomsSummary() };
  for (const [ws, sess] of sessions.entries()) {
    if (!sess.roomCode) sendJson(ws, payload);
  }
}

function clearPlayerTyping(p: PlayerState): void {
  p.typingUntil = 0;
  if (p.typingTimer) {
    clearTimeout(p.typingTimer);
    p.typingTimer = null;
  }
}

function clearRoomTimer(room: DuelRoom): void {
  if (room.timer) {
    clearTimeout(room.timer);
    room.timer = null;
  }
  for (const p of room.players.values()) {
    clearPlayerTyping(p);
  }
}

function beginCountdown(room: DuelRoom): void {
  clearRoomTimer(room);
  room.status = "countdown";
  room.roundIdx = 0;
  room.roundHistory = [];
  room.rounds = buildRounds(room);
  room.roundWinnerId = null;
  room.roundWinnerName = null;
  room.roundWinnerMs = null;
  for (const p of room.players.values()) {
    p.score = 0;
    p.correctCount = 0;
    p.fastestMs = null;
    p.totalReactionMs = 0;
    p.lastWrongAt = 0;
    p.typingUntil = 0;
  }
  room.countdownEndsAt = Date.now() + COUNTDOWN_MS;
  broadcastRoomState(room);
  broadcastOpenRoomsToLobby();

  room.timer = setTimeout(() => {
    startRound(room);
  }, COUNTDOWN_MS);
}

function startRound(room: DuelRoom): void {
  clearRoomTimer(room);
  if (room.roundIdx >= room.rounds.length) {
    room.status = "finished";
    broadcastRoomState(room);
    return;
  }
  const now = Date.now();
  room.status = "playing";
  room.roundStartedAt = now;
  room.roundDeadlineAt = now + ROUND_LIMIT_MS;
  room.roundEndAt = 0;
  room.roundWinnerId = null;
  room.roundWinnerName = null;
  room.roundWinnerMs = null;
  for (const p of room.players.values()) {
    p.typingUntil = 0;
  }
  broadcastRoomState(room);

  room.timer = setTimeout(() => {
    finishRoundTimeout(room);
  }, ROUND_LIMIT_MS);
}

function finishRoundTimeout(room: DuelRoom): void {
  if (room.status !== "playing") return;
  const round = room.rounds[room.roundIdx];
  room.status = "round_end";
  room.roundEndAt = Date.now();
  room.roundWinnerId = null;
  room.roundWinnerName = null;
  room.roundWinnerMs = null;
  for (const p of room.players.values()) {
    clearPlayerTyping(p);
  }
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
  broadcastRoomState(room);

  room.timer = setTimeout(() => {
    advanceOrFinish(room);
  }, ROUND_PAUSE_MS);
}

function advanceOrFinish(room: DuelRoom): void {
  clearRoomTimer(room);
  if (room.roundIdx + 1 >= room.rounds.length) {
    room.status = "finished";
    broadcastRoomState(room);
    return;
  }
  room.roundIdx += 1;
  startRound(room);
}

function leaveCurrentRoom(ws: WebSocket, sess: ClientSession): void {
  const code = sess.roomCode;
  if (!code) return;
  sess.roomCode = null;
  const room = rooms.get(code);
  if (!room) return;

  const player = room.players.get(sess.playerId);
  if (!player) return;

  if (room.status === "lobby" || room.status === "finished") {
    clearPlayerTyping(player);
    room.players.delete(sess.playerId);
  } else {
    player.connected = false;
    clearPlayerTyping(player);
  }

  const remainingConnected = Array.from(room.players.values()).filter((p) => p.connected);
  if (remainingConnected.length === 0) {
    clearRoomTimer(room);
    rooms.delete(code);
    broadcastOpenRoomsToLobby();
    return;
  }

  if (room.hostId === sess.playerId) {
    room.hostId = remainingConnected[0].id;
  }

  broadcastRoomState(room);
  broadcastOpenRoomsToLobby();
}

function createRoomForSession(
  ws: WebSocket,
  sess: ClientSession,
  opts: {
    isPublic: boolean;
    mode: DuelMode;
    inputMode: DuelInputMode;
    region: "ALL" | RegionId;
    totalRounds: number;
  }
): DuelRoom {
  leaveCurrentRoom(ws, sess);
  const code = generateRoomCode();
  const room: DuelRoom = {
    code,
    hostId: sess.playerId,
    isPublic: opts.isPublic,
    status: "lobby",
    mode: opts.mode,
    inputMode: opts.inputMode,
    region: opts.region,
    totalRounds: opts.totalRounds,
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
    players: new Map(),
    timer: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  room.players.set(sess.playerId, {
    id: sess.playerId,
    name: sess.name,
    avatar: sess.avatar,
    score: 0,
    correctCount: 0,
    fastestMs: null,
    totalReactionMs: 0,
    ready: false,
    connected: true,
    lastWrongAt: 0,
    typingUntil: 0,
    typingTimer: null,
    ws,
  });
  rooms.set(code, room);
  sess.roomCode = code;
  sendJson(ws, { type: "session:joined", playerId: sess.playerId, code });
  broadcastRoomState(room);
  broadcastOpenRoomsToLobby();
  return room;
}

function joinRoomForSession(ws: WebSocket, sess: ClientSession, code: string): void {
  const room = rooms.get(code);
  if (!room) {
    sendJson(ws, { type: "duel:error", code: "ROOM_NOT_FOUND", message: "Room not found." });
    return;
  }
  const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
  if (connectedCount >= MAX_PLAYERS) {
    sendJson(ws, { type: "duel:error", code: "ROOM_FULL", message: "Room is full." });
    return;
  }
  if (room.status !== "lobby" && room.status !== "finished") {
    sendJson(ws, {
      type: "duel:error",
      code: "MATCH_IN_PROGRESS",
      message: "Match already in progress.",
    });
    return;
  }

  leaveCurrentRoom(ws, sess);

  if (room.status === "finished") {
    room.status = "lobby";
    room.roundIdx = 0;
    room.roundHistory = [];
    room.rounds = [];
    for (const p of room.players.values()) {
      p.score = 0;
      p.correctCount = 0;
      p.fastestMs = null;
      p.totalReactionMs = 0;
      p.ready = false;
      clearPlayerTyping(p);
    }
  }

  room.players.set(sess.playerId, {
    id: sess.playerId,
    name: sess.name,
    avatar: sess.avatar,
    score: 0,
    correctCount: 0,
    fastestMs: null,
    totalReactionMs: 0,
    ready: false,
    connected: true,
    lastWrongAt: 0,
    typingUntil: 0,
    typingTimer: null,
    ws,
  });
  sess.roomCode = room.code;
  sendJson(ws, { type: "session:joined", playerId: sess.playerId, code: room.code });
  broadcastRoomState(room);
  broadcastOpenRoomsToLobby();
}

function maybeAutoStartOnAllReady(room: DuelRoom): void {
  if (room.status !== "lobby") return;
  const connected = Array.from(room.players.values()).filter((p) => p.connected);
  if (connected.length < 2) return;
  if (connected.every((p) => p.ready)) {
    beginCountdown(room);
  }
}

function handleGuess(ws: WebSocket, sess: ClientSession, rawAnswer: unknown, rawLang: unknown): void {
  if (!sess.roomCode) return;
  const room = rooms.get(sess.roomCode);
  if (!room || room.status !== "playing" || room.roundWinnerId) return;

  const player = room.players.get(sess.playerId);
  if (!player || !player.connected) return;

  const now = Date.now();
  if (now - player.lastWrongAt < WRONG_COOLDOWN_MS) {
    sendJson(ws, {
      type: "duel:guess_feedback",
      ok: false,
      cooldownMs: WRONG_COOLDOWN_MS - (now - player.lastWrongAt),
    });
    return;
  }

  const answer = clampStr(rawAnswer, 80, "");
  if (!answer) return;

  const round = room.rounds[room.roundIdx];
  if (!round) return;

  const lang: Lang = rawLang === "ja" ? "ja" : "en";
  const matched = validateRoundGuess(round.kind, round.code, answer, room.inputMode, lang);

  if (!matched) {
    player.lastWrongAt = now;
    sendJson(ws, {
      type: "duel:guess_feedback",
      ok: false,
      cooldownMs: WRONG_COOLDOWN_MS,
    });
    return;
  }

  clearRoomTimer(room);
  const reactionMs = Math.max(50, now - room.roundStartedAt);
  room.status = "round_end";
  room.roundEndAt = now;
  room.roundWinnerId = player.id;
  room.roundWinnerName = player.name;
  room.roundWinnerMs = reactionMs;

  player.score += 1;
  player.correctCount += 1;
  player.totalReactionMs += reactionMs;
  player.fastestMs = player.fastestMs === null ? reactionMs : Math.min(player.fastestMs, reactionMs);
  player.typingUntil = 0;

  room.roundHistory.push({
    round: room.roundIdx + 1,
    kind: round.kind,
    code: round.code,
    winnerId: player.id,
    winnerName: player.name,
    reactionMs,
  });

  sendJson(ws, { type: "duel:guess_feedback", ok: true, reactionMs });
  broadcastRoomState(room);

  room.timer = setTimeout(() => {
    advanceOrFinish(room);
  }, ROUND_PAUSE_MS);
}

const httpDuelStore = new InMemoryDuelStore();
const httpAccountStore = new InMemoryDuelStore();

async function startServer(): Promise<void> {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, players: sessions.size });
  });

  app.all(["/api/duel", "/.netlify/functions/duel"], async (req, res) => {
    try {
      const fullUrl = new URL(req.originalUrl || "/api/duel", "http://localhost");
      const out = await handleDuelHttpRequest(req.method, fullUrl, req.body, httpDuelStore);
      res.setHeader("cache-control", "no-store");
      res.status(out.status).json(out.body);
    } catch (err) {
      console.error("Express /api/duel error:", err);
      res.status(500).json({ ok: false, message: "Duel service error." });
    }
  });

  app.all(["/api/account", "/.netlify/functions/account"], async (req, res) => {
    try {
      const fullUrl = new URL(req.originalUrl || "/api/account", "http://localhost");
      const out = await handleAccountHttpRequest(
        req.method,
        fullUrl,
        req.body,
        req.headers as Record<string, string | string[] | undefined>,
        httpAccountStore
      );
      res.setHeader("cache-control", "no-store");
      if (out.setCookie) {
        res.setHeader("set-cookie", out.setCookie);
      }
      res.status(out.status).json(out.body);
    } catch (err) {
      console.error("Express /api/account error:", err);
      res.status(500).json({ ok: false, message: "Account service error." });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    const rawUrl = req.url || "/";
    let pathname = "/";
    try {
      pathname = new URL(rawUrl, "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== "/ws/duel") return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws);
    });
  });

  wss.on("connection", (ws) => {
    const sess: ClientSession = {
      playerId: crypto.randomUUID(),
      name: "Explorer",
      avatar: "🌍",
      roomCode: null,
      isAlive: true,
    };
    sessions.set(ws, sess);

    sendJson(ws, {
      type: "session:welcome",
      playerId: sess.playerId,
      rooms: getOpenRoomsSummary(),
    });

    ws.on("pong", () => {
      sess.isAlive = true;
    });

    ws.on("message", (buf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(buf)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;

      if (msg.name !== undefined) {
        sess.name = clampStr(msg.name, 28, "Explorer");
      }
      if (msg.avatar !== undefined) {
        sess.avatar = clampStr(msg.avatar, 64, "🌍");
      }

      switch (msg.type) {
        case "hello": {
          if (sess.roomCode) {
            const room = rooms.get(sess.roomCode);
            const p = room?.players.get(sess.playerId);
            if (room && p) {
              p.name = sess.name;
              p.avatar = sess.avatar;
              broadcastRoomState(room);
            }
          }
          break;
        }
        case "list_rooms": {
          sendJson(ws, { type: "rooms:public", rooms: getOpenRoomsSummary() });
          break;
        }
        case "create_room": {
          const mode = parseDuelMode(msg.mode);
          createRoomForSession(ws, sess, {
            isPublic: Boolean(msg.isPublic),
            mode,
            inputMode: parseInputMode(msg.inputMode),
            region: mode === "us" || mode === "ac" ? "ALL" : parseRegion(msg.region),
            totalRounds: parseRounds(msg.totalRounds),
          });
          break;
        }
        case "join_room": {
          const code = normalizeRoomCode(msg.code);
          if (!code) {
            sendJson(ws, {
              type: "duel:error",
              code: "INVALID_CODE",
              message: "Enter a valid room code.",
            });
            return;
          }
          joinRoomForSession(ws, sess, code);
          break;
        }
        case "quick_match": {
          const desiredMode = parseDuelMode(msg.mode);
          const candidates = Array.from(rooms.values()).filter((r) => {
            if (!r.isPublic || r.status !== "lobby") return false;
            const cnt = Array.from(r.players.values()).filter((p) => p.connected).length;
            return cnt > 0 && cnt < MAX_PLAYERS && !r.players.has(sess.playerId);
          });
          const open = candidates.find((r) => r.mode === desiredMode) || candidates[0];
          if (open) {
            joinRoomForSession(ws, sess, open.code);
          } else {
            createRoomForSession(ws, sess, {
              isPublic: true,
              mode: desiredMode,
              inputMode: parseInputMode(msg.inputMode),
              region: desiredMode === "us" || desiredMode === "ac" ? "ALL" : parseRegion(msg.region),
              totalRounds: parseRounds(msg.totalRounds),
            });
          }
          break;
        }
        case "update_settings": {
          if (!sess.roomCode) return;
          const room = rooms.get(sess.roomCode);
          if (!room || room.hostId !== sess.playerId || room.status !== "lobby") return;
          if (msg.mode !== undefined) room.mode = parseDuelMode(msg.mode);
          if (msg.inputMode !== undefined) room.inputMode = parseInputMode(msg.inputMode);
          if (msg.region !== undefined) room.region = parseRegion(msg.region);
          if (room.mode === "us" || room.mode === "ac") room.region = "ALL";
          if (msg.totalRounds !== undefined) room.totalRounds = parseRounds(msg.totalRounds);
          if (msg.isPublic !== undefined) room.isPublic = Boolean(msg.isPublic);
          for (const p of room.players.values()) p.ready = false;
          broadcastRoomState(room);
          broadcastOpenRoomsToLobby();
          break;
        }
        case "toggle_ready": {
          if (!sess.roomCode) return;
          const room = rooms.get(sess.roomCode);
          if (!room || room.status !== "lobby") return;
          const p = room.players.get(sess.playerId);
          if (!p) return;
          p.ready = msg.ready !== undefined ? Boolean(msg.ready) : !p.ready;
          broadcastRoomState(room);
          maybeAutoStartOnAllReady(room);
          break;
        }
        case "start_game": {
          if (!sess.roomCode) return;
          const room = rooms.get(sess.roomCode);
          if (!room || room.hostId !== sess.playerId || room.status !== "lobby") return;
          const connected = Array.from(room.players.values()).filter((p) => p.connected);
          if (connected.length < 2) {
            sendJson(ws, {
              type: "duel:error",
              code: "NEED_OPPONENT",
              message: "Need at least 2 players to start a duel.",
            });
            return;
          }
          beginCountdown(room);
          break;
        }
        case "typing": {
          if (!sess.roomCode) return;
          const room = rooms.get(sess.roomCode);
          if (!room || room.status !== "playing") return;
          const p = room.players.get(sess.playerId);
          if (!p) return;
          const now = Date.now();
          const wasTyping = p.typingUntil > now;
          p.typingUntil = now + 1800;
          if (p.typingTimer) clearTimeout(p.typingTimer);
          p.typingTimer = setTimeout(() => {
            p.typingTimer = null;
            if (room.status === "playing" && p.connected && Date.now() >= p.typingUntil) {
              p.typingUntil = 0;
              broadcastRoomState(room);
            }
          }, 1850);
          if (!wasTyping) broadcastRoomState(room);
          break;
        }
        case "guess": {
          handleGuess(ws, sess, msg.answer, msg.lang);
          break;
        }
        case "rematch": {
          if (!sess.roomCode) return;
          const room = rooms.get(sess.roomCode);
          if (!room || room.status !== "finished") return;
          room.status = "lobby";
          room.roundIdx = 0;
          room.roundHistory = [];
          room.rounds = [];
          for (const [id, p] of room.players.entries()) {
            clearPlayerTyping(p);
            if (!p.connected) {
              room.players.delete(id);
              continue;
            }
            p.score = 0;
            p.correctCount = 0;
            p.fastestMs = null;
            p.totalReactionMs = 0;
            p.ready = false;
          }
          broadcastRoomState(room);
          broadcastOpenRoomsToLobby();
          break;
        }
        case "leave_room": {
          leaveCurrentRoom(ws, sess);
          sendJson(ws, { type: "rooms:public", rooms: getOpenRoomsSummary() });
          break;
        }
      }
    });

    ws.on("close", () => {
      leaveCurrentRoom(ws, sess);
      sessions.delete(ws);
    });
  });

  const keepalive = setInterval(() => {
    const now = Date.now();
    for (const [ws, sess] of sessions.entries()) {
      if (!sess.isAlive) {
        ws.terminate();
        continue;
      }
      sess.isAlive = false;
      ws.ping();
    }
    // Prune stale empty rooms older than 1 hour
    for (const [code, room] of rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!anyConnected || now - room.createdAt > 3_600_000) {
        clearRoomTimer(room);
        rooms.delete(code);
      }
    }
  }, 25_000);

  server.on("close", () => clearInterval(keepalive));

  if (!IS_PROD) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== "true" ? undefined : false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/ws/")) {
        next();
        return;
      }
      const idxPath = path.join(distDir, "index.html");
      if (fs.existsSync(idxPath)) {
        res.sendFile(idxPath);
      } else {
        res.status(404).send("Build not found. Run npm run build first.");
      }
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Georize server listening on http://0.0.0.0:${PORT} (${Object.keys(COUNTRY_BY_CODE).length} countries loaded)`);
  });
}

startServer().catch((err) => {
  console.error("Server failed to start:", err);
  process.exit(1);
});
