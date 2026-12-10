import {
  type Unsubscribe,
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db, googleProvider } from "./firebase";
import { OperationType, handleFirestoreError } from "./firestoreErrors";
import {
  DUEL_COUNTDOWN_MS,
  DUEL_MAX_PLAYERS,
  DUEL_ROUND_LIMIT_MS,
  type DuelCategory,
  type DuelInputMode,
  type DuelPlayerInfo,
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
} from "./data/duelLogic";
import type { Lang, RegionId } from "./types";

export class DuelActionError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface CloudAuthSnapshot {
  authReady: boolean;
  user: User | null;
}

interface FirestorePlayerEntry {
  id: string;
  name: string;
  avatar: string;
  score: number;
  correctCount: number;
  fastestMs: number;
  totalReactionMs: number;
  ready: boolean;
}

interface FirestoreDuelRoomDoc {
  code: string;
  hostId: string;
  hostName: string;
  isPublic: boolean;
  status: DuelStatus;
  mode: DuelCategory;
  inputMode: DuelInputMode;
  region: "ALL" | RegionId;
  totalRounds: number;
  roundIdx: number;
  countdownEndsAt: number;
  roundStartedAt: number;
  roundDeadlineAt: number;
  roundWinnerId: string;
  roundWinnerName: string;
  roundWinnerMs: number;
  rounds: DuelRound[];
  roundHistory: RoundHistoryEntry[];
  memberUids: string[];
  playerCount: number;
  players: Record<string, FirestorePlayerEntry>;
  createdAt: Timestamp | unknown;
  updatedAt: Timestamp | unknown;
}

const STALE_LOBBY_MS = 20 * 60 * 1000;

function clampStr(val: string, maxLen: number, fallback: string): string {
  const clean = val.trim().replace(/\s+/g, " ");
  return clean ? clean.slice(0, maxLen) : fallback;
}

function isPermissionDenied(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  const msg = (err as { message?: unknown }).message;
  return (
    code === "permission-denied" ||
    (typeof msg === "string" && msg.toLowerCase().includes("missing or insufficient permissions"))
  );
}

function wrapFirestoreError(err: unknown, op: OperationType, path: string): never {
  if (err instanceof DuelActionError) {
    throw err;
  }
  handleFirestoreError(err, op, path);
}

export class DuelFirebaseClient {
  private serverClockOffsetMs = 0;

  getServerNow(): number {
    return Date.now() + this.serverClockOffsetMs;
  }

  private updateClockOffset(rawUpdatedAt: unknown, hasPendingWrites: boolean): void {
    if (hasPendingWrites) return;
    if (rawUpdatedAt instanceof Timestamp) {
      const serverMs = rawUpdatedAt.toMillis();
      this.serverClockOffsetMs = serverMs - Date.now();
    }
  }

  subscribeAuth(cb: (snap: CloudAuthSnapshot) => void): Unsubscribe {
    return onAuthStateChanged(auth, (user) => {
      cb({ authReady: true, user });
    });
  }

  async signIn(): Promise<User> {
    const res = await signInWithPopup(auth, googleProvider);
    return res.user;
  }

  async signOutUser(): Promise<void> {
    await signOut(auth);
  }

