import type { Unsubscribe, User } from "firebase/auth";
import { getAccountState } from "../accountSync";
import { AC_CODE_TO_STATE, AC_STATE_BY_ID } from "../data/areaCodes";
import { COUNTRY_BY_CODE } from "../data/countries";
import { COUNTRY_FACTS } from "../data/countryFacts";
import {
  ALL_DUEL_MODES,
  DUEL_ROUND_PAUSE_MS,
  DUEL_WRONG_COOLDOWN_MS,
  type DuelCategory,
  type DuelInputMode,
  type DuelPlayerInfo,
  type DuelRoomState,
  type OpenRoomSummary,
  type RoundKind,
  getRoundAnswerDisplay,
  normalizeDuelRoomCode,
  parseDuelRegion,
  parseDuelRounds,
} from "../data/duelLogic";
import { DuelActionError, DuelFirebaseClient } from "../duelFirebase";
import { US_STATE_BY_ID } from "../data/usStates";
import {
  capitalDisplayName,
  countryDisplayName,
  regionDisplayName,
  subRegionDisplayName,
  t,
} from "../i18n";
import {
  decodeCharacterCode,
  encodeCharacterCode,
  renderCharacterPortrait,
} from "../avatarCharacter";
import { getEffectiveCharacter } from "../cosmetics";
import { MapView, WORLD } from "../mapEngine";
import type { MascotGuide } from "../mascot";
import { ALL_REGIONS, getActiveProfileMeta, getDuelStats, recordDuelMatch } from "../storage";
import type { Lang, MapStyle, RegionId } from "../types";
import { loadUsAtlas } from "../usMapEngine";
import { buildAreaCodeMapSlot } from "./areaCodesMode";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

type DuelMode = DuelCategory;

export interface DuelCallbacks {
  getLang: () => Lang;
  getMapStyle: () => MapStyle;
  setMapStyle: (style: MapStyle) => void;
  mascot: MascotGuide;
}

function modeI18nKey(mode: DuelMode): string {
  switch (mode) {
    case "flag":
      return "duelModeFlag";
    case "map":
      return "duelModeMap";
    case "cap":
      return "duelModeCap";
    case "curr":
      return "duelModeCurr";
    case "dial":
      return "duelModeDial";
    case "lang":
      return "duelModeLang";
    case "tld":
      return "duelModeTld";
    case "drive":
      return "duelModeDrive";
    case "sub":
      return "duelModeSub";
    case "us":
      return "duelModeUs";
    case "ac":
      return "duelModeAc";
    case "mixed":
      return "duelModeMixed";
  }
}

export class DuelController {
  private root: HTMLElement;
  private cb: DuelCallbacks;

  private cloud = new DuelFirebaseClient();
  private useCustomWs = Boolean((import.meta.env.VITE_DUEL_WS_URL as string | undefined)?.trim());
  private ws: WebSocket | null = null;
  private connState: "idle" | "connecting" | "connected" | "needs_auth" | "offline" = "connecting";
  private authReady = false;
  private authUser: User | null = null;
  private signingIn = false;
  private busyAction = false;
  private myPlayerId: string | null = null;
  private clockOffsetMs = 0;

  private authUnsub: Unsubscribe | null = null;
  private openRoomsUnsub: Unsubscribe | null = null;
  private roomUnsub: Unsubscribe | null = null;
  private phaseTimer: number | null = null;
  private pageHideHandler: (() => void) | null = null;

  private room: DuelRoomState | null = null;
  private activeRoomCode: string | null = null;
  private openRooms: OpenRoomSummary[] = [];
  private nickname = "";
  private draftMode: DuelMode = "flag";
  private draftInputMode: DuelInputMode = "type";
  private draftRegion: "ALL" | RegionId = "ALL";
  private draftRounds = 7;
  private draftIsPublic = false;
  private joinCodeDraft = "";

  private pendingJoinCode: string | null = null;
  private errorMessage: string | null = null;
  private feedbackMessage: string | null = null;
  private cooldownUntil = 0;
  private lastTypingSentAt = 0;
  private recordedMatchKey: string | null = null;

  private mapView: MapView | null = null;
  private rafHandle: number | null = null;
  private reconnectTimer: number | null = null;
  private driveKeyListener: ((e: KeyboardEvent) => void) | null = null;
  private destroyed = false;
  private isActiveScreen = false;

  // Live DOM refs preserved during an active round so typing input keeps focus
  private renderedPlayKey: string | null = null;
  private scoreboardHost: HTMLDivElement | null = null;
  private timerFillEl: HTMLDivElement | null = null;
  private timerSecEl: HTMLSpanElement | null = null;
  private countdownNumEl: HTMLDivElement | null = null;
  private feedbackEl: HTMLDivElement | null = null;
  private playInputEl: HTMLInputElement | null = null;

  constructor(root: HTMLElement, cb: DuelCallbacks) {
    this.root = root;
    this.cb = cb;
    this.syncNicknameDefault();
    this.pageHideHandler = () => {
      if (!this.useCustomWs && this.activeRoomCode && this.room?.status === "lobby") {
        void this.cloud.leaveRoom(this.activeRoomCode);
      }
    };
    window.addEventListener("pagehide", this.pageHideHandler);
  }

  private syncNicknameDefault(): void {
    const acc = getAccountState();
    const meta = getActiveProfileMeta();
    const authName = this.authUser?.displayName?.trim() || "";
    const fallback =
      acc.status === "signed_in" && acc.username
        ? acc.username
        : meta.name && meta.name !== "Explorer" && meta.name !== "探検家"
          ? meta.name
          : authName || meta.name;
    if (!this.nickname.trim() || this.nickname === "Explorer" || this.nickname === "探検家") {
      this.nickname = (fallback || "Explorer").slice(0, 28);
    }
  }

  private getAvatar(): string {
    return encodeCharacterCode(getEffectiveCharacter(getActiveProfileMeta()));
  }

  private renderPlayerAvatar(avatarStr: string, size: "xs" | "sm" = "sm"): HTMLElement {
    const decoded = decodeCharacterCode(avatarStr);
    if (decoded) {
      return renderCharacterPortrait(decoded, { size });
    }
    const av = document.createElement("span");
    av.className = size === "sm" ? "text-lg shrink-0" : "text-base shrink-0";
    av.textContent = avatarStr.startsWith("flag:") ? "🏳️" : avatarStr || "🌍";
    return av;
  }

  isRunning(): boolean {
    return Boolean(
      this.room &&
        (this.room.status === "countdown" ||
          this.room.status === "playing" ||
          this.room.status === "round_end")
    );
  }

  setPendingInviteCode(code: string | null): void {
    const clean = normalizeDuelRoomCode(code);
    this.pendingJoinCode = clean || null;
  }

  onEnter(): void {
    this.isActiveScreen = true;
    this.syncNicknameDefault();
    this.ensureConnected();
    if (!this.useCustomWs && this.connState === "connected" && !this.activeRoomCode) {
      this.attachCloudOpenRooms();
    }
    loadUsAtlas().then((ok) => {
      if (ok && this.isActiveScreen && !this.destroyed && this.room?.status === "playing") {
        const k = this.room.currentRound?.kind;
        if (k === "us" || k === "ac") {
          this.renderedPlayKey = null;
          this.render();
        }
      }
    });
    this.render();
  }

  onLeave(): void {
    this.isActiveScreen = false;
    this.stopRaf();
    this.clearDriveKeys();
    this.destroyMap();
    if (!this.activeRoomCode) {
      this.detachCloudOpenRooms();
    }
  }

  abortRun(): void {
    this.clearPhaseTimer();
    if (this.useCustomWs) {
      if (this.room) {
        this.send({ type: "leave_room" });
        this.room = null;
      }
    } else {
      const code = this.activeRoomCode;
      this.detachCloudRoom();
      if (code) {
        void this.cloud.leaveRoom(code).catch(() => {});
      }
    }
    this.renderedPlayKey = null;
    this.stopRaf();
    this.clearDriveKeys();
    this.destroyMap();
  }

