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
  type DuelRoomState,
  type OpenRoomSummary,
  type RoundKind,
  getRoundAnswerDisplay,
  normalizeDuelRoomCode,
  parseDuelRegion,
  parseDuelRounds,
} from "../data/duelLogic";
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
import { MapView, WORLD, loadWorldAtlas } from "../mapEngine";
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

const DUEL_TAB_PID_KEY = "georizeDuelTabPlayerId";

function getOrCreateTabPlayerId(): string {
  try {
    const existing = window.sessionStorage.getItem(DUEL_TAB_PID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const next =
      typeof window.crypto?.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(DUEL_TAB_PID_KEY, next);
    return next;
  } catch {
    return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export class DuelController {
  private root: HTMLElement;
  private cb: DuelCallbacks;

  private useCustomWs = Boolean((import.meta.env.VITE_DUEL_WS_URL as string | undefined)?.trim());
  private duelApiBase = "/api/duel";
  private connErrorDetail: string | null = null;
  private ws: WebSocket | null = null;
  private connState: "idle" | "connecting" | "connected" | "offline" = "connecting";
  private busyAction = false;
  private myPlayerId: string | null = getOrCreateTabPlayerId();
  private clockOffsetMs = 0;

  private pollTimer: number | null = null;
  private phaseBoundaryTimer: number | null = null;
  private scheduledBoundaryKey: string | null = null;
  private pollInFlight = false;
  private pendingImmediatePoll = false;
  private inRoomPollFailures = 0;
  private roomSessionEpoch = 0;
  private mutationSeq = 0;
  private guessInFlight = false;
  private cooldownClearTimer: number | null = null;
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

  // Live DOM refs preserved across polls so MapView, inputs, and selects stay stable
  private renderedStageKey: string | null = null;
  private renderedRoundKey: string | null = null;
  private lastLobbySig: string | null = null;
  private lastFinishedSig: string | null = null;
  private openRoomsHost: HTMLDivElement | null = null;
  private scoreboardHost: HTMLDivElement | null = null;
  private visualStageHost: HTMLDivElement | null = null;
  private interactionHost: HTMLDivElement | null = null;
  private timerFillEl: HTMLDivElement | null = null;
  private timerSecEl: HTMLSpanElement | null = null;
  private countdownNumEl: HTMLDivElement | null = null;
  private feedbackEl: HTMLDivElement | null = null;
  private playInputEl: HTMLInputElement | null = null;
  private lastClickedAnswerBtn: HTMLButtonElement | null = null;

  constructor(root: HTMLElement, cb: DuelCallbacks) {
    this.root = root;
    this.cb = cb;
    this.syncNicknameDefault();
    this.pageHideHandler = () => {
      if (!this.useCustomWs && this.activeRoomCode && this.myPlayerId) {
        try {
          const payload = JSON.stringify({
            action: "leave_room",
            playerId: this.myPlayerId,
            code: this.activeRoomCode,
          });
          navigator.sendBeacon?.(
            this.duelApiBase,
            new Blob([payload], { type: "application/json" })
          );
        } catch {
          // ignore unload beacon errors
        }
      }
    };
    window.addEventListener("pagehide", this.pageHideHandler);
  }

  private syncNicknameDefault(): void {
    const acc = getAccountState();
    const meta = getActiveProfileMeta();
    const fallback = acc.status === "signed_in" && acc.username ? acc.username : meta.name;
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
    loadUsAtlas().then((ok) => {
      if (ok && this.isActiveScreen && !this.destroyed && this.room?.status === "playing") {
        const k = this.room.currentRound?.kind;
        if (k === "us" || k === "ac") {
          this.renderedStageKey = null;
          this.renderedRoundKey = null;
          this.render();
        }
      }
    });
    loadWorldAtlas().then((ok) => {
      if (
        ok &&
        this.isActiveScreen &&
        !this.destroyed &&
        !this.mapView &&
        (this.room?.status === "playing" || this.room?.status === "round_end") &&
        this.room.currentRound?.kind === "map"
      ) {
        this.renderedStageKey = null;
        this.renderedRoundKey = null;
        this.render();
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
      this.stopHttpPolling();
    }
  }

  abortRun(): void {
    this.clearBoundaryTimer();
    this.clearCooldownTimer();
    if (this.useCustomWs) {
      if (this.room) {
        this.send({ type: "leave_room" });
        this.room = null;
      }
    } else {
      const code = this.activeRoomCode;
      this.clearHttpRoomState();
      this.stopHttpPolling();
      if (code && this.myPlayerId) {
        void this.postDuelApi({
          action: "leave_room",
          playerId: this.myPlayerId,
          code,
        }).catch(() => {});
      }
    }
    this.renderedStageKey = null;
    this.renderedRoundKey = null;
    this.lastLobbySig = null;
    this.lastFinishedSig = null;
    this.stopRaf();
    this.clearDriveKeys();
    this.destroyMap();
  }

  destroy(): void {
    this.destroyed = true;
    this.isActiveScreen = false;
    this.stopHttpPolling();
    this.clearBoundaryTimer();
    this.clearCooldownTimer();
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

  private clearDriveKeys(): void {
    if (this.driveKeyListener) {
      window.removeEventListener("keydown", this.driveKeyListener);
      this.driveKeyListener = null;
    }
  }

  private clearBoundaryTimer(): void {
    if (this.phaseBoundaryTimer !== null) {
      window.clearTimeout(this.phaseBoundaryTimer);
      this.phaseBoundaryTimer = null;
    }
    this.scheduledBoundaryKey = null;
  }

  private clearCooldownTimer(): void {
    if (this.cooldownClearTimer !== null) {
      window.clearTimeout(this.cooldownClearTimer);
      this.cooldownClearTimer = null;
    }
  }

  private stopHttpPolling(): void {
    if (this.pollTimer !== null) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private clearHttpRoomState(): void {
    this.roomSessionEpoch++;
    this.mutationSeq++;
    this.clearBoundaryTimer();
    this.clearCooldownTimer();
    this.inRoomPollFailures = 0;
    this.guessInFlight = false;
    this.pendingImmediatePoll = false;
    this.activeRoomCode = null;
    this.room = null;
    this.renderedStageKey = null;
    this.renderedRoundKey = null;
    this.lastLobbySig = null;
    this.lastFinishedSig = null;
    this.recordedMatchKey = null;
    this.feedbackMessage = null;
    this.cooldownUntil = 0;
    this.scoreboardHost = null;
    this.visualStageHost = null;
    this.interactionHost = null;
    this.timerFillEl = null;
    this.timerSecEl = null;
    this.countdownNumEl = null;
    this.feedbackEl = null;
    this.playInputEl = null;
    this.lastClickedAnswerBtn = null;
  }

  private scheduleNextHttpPoll(): void {
    this.stopHttpPolling();
    if (this.destroyed || this.useCustomWs) return;
    if (!this.isActiveScreen && !this.activeRoomCode) return;

    let delay = 2200;
    if (this.activeRoomCode) {
      if (this.connState === "offline") delay = 2400;
      else if (!this.room) delay = 700;
      else if (this.room.status === "lobby") delay = 850;
      else if (this.room.status === "finished") delay = 1400;
      else delay = 420;
    }

    this.pollTimer = window.setTimeout(() => {
      void this.pollHttpState();
    }, delay);
  }

  private scheduleBoundaryPoll(room: DuelRoomState): void {
    if (this.useCustomWs) {
      this.clearBoundaryTimer();
      return;
    }

    const boundaryKey = `${room.code}:${room.status}:${room.roundIdx}:${room.countdownEndsAt}:${room.roundDeadlineAt}:${room.roundEndAt}`;
    if (this.scheduledBoundaryKey === boundaryKey && this.phaseBoundaryTimer !== null) {
      return;
    }

    this.clearBoundaryTimer();

    let delay: number | null = null;
    if (room.status === "countdown") {
      delay = Math.max(20, room.countdownEndsAt - this.getServerNow()) + 60;
    } else if (room.status === "playing") {
      delay = Math.max(20, room.roundDeadlineAt - this.getServerNow()) + 60;
    } else if (room.status === "round_end") {
      delay =
        room.roundEndAt > 0
          ? Math.max(20, room.roundEndAt + DUEL_ROUND_PAUSE_MS - this.getServerNow()) + 60
          : DUEL_ROUND_PAUSE_MS + 60;
    }

    if (delay !== null) {
      this.scheduledBoundaryKey = boundaryKey;
      this.phaseBoundaryTimer = window.setTimeout(() => {
        this.phaseBoundaryTimer = null;
        this.scheduledBoundaryKey = null;
        if (!this.destroyed && this.activeRoomCode === room.code) {
          void this.pollHttpState(true);
        }
      }, delay);
    }
  }

  private async pollHttpState(forceImmediate = false): Promise<void> {
    if (this.destroyed || this.useCustomWs) return;
    if (!this.isActiveScreen && !this.activeRoomCode) return;
    if (this.pollInFlight) {
      if (forceImmediate) this.pendingImmediatePoll = true;
      return;
    }

    this.pollInFlight = true;
    const requestedCode = this.activeRoomCode;
    const epochAtStart = this.roomSessionEpoch;
    const mutSeqAtStart = this.mutationSeq;

    try {
      const pid = this.myPlayerId || getOrCreateTabPlayerId();
      this.myPlayerId = pid;

      if (requestedCode) {
        const qs = new URLSearchParams({
          action: "state",
          code: requestedCode,
          playerId: pid,
        });
        const resp = await fetch(`${this.duelApiBase}?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          serverNow?: number;
          room?: DuelRoomState;
          code?: string;
          message?: string;
        };

        if (
          this.destroyed ||
          this.activeRoomCode !== requestedCode ||
          this.roomSessionEpoch !== epochAtStart ||
          this.mutationSeq !== mutSeqAtStart
        ) {
          return;
        }

        if (resp.status === 404 || data.code === "ROOM_NOT_FOUND") {
          this.clearHttpRoomState();
          this.connState = "connected";
          this.connErrorDetail = null;
          if (this.isActiveScreen) this.render();
        } else if (resp.ok && data.room) {
          this.inRoomPollFailures = 0;
          this.connState = "connected";
          this.connErrorDetail = null;
          this.errorMessage = null;
          this.applyRoomSnapshot(data.room);
          this.scheduleBoundaryPoll(data.room);
        } else {
          this.inRoomPollFailures++;
          if (this.inRoomPollFailures >= 3) {
            this.connState = "offline";
            if (typeof data.message === "string" && data.message) {
              this.connErrorDetail = data.message;
            }
            if (this.isActiveScreen) this.render();
          }
        }
      } else {
        const candidates =
          this.duelApiBase === "/.netlify/functions/duel"
            ? ["/.netlify/functions/duel", "/api/duel"]
            : ["/api/duel", "/.netlify/functions/duel"];

        let resolvedResp: Response | null = null;
        let resolvedData: {
          ok?: boolean;
          serverNow?: number;
          rooms?: OpenRoomSummary[];
          message?: string;
        } = {};
        let resolvedHtmlOr404 = false;

        for (const base of candidates) {
          try {
            const resp = await fetch(`${base}?action=rooms`, { cache: "no-store" });
            const ctype = (resp.headers.get("content-type") || "").toLowerCase();
            if (!ctype.includes("application/json")) {
              resolvedHtmlOr404 = true;
              continue;
            }
            const data = (await resp.json().catch(() => null)) as {
              ok?: boolean;
              serverNow?: number;
              rooms?: OpenRoomSummary[];
              message?: string;
            } | null;
            if (!data || typeof data !== "object") {
              resolvedHtmlOr404 = true;
              continue;
            }
            resolvedResp = resp;
            resolvedData = data;
            if (resp.ok && data.ok) {
              this.duelApiBase = base;
              resolvedHtmlOr404 = false;
              break;
            }
          } catch {
            // try next candidate
          }
        }

        if (this.destroyed || this.activeRoomCode !== null || this.roomSessionEpoch !== epochAtStart) {
          return;
        }

        if (resolvedResp && resolvedResp.ok && resolvedData.ok) {
          const prevState = this.connState;
          this.connState = "connected";
          this.connErrorDetail = null;
          if (typeof resolvedData.serverNow === "number") {
            this.clockOffsetMs = resolvedData.serverNow - Date.now();
          }
          const nextRooms = Array.isArray(resolvedData.rooms) ? resolvedData.rooms : [];
          const roomsChanged = JSON.stringify(nextRooms) !== JSON.stringify(this.openRooms);
          this.openRooms = nextRooms;

          if (this.pendingJoinCode) {
            const pending = this.pendingJoinCode;
            this.pendingJoinCode = null;
            void this.handleHttpAction({
              type: "join_room",
              code: pending,
              name: this.nickname.trim() || "Explorer",
              avatar: this.getAvatar(),
            });
          } else if (this.isActiveScreen && !this.room) {
            if (prevState !== "connected") {
              this.render();
            } else if (roomsChanged) {
              if (this.openRoomsHost && this.openRoomsHost.isConnected) {
                this.renderOpenRoomsList(this.openRoomsHost, this.cb.getLang());
              } else {
                this.render();
              }
            }
          }
        } else {
          this.connState = "offline";
          if (typeof resolvedData.message === "string" && resolvedData.message) {
            this.connErrorDetail = resolvedData.message;
          } else if (resolvedHtmlOr404) {
            this.connErrorDetail =
              "Matchmaking endpoint (/api/duel) is not active on this deployment. Deploy the full project (including netlify/functions/duel.mts and netlify.toml) via Git or Netlify CLI rather than uploading dist/ alone.";
          } else {
            this.connErrorDetail = null;
          }
          if (this.isActiveScreen) this.render();
        }
      }
    } catch {
      if (!this.destroyed && this.roomSessionEpoch === epochAtStart) {
        if (!requestedCode) {
          this.connState = "offline";
          if (this.isActiveScreen) this.render();
        } else {
          this.inRoomPollFailures++;
          if (this.inRoomPollFailures >= 3) {
            this.connState = "offline";
            if (this.isActiveScreen) this.render();
          }
        }
      }
    } finally {
      this.pollInFlight = false;
      if (this.pendingImmediatePoll && !this.destroyed) {
        this.pendingImmediatePoll = false;
        this.stopHttpPolling();
        this.pollTimer = window.setTimeout(() => {
          void this.pollHttpState();
        }, 30);
      } else {
        this.scheduleNextHttpPoll();
      }
    }
  }

  private async postDuelApi(payload: Record<string, unknown>): Promise<{
    status: number;
    data: Record<string, unknown>;
  }> {
    const resp = await fetch(this.duelApiBase, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(payload),
    });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: resp.status, data };
  }

  private getWsUrl(): string {
    const custom = import.meta.env.VITE_DUEL_WS_URL as string | undefined;
    return custom && typeof custom === "string" ? custom.trim() : "";
  }

  private ensureConnected(): void {
    if (this.destroyed) return;

    if (!this.useCustomWs) {
      if (!this.myPlayerId) this.myPlayerId = getOrCreateTabPlayerId();
      if (this.connState === "offline") {
        this.connState = "connecting";
        if (this.isActiveScreen) this.render();
      }
      if (!this.pollInFlight) {
        void this.pollHttpState();
      }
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
      void this.handleHttpAction(payload);
      return true;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  private applyWrongGuessFeedback(cooldownMs: number, lang: Lang): void {
    this.cooldownUntil = Date.now() + cooldownMs;
    this.feedbackMessage = t("duelWrongCooldown", lang);
    this.refreshFeedbackUI();

    if (this.playInputEl) {
      this.playInputEl.classList.add("duel-shake");
      window.setTimeout(() => this.playInputEl?.classList.remove("duel-shake"), 320);
    }

    const clickedBtn = this.lastClickedAnswerBtn;
    if (clickedBtn && clickedBtn.isConnected) {
      clickedBtn.classList.add("is-wrong", "duel-shake");
      window.setTimeout(() => {
        clickedBtn.classList.remove("is-wrong", "duel-shake");
      }, Math.min(Math.max(cooldownMs, 350), 900));
    }

    this.clearCooldownTimer();
    this.cooldownClearTimer = window.setTimeout(() => {
      this.cooldownClearTimer = null;
      if (!this.destroyed && Date.now() >= this.cooldownUntil - 20) {
        this.feedbackMessage = null;
        this.refreshFeedbackUI();
      }
    }, Math.max(cooldownMs, 400) + 40);
  }

  private async handleHttpAction(msg: Record<string, unknown>): Promise<void> {
    const type = typeof msg.type === "string" ? msg.type : "";
    const lang = this.cb.getLang();
    const playerId = this.myPlayerId || getOrCreateTabPlayerId();
    this.myPlayerId = playerId;

    if (type === "leave_room") {
      const code = this.activeRoomCode;
      this.clearHttpRoomState();
      if (this.isActiveScreen) this.render();
      if (code) {
        void this.postDuelApi({ action: "leave_room", playerId, code }).catch(() => {});
      }
      void this.pollHttpState(true);
      return;
    }

    if (type === "typing") {
      if (!this.activeRoomCode || this.room?.status !== "playing") return;
      void this.postDuelApi({
        action: "typing",
        playerId,
        code: this.activeRoomCode,
      }).catch(() => {});
      return;
    }

    if (type === "guess") {
      if (this.guessInFlight || !this.activeRoomCode || this.room?.status !== "playing") return;
      const roomCode = this.activeRoomCode;
      const epochAtStart = this.roomSessionEpoch;
      this.guessInFlight = true;
      this.mutationSeq++;
      try {
        const { status, data } = await this.postDuelApi({
          action: "guess",
          playerId,
          code: roomCode,
          answer: msg.answer,
          lang,
        });
        if (
          this.destroyed ||
          this.activeRoomCode !== roomCode ||
          this.roomSessionEpoch !== epochAtStart
        ) {
          return;
        }
        if (status === 200) {
          if (data.matched === false && !data.roundEnded) {
            const cd = typeof data.cooldownMs === "number" ? data.cooldownMs : DUEL_WRONG_COOLDOWN_MS;
            this.applyWrongGuessFeedback(cd, lang);
          }
          if (data.room && typeof data.room === "object") {
            const next = data.room as DuelRoomState;
            this.applyRoomSnapshot(next);
            this.scheduleBoundaryPoll(next);
          }
        }
      } catch {
        // poll will reconcile state cleanly
      } finally {
        this.guessInFlight = false;
      }
      return;
    }

    if (this.busyAction) return;

    const payload: Record<string, unknown> = {
      action: type,
      playerId,
      name: typeof msg.name === "string" ? msg.name : this.nickname.trim() || "Explorer",
      avatar: typeof msg.avatar === "string" ? msg.avatar : this.getAvatar(),
    };

    if (type === "create_room" || type === "quick_match") {
      payload.isPublic = type === "quick_match" ? true : Boolean(msg.isPublic);
      payload.mode = this.draftMode;
      payload.inputMode = this.draftInputMode;
      payload.region = parseDuelRegion(msg.region);
      payload.totalRounds = parseDuelRounds(msg.totalRounds);
    } else if (type === "join_room") {
      const code = normalizeDuelRoomCode(msg.code);
      if (code.length !== 6) {
        this.errorMessage = "Enter a valid 6-character room code.";
        if (this.isActiveScreen) this.render();
        return;
      }
      payload.code = code;
    } else if (type === "update_settings") {
      if (!this.activeRoomCode) return;
      payload.code = this.activeRoomCode;
      if (msg.mode !== undefined) payload.mode = msg.mode;
      if (msg.inputMode !== undefined) payload.inputMode = msg.inputMode;
      if (msg.region !== undefined) payload.region = msg.region;
      if (msg.totalRounds !== undefined) payload.totalRounds = msg.totalRounds;
    } else if (type === "toggle_ready" || type === "start_game" || type === "rematch") {
      if (!this.activeRoomCode) return;
      payload.code = this.activeRoomCode;
      if (msg.ready !== undefined) payload.ready = msg.ready;
    } else {
      return;
    }

    const lockUi = type !== "update_settings";
    this.mutationSeq++;
    const epochAtStart = this.roomSessionEpoch;
    let snapshotApplied = false;

    if (lockUi) {
      this.busyAction = true;
      this.errorMessage = null;
      if (this.isActiveScreen && !this.room) this.render();
    }

    try {
      const { status, data } = await this.postDuelApi(payload);
      if (this.destroyed || this.roomSessionEpoch !== epochAtStart) return;
      if (status >= 400 || data.ok === false) {
        this.errorMessage =
          typeof data.message === "string" ? data.message : "Action failed. Please try again.";
      } else if (data.room && typeof data.room === "object") {
        this.errorMessage = null;
        this.connState = "connected";
        if (lockUi) this.busyAction = false;
        const next = data.room as DuelRoomState;
        if (this.activeRoomCode !== next.code) {
          this.roomSessionEpoch++;
          this.activeRoomCode = next.code;
        }
        snapshotApplied = true;
        this.applyRoomSnapshot(next);
        this.scheduleBoundaryPoll(next);
        this.scheduleNextHttpPoll();
      }
    } catch {
      if (!this.destroyed) {
        this.errorMessage = t("duelOffline", lang);
      }
    } finally {
      if (lockUi) this.busyAction = false;
      if (!this.destroyed && this.isActiveScreen && !snapshotApplied) this.render();
    }
  }

  private computeLobbySig(room: DuelRoomState): string {
    return JSON.stringify({
      c: room.code,
      h: room.hostId,
      pub: room.isPublic,
      m: room.mode,
      im: room.inputMode,
      r: room.region,
      tr: room.totalRounds,
      err: this.errorMessage,
      p: room.players.map((p) => [p.id, p.name, p.avatar, p.ready, p.connected]),
    });
  }

  private computeFinishedSig(room: DuelRoomState): string {
    return JSON.stringify({
      c: room.code,
      m: room.mode,
      rh: room.roundHistory.length,
      p: room.players.map((p) => [p.id, p.name, p.score, p.fastestMs, p.connected]),
    });
  }

  private applyRoomSnapshot(next: DuelRoomState): void {
    // Reject out-of-order stale snapshots from an older server mutation
    if (
      this.room &&
      this.room.code === next.code &&
      typeof next.updatedAt === "number" &&
      typeof this.room.updatedAt === "number" &&
      next.updatedAt < this.room.updatedAt
    ) {
      return;
    }

    const lang = this.cb.getLang();
    this.clockOffsetMs = next.serverNow - Date.now();
    const prevStatus = this.room?.status;
    const prevRoundIdx = this.room?.roundIdx;
    this.room = next;

    if (prevStatus !== next.status || prevRoundIdx !== next.roundIdx) {
      this.feedbackMessage = null;
      this.cooldownUntil = 0;
      this.guessInFlight = false;
      this.lastClickedAnswerBtn = null;
      this.clearCooldownTimer();
    }

    if (next.status === "finished") {
      const matchKey = `${next.code}:${next.totalRounds}:${next.roundHistory.length}`;
      if (this.recordedMatchKey !== matchKey) {
        this.recordedMatchKey = matchKey;
        this.saveMatchToLocalStats(next);
        this.cb.mascot.say("quizDone");
      }
    } else {
      this.recordedMatchKey = null;
    }

    if (!this.isActiveScreen) return;

    if (next.status === "countdown") {
      const cdKey = `${next.code}:countdown`;
      if (this.renderedStageKey === cdKey && this.countdownNumEl?.isConnected) {
        return;
      }
      this.render();
      return;
    }

    if (next.status === "playing" || next.status === "round_end") {
      const nextStageKey = `${next.code}:${next.status}:${next.roundIdx}`;
      const nextRoundKey = `${next.code}:${next.roundIdx}`;

      // Same stage and round already mounted: only refresh the live scoreboard
      if (this.renderedStageKey === nextStageKey && this.scoreboardHost?.isConnected) {
        this.renderScoreboard(this.scoreboardHost, next, lang);
        return;
      }

      // Seamless in-place transition from playing -> round_end on the SAME round.
      // Preserves the live MapView so the World Map never resets or loops zoom animations!
      if (
        next.status === "round_end" &&
        this.renderedRoundKey === nextRoundKey &&
        this.scoreboardHost?.isConnected &&
        this.interactionHost?.isConnected
      ) {
        this.transitionPlayStageToRoundEnd(next, lang);
        return;
      }

      this.render();
      return;
    }

    if (next.status === "lobby") {
      const sig = this.computeLobbySig(next);
      if (this.renderedStageKey === `${next.code}:lobby` && this.lastLobbySig === sig) {
        return;
      }
      this.render();
      return;
    }

    if (next.status === "finished") {
      const sig = this.computeFinishedSig(next);
      if (this.renderedStageKey === `${next.code}:finished` && this.lastFinishedSig === sig) {
        return;
      }
      this.render();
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
      this.renderedStageKey = null;
      this.renderedRoundKey = null;
      this.lastLobbySig = null;
      this.lastFinishedSig = null;
      this.recordedMatchKey = null;
      this.feedbackMessage = null;
      this.cooldownUntil = 0;
      this.guessInFlight = false;
      this.clearCooldownTimer();
      this.scoreboardHost = null;
      this.visualStageHost = null;
      this.interactionHost = null;
      this.timerFillEl = null;
      this.timerSecEl = null;
      this.countdownNumEl = null;
      this.feedbackEl = null;
      this.playInputEl = null;
      this.lastClickedAnswerBtn = null;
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
      if (this.isActiveScreen && !this.room) {
        if (this.openRoomsHost && this.openRoomsHost.isConnected) {
          this.renderOpenRoomsList(this.openRoomsHost, lang);
        } else {
          this.render();
        }
      }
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
        const cd = typeof msg.cooldownMs === "number" ? msg.cooldownMs : DUEL_WRONG_COOLDOWN_MS;
        this.applyWrongGuessFeedback(cd, lang);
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
    return Date.now() + this.clockOffsetMs;
  }

  render(): void {
    if (this.destroyed) return;
    const lang = this.cb.getLang();
    this.stopRaf();
    this.clearDriveKeys();
    this.openRoomsHost = null;
    this.scoreboardHost = null;
    this.visualStageHost = null;
    this.interactionHost = null;
    this.countdownNumEl = null;
    this.timerFillEl = null;
    this.timerSecEl = null;
    this.feedbackEl = null;
    this.playInputEl = null;
    this.lastClickedAnswerBtn = null;

    if (!this.room) {
      this.renderedStageKey = "hub";
      this.renderedRoundKey = null;
      this.lastLobbySig = null;
      this.lastFinishedSig = null;
      this.destroyMap();
      this.renderArenaHub(lang);
      return;
    }

    const r = this.room;
    if (r.status === "lobby") {
      this.renderedStageKey = `${r.code}:lobby`;
      this.renderedRoundKey = null;
      this.lastLobbySig = this.computeLobbySig(r);
      this.lastFinishedSig = null;
      this.destroyMap();
      this.renderRoomLobby(r, lang);
      return;
    }
    if (r.status === "countdown") {
      this.renderedStageKey = `${r.code}:countdown`;
      this.renderedRoundKey = null;
      this.lastLobbySig = null;
      this.lastFinishedSig = null;
      this.destroyMap();
      this.renderCountdown(r, lang);
      return;
    }
    if (r.status === "playing" || r.status === "round_end") {
      this.lastLobbySig = null;
      this.lastFinishedSig = null;
      this.renderPlayStage(r, lang);
      return;
    }
    this.renderedStageKey = `${r.code}:finished`;
    this.renderedRoundKey = null;
    this.lastLobbySig = null;
    this.lastFinishedSig = this.computeFinishedSig(r);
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
    connLeft.className = "flex flex-col gap-1 min-w-0";
    const connTopRow = document.createElement("div");
    connTopRow.className = "flex items-center gap-2 text-xs font-semibold";
    const dot = document.createElement("span");
    dot.className =
      this.connState === "connected"
        ? "w-2.5 h-2.5 rounded-full bg-[#2f8545] inline-block shrink-0"
        : this.connState === "connecting"
          ? "w-2.5 h-2.5 rounded-full bg-[#b57b14] inline-block animate-pulse shrink-0"
          : "w-2.5 h-2.5 rounded-full bg-[#a63426] inline-block shrink-0";
    const connTxt = document.createElement("span");
    connTxt.textContent =
      this.connState === "connected"
        ? t("duelConnected", lang)
        : this.connState === "connecting"
          ? t("duelConnecting", lang)
          : t("duelOffline", lang);
    connTopRow.append(dot, connTxt);
    connLeft.appendChild(connTopRow);
    if (this.connState === "offline" && this.connErrorDetail) {
      const detail = document.createElement("div");
      detail.className = "text-[11px] text-[var(--muted)] font-normal";
      detail.textContent = this.connErrorDetail;
      connLeft.appendChild(detail);
    }
    connBar.appendChild(connLeft);

    if (this.connState === "offline") {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn-secondary btn-sm shrink-0";
      retryBtn.textContent = t("duelRetryConn", lang);
      retryBtn.addEventListener("click", () => this.ensureConnected());
      connBar.appendChild(retryBtn);
    }
    this.root.appendChild(connBar);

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
    mRow.className = "seg-bar mb-3";
    for (const mode of ALL_DUEL_MODES) {
      const active = this.draftMode === mode;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${active ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(active));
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
    iRow.className = "seg-bar seg-pill mb-3";
    (
      [
        ["type", t("duelInputType", lang)],
        ["mc", t("duelInputMc", lang)],
      ] as [DuelInputMode, string][]
    ).forEach(([val, lblTxt]) => {
      const active = this.draftInputMode === val;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${active ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(active));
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
    codeInp.maxLength = 6;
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

    const openHost = document.createElement("div");
    this.openRoomsHost = openHost;
    this.renderOpenRoomsList(openHost, lang);
    jTop.appendChild(openHost);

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

  private renderOpenRoomsList(host: HTMLElement, lang: Lang): void {
    host.replaceChildren();
    const isConnected = this.connState === "connected" && !this.busyAction;
    if (this.openRooms.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.className = "text-xs text-[var(--muted)] m-0";
      emptyMsg.textContent = t("duelNoOpenRooms", lang);
      host.appendChild(emptyMsg);
      return;
    }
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
    host.appendChild(list);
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
        if (!this.destroyed && copyCodeBtn.isConnected) copyCodeBtn.textContent = t("duelCopyCode", lang);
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
        if (!this.destroyed && copyInviteBtn.isConnected) {
          copyInviteBtn.textContent = t("duelCopyInvite", lang);
        }
      }, 1500);
    });
    codeWrap.append(lbl, badge, copyCodeBtn, copyInviteBtn);

    const leaveBtn = document.createElement("button");
    leaveBtn.type = "button";
    leaveBtn.className = "btn-danger-soft btn-sm";
    leaveBtn.textContent = t("duelLeaveBtn", lang);
    leaveBtn.addEventListener("click", () => {
      this.send({ type: "leave_room" });
      if (this.useCustomWs) {
        this.room = null;
        this.render();
      }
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
    mRow.className = "seg-bar mb-3";
    for (const mode of ALL_DUEL_MODES) {
      const active = room.mode === mode;
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = !isHost;
      b.className = `seg-btn is-sm${active ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(active));
      b.textContent = t(modeI18nKey(mode), lang);
      b.addEventListener("click", () => this.send({ type: "update_settings", mode }));
      mRow.appendChild(b);
    }
    settingsBox.appendChild(mRow);

    const iRow = document.createElement("div");
    iRow.className = "seg-bar seg-pill mb-3";
    (
      [
        ["type", t("duelInputType", lang)],
        ["mc", t("duelInputMc", lang)],
      ] as [DuelInputMode, string][]
    ).forEach(([val, lblTxt]) => {
      const active = room.inputMode === val;
      const b = document.createElement("button");
      b.type = "button";
      b.disabled = !isHost;
      b.className = `seg-btn is-sm${active ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(active));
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
      }${p.connected ? "" : " opacity-60"}`;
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

  private renderVisualStage(
    host: HTMLElement,
    room: DuelRoomState,
    lang: Lang,
    animateMap: boolean | "direct"
  ): void {
    const round = room.currentRound;
    this.destroyMap();
    host.replaceChildren();
    if (!round) return;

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
      host.appendChild(box);
      return;
    }

    if (round.kind === "ac") {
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
      host.appendChild(stage);
      return;
    }

    const country = COUNTRY_BY_CODE[round.code];
    if (!country) return;

    const showMap =
      round.kind === "map" && WORLD.loaded && Boolean(WORLD.shapes[country.code]);
    if (showMap) {
      const mapBox = document.createElement("div");
      mapBox.className = "mb-4";
      host.appendChild(mapBox);
      this.mapView = new MapView({
        container: mapBox,
        style: this.cb.getMapStyle(),
        onStyleChange: (s) => this.cb.setMapStyle(s),
        onSatFail: () => this.cb.mascot.say("satFail"),
      });
      this.mapView.show(country.code, animateMap);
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
      host.appendChild(stage);
    } else if (round.kind === "flag" || round.kind === "map") {
      const stage = document.createElement("div");
      stage.className = "flag-stage mb-4";
      stage.appendChild(renderFlagImgOrEmoji(country.code, country.name, "flag-img-lg"));
      host.appendChild(stage);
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
      host.appendChild(stage);
    }
  }

  private buildRoundEndBanner(room: DuelRoomState, lang: Lang): HTMLElement {
    const round = room.currentRound!;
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
    return banner;
  }

  private transitionPlayStageToRoundEnd(room: DuelRoomState, lang: Lang): void {
    this.renderedStageKey = `${room.code}:round_end:${room.roundIdx}`;
    this.stopRaf();
    this.clearDriveKeys();
    this.playInputEl = null;
    this.feedbackEl = null;
    this.lastClickedAnswerBtn = null;

    if (this.timerFillEl) this.timerFillEl.style.width = "0%";
    if (this.timerSecEl) this.timerSecEl.textContent = "";
    if (this.scoreboardHost) {
      this.renderScoreboard(this.scoreboardHost, room, lang);
    }

    const round = room.currentRound;
    if (round && this.visualStageHost) {
      // For map rounds, keep the already-mounted MapView intact so it never re-zooms!
      // For us / ac / tld rounds, refresh the visual stage to reveal the state label / mini map / flag.
      if (round.kind === "us" || round.kind === "ac" || round.kind === "tld") {
        this.renderVisualStage(this.visualStageHost, room, lang, false);
      }
    }

    if (this.interactionHost && round) {
      this.interactionHost.replaceChildren(this.buildRoundEndBanner(room, lang));
    }
  }

  private renderPlayStage(room: DuelRoomState, lang: Lang): void {
    this.renderedStageKey = `${room.code}:${room.status}:${room.roundIdx}`;
    this.renderedRoundKey = `${room.code}:${room.roundIdx}`;
    this.destroyMap();
    this.clearDriveKeys();
    this.root.replaceChildren();
    this.playInputEl = null;
    this.lastClickedAnswerBtn = null;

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

      const visualHost = document.createElement("div");
      this.visualStageHost = visualHost;
      this.root.appendChild(visualHost);
      // Animate zoom only when entering an active playing round; snap directly if joining mid-round_end
      this.renderVisualStage(visualHost, room, lang, room.status === "playing" ? "direct" : false);
    }

    const interHost = document.createElement("div");
    this.interactionHost = interHost;
    this.root.appendChild(interHost);

    // Round End Result Banner OR Active Answer Controls
    if (room.status === "round_end" && round) {
      interHost.appendChild(this.buildRoundEndBanner(room, lang));
    } else if (room.status === "playing" && round) {
      const fb = document.createElement("div");
      fb.className =
        "mb-3 rounded-xl px-3.5 py-2 text-xs font-bold text-[#8f2419] bg-[rgba(166,52,38,0.1)] border border-[rgba(143,36,25,0.28)]";
      fb.style.display = "none";
      this.feedbackEl = fb;
      this.refreshFeedbackUI();
      interHost.appendChild(fb);

      if (round.kind === "drive") {
        const dGrid = document.createElement("div");
        dGrid.className = "grid-2 mb-4";
        const sendDrive = (side: "L" | "R", btnEl: HTMLButtonElement) => {
          if (this.guessInFlight || Date.now() < this.cooldownUntil || this.room?.status !== "playing") {
            return;
          }
          this.lastClickedAnswerBtn = btnEl;
          this.send({ type: "guess", answer: side, lang });
        };
        const leftBtn = document.createElement("button");
        leftBtn.type = "button";
        leftBtn.className = "btn-answer";
        const lKey = document.createElement("span");
        lKey.className = "answer-key";
        lKey.textContent = "L";
        const lBody = document.createElement("span");
        lBody.className = "answer-body";
        lBody.textContent = `← ${t("driveLeft", lang)}`;
        leftBtn.append(lKey, lBody);
        leftBtn.addEventListener("click", () => sendDrive("L", leftBtn));

        const rightBtn = document.createElement("button");
        rightBtn.type = "button";
        rightBtn.className = "btn-answer";
        const rKey = document.createElement("span");
        rKey.className = "answer-key";
        rKey.textContent = "R";
        const rBody = document.createElement("span");
        rBody.className = "answer-body";
        rBody.textContent = `${t("driveRight", lang)} →`;
        rightBtn.append(rKey, rBody);
        rightBtn.addEventListener("click", () => sendDrive("R", rightBtn));

        dGrid.append(leftBtn, rightBtn);
        interHost.appendChild(dGrid);

        this.driveKeyListener = (e: KeyboardEvent) => {
          if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
          if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
          if (e.key === "l" || e.key === "L" || e.key === "ArrowLeft") sendDrive("L", leftBtn);
          else if (e.key === "r" || e.key === "R" || e.key === "ArrowRight") sendDrive("R", rightBtn);
        };
        window.addEventListener("keydown", this.driveKeyListener);
      } else if (room.inputMode === "mc" && round.options.length > 0) {
        const mcGrid = document.createElement("div");
        mcGrid.className = "grid-2 mb-4";
        round.options.forEach((optCode, idx) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn-answer";
          const kSpan = document.createElement("span");
          kSpan.className = "answer-key";
          kSpan.textContent = String.fromCharCode(65 + idx);
          const lbl = document.createElement("span");
          lbl.className = "answer-body";
          lbl.textContent = this.renderMcOptionLabel(round.kind, optCode, lang);
          b.append(kSpan, lbl);
          b.addEventListener("click", () => {
            if (this.guessInFlight || Date.now() < this.cooldownUntil || this.room?.status !== "playing") {
              return;
            }
            this.lastClickedAnswerBtn = b;
            this.send({ type: "guess", answer: optCode, lang });
          });
          mcGrid.appendChild(b);
        });
        interHost.appendChild(mcGrid);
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
          if (!val || this.guessInFlight || Date.now() < this.cooldownUntil || this.room?.status !== "playing") {
            return;
          }
          this.lastClickedAnswerBtn = null;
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
        interHost.appendChild(inputRow);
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
    leaveBtn.className = "btn-danger-soft btn-sm";
    leaveBtn.textContent = t("duelLeaveBtn", lang);
    leaveBtn.addEventListener("click", () => {
      this.send({ type: "leave_room" });
      if (this.useCustomWs) {
        this.room = null;
        this.render();
      }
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
      if (this.useCustomWs) {
        this.room = null;
        this.render();
      }
    });
    acts.append(rematchBtn, leaveBtn);
    this.root.appendChild(acts);
  }
}