  private requireVerifiedUser(): User {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      throw new DuelActionError("AUTH_REQUIRED", "Sign in with Google to join live matchmaking.");
    }
    return user;
  }

  private mapRoomDoc(
    raw: FirestoreDuelRoomDoc,
    hasPendingWrites: boolean
  ): DuelRoomState {
    this.updateClockOffset(raw.updatedAt, hasPendingWrites);

    const players: DuelPlayerInfo[] = (raw.memberUids || [])
      .map((uid) => raw.players?.[uid])
      .filter((p): p is FirestorePlayerEntry => Boolean(p))
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        correctCount: p.correctCount,
        fastestMs: p.fastestMs >= 0 ? p.fastestMs : null,
        avgMs: p.correctCount > 0 ? Math.round(p.totalReactionMs / p.correctCount) : null,
        ready: Boolean(p.ready),
        connected: true,
        isTyping: false,
      }));

    const currentRound =
      (raw.status === "playing" || raw.status === "round_end") &&
      Array.isArray(raw.rounds) &&
      raw.rounds[raw.roundIdx]
        ? raw.rounds[raw.roundIdx]
        : null;

    return {
      code: raw.code,
      hostId: raw.hostId,
      isPublic: Boolean(raw.isPublic),
      status: raw.status,
      mode: parseDuelMode(raw.mode),
      inputMode: parseDuelInputMode(raw.inputMode),
      region: parseDuelRegion(raw.region),
      totalRounds: parseDuelRounds(raw.totalRounds),
      roundIdx: typeof raw.roundIdx === "number" ? raw.roundIdx : 0,
      serverNow: this.getServerNow(),
      countdownEndsAt: typeof raw.countdownEndsAt === "number" ? raw.countdownEndsAt : 0,
      roundStartedAt: typeof raw.roundStartedAt === "number" ? raw.roundStartedAt : 0,
      roundDeadlineAt: typeof raw.roundDeadlineAt === "number" ? raw.roundDeadlineAt : 0,
      roundWinnerId: raw.roundWinnerId ? raw.roundWinnerId : null,
      roundWinnerName: raw.roundWinnerName ? raw.roundWinnerName : null,
      roundWinnerMs: typeof raw.roundWinnerMs === "number" && raw.roundWinnerMs >= 0 ? raw.roundWinnerMs : null,
      currentRound,
      roundHistory: Array.isArray(raw.roundHistory) ? raw.roundHistory : [],
      players,
    };
  }

  subscribeOpenRooms(onRooms: (rooms: OpenRoomSummary[]) => void): Unsubscribe {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      onRooms([]);
      return () => {};
    }

    const q = query(
      collection(db, "duel_rooms"),
      where("isPublic", "==", true),
      where("status", "==", "lobby"),
      limit(12)
    );

    return onSnapshot(
      q,
      (snap) => {
        const cutoff = Date.now() - STALE_LOBBY_MS;
        const list: OpenRoomSummary[] = [];
        for (const d of snap.docs) {
          const data = d.data({ serverTimestamps: "estimate" }) as FirestoreDuelRoomDoc;
          const updMs = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
          if (updMs < cutoff) continue;
          if (data.playerCount <= 0 || data.playerCount >= DUEL_MAX_PLAYERS) continue;
          list.push({
            code: data.code,
            hostName: data.hostName,
            mode: parseDuelMode(data.mode),
            inputMode: parseDuelInputMode(data.inputMode),
            region: parseDuelRegion(data.region),
            totalRounds: parseDuelRounds(data.totalRounds),
            playerCount: data.playerCount,
          });
        }
        onRooms(list);
      },
      (err) => {
        if (!auth.currentUser) return;
        handleFirestoreError(err, OperationType.LIST, "duel_rooms");
      }
    );
  }

  subscribeRoom(
    roomCode: string,
    callbacks: {
      onRoom: (room: DuelRoomState, rawRounds: DuelRound[]) => void;
      onMissing: () => void;
      onRematch: (nextCode: string) => void;
    }
  ): Unsubscribe {
    const code = normalizeDuelRoomCode(roomCode);
    const roomPath = `duel_rooms/${code}`;
    const roomRef = doc(db, "duel_rooms", code);
    let rematchUnsub: Unsubscribe | null = null;
    let listeningRematchCode: string | null = null;
    let stopped = false;

    const detachRematch = () => {
      if (rematchUnsub) {
        rematchUnsub();
        rematchUnsub = null;
      }
      listeningRematchCode = null;
    };

    const roomUnsub = onSnapshot(
      roomRef,
      (snap) => {
        if (stopped) return;
        if (!snap.exists()) {
          detachRematch();
          callbacks.onMissing();
          return;
        }
        const raw = snap.data({ serverTimestamps: "estimate" }) as FirestoreDuelRoomDoc;
        const mapped = this.mapRoomDoc(raw, snap.metadata.hasPendingWrites);
        callbacks.onRoom(mapped, Array.isArray(raw.rounds) ? raw.rounds : []);

        if (mapped.status === "finished" && listeningRematchCode !== code) {
          listeningRematchCode = code;
          const rematchPath = `duel_rooms/${code}/rematches/next`;
          const rematchRef = doc(db, "duel_rooms", code, "rematches", "next");
          rematchUnsub = onSnapshot(
            rematchRef,
            (rSnap) => {
              if (stopped || !rSnap.exists()) return;
              const rData = rSnap.data() as { nextCode?: unknown };
              if (typeof rData.nextCode === "string" && rData.nextCode.length === 6) {
                callbacks.onRematch(rData.nextCode);
              }
            },
            (err) => {
              if (stopped || !auth.currentUser) return;
              if (isPermissionDenied(err)) return;
              handleFirestoreError(err, OperationType.GET, rematchPath);
            }
          );
        } else if (mapped.status !== "finished" && rematchUnsub) {
          detachRematch();
        }
      },
      (err) => {
        if (stopped || !auth.currentUser) return;
        handleFirestoreError(err, OperationType.GET, roomPath);
      }
    );

    return () => {
      stopped = true;
      detachRematch();
      roomUnsub();
    };
  }

  private buildNewRoomDoc(
    code: string,
    user: User,
    opts: {
      isPublic: boolean;
      mode: DuelCategory;
      inputMode: DuelInputMode;
      region: "ALL" | RegionId;
      totalRounds: number;
      name: string;
      avatar: string;
    }
  ): Record<string, unknown> {
    const cleanName = clampStr(opts.name, 28, "Explorer");
    const cleanAvatar = clampStr(opts.avatar, 64, "🌍");
    const mode = parseDuelMode(opts.mode);
    const inputMode = parseDuelInputMode(opts.inputMode);
    const region = mode === "us" || mode === "ac" ? "ALL" : parseDuelRegion(opts.region);
    const totalRounds = parseDuelRounds(opts.totalRounds);

    const playerEntry: FirestorePlayerEntry = {
      id: user.uid,
      name: cleanName,
      avatar: cleanAvatar,
      score: 0,
      correctCount: 0,
      fastestMs: -1,
      totalReactionMs: 0,
      ready: false,
    };

    return {
      code,
      hostId: user.uid,
      hostName: cleanName,
      isPublic: Boolean(opts.isPublic),
      status: "lobby",
      mode,
      inputMode,
      region,
      totalRounds,
      roundIdx: 0,
      countdownEndsAt: 0,
      roundStartedAt: 0,
      roundDeadlineAt: 0,
      roundWinnerId: "",
      roundWinnerName: "",
      roundWinnerMs: -1,
      rounds: [],
      roundHistory: [],
      memberUids: [user.uid],
      playerCount: 1,
      players: {
        [user.uid]: playerEntry,
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  }

  async createRoom(opts: {
    isPublic: boolean;
    mode: DuelCategory;
    inputMode: DuelInputMode;
    region: "ALL" | RegionId;
    totalRounds: number;
    name: string;
    avatar: string;
  }): Promise<string> {
    const user = this.requireVerifiedUser();

    for (let attempt = 0; attempt < 8; attempt++) {
      const code = generateDuelRoomCode();
      const path = `duel_rooms/${code}`;
      const ref = doc(db, "duel_rooms", code);
      try {
        const created = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (snap.exists()) return false;
          tx.set(ref, this.buildNewRoomDoc(code, user, opts));
          return true;
        });
        if (created) return code;
      } catch (err) {
        wrapFirestoreError(err, OperationType.CREATE, path);
      }
    }
    throw new DuelActionError("CREATE_FAILED", "Could not allocate a unique room code. Please try again.");
  }

  async joinRoom(
    rawCode: string,
    profile: { name: string; avatar: string }
  ): Promise<string> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(rawCode);
    if (code.length !== 6) {
      throw new DuelActionError("INVALID_CODE", "Enter a valid 6-character room code.");
    }

    const cleanName = clampStr(profile.name, 28, "Explorer");
    const cleanAvatar = clampStr(profile.avatar, 64, "🌍");
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new DuelActionError("ROOM_NOT_FOUND", "Room not found.");
        }
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (data.memberUids.includes(user.uid)) {
          if (data.status === "lobby") {
            const existingP = data.players?.[user.uid];
            if (existingP && (existingP.name !== cleanName || existingP.avatar !== cleanAvatar)) {
              tx.update(ref, {
                [`players.${user.uid}.name`]: cleanName,
                [`players.${user.uid}.avatar`]: cleanAvatar,
                updatedAt: serverTimestamp(),
              });
            }
          }
          return;
        }
        if (data.status !== "lobby") {
          throw new DuelActionError("MATCH_IN_PROGRESS", "Match already in progress.");
        }
        if (data.playerCount >= DUEL_MAX_PLAYERS) {
          throw new DuelActionError("ROOM_FULL", "Room is full.");
        }

        const nextMembers = [...data.memberUids, user.uid];
        const entry: FirestorePlayerEntry = {
          id: user.uid,
          name: cleanName,
          avatar: cleanAvatar,
          score: 0,
          correctCount: 0,
          fastestMs: -1,
          totalReactionMs: 0,
          ready: false,
        };
        tx.update(ref, {
          memberUids: nextMembers,
          playerCount: nextMembers.length,
          [`players.${user.uid}`]: entry,
          updatedAt: serverTimestamp(),
        });
      });
      return code;
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async quickMatch(opts: {
    mode: DuelCategory;
    inputMode: DuelInputMode;
    region: "ALL" | RegionId;
    totalRounds: number;
    name: string;
    avatar: string;
  }): Promise<string> {
    const user = this.requireVerifiedUser();
    const desiredMode = parseDuelMode(opts.mode);
    const desiredInput = parseDuelInputMode(opts.inputMode);

    let docs: FirestoreDuelRoomDoc[] = [];
    try {
      const q = query(
        collection(db, "duel_rooms"),
        where("isPublic", "==", true),
        where("status", "==", "lobby"),
        limit(12)
      );
      const snap = await getDocs(q);
      const cutoff = Date.now() - STALE_LOBBY_MS;
      docs = snap.docs
        .map((d) => d.data({ serverTimestamps: "estimate" }) as FirestoreDuelRoomDoc)
        .filter((d) => {
          const updMs = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now();
          return (
            updMs >= cutoff &&
            d.playerCount > 0 &&
            d.playerCount < DUEL_MAX_PLAYERS &&
            !d.memberUids.includes(user.uid)
          );
        });
    } catch (err) {
      wrapFirestoreError(err, OperationType.LIST, "duel_rooms");
    }

    const sorted = [...docs].sort((a, b) => {
      const scoreA = (a.mode === desiredMode ? 2 : 0) + (a.inputMode === desiredInput ? 1 : 0);
      const scoreB = (b.mode === desiredMode ? 2 : 0) + (b.inputMode === desiredInput ? 1 : 0);
      return scoreB - scoreA;
    });

    for (const candidate of sorted) {
      try {
        return await this.joinRoom(candidate.code, {
          name: opts.name,
          avatar: opts.avatar,
        });
      } catch (err) {
        if (
          err instanceof DuelActionError &&
          (err.code === "ROOM_NOT_FOUND" || err.code === "ROOM_FULL" || err.code === "MATCH_IN_PROGRESS")
        ) {
          continue;
        }
        throw err;
      }
    }

    return this.createRoom({ ...opts, isPublic: true });
  }

  async updateSettings(
    roomCode: string,
    patch: {
      mode?: DuelCategory;
      inputMode?: DuelInputMode;
      region?: "ALL" | RegionId;
      totalRounds?: number;
      isPublic?: boolean;
    }
  ): Promise<void> {
    this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);
    const update: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.mode !== undefined) {
      const m = parseDuelMode(patch.mode);
      update.mode = m;
      if (m === "us" || m === "ac") update.region = "ALL";
    }
    if (patch.inputMode !== undefined) update.inputMode = parseDuelInputMode(patch.inputMode);
    if (patch.region !== undefined) update.region = parseDuelRegion(patch.region);
    if (patch.totalRounds !== undefined) update.totalRounds = parseDuelRounds(patch.totalRounds);
    if (patch.isPublic !== undefined) update.isPublic = Boolean(patch.isPublic);

    try {
      await updateDoc(ref, update);
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async toggleReady(roomCode: string): Promise<void> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (data.status !== "lobby" || !data.memberUids.includes(user.uid)) return;
        const me = data.players?.[user.uid];
        if (!me) return;

        const nextReady = !me.ready;
        const allOthersReady =
          data.memberUids.length >= 2 &&
          data.memberUids
            .filter((uid) => uid !== user.uid)
            .every((uid) => Boolean(data.players?.[uid]?.ready));

        if (nextReady && allOthersReady) {
          const mode = parseDuelMode(data.mode);
          const inputMode = parseDuelInputMode(data.inputMode);
          const region = parseDuelRegion(data.region);
          const totalRounds = parseDuelRounds(data.totalRounds);
          const rounds = buildDuelRounds({ mode, inputMode, region, totalRounds });

          tx.update(ref, {
            [`players.${user.uid}.ready`]: true,
            status: "countdown",
            roundIdx: 0,
            rounds,
            roundHistory: [],
            roundWinnerId: "",
            roundWinnerName: "",
            roundWinnerMs: -1,
            countdownEndsAt: this.getServerNow() + DUEL_COUNTDOWN_MS,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(ref, {
            [`players.${user.uid}.ready`]: nextReady,
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async startGame(roomCode: string): Promise<void> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (data.hostId !== user.uid || data.status !== "lobby") return;
        if (data.playerCount < 2) {
          throw new DuelActionError("NEED_OPPONENT", "Need at least 2 players to start a duel.");
        }

        const mode = parseDuelMode(data.mode);
        const inputMode = parseDuelInputMode(data.inputMode);
        const region = parseDuelRegion(data.region);
        const totalRounds = parseDuelRounds(data.totalRounds);
        const rounds = buildDuelRounds({ mode, inputMode, region, totalRounds });

        tx.update(ref, {
          status: "countdown",
          roundIdx: 0,
          rounds,
          roundHistory: [],
          roundWinnerId: "",
          roundWinnerName: "",
          roundWinnerMs: -1,
          countdownEndsAt: this.getServerNow() + DUEL_COUNTDOWN_MS,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async advanceFromCountdown(roomCode: string): Promise<void> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (data.status !== "countdown" || !data.memberUids.includes(user.uid)) return;
        if (!Array.isArray(data.rounds) || data.rounds.length === 0) return;

        const now = this.getServerNow();
        tx.update(ref, {
          status: "playing",
          roundIdx: 0,
          roundStartedAt: now,
          roundDeadlineAt: now + DUEL_ROUND_LIMIT_MS,
          roundWinnerId: "",
          roundWinnerName: "",
          roundWinnerMs: -1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async submitGuess(
    roomCode: string,
    answer: string,
    lang: Lang
  ): Promise<{ ok: boolean; reactionMs?: number }> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const clean = clampStr(answer, 80, "");
    if (!clean) return { ok: false };

    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    let wonMs: number | null = null;

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (
          data.status !== "playing" ||
          data.roundWinnerId !== "" ||
          !data.memberUids.includes(user.uid)
        ) {
          return;
        }
        const round = data.rounds?.[data.roundIdx];
        const me = data.players?.[user.uid];
        if (!round || !me) return;

        const matched = validateRoundGuess(round.kind, round.code, clean, data.inputMode, lang);
        if (!matched) {
          return;
        }

        const now = this.getServerNow();
        const reactionMs = Math.max(50, Math.min(60000, Math.round(now - data.roundStartedAt)));
        const nextFastest = me.fastestMs < 0 ? reactionMs : Math.min(me.fastestMs, reactionMs);
        const historyEntry: RoundHistoryEntry = {
          round: data.roundIdx + 1,
          kind: round.kind,
          code: round.code,
          winnerId: user.uid,
          winnerName: me.name,
          reactionMs,
        };

        tx.update(ref, {
          status: "round_end",
          roundWinnerId: user.uid,
          roundWinnerName: me.name,
          roundWinnerMs: reactionMs,
          roundHistory: [...(data.roundHistory || []), historyEntry],
          [`players.${user.uid}.score`]: me.score + 1,
          [`players.${user.uid}.correctCount`]: me.correctCount + 1,
          [`players.${user.uid}.totalReactionMs`]: Math.min(
            900000,
            me.totalReactionMs + reactionMs
          ),
          [`players.${user.uid}.fastestMs`]: nextFastest,
          updatedAt: serverTimestamp(),
        });
        wonMs = reactionMs;
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }

    return wonMs !== null ? { ok: true, reactionMs: wonMs } : { ok: false };
  }

  async finishRoundTimeout(roomCode: string, expectedRoundIdx: number): Promise<void> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (
          data.status !== "playing" ||
          data.roundIdx !== expectedRoundIdx ||
          data.roundWinnerId !== "" ||
          !data.memberUids.includes(user.uid)
        ) {
          return;
        }
        const round = data.rounds?.[data.roundIdx];
        if (!round) return;

        const historyEntry: RoundHistoryEntry = {
          round: data.roundIdx + 1,
          kind: round.kind,
          code: round.code,
          winnerId: null,
          winnerName: null,
          reactionMs: null,
        };

        tx.update(ref, {
          status: "round_end",
          roundWinnerId: "",
          roundWinnerName: "",
          roundWinnerMs: -1,
          roundHistory: [...(data.roundHistory || []), historyEntry],
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async advanceFromRoundEnd(roomCode: string, expectedRoundIdx: number): Promise<void> {
    const user = this.requireVerifiedUser();
    const code = normalizeDuelRoomCode(roomCode);
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (
          data.status !== "round_end" ||
          data.roundIdx !== expectedRoundIdx ||
          !data.memberUids.includes(user.uid)
        ) {
          return;
        }

        if (data.roundIdx + 1 >= (data.rounds?.length || 0)) {
          tx.update(ref, {
            status: "finished",
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const now = this.getServerNow();
        tx.update(ref, {
          status: "playing",
          roundIdx: data.roundIdx + 1,
          roundStartedAt: now,
          roundDeadlineAt: now + DUEL_ROUND_LIMIT_MS,
          roundWinnerId: "",
          roundWinnerName: "",
          roundWinnerMs: -1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async leaveRoom(roomCode: string): Promise<void> {
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;

    const code = normalizeDuelRoomCode(roomCode);
    if (code.length !== 6) return;
    const path = `duel_rooms/${code}`;
    const ref = doc(db, "duel_rooms", code);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as FirestoreDuelRoomDoc;
        if (!data.memberUids.includes(user.uid)) return;

        if (data.memberUids.length <= 1) {
          tx.delete(ref);
          return;
        }

        // Terminal finished rooms are immutable when multiple players exist
        if (data.status === "finished") {
          return;
        }

        const nextMembers = data.memberUids.filter((uid) => uid !== user.uid);
        const nextPlayers: Record<string, FirestorePlayerEntry> = {};
        for (const uid of nextMembers) {
          if (data.players?.[uid]) nextPlayers[uid] = data.players[uid];
        }
        const nextHostId = data.hostId === user.uid ? nextMembers[0] : data.hostId;
        const nextHostName = nextPlayers[nextHostId]?.name || data.hostName;

        tx.update(ref, {
          memberUids: nextMembers,
          playerCount: nextMembers.length,
          players: nextPlayers,
          hostId: nextHostId,
          hostName: nextHostName,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async createOrJoinRematch(
    oldRoom: DuelRoomState,
    profile: { name: string; avatar: string }
  ): Promise<string> {
    const user = this.requireVerifiedUser();
    const oldCode = normalizeDuelRoomCode(oldRoom.code);
    const rematchPath = `duel_rooms/${oldCode}/rematches/next`;
    const rematchRef = doc(db, "duel_rooms", oldCode, "rematches", "next");

    try {
      const existingSnap = await getDoc(rematchRef);
      if (existingSnap.exists()) {
        const nextCode = (existingSnap.data() as { nextCode?: string }).nextCode;
        if (nextCode && nextCode.length === 6) {
          return await this.joinRoom(nextCode, profile);
        }
      }
    } catch (err) {
      if (err instanceof DuelActionError) throw err;
      handleFirestoreError(err, OperationType.GET, rematchPath);
    }

    for (let attempt = 0; attempt < 8; attempt++) {
      const nextCode = generateDuelRoomCode();
      const newRoomRef = doc(db, "duel_rooms", nextCode);
      try {
        const existingNew = await getDoc(newRoomRef);
        if (existingNew.exists()) continue;

        const batch = writeBatch(db);
        batch.set(
          newRoomRef,
          this.buildNewRoomDoc(nextCode, user, {
            isPublic: oldRoom.isPublic,
            mode: oldRoom.mode,
            inputMode: oldRoom.inputMode,
            region: oldRoom.region,
            totalRounds: oldRoom.totalRounds,
            name: profile.name,
            avatar: profile.avatar,
          })
        );
        batch.set(rematchRef, {
          nextCode,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        return nextCode;
      } catch (err) {
        // Check if opponent raced us to create rematch/next
        try {
          const checkSnap = await getDoc(rematchRef);
          if (checkSnap.exists()) {
            const existingNext = (checkSnap.data() as { nextCode?: string }).nextCode;
            if (existingNext && existingNext.length === 6) {
              return await this.joinRoom(existingNext, profile);
            }
          }
        } catch {
          // ignore follow-up check error and report original write failure
        }
        wrapFirestoreError(err, OperationType.WRITE, rematchPath);
      }
    }

    throw new DuelActionError("REMATCH_FAILED", "Could not start rematch room.");
  }
}