  destroy(): void {
    this.destroyed = true;
    this.isActiveScreen = false;
    this.clearPhaseTimer();
    this.stopRaf();
    this.clearDriveKeys();
    this.destroyMap();
    if (this.pageHideHandler) {
      window.removeEventListener("pagehide", this.pageHideHandler);
      this.pageHideHandler = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    this.detachCloudOpenRooms();
    this.detachCloudRoom();
    if (this.authUnsub) {
      this.authUnsub();
      this.authUnsub = null;
    }
  }

  private destroyMap(): void {
    this.mapView?.destroy();
    this.mapView = null;
  }

  private stopRaf(): void {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      window.clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private clearDriveKeys(): void {
    if (this.driveKeyListener) {
      window.removeEventListener("keydown", this.driveKeyListener);
      this.driveKeyListener = null;
    }
  }

  private detachCloudOpenRooms(): void {
    if (this.openRoomsUnsub) {
      this.openRoomsUnsub();
      this.openRoomsUnsub = null;
    }
  }

  private attachCloudOpenRooms(): void {
    if (this.openRoomsUnsub || this.useCustomWs) return;
    if (!this.authReady || !this.authUser || !this.authUser.emailVerified) return;
    if (this.activeRoomCode || !this.isActiveScreen) return;
    this.openRoomsUnsub = this.cloud.subscribeOpenRooms((rooms) => {
      if (this.destroyed) return;
      this.openRooms = rooms;
      if (this.isActiveScreen && !this.room) {
        this.render();
      }
    });
  }

  private detachCloudRoom(): void {
    this.clearPhaseTimer();
    if (this.roomUnsub) {
      this.roomUnsub();
      this.roomUnsub = null;
    }
    this.activeRoomCode = null;
    this.room = null;
    this.renderedPlayKey = null;
    this.recordedMatchKey = null;
    this.feedbackMessage = null;
    this.cooldownUntil = 0;
  }

  private subscribeCloudRoom(code: string): void {
    const clean = normalizeDuelRoomCode(code);
    if (!clean) return;
    this.detachCloudOpenRooms();
    this.detachCloudRoom();
    this.activeRoomCode = clean;

    this.roomUnsub = this.cloud.subscribeRoom(clean, {
      onRoom: (next) => {
        if (this.destroyed || this.activeRoomCode !== clean) return;
        this.applyRoomSnapshot(next);
        this.scheduleCloudPhaseTransitions(next);
      },
      onMissing: () => {
        if (this.destroyed || this.activeRoomCode !== clean) return;
        this.detachCloudRoom();
        if (this.isActiveScreen) {
          this.attachCloudOpenRooms();
          this.render();
        }
      },
      onRematch: (nextCode) => {
        if (this.destroyed || this.activeRoomCode !== clean || this.room?.status !== "finished") {
          return;
        }
        window.setTimeout(() => {
          if (!this.destroyed && this.activeRoomCode === clean) {
            void this.joinCloudRoom(nextCode);
          }
        }, 0);
      },
    });
  }

  private scheduleCloudPhaseTransitions(room: DuelRoomState): void {
    this.clearPhaseTimer();
    if (this.useCustomWs) return;
    const isHost = room.hostId === this.myPlayerId;
    const graceMs = isHost ? 20 : 1200;

    if (room.status === "countdown") {
      const delay = Math.max(0, room.countdownEndsAt - this.getServerNow()) + graceMs;
      this.phaseTimer = window.setTimeout(() => {
        if (this.destroyed || this.activeRoomCode !== room.code || this.room?.status !== "countdown") {
          return;
        }
        void this.cloud.advanceFromCountdown(room.code).catch(() => {});
      }, delay);
      return;
    }

    if (room.status === "playing") {
      const idx = room.roundIdx;
      const delay = Math.max(0, room.roundDeadlineAt - this.getServerNow()) + graceMs;
      this.phaseTimer = window.setTimeout(() => {
        if (
          this.destroyed ||
          this.activeRoomCode !== room.code ||
          this.room?.status !== "playing" ||
          this.room.roundIdx !== idx
        ) {
          return;
        }
        void this.cloud.finishRoundTimeout(room.code, idx).catch(() => {});
      }, delay);
      return;
    }

    if (room.status === "round_end") {
      const idx = room.roundIdx;
      const delay = DUEL_ROUND_PAUSE_MS + graceMs;
      this.phaseTimer = window.setTimeout(() => {
        if (
          this.destroyed ||
          this.activeRoomCode !== room.code ||
          this.room?.status !== "round_end" ||
          this.room.roundIdx !== idx
        ) {
          return;
        }
        void this.cloud.advanceFromRoundEnd(room.code, idx).catch(() => {});
      }, delay);
    }
  }

  private formatActionError(err: unknown): string {
    if (err instanceof DuelActionError) {
      return err.message;
    }
    if (err instanceof Error) {
      if (err.message.includes("Quota exceeded")) {
        return "Cloud matchmaking daily quota reached. Please try again later.";
      }
      return err.message;
    }
    return "Action failed. Please try again.";
  }

  private async joinCloudRoom(code: string): Promise<void> {
    if (this.busyAction) return;
    this.busyAction = true;
    this.errorMessage = null;
    try {
      const joined = await this.cloud.joinRoom(code, {
        name: this.nickname.trim() || "Explorer",
        avatar: this.getAvatar(),
      });
      if (!this.destroyed) {
        this.subscribeCloudRoom(joined);
      }
    } catch (err) {
      if (!this.destroyed) {
        this.errorMessage = this.formatActionError(err);
      }
    } finally {
      this.busyAction = false;
      if (!this.destroyed && this.isActiveScreen) this.render();
    }
  }

  private async triggerGoogleSignIn(): Promise<void> {
    if (this.signingIn) return;
    this.signingIn = true;
    this.errorMessage = null;
    if (this.isActiveScreen) this.render();
    try {
      await this.cloud.signIn();
    } catch (err) {
      if (!this.destroyed) {
        this.errorMessage = err instanceof Error ? err.message : "Sign-in cancelled or failed.";
      }
    } finally {
      this.signingIn = false;
      if (!this.destroyed && this.isActiveScreen) this.render();
    }
  }

  private getWsUrl(): string {
    const custom = import.meta.env.VITE_DUEL_WS_URL as string | undefined;
    return custom && typeof custom === "string" ? custom.trim() : "";
  }

  private ensureConnected(): void {
    if (this.destroyed) return;

    if (!this.useCustomWs) {
      if (this.authUnsub) return;
      this.connState = "connecting";
      this.authUnsub = this.cloud.subscribeAuth((snap) => {
        if (this.destroyed) return;
        this.authReady = snap.authReady;
        this.authUser = snap.user;

        if (snap.user && snap.user.emailVerified) {
          this.myPlayerId = snap.user.uid;
          this.connState = "connected";
          this.errorMessage = null;
          this.syncNicknameDefault();
          if (this.isActiveScreen && !this.activeRoomCode) {
            this.attachCloudOpenRooms();
          }
          if (this.pendingJoinCode && !this.activeRoomCode) {
            const pending = this.pendingJoinCode;
            this.pendingJoinCode = null;
            void this.joinCloudRoom(pending);
            return;
          }
        } else {
          this.myPlayerId = null;
          this.connState = "needs_auth";
          this.openRooms = [];
          this.detachCloudOpenRooms();
          this.detachCloudRoom();
        }
        if (this.isActiveScreen) this.render();
      });
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.connState = "connecting";
    const url = this.getWsUrl();
    let sock: WebSocket;
    try {
      sock = new WebSocket(url);
    } catch {
      this.connState = "offline";
      if (this.isActiveScreen) this.render();
      return;
    }
    this.ws = sock;

    sock.addEventListener("open", () => {
      if (this.destroyed || this.ws !== sock) return;
      this.connState = "connected";
      this.errorMessage = null;
      this.send({
        type: "hello",
        name: this.nickname.trim() || "Explorer",
        avatar: this.getAvatar(),
      });
      if (this.pendingJoinCode) {
        const code = this.pendingJoinCode;
        this.pendingJoinCode = null;
        this.send({
          type: "join_room",
          code,
          name: this.nickname.trim() || "Explorer",
          avatar: this.getAvatar(),
        });
      }
      if (this.isActiveScreen) this.render();
    });

    sock.addEventListener("message", (ev) => {
      if (this.destroyed || this.ws !== sock) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleServerMessage(msg);
    });

    sock.addEventListener("close", () => {
      if (this.destroyed || this.ws !== sock) return;
      this.ws = null;
      this.connState = "offline";
      if (this.isActiveScreen) this.render();
      this.reconnectTimer = window.setTimeout(() => {
        if (this.isActiveScreen && !this.destroyed) {
          this.ensureConnected();
        }
      }, 3000);
    });

    sock.addEventListener("error", () => {
      if (this.destroyed || this.ws !== sock) return;
      this.connState = "offline";
      if (this.isActiveScreen) this.render();
    });
  }

  private send(payload: Record<string, unknown>): boolean {
    if (!this.useCustomWs) {
      void this.handleCloudAction(payload);
      return true;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  private async handleCloudAction(msg: Record<string, unknown>): Promise<void> {
    const type = typeof msg.type === "string" ? msg.type : "";
    const lang = this.cb.getLang();

    if (type === "typing") {
      // Avoid per-keystroke Firestore writes to preserve quota cleanly
      return;
    }

    if (type === "leave_room") {
      const code = this.activeRoomCode;
      this.detachCloudRoom();
      this.attachCloudOpenRooms();
      if (this.isActiveScreen) this.render();
      if (code) {
        void this.cloud.leaveRoom(code).catch(() => {});
      }
      return;
    }

    if (type === "guess") {
      if (!this.activeRoomCode || this.room?.status !== "playing") return;
      const answer = typeof msg.answer === "string" ? msg.answer : "";
      try {
        const res = await this.cloud.submitGuess(this.activeRoomCode, answer, lang);
        if (!res.ok && !this.destroyed && this.room?.status === "playing") {
          this.cooldownUntil = Date.now() + DUEL_WRONG_COOLDOWN_MS;
          this.feedbackMessage = t("duelWrongCooldown", lang);
          this.refreshFeedbackUI();
          if (this.playInputEl) {
            this.playInputEl.classList.add("duel-shake");
            window.setTimeout(() => this.playInputEl?.classList.remove("duel-shake"), 320);
          }
        }
      } catch (err) {
        if (!this.destroyed) {
          this.errorMessage = this.formatActionError(err);
          if (this.isActiveScreen) this.render();
        }
      }
      return;
    }

    if (this.busyAction) return;

    if (type === "create_room") {
      this.busyAction = true;
      this.errorMessage = null;
      if (this.isActiveScreen) this.render();
      try {
        const code = await this.cloud.createRoom({
          isPublic: Boolean(msg.isPublic),
          mode: this.draftMode,
          inputMode: this.draftInputMode,
          region: parseDuelRegion(msg.region),
          totalRounds: parseDuelRounds(msg.totalRounds),
          name: typeof msg.name === "string" ? msg.name : this.nickname,
          avatar: typeof msg.avatar === "string" ? msg.avatar : this.getAvatar(),
        });
        if (!this.destroyed) this.subscribeCloudRoom(code);
      } catch (err) {
        if (!this.destroyed) this.errorMessage = this.formatActionError(err);
      } finally {
        this.busyAction = false;
        if (!this.destroyed && this.isActiveScreen) this.render();
      }
      return;
    }

    if (type === "quick_match") {
      this.busyAction = true;
      this.errorMessage = null;
      if (this.isActiveScreen) this.render();
      try {
        const code = await this.cloud.quickMatch({
          mode: this.draftMode,
          inputMode: this.draftInputMode,
          region: parseDuelRegion(msg.region),
          totalRounds: parseDuelRounds(msg.totalRounds),
          name: typeof msg.name === "string" ? msg.name : this.nickname,
          avatar: typeof msg.avatar === "string" ? msg.avatar : this.getAvatar(),
        });
        if (!this.destroyed) this.subscribeCloudRoom(code);
      } catch (err) {
        if (!this.destroyed) this.errorMessage = this.formatActionError(err);
      } finally {
        this.busyAction = false;
        if (!this.destroyed && this.isActiveScreen) this.render();
      }
      return;
    }

    if (type === "join_room") {
      const code = normalizeDuelRoomCode(msg.code);
      if (!code || code.length !== 6) {
        this.errorMessage = "Enter a valid 6-character room code.";
        if (this.isActiveScreen) this.render();
        return;
      }
      await this.joinCloudRoom(code);
      return;
    }

    if (type === "update_settings" && this.activeRoomCode) {
      try {
        await this.cloud.updateSettings(this.activeRoomCode, {
          mode: msg.mode as DuelMode | undefined,
          inputMode: msg.inputMode as DuelInputMode | undefined,
          region: msg.region as ("ALL" | RegionId) | undefined,
          totalRounds: typeof msg.totalRounds === "number" ? msg.totalRounds : undefined,
        });
      } catch (err) {
        if (!this.destroyed) {
          this.errorMessage = this.formatActionError(err);
          if (this.isActiveScreen) this.render();
        }
      }
      return;
    }

    if (type === "toggle_ready" && this.activeRoomCode) {
      this.busyAction = true;
      try {
        await this.cloud.toggleReady(this.activeRoomCode);
      } catch (err) {
        if (!this.destroyed) this.errorMessage = this.formatActionError(err);
      } finally {
        this.busyAction = false;
        if (!this.destroyed && this.isActiveScreen) this.render();
      }
      return;
    }

    if (type === "start_game" && this.activeRoomCode) {
      this.busyAction = true;
      this.errorMessage = null;
      try {
        await this.cloud.startGame(this.activeRoomCode);
      } catch (err) {
        if (!this.destroyed) this.errorMessage = this.formatActionError(err);
      } finally {
        this.busyAction = false;
        if (!this.destroyed && this.isActiveScreen) this.render();
      }
      return;
    }

    if (type === "rematch" && this.room) {
      this.busyAction = true;
      this.errorMessage = null;
      const oldRoom = this.room;
      try {
        const nextCode = await this.cloud.createOrJoinRematch(oldRoom, {
          name: this.nickname.trim() || "Explorer",
          avatar: this.getAvatar(),
        });
        if (!this.destroyed) {
          this.subscribeCloudRoom(nextCode);
        }
      } catch (err) {
        if (!this.destroyed) this.errorMessage = this.formatActionError(err);
      } finally {
        this.busyAction = false;
        if (!this.destroyed && this.isActiveScreen) this.render();
      }
    }
  }

  private applyRoomSnapshot(next: DuelRoomState): void {
    const lang = this.cb.getLang();
    this.clockOffsetMs = next.serverNow - Date.now();
    const prevStatus = this.room?.status;
    const prevRoundIdx = this.room?.roundIdx;
    this.room = next;

    if (prevStatus !== next.status || prevRoundIdx !== next.roundIdx) {
      this.feedbackMessage = null;
      this.cooldownUntil = 0;
    }

    if (next.status === "finished") {
      const matchKey = `${next.code}:${next.totalRounds}:${next.roundHistory.length}`;
      if (this.recordedMatchKey !== matchKey) {
        this.recordedMatchKey = matchKey;
        this.saveMatchToLocalStats(next);
        this.cb.mascot.say("quizDone");
      }
    } else if (next.status === "lobby") {
      this.recordedMatchKey = null;
    }

    if (!this.isActiveScreen) return;

    const nextPlayKey = `${next.code}:${next.status}:${next.roundIdx}`;
    if (
      next.status === "playing" &&
      this.renderedPlayKey === nextPlayKey &&
      this.scoreboardHost
    ) {
      this.renderScoreboard(this.scoreboardHost, next, lang);
      return;
    }

    this.render();
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const type = typeof msg.type === "string" ? msg.type : "";
    const lang = this.cb.getLang();

    if (type === "session:welcome") {
      this.myPlayerId = typeof msg.playerId === "string" ? msg.playerId : null;
      this.room = null;
      this.renderedPlayKey = null;
      this.recordedMatchKey = null;
      this.feedbackMessage = null;
      this.cooldownUntil = 0;
      this.scoreboardHost = null;
      this.timerFillEl = null;
      this.timerSecEl = null;
      this.countdownNumEl = null;
      this.feedbackEl = null;
      this.playInputEl = null;
      this.stopRaf();
      this.clearDriveKeys();
      this.destroyMap();
      if (Array.isArray(msg.rooms)) {
        this.openRooms = msg.rooms as OpenRoomSummary[];
      }
      if (this.isActiveScreen) this.render();
      return;
    }

    if (type === "session:joined") {
      if (typeof msg.playerId === "string") this.myPlayerId = msg.playerId;
      this.errorMessage = null;
      this.feedbackMessage = null;
      return;
    }

    if (type === "rooms:public") {
      if (Array.isArray(msg.rooms)) {
        this.openRooms = msg.rooms as OpenRoomSummary[];
      }
      if (this.isActiveScreen && !this.room) this.render();
      return;
    }

    if (type === "duel:error") {
      this.errorMessage = typeof msg.message === "string" ? msg.message : "Action failed.";
      if (this.isActiveScreen) this.render();
      return;
    }

    if (type === "duel:guess_feedback") {
      const ok = Boolean(msg.ok);
      if (!ok) {
        const cd = typeof msg.cooldownMs === "number" ? msg.cooldownMs : 650;
        this.cooldownUntil = Date.now() + cd;
        this.feedbackMessage = t("duelWrongCooldown", lang);
        this.refreshFeedbackUI();
        if (this.playInputEl) {
          this.playInputEl.classList.add("duel-shake");
          window.setTimeout(() => this.playInputEl?.classList.remove("duel-shake"), 320);
        }
      }
      return;
    }

    if (type === "room:state" && msg.room && typeof msg.room === "object") {
      this.applyRoomSnapshot(msg.room as DuelRoomState);
    }
  }

  private saveMatchToLocalStats(room: DuelRoomState): void {
    const me = room.players.find((p) => p.id === this.myPlayerId);
    if (!me) return;
    const topScore = Math.max(...room.players.map((p) => p.score));
    const winnersCount = room.players.filter((p) => p.score === topScore).length;
    const won = topScore > 0 && me.score === topScore && winnersCount === 1;
    recordDuelMatch({
      won,
      roundsWon: me.correctCount,
      fastestMs: me.fastestMs,
    });
  }

  private getServerNow(): number {
    if (!this.useCustomWs) {
      return this.cloud.getServerNow();
    }
    return Date.now() + this.clockOffsetMs;
  }

  render(): void {
    if (this.destroyed) return;
    const lang = this.cb.getLang();
    this.stopRaf();
    this.clearDriveKeys();

    if (!this.room) {
      this.renderedPlayKey = null;
      this.destroyMap();
      this.renderArenaHub(lang);
      return;
    }

    const r = this.room;
    if (r.status === "lobby") {
      this.renderedPlayKey = null;
      this.destroyMap();
      this.renderRoomLobby(r, lang);
      return;
    }
    if (r.status === "countdown") {
      this.renderedPlayKey = null;
      this.destroyMap();
      this.renderCountdown(r, lang);
      return;
    }
    if (r.status === "playing" || r.status === "round_end") {
      this.renderPlayStage(r, lang);
      return;
    }
    this.renderedPlayKey = null;
    this.destroyMap();
    this.renderFinished(r, lang);
  }

  private renderArenaHub(lang: Lang): void {
    this.root.replaceChildren();

    const h = document.createElement("h1");
    h.textContent = t("duelTitle", lang);
    this.root.appendChild(h);

    const lead = document.createElement("p");
    lead.className = "text-sm text-[var(--muted)] mb-4";
    lead.textContent = t("duelLead", lang);
    this.root.appendChild(lead);

    const connBar = document.createElement("div");
    connBar.className = "glass-panel mb-4 flex flex-wrap items-center justify-between gap-2 py-2.5 px-4";
    const connLeft = document.createElement("div");
    connLeft.className = "flex items-center gap-2 text-xs font-semibold";
    const dot = document.createElement("span");
    dot.className =
      this.connState === "connected"
        ? "w-2.5 h-2.5 rounded-full bg-[#2f8545] inline-block"
        : this.connState === "connecting" || this.connState === "needs_auth"
          ? "w-2.5 h-2.5 rounded-full bg-[#b57b14] inline-block animate-pulse"
          : "w-2.5 h-2.5 rounded-full bg-[#a63426] inline-block";
    const connTxt = document.createElement("span");
    connTxt.textContent =
      this.connState === "connected"
        ? t("duelConnected", lang)
        : this.connState === "needs_auth"
          ? t("duelSignInStatus", lang)
          : this.connState === "connecting"
            ? t("duelConnecting", lang)
            : t("duelOffline", lang);
    connLeft.append(dot, connTxt);
    connBar.appendChild(connLeft);

    if (!this.useCustomWs && this.connState === "needs_auth") {
      const signInBtn = document.createElement("button");
      signInBtn.type = "button";
      signInBtn.className = "btn-primary btn-sm";
      signInBtn.disabled = this.signingIn;
      signInBtn.textContent = this.signingIn ? t("duelSigningIn", lang) : t("duelSignInBtn", lang);
      signInBtn.addEventListener("click", () => {
        void this.triggerGoogleSignIn();
      });
      connBar.appendChild(signInBtn);
    } else if (!this.useCustomWs && this.connState === "connected" && this.authUser) {
      const rightAuth = document.createElement("div");
      rightAuth.className = "flex items-center gap-2";
      const acctLbl = document.createElement("span");
      acctLbl.className = "text-xs text-[var(--muted)] font-medium";
      acctLbl.textContent = this.authUser.displayName || this.authUser.email || "";
      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.className = "btn-secondary btn-sm";
      outBtn.textContent = t("duelSignOutBtn", lang);
      outBtn.addEventListener("click", () => {
        void this.cloud.signOutUser();
      });
      rightAuth.append(acctLbl, outBtn);
      connBar.appendChild(rightAuth);
    } else if (this.connState === "offline") {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn-secondary btn-sm";
      retryBtn.textContent = t("duelRetryConn", lang);
      retryBtn.addEventListener("click", () => this.ensureConnected());
      connBar.appendChild(retryBtn);
    }
    this.root.appendChild(connBar);

    if (this.pendingJoinCode && this.connState === "needs_auth") {
      const invBox = document.createElement("div");
      invBox.className =
        "mb-4 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#5e3b07] bg-[rgba(181,123,20,0.14)] border border-[rgba(181,123,20,0.35)]";
      invBox.textContent = t("duelPendingInviteNote", lang, { code: this.pendingJoinCode });
      this.root.appendChild(invBox);
    }

    if (this.errorMessage) {
      const errBox = document.createElement("div");
      errBox.className =
        "mb-4 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#8f2419] bg-[rgba(166,52,38,0.1)] border border-[rgba(143,36,25,0.3)]";
      errBox.textContent = this.errorMessage;
      this.root.appendChild(errBox);
    }

    const namePanel = document.createElement("div");
    namePanel.className = "glass-panel mb-4 flex flex-wrap items-center gap-3";
    const nameLbl = document.createElement("label");
    nameLbl.className = "text-xs font-bold uppercase tracking-wider text-[var(--muted)]";
    nameLbl.textContent = t("duelYourName", lang);
    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.maxLength = 28;
    nameInp.className = "text-input atlas-search-input max-w-xs";
    nameInp.placeholder = t("duelNamePh", lang);
    nameInp.value = this.nickname;
    nameInp.addEventListener("input", () => {
      this.nickname = nameInp.value.slice(0, 28);
    });
    namePanel.append(nameLbl, nameInp);
    this.root.appendChild(namePanel);

    const isConnected = this.connState === "connected" && !this.busyAction;
    const grid = document.createElement("div");
    grid.className = "grid-2 mb-4";

    // Card 1: Create Room / Quick Match across all categories
    const createCard = document.createElement("div");
    createCard.className = "glass-panel flex flex-col justify-between gap-3";
    const cBody = document.createElement("div");
    const cTitle = document.createElement("h2");
    cTitle.textContent = t("duelCreateCard", lang);
    cBody.appendChild(cTitle);

    const mLbl = document.createElement("div");
    mLbl.className = "text-xs font-semibold text-[var(--muted)] mb-1.5";
    mLbl.textContent = t("duelModeLabel", lang);
    cBody.appendChild(mLbl);
    const mRow = document.createElement("div");
    mRow.className = "chip-row mb-3";
    for (const mode of ALL_DUEL_MODES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = this.draftMode === mode ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = t(modeI18nKey(mode), lang);
      b.addEventListener("click", () => {
        this.draftMode = mode;
        this.render();
      });
      mRow.appendChild(b);
    }
    cBody.appendChild(mRow);

    const iLbl = document.createElement("div");
    iLbl.className = "text-xs font-semibold text-[var(--muted)] mb-1";
    iLbl.textContent = t("duelInputLabel", lang);
    cBody.appendChild(iLbl);
    const iRow = document.createElement("div");
    iRow.className = "chip-row mb-3";
    (
      [
        ["type", t("duelInputType", lang)],
        ["mc", t("duelInputMc", lang)],
      ] as [DuelInputMode, string][]
    ).forEach(([val, lblTxt]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = this.draftInputMode === val ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = lblTxt;
      b.addEventListener("click", () => {
        this.draftInputMode = val;
        this.render();
      });
      iRow.appendChild(b);
    });
    cBody.appendChild(iRow);

    const optsRow = document.createElement("div");
    optsRow.className = "flex flex-wrap gap-2 mb-3";
    const isUsOnly = this.draftMode === "us" || this.draftMode === "ac";
    const regSel = document.createElement("select");
    regSel.className = "select-input";
    regSel.disabled = isUsOnly;
    if (isUsOnly) {
      const usOpt = document.createElement("option");
      usOpt.value = "ALL";
      usOpt.textContent = t("duelScopeUsAuto", lang);
      regSel.appendChild(usOpt);
      regSel.value = "ALL";
    } else {
      const allOpt = document.createElement("option");
      allOpt.value = "ALL";
      allOpt.textContent = t("duelScopeAll", lang);
      regSel.appendChild(allOpt);
      for (const reg of ALL_REGIONS) {
        const opt = document.createElement("option");
        opt.value = reg;
        opt.textContent = regionDisplayName(reg, lang);
        regSel.appendChild(opt);
      }
      regSel.value = this.draftRegion;
    }
    regSel.addEventListener("change", () => {
      this.draftRegion = regSel.value as "ALL" | RegionId;
    });

    const rndSel = document.createElement("select");
    rndSel.className = "select-input";
    for (const n of [5, 7, 10, 15]) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = `${n} ${t("duelRoundsLabel", lang)}`;
      rndSel.appendChild(opt);
    }
    rndSel.value = String(this.draftRounds);
    rndSel.addEventListener("change", () => {
      this.draftRounds = Number(rndSel.value) || 7;
    });

    const visSel = document.createElement("select");
    visSel.className = "select-input";
    const pOpt = document.createElement("option");
    pOpt.value = "private";
    pOpt.textContent = t("duelPrivate", lang);
    const oOpt = document.createElement("option");
    oOpt.value = "public";
    oOpt.textContent = t("duelPublic", lang);
    visSel.append(pOpt, oOpt);
    visSel.value = this.draftIsPublic ? "public" : "private";
    visSel.addEventListener("change", () => {
      this.draftIsPublic = visSel.value === "public";
    });
    optsRow.append(regSel, rndSel, visSel);
    cBody.appendChild(optsRow);
    createCard.appendChild(cBody);

    const cActs = document.createElement("div");
    cActs.className = "flex flex-wrap gap-2";
    const createBtn = document.createElement("button");
    createBtn.type = "button";
    createBtn.className = "btn-primary";
    createBtn.disabled = !isConnected;
    createBtn.textContent = t("duelCreateBtn", lang);
    createBtn.addEventListener("click", () => {
      this.errorMessage = null;
      this.send({
        type: "create_room",
        isPublic: this.draftIsPublic,
        mode: this.draftMode,
        inputMode: this.draftInputMode,
        region: this.draftMode === "us" || this.draftMode === "ac" ? "ALL" : this.draftRegion,
        totalRounds: this.draftRounds,
        name: this.nickname.trim() || "Explorer",
        avatar: this.getAvatar(),
      });
    });

    const quickBtn = document.createElement("button");
    quickBtn.type = "button";
    quickBtn.className = "btn-secondary";
    quickBtn.disabled = !isConnected;
    quickBtn.textContent = t("duelQuickMatchBtn", lang);
    quickBtn.addEventListener("click", () => {
      this.errorMessage = null;
      this.send({
        type: "quick_match",
        mode: this.draftMode,
        inputMode: this.draftInputMode,
        region: this.draftMode === "us" || this.draftMode === "ac" ? "ALL" : this.draftRegion,
        totalRounds: this.draftRounds,
        name: this.nickname.trim() || "Explorer",
        avatar: this.getAvatar(),
      });
    });
    cActs.append(createBtn, quickBtn);
    createCard.appendChild(cActs);
    grid.appendChild(createCard);

    // Card 2: Join Friend Room + Open Lobbies
    const joinCard = document.createElement("div");
    joinCard.className = "glass-panel flex flex-col justify-between gap-4";
    const jTop = document.createElement("div");
    const jTitle = document.createElement("h2");
    jTitle.textContent = t("duelJoinCard", lang);
    jTop.appendChild(jTitle);

    const codeRow = document.createElement("div");
    codeRow.className = "flex gap-2 mb-4";
    const codeInp = document.createElement("input");
    codeInp.type = "text";
    codeInp.maxLength = 8;
    codeInp.className = "text-input atlas-search-input uppercase tracking-widest font-mono";
    codeInp.placeholder = t("duelCodePh", lang);
    codeInp.value = this.joinCodeDraft;
    codeInp.addEventListener("input", () => {
      this.joinCodeDraft = codeInp.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      codeInp.value = this.joinCodeDraft;
    });
    const doJoin = () => {
      const code = this.joinCodeDraft.trim();
      if (!code || !isConnected) return;
      this.errorMessage = null;
      this.send({
        type: "join_room",
        code,
        name: this.nickname.trim() || "Explorer",
        avatar: this.getAvatar(),
      });
    };
    codeInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        doJoin();
      }
    });
    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "btn-primary shrink-0";
    joinBtn.disabled = !isConnected;
    joinBtn.textContent = t("duelJoinBtn", lang);
    joinBtn.addEventListener("click", doJoin);
    codeRow.append(codeInp, joinBtn);
    jTop.appendChild(codeRow);

    const openH = document.createElement("div");
    openH.className = "text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-2";
    openH.textContent = t("duelOpenRoomsTitle", lang);
    jTop.appendChild(openH);

    if (this.openRooms.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "text-xs text-[var(--muted)] m-0";
      emptyMsg.textContent = t("duelNoOpenRooms", lang);
      jTop.appendChild(emptyMsg);
    } else {
      const list = document.createElement("div");
      list.className = "space-y-2";
      for (const rm of this.openRooms) {
        const row = document.createElement("div");
        row.className =
          "flex items-center justify-between gap-2 rounded-xl px-3 py-2 bg-white/60 border border-white/85";
        const info = document.createElement("div");
        info.className = "min-w-0";
        const topLine = document.createElement("div");
        topLine.className = "text-sm font-bold truncate";
        topLine.textContent = `${rm.hostName} · ${rm.code}`;
        const subLine = document.createElement("div");
        subLine.className = "text-xs text-[var(--muted)]";
        const modeTxt = t(modeI18nKey(rm.mode), lang);
        const inpTxt = rm.inputMode === "mc" ? t("duelInputMc", lang) : t("duelInputType", lang);
        subLine.textContent = `${modeTxt} · ${inpTxt} · ${rm.totalRounds} · ${rm.playerCount}/6`;
        info.append(topLine, subLine);

        const jb = document.createElement("button");
        jb.type = "button";
        jb.className = "btn-secondary btn-sm shrink-0";
        jb.disabled = !isConnected;
        jb.textContent = t("duelJoinOpenBtn", lang);
        jb.addEventListener("click", () => {
          this.send({
            type: "join_room",
            code: rm.code,
            name: this.nickname.trim() || "Explorer",
            avatar: this.getAvatar(),
          });
        });
        row.append(info, jb);
        list.appendChild(row);
      }
      jTop.appendChild(list);
    }

    joinCard.appendChild(jTop);
    grid.appendChild(joinCard);
    this.root.appendChild(grid);

    const ds = getDuelStats();
    const tiles = document.createElement("div");
    tiles.className = "stat-tiles";
    tiles.style.gridTemplateColumns = "repeat(auto-fit, minmax(120px, 1fr))";
    const statItems: [string, string][] = [
      [String(ds.wins), t("duelStatsWins", lang)],
      [String(ds.played), t("duelStatsPlayed", lang)],
      [String(ds.roundsWon), t("duelStatsRounds", lang)],
      [ds.fastestMs ? `${(ds.fastestMs / 1000).toFixed(2)}s` : "—", t("duelStatsFastest", lang)],
    ];
    for (const [val, lblTxt] of statItems) {
      const tile = document.createElement("div");
      tile.className = "stat-tile";
      const v = document.createElement("div");
      v.className = "stat-tile-val";
      v.textContent = val;
      const l = document.createElement("div");
      l.className = "stat-tile-lbl";
      l.textContent = lblTxt;
      tile.append(v, l);
      tiles.appendChild(tile);
    }
    this.root.appendChild(tiles);
  }

  private renderRoomLobby(room: DuelRoomState, lang: Lang): void {
    this.root.replaceChildren();
    const isHost = room.hostId === this.myPlayerId;
    const me = room.players.find((p) => p.id === this.myPlayerId);

    const topHead = document.createElement("div");
    topHead.className = "flex flex-wrap items-center justify-between gap-3 mb-4";

    const codeWrap = document.createElement("div");
    codeWrap.className = "flex flex-wrap items-center gap-2";
    const lbl = document.createElement("span");
    lbl.className = "text-xs font-bold uppercase tracking-wider text-[var(--muted)]";
    lbl.textContent = `${t("duelRoomCode", lang)}:`;
    const badge = document.createElement("span");
    badge.className = "code-chip text-base tracking-widest font-mono";
    badge.textContent = room.code;

    const copyCodeBtn = document.createElement("button");
    copyCodeBtn.type = "button";
    copyCodeBtn.className = "btn-secondary btn-sm";
    copyCodeBtn.textContent = t("duelCopyCode", lang);
    copyCodeBtn.addEventListener("click", () => {
      navigator.clipboard?.writeText(room.code).catch(() => {});
      copyCodeBtn.textContent = t("duelCopiedCode", lang);
      window.setTimeout(() => {
        if (!this.destroyed) copyCodeBtn.textContent = t("duelCopyCode", lang);
      }, 1500);
    });

    const copyInviteBtn = document.createElement("button");
    copyInviteBtn.type = "button";
    copyInviteBtn.className = "btn-secondary btn-sm";
    copyInviteBtn.textContent = t("duelCopyInvite", lang);
    copyInviteBtn.addEventListener("click", () => {
      const inviteUrl = `${window.location.origin}${window.location.pathname}?duel=${room.code}`;
      navigator.clipboard?.writeText(inviteUrl).catch(() => {});
      copyInviteBtn.textContent = t("duelCopiedInvite", lang);
      window.setTimeout(() => {
        if (!this.destroyed) copyInviteBtn.textContent = t("duelCopyInvite", lang);
      }, 1500);
    });
    codeWrap.append(lbl, badge, copyCodeBtn, copyInviteBtn);

    const leaveBtn = document.createElement("button");
    leaveBtn.type = "button";
    leaveBtn.className = "btn-secondary btn-sm";
    leaveBtn.textContent = t("duelLeaveBtn", lang);
    leaveBtn.addEventListener("click", () => {
      this.send({ type: "leave_room" });
      this.room = null;
      this.render();
    });

    topHead.append(codeWrap, leaveBtn);
    this.root.appendChild(topHead);

    if (this.errorMessage) {
      const errBox = document.createElement("div");
      errBox.className =
        "mb-4 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#8f2419] bg-[rgba(166,52,38,0.1)] border border-[rgba(143,36,25,0.3)]";
      errBox.textContent = this.errorMessage;
      this.root.appendChild(errBox);
    }

    const grid = document.createElement("div");
    grid.className = "grid-2 mb-4";

    const roster = document.createElement("div");
    roster.className = "glass-panel";
    const rH = document.createElement("h2");
    rH.textContent = t("duelPlayersTitle", lang, { n: room.players.length });
    roster.appendChild(rH);

    const pList = document.createElement("div");
    pList.className = "space-y-2";
    for (const p of room.players) {
      const card = document.createElement("div");
      card.className =
        "flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 bg-white/65 border border-white/90";
      const leftP = document.createElement("div");
      leftP.className = "flex items-center gap-2 min-w-0";
      const av = this.renderPlayerAvatar(p.avatar, "sm");
      const nm = document.createElement("span");
      nm.className = "font-bold text-sm truncate";
      nm.textContent = p.name;
      leftP.append(av, nm);
      if (p.id === this.myPlayerId) {
        const youTag = document.createElement("span");
        youTag.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-[rgba(115,32,12,0.12)] text-[var(--accent)]";
        youTag.textContent = t("duelYouTag", lang);
        leftP.appendChild(youTag);
      }
      if (p.id === room.hostId) {
        const hTag = document.createElement("span");
        hTag.className = "text-[11px] font-bold px-2 py-0.5 rounded-full bg-[rgba(181,123,20,0.16)] text-[#5e3b07]";
        hTag.textContent = t("duelHostTag", lang);
        leftP.appendChild(hTag);
      }

      const rightTag = document.createElement("span");
      rightTag.className = p.ready
        ? "text-xs font-bold px-2.5 py-1 rounded-full bg-[rgba(31,87,36,0.15)] text-[#1f5724] shrink-0"
        : "text-xs font-semibold px-2.5 py-1 rounded-full bg-black/5 text-[var(--muted)] shrink-0";
      rightTag.textContent = p.ready ? t("duelReadyTag", lang) : t("duelWaitingTag", lang);

      card.append(leftP, rightTag);
      pList.appendChild(card);
    }
    roster.appendChild(pList);

    if (room.players.length < 2) {
      const waitNote = document.createElement("p");
      waitNote.className = "text-xs text-[var(--muted)] mt-3 mb-0";
      waitNote.textContent = t("duelNeedOpponent", lang);
      roster.appendChild(waitNote);
    }
    grid.appendChild(roster);

    const settingsBox = document.createElement("div");
    settingsBox.className = "glass-panel";
    const sH = document.createElement("h2");
    sH.textContent = t("duelModeLabel", lang);
    settingsBox.appendChild(sH);

    const mRow = document.createElement("div");
    mRow.className = "chip-row mb-3";
    for (const mode of ALL_DUEL_MODES) {
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = !isHost;
      b.className = room.mode === mode ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = t(modeI18nKey(mode), lang);
      b.addEventListener("click", () => this.send({ type: "update_settings", mode }));
      mRow.appendChild(b);
    }
    settingsBox.appendChild(mRow);

    const iRow = document.createElement("div");
    iRow.className = "chip-row mb-3";
    (
      [
        ["type", t("duelInputType", lang)],
        ["mc", t("duelInputMc", lang)],
      ] as [DuelInputMode, string][]
    ).forEach(([val, lblTxt]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = !isHost;
      b.className = room.inputMode === val ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = lblTxt;
      b.addEventListener("click", () => this.send({ type: "update_settings", inputMode: val }));
      iRow.appendChild(b);
    });
    settingsBox.appendChild(iRow);

    const selRow = document.createElement("div");
    selRow.className = "flex flex-wrap gap-2";
    const isUsOnly = room.mode === "us" || room.mode === "ac";
    const regSel = document.createElement("select");
    regSel.className = "select-input";
    regSel.disabled = !isHost || isUsOnly;
    if (isUsOnly) {
      const usOpt = document.createElement("option");
      usOpt.value = "ALL";
      usOpt.textContent = t("duelScopeUsAuto", lang);
      regSel.appendChild(usOpt);
      regSel.value = "ALL";
    } else {
      const allOpt = document.createElement("option");
      allOpt.value = "ALL";
      allOpt.textContent = t("duelScopeAll", lang);
      regSel.appendChild(allOpt);
      for (const reg of ALL_REGIONS) {
        const opt = document.createElement("option");
        opt.value = reg;
        opt.textContent = regionDisplayName(reg, lang);
        regSel.appendChild(opt);
      }
      regSel.value = room.region;
    }
    regSel.addEventListener("change", () =>
      this.send({ type: "update_settings", region: regSel.value })
    );

    const rndSel = document.createElement("select");
    rndSel.className = "select-input";
    rndSel.disabled = !isHost;
    for (const n of [5, 7, 10, 15]) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = `${n} ${t("duelRoundsLabel", lang)}`;
      rndSel.appendChild(opt);
    }
    rndSel.value = String(room.totalRounds);
    rndSel.addEventListener("change", () =>
      this.send({ type: "update_settings", totalRounds: Number(rndSel.value) })
    );

    selRow.append(regSel, rndSel);
    settingsBox.appendChild(selRow);
    grid.appendChild(settingsBox);
    this.root.appendChild(grid);

    const actBar = document.createElement("div");
    actBar.className = "flex flex-wrap items-center gap-3";
    const readyBtn = document.createElement("button");
    readyBtn.type = "button";
    readyBtn.className = me?.ready ? "btn-secondary" : "btn-primary";
    readyBtn.textContent = me?.ready ? t("duelUnreadyBtn", lang) : t("duelReadyBtn", lang);
    readyBtn.addEventListener("click", () => this.send({ type: "toggle_ready" }));
    actBar.appendChild(readyBtn);

    if (isHost) {
      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn-primary";
      startBtn.disabled = room.players.length < 2;
      startBtn.textContent = t("duelStartBtn", lang);
      startBtn.addEventListener("click", () => this.send({ type: "start_game" }));
      actBar.appendChild(startBtn);
    }
    this.root.appendChild(actBar);
  }

  private renderCountdown(room: DuelRoomState, lang: Lang): void {
    this.root.replaceChildren();

    const wrap = document.createElement("div");
    wrap.className = "glass-panel text-center py-10";
    const h = document.createElement("h1");
    h.className = "justify-center mb-2";
    h.textContent = t("duelCountdownTitle", lang);
    const sub = document.createElement("p");
    sub.className = "text-sm text-[var(--muted)] mb-6";
    sub.textContent = t("duelCountdownSub", lang);
    const num = document.createElement("div");
    num.className = "score-hero my-4";
    this.countdownNumEl = num;

    wrap.append(h, sub, num);
    this.root.appendChild(wrap);

    const tick = () => {
      if (this.destroyed || !this.countdownNumEl || this.room?.status !== "countdown") return;
      const remMs = Math.max(0, room.countdownEndsAt - this.getServerNow());
      const sec = Math.max(1, Math.ceil(remMs / 1000));
      this.countdownNumEl.textContent = String(sec);
      if (remMs > 0) {
        this.rafHandle = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  private renderScoreboard(host: HTMLElement, room: DuelRoomState, lang: Lang): void {
    host.replaceChildren();
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    for (const p of sorted) {
      const card = document.createElement("div");
      const isWinner = room.roundWinnerId && room.roundWinnerId === p.id;
      card.className = `flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 border transition-colors ${
        isWinner
          ? "bg-[#2f6633]/15 border-[#2f6633]/50"
          : "bg-white/65 border-white/85"
      }`;
      const left = document.createElement("div");
      left.className = "min-w-0";
      const nm = document.createElement("div");
      nm.className = "text-sm font-bold truncate";
      nm.textContent = `${p.name}${p.id === this.myPlayerId ? ` (${t("duelYouTag", lang)})` : ""}`;
      left.appendChild(nm);
      if (p.isTyping && room.status === "playing") {
        const typ = document.createElement("div");
        typ.className = "text-[11px] font-semibold text-[var(--accent)] animate-pulse";
        typ.textContent = t("duelTypingHint", lang, { name: p.name });
        left.appendChild(typ);
      }
      const sc = document.createElement("div");
      sc.className = "text-base font-extrabold text-[var(--accent)] tabular-nums shrink-0";
      sc.textContent = t("duelPts", lang, { n: p.score });
      card.append(left, sc);
      host.appendChild(card);
    }
  }

  private refreshFeedbackUI(): void {
    if (!this.feedbackEl) return;
    if (this.feedbackMessage) {
      this.feedbackEl.textContent = this.feedbackMessage;
      this.feedbackEl.style.display = "block";
    } else {
      this.feedbackEl.style.display = "none";
    }
  }

  private getRoundPromptText(kind: RoundKind, code: string, lang: Lang): string {
    if (kind === "us") {
      const st = US_STATE_BY_ID[code.toUpperCase()];
      const stName = st ? (lang === "ja" ? st.ja : st.name) : code;
      return t("duelPromptUs", lang, { state: stName });
    }
    if (kind === "ac") {
      return t("duelPromptAc", lang, { code });
    }
    const c = COUNTRY_BY_CODE[code];
    const cName = c ? countryDisplayName(c, lang) : code;
    const f = COUNTRY_FACTS[code];
    switch (kind) {
      case "flag":
        return t("duelPromptFlag", lang);
      case "map":
        return t("duelPromptMap", lang);
      case "cap":
        return t("duelPromptCap", lang, { country: cName });
      case "curr":
        return t("duelPromptCurr", lang, { country: cName });
      case "dial":
        return t("duelPromptDial", lang, { country: cName });
      case "lang":
        return t("duelPromptLang", lang, { country: cName });
      case "tld":
        return t("duelPromptTld", lang, { tld: f?.tld || `.${code}` });
      case "drive":
        return t("duelPromptDrive", lang, { country: cName });
      case "sub":
        return t("duelPromptSub", lang, { country: cName });
    }
  }

  private getInputPlaceholder(kind: RoundKind, lang: Lang): string {
    switch (kind) {
      case "cap":
        return t("duelInputPhCap", lang);
      case "curr":
        return t("duelInputPhCurr", lang);
      case "dial":
        return t("duelInputPhDial", lang);
      case "lang":
        return t("duelInputPhLang", lang);
      case "sub":
        return t("duelInputPhSub", lang);
      case "us":
        return t("duelInputPhUs", lang);
      case "ac":
        return t("duelInputPhAc", lang);
      default:
        return lang === "ja" ? t("duelInputPhJa", lang) : t("duelInputPh", lang);
    }
  }

  private renderMcOptionLabel(kind: RoundKind, optCode: string, lang: Lang): string {
    if (kind === "us") {
      const st = US_STATE_BY_ID[optCode];
      return st ? (lang === "ja" ? st.capJa : st.capEn) : optCode;
    }
    if (kind === "ac") {
      const st = AC_STATE_BY_ID[optCode];
      return st ? `${lang === "ja" ? st.ja : st.name} (${st.id})` : optCode;
    }
    if (kind === "sub") {
      return subRegionDisplayName(optCode, lang);
    }
    const oc = COUNTRY_BY_CODE[optCode];
    if (!oc) return optCode;
    const cf = COUNTRY_FACTS[oc.code];
    if (kind === "cap") return capitalDisplayName(oc, lang);
    if (kind === "curr" && cf) {
      return `${lang === "ja" ? cf.currencyJa : cf.currencyEn} (${cf.currencyCode})`;
    }
    if (kind === "dial" && cf) return cf.dialCode;
    if (kind === "lang" && cf) return lang === "ja" ? cf.langsJa : cf.langsEn;
    return countryDisplayName(oc, lang);
  }

  private renderPlayStage(room: DuelRoomState, lang: Lang): void {
    const playKey = `${room.code}:${room.status}:${room.roundIdx}`;
    this.renderedPlayKey = playKey;
    this.destroyMap();
    this.clearDriveKeys();
    this.root.replaceChildren();
    this.playInputEl = null;

    // Scoreboard strip
    const sb = document.createElement("div");
    sb.className = "grid gap-2 mb-4";
    sb.style.gridTemplateColumns = "repeat(auto-fit, minmax(180px, 1fr))";
    this.scoreboardHost = sb;
    this.renderScoreboard(sb, room, lang);
    this.root.appendChild(sb);

    // Round progress + category badge + live countdown bar
    const metaRow = document.createElement("div");
    metaRow.className = "flex items-center justify-between gap-2 text-xs font-bold text-[var(--muted)] mb-1.5";
    const leftMeta = document.createElement("div");
    leftMeta.className = "flex items-center gap-2";
    const rProg = document.createElement("span");
    rProg.textContent = t("duelRoundOf", lang, {
      n: room.roundIdx + 1,
      total: room.totalRounds,
    });
    leftMeta.appendChild(rProg);
    if (room.currentRound) {
      const kindTag = document.createElement("span");
      kindTag.className = "code-chip text-[11px] py-0.5 px-2";
      kindTag.textContent = t(modeI18nKey(room.currentRound.kind), lang);
      leftMeta.appendChild(kindTag);
    }
    const tSec = document.createElement("span");
    tSec.className = "tabular-nums text-[var(--accent)]";
    this.timerSecEl = tSec;
    metaRow.append(leftMeta, tSec);
    this.root.appendChild(metaRow);

    const track = document.createElement("div");
    track.className = "progress-track mb-4";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = room.status === "round_end" ? "0%" : "100%";
    this.timerFillEl = fill;
    track.appendChild(fill);
    this.root.appendChild(track);

    const round = room.currentRound;
    if (round) {
      const promptH = document.createElement("h2");
      promptH.className = "text-lg mb-3";
      promptH.textContent = this.getRoundPromptText(round.kind, round.code, lang);
      this.root.appendChild(promptH);

      // Visual Stage per round category
      if (round.kind === "us") {
        const st = US_STATE_BY_ID[round.code.toUpperCase()];
        const box = document.createElement("div");
        box.className = "mb-4";
        if (st) {
          box.appendChild(
            buildAreaCodeMapSlot(new Set([st.id]), true, {
              lang,
              hideLabelsInQuiz: room.status === "playing",
              hideTerritories: true,
            })
          );
        }
        this.root.appendChild(box);
      } else if (round.kind === "ac") {
        const stage = document.createElement("div");
        stage.className = "flag-stage flex-col gap-3 mb-4";
        const bigCode = document.createElement("div");
        bigCode.className = "score-hero font-mono tracking-wider";
        bigCode.textContent = round.code;
        stage.appendChild(bigCode);
        if (room.status === "round_end") {
          const st = AC_CODE_TO_STATE[round.code];
          if (st) {
            stage.appendChild(
              buildAreaCodeMapSlot(new Set([st.id]), true, {
                lang,
                mini: true,
              })
            );
          }
        }
        this.root.appendChild(stage);
      } else {
        const country = COUNTRY_BY_CODE[round.code];
        if (country) {
          const showMap =
            round.kind === "map" && WORLD.loaded && Boolean(WORLD.shapes[country.code]);
          if (showMap) {
            const mapBox = document.createElement("div");
            mapBox.className = "mb-4";
            this.root.appendChild(mapBox);
            this.mapView = new MapView({
              container: mapBox,
              style: this.cb.getMapStyle(),
              onStyleChange: (s) => this.cb.setMapStyle(s),
              onSatFail: () => this.cb.mascot.say("satFail"),
            });
            this.mapView.show(country.code, "direct");
          } else if (round.kind === "tld") {
            const facts = COUNTRY_FACTS[country.code];
            const stage = document.createElement("div");
            stage.className = "flag-stage flex-col gap-3 mb-4";
            const tldHero = document.createElement("div");
            tldHero.className = "score-hero font-mono";
            tldHero.textContent = facts?.tld || `.${country.code}`;
            stage.appendChild(tldHero);
            if (room.status === "round_end") {
              stage.appendChild(renderFlagImgOrEmoji(country.code, country.name, "flag-thumb"));
            }
            this.root.appendChild(stage);
          } else if (round.kind === "flag" || round.kind === "map") {
            const stage = document.createElement("div");
            stage.className = "flag-stage mb-4";
            stage.appendChild(renderFlagImgOrEmoji(country.code, country.name, "flag-img-lg"));
            this.root.appendChild(stage);
          } else {
            // cap, curr, dial, lang, drive, sub: show Flag + Country name card
            const stage = document.createElement("div");
            stage.className = "flag-stage flex-col gap-2.5 mb-4 text-center";
            stage.appendChild(renderFlagImgOrEmoji(country.code, country.name, "flag-img-lg"));
            const cTitle = document.createElement("div");
            cTitle.className = "text-xl font-bold";
            cTitle.style.fontFamily = "var(--font-disp)";
            cTitle.textContent = countryDisplayName(country, lang);
            stage.appendChild(cTitle);
            this.root.appendChild(stage);
          }
        }
      }
    }

    // Round End Result Banner
    if (room.status === "round_end" && round) {
      const answerTxt = getRoundAnswerDisplay(round.kind, round.code, lang);
      const banner = document.createElement("div");
      const wonByMe = room.roundWinnerId === this.myPlayerId;
      banner.className = `rounded-2xl px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3 border ${
        room.roundWinnerId
          ? wonByMe
            ? "bg-[rgba(31,87,36,0.15)] border-[rgba(31,87,36,0.4)] text-[#1b441f]"
            : "bg-[rgba(181,123,20,0.15)] border-[rgba(181,123,20,0.4)] text-[#5e3b07]"
          : "bg-[rgba(166,52,38,0.12)] border-[rgba(143,36,25,0.35)] text-[#7d1d14]"
      }`;
      const leftB = document.createElement("div");
      leftB.className = "flex items-center gap-3 font-bold text-sm";
      const c = COUNTRY_BY_CODE[round.code];
      if (c && round.kind !== "us" && round.kind !== "ac") {
        leftB.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
      }
      const txtSpan = document.createElement("span");
      if (room.roundWinnerId && room.roundWinnerMs !== null) {
        const sec = (room.roundWinnerMs / 1000).toFixed(2);
        txtSpan.textContent = wonByMe
          ? t("duelRoundWonYou", lang, { answer: answerTxt, sec })
          : t("duelRoundWonOther", lang, {
              winner: room.roundWinnerName || "?",
              answer: answerTxt,
              sec,
            });
      } else {
        txtSpan.textContent = t("duelRoundTimeout", lang, { answer: answerTxt });
      }
      leftB.appendChild(txtSpan);
      banner.appendChild(leftB);
      this.root.appendChild(banner);
    } else if (room.status === "playing" && round) {
      const fb = document.createElement("div");
      fb.className =
        "mb-3 rounded-xl px-3.5 py-2 text-xs font-bold text-[#8f2419] bg-[rgba(166,52,38,0.1)] border border-[rgba(143,36,25,0.28)]";
      fb.style.display = "none";
      this.feedbackEl = fb;
      this.refreshFeedbackUI();
      this.root.appendChild(fb);

      if (round.kind === "drive") {
        const dGrid = document.createElement("div");
        dGrid.className = "grid-2 mb-4";
        const sendDrive = (side: "L" | "R") => {
          if (Date.now() < this.cooldownUntil || this.room?.status !== "playing") return;
          this.send({ type: "guess", answer: side, lang });
        };
        const leftBtn = document.createElement("button");
        leftBtn.type = "button";
        leftBtn.className = "btn-secondary py-3.5 px-4 text-base font-bold";
        leftBtn.textContent = `← ${t("driveLeft", lang)}`;
        leftBtn.addEventListener("click", () => sendDrive("L"));

        const rightBtn = document.createElement("button");
        rightBtn.type = "button";
        rightBtn.className = "btn-secondary py-3.5 px-4 text-base font-bold";
        rightBtn.textContent = `${t("driveRight", lang)} →`;
        rightBtn.addEventListener("click", () => sendDrive("R"));

        dGrid.append(leftBtn, rightBtn);
        this.root.appendChild(dGrid);

        this.driveKeyListener = (e: KeyboardEvent) => {
          if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
          if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
          if (e.key === "l" || e.key === "L" || e.key === "ArrowLeft") sendDrive("L");
          else if (e.key === "r" || e.key === "R" || e.key === "ArrowRight") sendDrive("R");
        };
        window.addEventListener("keydown", this.driveKeyListener);
      } else if (room.inputMode === "mc" && round.options.length > 0) {
        const mcGrid = document.createElement("div");
        mcGrid.className = "grid-2 mb-4";
        for (const optCode of round.options) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn-secondary text-left justify-start py-3 px-4 flex items-center gap-2.5";
          const lbl = document.createElement("span");
          lbl.textContent = this.renderMcOptionLabel(round.kind, optCode, lang);
          b.appendChild(lbl);
          b.addEventListener("click", () => {
            if (Date.now() < this.cooldownUntil || this.room?.status !== "playing") return;
            this.send({ type: "guess", answer: optCode, lang });
          });
          mcGrid.appendChild(b);
        }
        this.root.appendChild(mcGrid);
      } else {
        const inputRow = document.createElement("div");
        inputRow.className = "flex gap-2 mb-4";
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "text-input";
        inp.autocomplete = "off";
        inp.placeholder = this.getInputPlaceholder(round.kind, lang);
        this.playInputEl = inp;

        const submitGuess = () => {
          const val = inp.value.trim();
          if (!val || Date.now() < this.cooldownUntil || this.room?.status !== "playing") return;
          this.send({ type: "guess", answer: val, lang });
        };

        inp.addEventListener("input", () => {
          const now = Date.now();
          if (now - this.lastTypingSentAt > 900) {
            this.lastTypingSentAt = now;
            this.send({ type: "typing" });
          }
        });
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            submitGuess();
          }
        });

        const subBtn = document.createElement("button");
        subBtn.type = "button";
        subBtn.className = "btn-primary shrink-0";
        subBtn.textContent = t("duelSubmitBtn", lang);
        subBtn.addEventListener("click", submitGuess);

        inputRow.append(inp, subBtn);
        this.root.appendChild(inputRow);
        requestAnimationFrame(() => inp.focus());
      }

      const totalWindow = Math.max(1000, room.roundDeadlineAt - room.roundStartedAt);
      const tick = () => {
        if (this.destroyed || this.room?.status !== "playing" || !this.timerFillEl || !this.timerSecEl) {
          return;
        }
        const rem = Math.max(0, room.roundDeadlineAt - this.getServerNow());
        const pct = Math.max(0, Math.min(100, (rem / totalWindow) * 100));
        this.timerFillEl.style.width = `${pct}%`;
        this.timerSecEl.textContent = `${(rem / 1000).toFixed(1)}s`;
        if (rem > 0) {
          this.rafHandle = requestAnimationFrame(tick);
        }
      };
      tick();
    }

    const foot = document.createElement("div");
    foot.className = "flex justify-end";
    const leaveBtn = document.createElement("button");
    leaveBtn.type = "button";
    leaveBtn.className = "btn-secondary btn-sm";
    leaveBtn.textContent = t("duelLeaveBtn", lang);
    leaveBtn.addEventListener("click", () => {
      this.send({ type: "leave_room" });
      this.room = null;
      this.render();
    });
    foot.appendChild(leaveBtn);
    this.root.appendChild(foot);
  }

  private renderFinished(room: DuelRoomState, lang: Lang): void {
    this.root.replaceChildren();
    const sorted = [...room.players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.fastestMs ?? 999999) - (b.fastestMs ?? 999999);
    });
    const topScore = sorted[0]?.score ?? 0;
    const winners = sorted.filter((p) => p.score === topScore);
    const iWon = topScore > 0 && winners.some((p) => p.id === this.myPlayerId) && winners.length === 1;
    const isTie = topScore > 0 && winners.length > 1;

    const head = document.createElement("div");
    head.className = "text-center mb-6";
    const h = document.createElement("h1");
    h.className = "justify-center mb-1";
    h.textContent = iWon
      ? `🏆 ${t("duelMatchWin", lang)}`
      : isTie
        ? t("duelMatchTie", lang)
        : t("duelMatchDone", lang);
    const sub = document.createElement("p");
    sub.className = "text-sm text-[var(--muted)] m-0";
    sub.textContent = `${t(modeI18nKey(room.mode), lang)} · ${t("duelRoomCode", lang)}: ${room.code}`;
    head.append(h, sub);
    this.root.appendChild(head);

    const standings = document.createElement("div");
    standings.className = "space-y-2.5 mb-5";
    sorted.forEach((p, idx) => {
      const row = document.createElement("div");
      row.className = `glass-panel flex flex-wrap items-center justify-between gap-3 py-3 px-4 ${
        idx === 0 && p.score > 0 ? "border-[rgba(115,32,12,0.5)]" : ""
      }`;
      const left = document.createElement("div");
      left.className = "flex items-center gap-3";
      const rank = document.createElement("span");
      rank.className = "lesson-badge " + (idx === 0 && p.score > 0 ? "done" : "");
      rank.textContent = String(idx + 1);
      const av = this.renderPlayerAvatar(p.avatar, "sm");
      const nm = document.createElement("span");
      nm.className = "font-bold text-base";
      nm.textContent = `${p.name}${p.id === this.myPlayerId ? ` (${t("duelYouTag", lang)})` : ""}`;
      left.append(rank, av, nm);

      const right = document.createElement("div");
      right.className = "flex items-center gap-4 text-sm tabular-nums";
      const fast = document.createElement("span");
      fast.className = "text-xs text-[var(--muted)]";
      fast.textContent = p.fastestMs ? `⚡ ${(p.fastestMs / 1000).toFixed(2)}s` : "—";
      const pts = document.createElement("strong");
      pts.className = "text-base text-[var(--accent)]";
      pts.textContent = t("duelPts", lang, { n: p.score });
      right.append(fast, pts);
      row.append(left, right);
      standings.appendChild(row);
    });
    this.root.appendChild(standings);

    if (room.roundHistory.length > 0) {
      const logBox = document.createElement("div");
      logBox.className = "glass-panel mb-5";
      const lh = document.createElement("h2");
      lh.textContent = t("duelRoundLog", lang);
      logBox.appendChild(lh);

      const tbl = document.createElement("table");
      tbl.className = "data-table";
      const tbody = document.createElement("tbody");
      for (const entry of room.roundHistory) {
        const tr = document.createElement("tr");
        const tdNum = document.createElement("td");
        tdNum.className = "w-10 text-[var(--muted)]";
        tdNum.textContent = `#${entry.round}`;

        const tdAns = document.createElement("td");
        const wrap = document.createElement("span");
        wrap.className = "inline-flex items-center gap-2";
        if (entry.kind === "us" || entry.kind === "ac") {
          const badge = document.createElement("span");
          badge.className = "code-chip text-[11px] py-0.5 px-1.5";
          badge.textContent = entry.code;
          wrap.appendChild(badge);
        } else {
          const c = COUNTRY_BY_CODE[entry.code];
          if (c) wrap.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
        }
        const nm = document.createElement("span");
        nm.textContent = getRoundAnswerDisplay(entry.kind, entry.code, lang);
        wrap.appendChild(nm);
        tdAns.appendChild(wrap);

        const tdWin = document.createElement("td");
        tdWin.className = "text-right font-semibold";
        tdWin.textContent =
          entry.winnerName && entry.reactionMs !== null
            ? `${entry.winnerName} · ${(entry.reactionMs / 1000).toFixed(2)}s`
            : "—";
        tr.append(tdNum, tdAns, tdWin);
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      logBox.appendChild(tbl);
      this.root.appendChild(logBox);
    }

    const acts = document.createElement("div");
    acts.className = "flex flex-wrap gap-2";
    const rematchBtn = document.createElement("button");
    rematchBtn.type = "button";
    rematchBtn.className = "btn-primary";
    rematchBtn.textContent = t("duelRematchBtn", lang);
    rematchBtn.addEventListener("click", () => this.send({ type: "rematch" }));

    const leaveBtn = document.createElement("button");
    leaveBtn.type = "button";
    leaveBtn.className = "btn-secondary";
    leaveBtn.textContent = t("duelLeaveBtn", lang);
    leaveBtn.addEventListener("click", () => {
      this.send({ type: "leave_room" });
      this.room = null;
      this.render();
    });
    acts.append(rematchBtn, leaveBtn);
    this.root.appendChild(acts);
  }
}
