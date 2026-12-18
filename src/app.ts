import { getAccountState, initAccountSync, subscribeAccountState, teardownAccountSync } from "./accountSync";
import { AC_LESSONS } from "./data/areaCodes";
import {
  COUNTRY_BY_CODE,
  LESSONS,
  REGION_BOXES,
  flagUrl,
  getActiveCountries,
  getLessonsForRegion,
} from "./data/countries";
import { BONE_LESSONS } from "./data/bones";
import { getGlobalGdpTier, getLessonPeersForId } from "./data/countryGdp";
import { MUSCLE_LESSONS } from "./data/muscles";
import { US_STATE_LESSONS } from "./data/usStates";
import {
  applyLangToDom,
  areFlagsInterchangeable,
  countryDisplayName,
  guessCode,
  isCorrect,
  isFlagCorrect,
  regionDisplayName,
  t,
} from "./i18n";
import { MapView, WORLD, loadWorldAtlas } from "./mapEngine";
import { MascotGuide } from "./mascot";
import { AreaCodesController } from "./screens/areaCodesMode";
import { AtlasController } from "./screens/atlasMode";
import { BonesController } from "./screens/bonesMode";
import { CapitalsController } from "./screens/capitalsMode";
import { CurrenciesController } from "./screens/currenciesMode";
import { DialLangController } from "./screens/dialingLangsMode";
import { DuelController } from "./screens/duelMode";
import { GeoFactsController } from "./screens/geoFactsMode";
import { buildWelcomeVisual, type CourseVisualKind } from "./screens/courseVisuals";
import { LearnController, type LearnTopic } from "./screens/learnMode";
import { MusclesController } from "./screens/musclesMode";
import { openAuthDialog } from "./screens/authDialog";
import { openProfileDialog } from "./screens/profileDialog";
import { renderFlagImgOrEmoji, renderResultsScreen } from "./screens/resultsAnalysis";
import { UsStatesController } from "./screens/usStatesMode";
import { renderCharacterPortrait } from "./avatarCharacter";
import {
  type CourseCosmeticId,
  getEffectiveCharacter,
  getUnlockedCosmeticsSet,
} from "./cosmetics";
import {
  ALL_REGIONS,
  getActiveProfileMeta,
  getAreaCodeLearn,
  getBonesLearn,
  getCapitalsLearn,
  getCurrencyLearn,
  getDialLangLearn,
  getFlagLearnProgress,
  getGeoFactsLearn,
  getHistory,
  getLearnProgress,
  getMusclesLearn,
  getStartPrefs,
  getStoredLang,
  getStoredListMode,
  getStoredMapStyle,
  getUsStatesLearn,
  saveHistory,
  saveStartPrefs,
  saveFlagLearnProgress,
  saveLearnProgress,
  setStoredLang,
  setStoredListMode,
  setStoredMapStyle,
} from "./storage";
import type { Country, GdpFilter, Lang, ListMode, MapStyle, QuizContext, QuizRow, StartPrefs } from "./types";
import { loadUsAtlas } from "./usMapEngine";

type ScreenId =
  | "welcome"
  | "atlas"
  | "start"
  | "quiz"
  | "find"
  | "results"
  | "learn"
  | "more"
  | "cap"
  | "curr"
  | "dial"
  | "geo"
  | "us"
  | "ac"
  | "bones"
  | "muscles"
  | "duel";

type QuizCategory =
  | "map"
  | "flag"
  | "cap"
  | "curr"
  | "dial"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "bones"
  | "muscles";

type CardKind =
  | "atlas"
  | "duel"
  | "map"
  | "flag"
  | "cap"
  | "curr"
  | "dial"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "bones"
  | "muscles"
  | "profile";

function fisherYates<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fmtClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export class WorldQuizApp {
  private lang: Lang = getStoredLang();
  private mapStyle: MapStyle = getStoredMapStyle();
  private listMode: ListMode = getStoredListMode();
  private startPrefs: StartPrefs = getStartPrefs();
  private startMode: "map" | "flag" = "map";
  private activeQuizCategory: QuizCategory = "map";
  private currentScreen: ScreenId = "welcome";
  private pendingLeaveAction: (() => void) | null = null;

  private quizCtx: QuizContext | null = null;
  private quizOrder: Country[] = [];
  private quizMcChoices: string[][] = [];
  private quizIdx = 0;
  private quizRows: QuizRow[] = [];
  private quizStartMs = 0;
  private questionStartMs = 0;
  private quizTimerHandle: number | null = null;
  private quizMapView: MapView | null = null;
  private findMapView: MapView | null = null;
  private quizDraft = "";
  private showFinishConfirm = false;
  private lastResultsPayload: {
    rows: QuizRow[];
    totalMs: number;
    ctx: QuizContext;
    prevAvgPct: number | null;
    prevGamesCount: number;
    newlyUnlockedCosmetic?: CourseCosmeticId | null;
  } | null = null;

  private shellEl!: HTMLDivElement;
  private topbarEl!: HTMLElement;
  private leaveBarEl!: HTMLDivElement;
  private screens!: Record<ScreenId, HTMLDivElement>;

  private mascot: MascotGuide;
  private learnCtrl: LearnController;
  private atlasCtrl: AtlasController;
  private capCtrl: CapitalsController;
  private currCtrl: CurrenciesController;
  private dialCtrl: DialLangController;
  private geoCtrl: GeoFactsController;
  private usCtrl: UsStatesController;
  private acCtrl: AreaCodesController;
  private bonesCtrl: BonesController;
  private musclesCtrl: MusclesController;
  private duelCtrl: DuelController;

  private accountUnsub: (() => void) | null = null;
  private profileUpdateHandler = () => {
    if (!this.destroyed && this.topbarEl) this.renderTopbar();
  };
  private destroyed = false;

  constructor(mount: HTMLElement) {
    this.mascot = new MascotGuide(() => this.lang);
    this.buildShell(mount);

    this.learnCtrl = new LearnController(this.screens.learn, {
      getLang: () => this.lang,
      getListMode: () => this.listMode,
      getMapStyle: () => this.mapStyle,
      setMapStyle: (s) => this.setMapStyle(s),
      mascot: this.mascot,
      onStartTest: (opts) => {
        const list = opts.codes
          .map((c) => COUNTRY_BY_CODE[c])
          .filter((c): c is Country => Boolean(c));
        this.launchCountryQuiz(list, {
          kind: opts.kind,
          id: opts.id,
          region: opts.region,
          lessonCodes: opts.codes,
          game: opts.game,
          mode: opts.mode,
        });
      },
      onStartTopicTest: (req) => {
        const returnToLearn = () => {
          this.learnCtrl.setTopic(req.topic);
          this.show("learn");
        };
        if (req.topic === "cap") {
          if (req.kind === "lesson") this.capCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.capCtrl.startRegionTest(req.region, returnToLearn);
          this.show("cap");
        } else if (req.topic === "curr") {
          if (req.kind === "lesson") this.currCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.currCtrl.startRegionTest(req.region, returnToLearn);
          this.show("curr");
        } else if (req.topic === "dial" || req.topic === "lang") {
          if (req.kind === "lesson")
            this.dialCtrl.startLessonTest(req.lesson, req.topic, returnToLearn);
          else this.dialCtrl.startRegionTest(req.region, req.topic, returnToLearn);
          this.show("dial");
        } else if (req.topic === "tld" || req.topic === "drive" || req.topic === "sub") {
          if (req.kind === "lesson")
            this.geoCtrl.startLessonTest(req.lesson, req.topic, returnToLearn);
          else this.geoCtrl.startRegionTest(req.region, req.topic, returnToLearn);
          this.show("geo");
        } else if (req.topic === "us") {
          if (req.kind === "lesson") this.usCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.usCtrl.startRegionTest(req.regionId, returnToLearn);
          this.show("us");
        } else if (req.topic === "ac") {
          if (req.kind === "lesson") this.acCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.acCtrl.startRegionTest(req.regionId, returnToLearn);
          this.show("ac");
        } else if (req.topic === "bones") {
          if (req.kind === "lesson") this.bonesCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.bonesCtrl.startRegionTest(req.regionId, returnToLearn);
          this.show("bones");
        } else if (req.topic === "muscles") {
          if (req.kind === "lesson") this.musclesCtrl.startLessonTest(req.lesson, returnToLearn);
          else this.musclesCtrl.startRegionTest(req.regionId, returnToLearn);
          this.show("muscles");
        }
      },
      onStartFinalQuiz: (topic) => this.launchFinalQuizForTopic(topic),
      onTopicChange: () => {
        if (this.currentScreen === "learn") this.renderTopbar();
      },
    });

    this.atlasCtrl = new AtlasController(this.screens.atlas, {
      getLang: () => this.lang,
      getMapStyle: () => this.mapStyle,
      setMapStyle: (s) => this.setMapStyle(s),
      mascot: this.mascot,
      onJumpLearn: (reg, mode) => {
        this.learnCtrl.setMode(mode);
        this.show("learn");
        this.learnCtrl.openRegion(reg, mode);
      },
      onJumpCourse: (scr) => {
        if (scr === "cap" || scr === "curr" || scr === "dial" || scr === "tld") {
          this.openQuizCategory(scr);
        } else {
          this.show(scr);
        }
      },
    });

    this.capCtrl = new CapitalsController(
      this.screens.cap,
      () => this.lang,
      () => this.listMode,
      this.mascot
    );
    this.capCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "cap"));

    this.currCtrl = new CurrenciesController(
      this.screens.curr,
      () => this.lang,
      () => this.listMode,
      this.mascot
    );
    this.currCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "curr"));

    this.dialCtrl = new DialLangController(
      this.screens.dial,
      () => this.lang,
      () => this.listMode,
      this.mascot
    );
    this.dialCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "dial"));

    this.geoCtrl = new GeoFactsController(
      this.screens.geo,
      () => this.lang,
      () => this.listMode,
      this.mascot
    );
    this.geoCtrl.setQuizHeaderRenderer((host, track) => this.renderQuizSwitcher(host, track));

    this.usCtrl = new UsStatesController(this.screens.us, () => this.lang, this.mascot);
    this.usCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "us"));

    this.acCtrl = new AreaCodesController(this.screens.ac, () => this.lang, this.mascot);
    this.acCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "ac"));

    this.bonesCtrl = new BonesController(this.screens.bones, () => this.lang, this.mascot);
    this.bonesCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "bones"));

    this.musclesCtrl = new MusclesController(this.screens.muscles, () => this.lang, this.mascot);
    this.musclesCtrl.setQuizHeaderRenderer((host) => this.renderQuizSwitcher(host, "muscles"));

    this.duelCtrl = new DuelController(this.screens.duel, {
      getLang: () => this.lang,
      getMapStyle: () => this.mapStyle,
      setMapStyle: (s) => this.setMapStyle(s),
      mascot: this.mascot,
    });

    this.applyBodyLangClass();
    const inviteCode = new URLSearchParams(window.location.search).get("duel");
    if (inviteCode && inviteCode.trim()) {
      this.duelCtrl.setPendingInviteCode(inviteCode);
      this.show("duel");
    } else {
      this.show("welcome");
    }
    this.mascot.say("hello");

    initAccountSync(() => {
      if (!this.destroyed) this.handleExternalProfileChange();
    });
    this.accountUnsub = subscribeAccountState(() => {
      if (!this.destroyed && this.topbarEl) this.renderTopbar();
    });
    window.addEventListener("worldquiz:profile-updated", this.profileUpdateHandler);

    loadUsAtlas().then((ok) => {
      if (!ok || this.destroyed) return;
      if (this.currentScreen === "ac" && !this.acCtrl.isRunning()) this.acCtrl.render();
      else if (this.currentScreen === "us" && !this.usCtrl.isRunning()) this.usCtrl.render();
      else if (
        this.currentScreen === "learn" &&
        (this.learnCtrl.getTopic() === "ac" || this.learnCtrl.getTopic() === "us")
      ) {
        this.learnCtrl.render();
      }
    });

    loadWorldAtlas().then((ok) => {
      if (this.destroyed) return;
      if (!ok && this.startMode === "map") this.startMode = "flag";
      if (this.currentScreen === "start") this.renderStart();
      else if (this.currentScreen === "learn") this.learnCtrl.render();
      else if (this.currentScreen === "atlas") this.atlasCtrl.render();
      else if (this.currentScreen === "duel") this.duelCtrl.render();
    });
  }

  destroy(): void {
    this.destroyed = true;
    this.abortAllQuizzes();
    this.duelCtrl.destroy();
    this.learnCtrl.destroyMap();
    this.bonesCtrl.destroyViewport();
    this.musclesCtrl.destroyViewport();
    this.atlasCtrl.destroyMap();
    this.mascot.destroy();
    this.accountUnsub?.();
    this.accountUnsub = null;
    window.removeEventListener("worldquiz:profile-updated", this.profileUpdateHandler);
    teardownAccountSync();
    document.getElementById("auth-dialog")?.remove();
    document.getElementById("profile-dialog")?.remove();
    document.getElementById("country-detail-dialog")?.remove();
    this.shellEl.remove();
  }

  private buildShell(mount: HTMLElement): void {
    mount.replaceChildren();
    this.shellEl = document.createElement("div");
    this.shellEl.className = "app-shell";

    this.topbarEl = document.createElement("header");
    this.topbarEl.className = "topbar";
    this.shellEl.appendChild(this.topbarEl);

    this.leaveBarEl = document.createElement("div");
    this.leaveBarEl.className = "inline-confirm";
    this.leaveBarEl.style.display = "none";
    this.shellEl.appendChild(this.leaveBarEl);

    const ids: ScreenId[] = [
      "welcome",
      "atlas",
      "start",
      "quiz",
      "find",
      "results",
      "learn",
      "more",
      "cap",
      "curr",
      "dial",
      "geo",
      "us",
      "ac",
      "bones",
      "muscles",
      "duel",
    ];
    this.screens = {} as Record<ScreenId, HTMLDivElement>;
    for (const id of ids) {
      const div = document.createElement("div");
      div.id = `screen-${id}`;
      div.className = id === "atlas" ? "card atlas-card" : "card";
      this.shellEl.appendChild(div);
      this.screens[id] = div;
    }
    mount.appendChild(this.shellEl);
  }

  private isAnyQuizRunning(): boolean {
    const countryRunning =
      (this.currentScreen === "quiz" || this.currentScreen === "find") && this.quizCtx !== null;
    const capRunning = this.currentScreen === "cap" && this.capCtrl.isRunning();
    const currRunning = this.currentScreen === "curr" && this.currCtrl.isRunning();
    const dialRunning = this.currentScreen === "dial" && this.dialCtrl.isRunning();
    const geoRunning = this.currentScreen === "geo" && this.geoCtrl.isRunning();
    const usRunning = this.currentScreen === "us" && this.usCtrl.isRunning();
    const acRunning = this.currentScreen === "ac" && this.acCtrl.isRunning();
    const bonesRunning = this.currentScreen === "bones" && this.bonesCtrl.isRunning();
    const musclesRunning = this.currentScreen === "muscles" && this.musclesCtrl.isRunning();
    const duelRunning = this.currentScreen === "duel" && this.duelCtrl.isRunning();
    return (
      countryRunning ||
      capRunning ||
      currRunning ||
      dialRunning ||
      geoRunning ||
      usRunning ||
      acRunning ||
      bonesRunning ||
      musclesRunning ||
      duelRunning
    );
  }

  private navigateGuarded(action: () => void): void {
    if (!this.isAnyQuizRunning()) {
      this.leaveBarEl.style.display = "none";
      action();
      return;
    }
    this.pendingLeaveAction = action;
    this.leaveBarEl.style.display = "flex";
    this.leaveBarEl.replaceChildren();

    const msg = document.createElement("span");
    msg.className = "inline-confirm-msg";
    msg.textContent = t("leaveTitle", this.lang);

    const acts = document.createElement("div");
    acts.className = "inline-confirm-actions";
    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "btn-primary btn-sm";
    yes.textContent = t("leaveYes", this.lang);
    yes.addEventListener("click", () => {
      this.abortAllQuizzes();
      this.leaveBarEl.style.display = "none";
      const fn = this.pendingLeaveAction;
      this.pendingLeaveAction = null;
      fn?.();
    });

    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "btn-secondary btn-sm";
    keep.textContent = t("leaveKeep", this.lang);
    keep.addEventListener("click", () => {
      this.pendingLeaveAction = null;
      this.leaveBarEl.style.display = "none";
    });
    acts.append(yes, keep);
    this.leaveBarEl.append(msg, acts);
  }

  private abortAllQuizzes(includeDuel = true): void {
    if (this.quizTimerHandle) {
      window.clearInterval(this.quizTimerHandle);
      this.quizTimerHandle = null;
    }
    this.quizMapView?.destroy();
    this.quizMapView = null;
    this.findMapView?.destroy();
    this.findMapView = null;
    this.quizCtx = null;
    this.quizDraft = "";
    this.showFinishConfirm = false;
    this.capCtrl.abortRun();
    this.currCtrl.abortRun();
    this.dialCtrl.abortRun();
    this.geoCtrl.abortRun();
    this.usCtrl.abortRun();
    this.acCtrl.abortRun();
    this.bonesCtrl.abortRun();
    this.musclesCtrl.abortRun();
    if (includeDuel) this.duelCtrl.abortRun();
  }

  private setLang(lang: Lang): void {
    if (this.currentScreen === "quiz") {
      const activeInput = this.shellEl.querySelector<HTMLInputElement>("input.text-input");
      if (activeInput) this.quizDraft = activeInput.value;
    }
    this.lang = lang;
    setStoredLang(lang);
    this.applyBodyLangClass();
    this.mascot.updateLang(lang);
    this.renderTopbar();
    applyLangToDom(this.shellEl, lang);
    this.rerenderActiveScreen();
  }

  private applyBodyLangClass(): void {
    document.body.classList.toggle("lang-ja", this.lang === "ja");
    document.documentElement.lang = this.lang;
  }

  private setMapStyle(style: MapStyle): void {
    this.mapStyle = style;
    setStoredMapStyle(style);
  }

  private setListMode(mode: ListMode): void {
    this.listMode = mode;
    setStoredListMode(mode);
  }

  private handleExternalProfileChange(): void {
    this.abortAllQuizzes(false);
    this.lang = getStoredLang();
    this.mapStyle = getStoredMapStyle();
    this.listMode = getStoredListMode();
    this.startPrefs = getStartPrefs();
    this.applyBodyLangClass();
    this.mascot.updateLang(this.lang);
    this.renderTopbar();
    applyLangToDom(this.shellEl, this.lang);
    if (this.currentScreen === "quiz" || this.currentScreen === "find") {
      this.show("start");
    } else {
      this.rerenderActiveScreen();
    }
  }

  show(id: ScreenId): void {
    if (id !== "quiz" && id !== "find") {
      this.quizMapView?.destroy();
      this.quizMapView = null;
      this.findMapView?.destroy();
      this.findMapView = null;
    }
    if (id !== "learn") this.learnCtrl.destroyMap();
    if (id !== "bones") this.bonesCtrl.destroyViewport();
    if (id !== "muscles") this.musclesCtrl.destroyViewport();
    if (id !== "atlas") this.atlasCtrl.destroyMap();
    if (id !== "duel") this.duelCtrl.onLeave();

    this.currentScreen = id;
    this.shellEl.classList.toggle("is-atlas", id === "atlas");
    for (const [k, el] of Object.entries(this.screens)) {
      el.classList.toggle("active", k === id);
    }
    this.renderTopbar();

    if (id === "welcome") this.renderWelcome();
    else if (id === "atlas") {
      this.mascot.say("hub");
      this.atlasCtrl.render();
    } else if (id === "duel") {
      this.mascot.say("hub");
      this.duelCtrl.onEnter();
    } else if (id === "start") this.renderStart();
    else if (id === "learn") {
      this.mascot.say("learn");
      this.learnCtrl.render();
    } else if (id === "cap") {
      this.mascot.say("hub");
      this.capCtrl.render();
    } else if (id === "curr") {
      this.mascot.say("hub");
      this.currCtrl.render();
    } else if (id === "dial") {
      this.mascot.say("hub");
      this.dialCtrl.render();
    } else if (id === "geo") {
      this.mascot.say("hub");
      this.geoCtrl.render();
    } else if (id === "us") {
      this.mascot.say("hub");
      this.usCtrl.render();
    } else if (id === "ac") {
      this.mascot.say("hub");
      this.acCtrl.render();
    } else if (id === "bones") {
      this.mascot.say("hub");
      this.bonesCtrl.render();
    } else if (id === "muscles") {
      this.mascot.say("hub");
      this.musclesCtrl.render();
    } else if (id === "more") {
      this.show("cap");
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  private rerenderActiveScreen(): void {
    if (this.currentScreen === "welcome") this.renderWelcome();
    else if (this.currentScreen === "atlas") this.atlasCtrl.render();
    else if (this.currentScreen === "duel") this.duelCtrl.render();
    else if (this.currentScreen === "start") this.renderStart();
    else if (this.currentScreen === "quiz") this.renderTypeQuiz();
    else if (this.currentScreen === "find") this.renderFindPrompt();
    else if (this.currentScreen === "results") this.renderResults();
    else if (this.currentScreen === "learn") this.learnCtrl.render();
    else if (this.currentScreen === "cap") this.capCtrl.render();
    else if (this.currentScreen === "curr") this.currCtrl.render();
    else if (this.currentScreen === "dial") this.dialCtrl.render();
    else if (this.currentScreen === "geo") this.geoCtrl.render();
    else if (this.currentScreen === "us") this.usCtrl.render();
    else if (this.currentScreen === "ac") this.acCtrl.render();
    else if (this.currentScreen === "bones") this.bonesCtrl.render();
    else if (this.currentScreen === "muscles") this.musclesCtrl.render();
  }

  private openQuizCategory(cat: QuizCategory): void {
    this.activeQuizCategory = cat;
    if (cat === "map") {
      this.startMode = WORLD.failed ? "flag" : "map";
      this.show("start");
    } else if (cat === "flag") {
      this.startMode = "flag";
      this.show("start");
    } else if (cat === "cap") {
      this.capCtrl.openQuickQuiz();
      this.show("cap");
    } else if (cat === "curr") {
      this.currCtrl.openQuickQuiz();
      this.show("curr");
    } else if (cat === "dial") {
      this.dialCtrl.openQuickQuiz();
      this.show("dial");
    } else if (cat === "tld" || cat === "drive" || cat === "sub") {
      this.geoCtrl.openQuickQuiz(cat);
      this.show("geo");
    } else if (cat === "us") {
      this.usCtrl.openQuickQuiz();
      this.show("us");
    } else if (cat === "ac") {
      this.acCtrl.openQuickQuiz();
      this.show("ac");
    } else if (cat === "bones") {
      this.bonesCtrl.openQuickQuiz();
      this.show("bones");
    } else {
      this.musclesCtrl.openQuickQuiz();
      this.show("muscles");
    }
  }

  private launchFinalQuizForTopic(topic: LearnTopic): void {
    if (topic === "map" || topic === "flag") {
      const all = getActiveCountries(this.listMode);
      const isMap = topic === "map" && !WORLD.failed;
      const finalGame = isMap
        ? WORLD.loaded
          ? this.startPrefs.game
          : this.startPrefs.game === "click"
            ? "type"
            : this.startPrefs.game
        : this.startPrefs.flagGame || "type";
      this.launchCountryQuiz(all, {
        kind: "free",
        game: finalGame,
        mode: isMap ? "map" : "flag",
      });
      return;
    }
    const returnToLearn = () => {
      this.learnCtrl.setTopic(topic);
      this.show("learn");
    };
    if (topic === "cap") {
      this.capCtrl.startFinalQuiz(returnToLearn);
      this.show("cap");
    } else if (topic === "curr") {
      this.currCtrl.startFinalQuiz(returnToLearn);
      this.show("curr");
    } else if (topic === "dial" || topic === "lang") {
      this.dialCtrl.startFinalQuiz(topic, returnToLearn);
      this.show("dial");
    } else if (topic === "tld" || topic === "drive" || topic === "sub") {
      this.geoCtrl.startFinalQuiz(topic, returnToLearn);
      this.show("geo");
    } else if (topic === "us") {
      this.usCtrl.startFinalQuiz(returnToLearn);
      this.show("us");
    } else if (topic === "ac") {
      this.acCtrl.startFinalQuiz(returnToLearn);
      this.show("ac");
    } else if (topic === "bones") {
      this.bonesCtrl.startFinalQuiz(returnToLearn);
      this.show("bones");
    } else {
      this.musclesCtrl.startFinalQuiz(returnToLearn);
      this.show("muscles");
    }
  }

  private renderQuizSwitcher(container: HTMLElement, active: QuizCategory): void {
    const bar = document.createElement("div");
    bar.className = "learn-topic-bar mb-4";
    const items: [QuizCategory, string][] = [
      ["map", t("quizTypeMap", this.lang)],
      ["flag", t("quizTypeFlags", this.lang)],
      ["cap", t("quizTypeCapitals", this.lang)],
      ["curr", t("quizTypeCurrencies", this.lang)],
      ["dial", t("quizTypeDialLang", this.lang)],
      ["tld", t("quizTypeDomains", this.lang)],
      ["drive", t("quizTypeDriving", this.lang)],
      ["sub", t("quizTypeSubregions", this.lang)],
      ["us", t("quizTypeUsStates", this.lang)],
      ["ac", t("quizTypeAreaCodes", this.lang)],
      ["bones", t("quizTypeBones", this.lang)],
      ["muscles", t("quizTypeMuscles", this.lang)],
    ];
    for (const [cat, label] of items) {
      const isAct = active === cat;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = label;
      b.addEventListener("click", () => {
        this.openQuizCategory(cat);
      });
      bar.appendChild(b);
    }
    container.appendChild(bar);
  }

  private createSvgIcon(paths: string[], cls = ""): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.85");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    if (cls) svg.setAttribute("class", cls);
    for (const d of paths) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    }
    return svg;
  }

  private renderTopbar(): void {
    this.topbarEl.replaceChildren();

    const left = document.createElement("div");
    left.className = "topbar-left";
    const brandBtn = document.createElement("button");
    brandBtn.type = "button";
    brandBtn.className = "topbar-brand";
    brandBtn.title = t("navHomeClean", this.lang);
    brandBtn.setAttribute("aria-label", t("navHomeClean", this.lang));
    const brandEmblem = document.createElement("span");
    brandEmblem.className = "topbar-brand-emblem";
    brandEmblem.appendChild(
      this.createSvgIcon([
        "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
        "M2 12h20",
        "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z",
      ])
    );
    const brandText = document.createElement("span");
    brandText.className = "topbar-brand-text";
    brandText.textContent = t("navBrand", this.lang);
    brandBtn.append(brandEmblem, brandText);
    brandBtn.addEventListener("click", () => {
      this.navigateGuarded(() => this.show("welcome"));
    });
    left.appendChild(brandBtn);

    const seg = document.createElement("nav");
    seg.className = "topbar-seg";
    seg.setAttribute("aria-label", t("appTitle", this.lang));

    const isQuizScreen =
      this.currentScreen === "start" ||
      this.currentScreen === "quiz" ||
      this.currentScreen === "find" ||
      this.currentScreen === "results" ||
      this.currentScreen === "cap" ||
      this.currentScreen === "curr" ||
      this.currentScreen === "dial" ||
      this.currentScreen === "geo" ||
      this.currentScreen === "us" ||
      this.currentScreen === "ac" ||
      this.currentScreen === "bones" ||
      this.currentScreen === "muscles";

    const items = [
      {
        label: t("navHomeClean", this.lang),
        active: this.currentScreen === "welcome",
        onClick: () => this.navigateGuarded(() => this.show("welcome")),
      },
      {
        label: t("navAtlas", this.lang),
        active: this.currentScreen === "atlas",
        onClick: () => this.navigateGuarded(() => this.show("atlas")),
      },
      {
        label: t("navQuizzes", this.lang),
        active: isQuizScreen,
        onClick: () => this.navigateGuarded(() => this.openQuizCategory(this.activeQuizCategory)),
      },
      {
        label: t("navLearn", this.lang),
        active: this.currentScreen === "learn",
        onClick: () => this.navigateGuarded(() => this.show("learn")),
      },
      {
        label: t("navDuel", this.lang),
        active: this.currentScreen === "duel",
        onClick: () => this.navigateGuarded(() => this.show("duel")),
      },
    ];

    for (const item of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `nav-pill ${item.active ? "active" : ""}`;
      if (item.active) b.setAttribute("aria-current", "page");
      b.textContent = item.label;
      b.addEventListener("click", item.onClick);
      seg.appendChild(b);
    }

    const right = document.createElement("div");
    right.className = "topbar-right";
    const acc = getAccountState();

    if (acc.status !== "signed_in") {
      const authBtn = document.createElement("button");
      authBtn.type = "button";
      authBtn.className = "nav-ghost nav-auth-btn";
      authBtn.title = t("navAuth", this.lang);
      const authIcon = this.createSvgIcon(
        [
          "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4",
          "M10 17l5-5-5-5",
          "M15 12H3",
        ],
        "nav-auth-icon"
      );
      const authLbl = document.createElement("span");
      authLbl.className = "nav-auth-label";
      authLbl.textContent = t("navAuth", this.lang);
      authBtn.append(authIcon, authLbl);
      authBtn.addEventListener("click", () =>
        openAuthDialog(this.lang, "signup", () => this.handleExternalProfileChange())
      );
      right.appendChild(authBtn);
    }

    const profBtn = document.createElement("button");
    profBtn.type = "button";
    profBtn.className = "nav-ghost nav-profile-btn";
    profBtn.title = t("profileTitle", this.lang);

    const charPortrait = renderCharacterPortrait(
      getEffectiveCharacter(getActiveProfileMeta()),
      { size: "xs" }
    );
    profBtn.appendChild(charPortrait);

    if (acc.status === "signed_in") {
      const dot = document.createElement("span");
      dot.className = "nav-profile-dot";
      dot.setAttribute("aria-hidden", "true");
      profBtn.appendChild(dot);
    }

    const profLabel = document.createElement("span");
    profLabel.className = "nav-profile-label";
    profLabel.textContent =
      acc.status === "signed_in" && acc.username ? acc.username : t("navProfile", this.lang);
    profBtn.appendChild(profLabel);

    profBtn.addEventListener("click", () =>
      openProfileDialog(this.lang, () => this.handleExternalProfileChange())
    );
    right.appendChild(profBtn);
    this.topbarEl.append(left, seg, right);
  }

  private globeSvg(): string {
    return `<svg class="globe-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/>
      <ellipse cx="12" cy="12" rx="4.5" ry="10"/>
      <path d="M2 12h20M4.5 7h15M4.5 17h15"/>
    </svg>`;
  }

  private cardSvg(kind: CardKind): string {
    switch (kind) {
      case "atlas":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;
      case "duel":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
      case "map":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`;
      case "flag":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`;
      case "cap":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/><path d="M9 11h.01M15 11h.01"/></svg>`;
      case "curr":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-5 0c0 2 5 2 5 4.5a2.5 2.5 0 0 1-5 0"/><line x1="12" y1="5.5" x2="12" y2="18.5"/></svg>`;
      case "dial":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1"/><path d="M22 22l-5-10-5 10M14 18h6"/></svg>`;
      case "tld":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>`;
      case "drive":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M3.5 10.5h17M12 14.5v6"/></svg>`;
      case "sub":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M16.24 7.76l-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z"/></svg>`;
      case "us":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
      case "ac":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9h2M14 9h2M8 13h2M14 13h2M8 17h8"/></svg>`;
      case "bones":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z"/></svg>`;
      case "muscles":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12.4 3.5a2.5 2.5 0 0 1 3.4 1.1l1.2 2.4c.5 1 .2 2.2-.7 2.8l-1.3.9c2.5.7 4.4 2.8 4.4 5.4a4.9 4.9 0 0 1-5 4.9H7.5A3.5 3.5 0 0 1 4 17.5V11c0-2.8 1.6-5.2 4-6.4L9.2 4a2.5 2.5 0 0 1 3.2-.5Z"/><path d="M8.5 15.5c1.5-1.5 4.2-1.5 5.8-.2"/></svg>`;
      case "profile":
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>`;
    }
  }

  private renderWelcome(): void {
    const el = this.screens.welcome;
    el.replaceChildren();

    const head = document.createElement("div");
    head.className = "welcome-head";
    const titleWrap = document.createElement("div");
    const h1 = document.createElement("h1");
    h1.className = "m-0";
    const iconHolder = document.createElement("span");
    iconHolder.innerHTML = this.globeSvg();
    const titleTxt = document.createElement("span");
    titleTxt.textContent = t("welcomeTitle", this.lang);
    h1.append(iconHolder.firstElementChild || iconHolder, titleTxt);

    const sub = document.createElement("div");
    sub.className = "welcome-subtitle";
    sub.textContent =
      this.lang === "ja"
        ? "世界地図・国旗・首都・通貨・米国州・人体解剖図をひとつのスタジオで学習"
        : "World Geography · Flags & Capitals · U.S. States · Human Anatomy";
    titleWrap.append(h1, sub);

    const langToggle = document.createElement("div");
    langToggle.className = "seg-bar seg-pill shrink-0";
    (["en", "ja"] as Lang[]).forEach((l) => {
      const isAct = this.lang === l;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = l === "en" ? "English" : "日本語";
      b.addEventListener("click", () => this.setLang(l));
      langToggle.appendChild(b);
    });
    head.append(titleWrap, langToggle);
    el.appendChild(head);

    const learnProg = getLearnProgress();
    const flagLearnProg = getFlagLearnProgress();
    const totalMapLessons = ALL_REGIONS.reduce(
      (s, r) => s + getLessonsForRegion(r, this.listMode).length,
      0
    );
    const doneMapLessons = ALL_REGIONS.reduce(
      (s, r) =>
        s +
        getLessonsForRegion(r, this.listMode).filter((l) => learnProg.lessons[l.id]?.ok).length,
      0
    );
    const doneFlagLessons = ALL_REGIONS.reduce(
      (s, r) =>
        s +
        getLessonsForRegion(r, this.listMode).filter((l) => flagLearnProg.lessons[l.id]?.ok)
          .length,
      0
    );
    const capLearn = getCapitalsLearn();
    const doneCapLessons = LESSONS.filter((l) => capLearn.lessons[l.id]?.passed).length;
    const currLearn = getCurrencyLearn();
    const doneCurrLessons = LESSONS.filter((l) => currLearn.lessons[l.id]?.passed).length;
    const dlLearn = getDialLangLearn();
    const doneDlLessons = LESSONS.reduce(
      (s, l) =>
        s +
        (dlLearn.lessons[`dial:${l.id}`]?.passed ? 1 : 0) +
        (dlLearn.lessons[`lang:${l.id}`]?.passed ? 1 : 0),
      0
    );
    const acLearn = getAreaCodeLearn();
    const doneAcLessons = AC_LESSONS.filter((l) => acLearn.lessons[l.id]?.passed).length;
    const geoLearn = getGeoFactsLearn();
    const doneTldLessons = LESSONS.filter((l) => geoLearn.lessons[`tld:${l.id}`]?.passed).length;
    const doneDriveLessons = LESSONS.filter((l) => geoLearn.lessons[`drive:${l.id}`]?.passed).length;
    const doneSubLessons = LESSONS.filter((l) => geoLearn.lessons[`sub:${l.id}`]?.passed).length;
    const usLearn = getUsStatesLearn();
    const doneUsLessons = US_STATE_LESSONS.filter((l) => usLearn.lessons[l.id]?.passed).length;
    const bonesLearn = getBonesLearn();
    const doneBonesLessons = BONE_LESSONS.filter((l) => bonesLearn.lessons[l.id]?.passed).length;
    const musclesLearn = getMusclesLearn();
    const doneMusclesLessons = MUSCLE_LESSONS.filter((l) => musclesLearn.lessons[l.id]?.passed).length;

    const cardsData: {
      kind: CourseVisualKind;
      icon: string;
      title: string;
      desc: string;
      progress: { done: number; total: number } | null;
      featured?: boolean;
      actions: { label: string; primary: boolean; onClick: () => void }[];
    }[] = [
      {
        kind: "atlas",
        icon: this.cardSvg("atlas"),
        title: t("cardAtlasTitle", this.lang),
        desc: t("cardAtlasDesc", this.lang),
        progress: null,
        featured: true,
        actions: [
          {
            label: t("btnExplore", this.lang),
            primary: true,
            onClick: () => this.show("atlas"),
          },
        ],
      },
      {
        kind: "duel",
        icon: this.cardSvg("duel"),
        title: t("cardDuelTitle", this.lang),
        desc: t("cardDuelDesc", this.lang),
        progress: null,
        featured: true,
        actions: [
          {
            label: t("btnDuelOpen", this.lang),
            primary: true,
            onClick: () => this.show("duel"),
          },
        ],
      },
      {
        kind: "map",
        icon: this.cardSvg("map"),
        title: t("cardMapTitle", this.lang),
        desc: t("cardMapDesc", this.lang),
        progress: { done: doneMapLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("map"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setMode("map");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "flag",
        icon: this.cardSvg("flag"),
        title: t("cardFlagTitle", this.lang),
        desc: t("cardFlagDesc", this.lang),
        progress: { done: doneFlagLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("flag"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setMode("flag");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "cap",
        icon: this.cardSvg("cap"),
        title: t("cardCapTitle", this.lang),
        desc: t("cardCapDesc", this.lang),
        progress: { done: doneCapLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("cap"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("cap");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "curr",
        icon: this.cardSvg("curr"),
        title: t("cardCurrTitle", this.lang),
        desc: t("cardCurrDesc", this.lang),
        progress: { done: doneCurrLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("curr"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("curr");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "dial",
        icon: this.cardSvg("dial"),
        title: t("cardDialTitle", this.lang),
        desc: t("cardDialDesc", this.lang),
        progress: { done: doneDlLessons, total: LESSONS.length * 2 },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("dial"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("dial");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "tld",
        icon: this.cardSvg("tld"),
        title: t("cardTldTitle", this.lang),
        desc: t("cardTldDesc", this.lang),
        progress: { done: doneTldLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("tld"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("tld");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "drive",
        icon: this.cardSvg("drive"),
        title: t("cardDriveTitle", this.lang),
        desc: t("cardDriveDesc", this.lang),
        progress: { done: doneDriveLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("drive"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("drive");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "sub",
        icon: this.cardSvg("sub"),
        title: t("cardSubTitle", this.lang),
        desc: t("cardSubDesc", this.lang),
        progress: { done: doneSubLessons, total: totalMapLessons },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("sub"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("sub");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "us",
        icon: this.cardSvg("us"),
        title: t("cardUsTitle", this.lang),
        desc: t("cardUsDesc", this.lang),
        progress: { done: doneUsLessons, total: US_STATE_LESSONS.length },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("us"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("us");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "ac",
        icon: this.cardSvg("ac"),
        title: t("cardAcTitle", this.lang),
        desc: t("cardAcDesc", this.lang),
        progress: { done: doneAcLessons, total: AC_LESSONS.length },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("ac"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("ac");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "bones",
        icon: this.cardSvg("bones"),
        title: t("cardBonesTitle", this.lang),
        desc: t("cardBonesDesc", this.lang),
        progress: { done: doneBonesLessons, total: BONE_LESSONS.length },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("bones"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("bones");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "muscles",
        icon: this.cardSvg("muscles"),
        title: t("cardMusclesTitle", this.lang),
        desc: t("cardMusclesDesc", this.lang),
        progress: { done: doneMusclesLessons, total: MUSCLE_LESSONS.length },
        actions: [
          {
            label: t("btnQuiz", this.lang),
            primary: true,
            onClick: () => this.openQuizCategory("muscles"),
          },
          {
            label: t("btnLearn", this.lang),
            primary: false,
            onClick: () => {
              this.learnCtrl.setTopic("muscles");
              this.show("learn");
            },
          },
        ],
      },
      {
        kind: "profile",
        icon: this.cardSvg("profile"),
        title: t("cardProfileTitle", this.lang),
        desc: t("cardProfileDesc", this.lang),
        progress: null,
        actions: [
          {
            label: t("btnOpen", this.lang),
            primary: false,
            onClick: () =>
              openProfileDialog(this.lang, () => this.handleExternalProfileChange()),
          },
        ],
      },
    ];

    const featuredCards = cardsData.filter((c) => c.featured);
    const regularCards = cardsData.filter((c) => !c.featured);

    const buildCardEl = (c: (typeof cardsData)[number]) => {
      const card = document.createElement("div");
      card.className = `welcome-card ${c.featured ? "welcome-card-featured-pair" : ""}`;

      card.appendChild(buildWelcomeVisual(c.kind, this.lang));

      const bodyShell = document.createElement("div");
      bodyShell.className = "welcome-card-body";

      const top = document.createElement("div");
      top.className = "welcome-card-top";
      const tile = document.createElement("div");
      tile.className = "icon-tile";
      tile.setAttribute("aria-hidden", "true");
      tile.innerHTML = c.icon;
      const bodyWrap = document.createElement("div");
      const h3 = document.createElement("h3");
      h3.textContent = c.title;
      const p = document.createElement("p");
      p.textContent = c.desc;
      bodyWrap.append(h3, p);
      top.append(tile, bodyWrap);
      bodyShell.appendChild(top);

      if (c.progress && c.progress.done > 0) {
        const pWrap = document.createElement("div");
        const pct = Math.round((c.progress.done / Math.max(1, c.progress.total)) * 100);
        const pLbl = document.createElement("div");
        pLbl.className = "text-xs text-[var(--muted)] mb-1 tabular-nums";
        pLbl.textContent = t("masteredProgress", this.lang, {
          done: c.progress.done,
          total: c.progress.total,
        });
        const track = document.createElement("div");
        track.className = "progress-track";
        const fill = document.createElement("div");
        fill.className = "progress-fill";
        fill.style.width = `${pct}%`;
        track.appendChild(fill);
        pWrap.append(pLbl, track);
        bodyShell.appendChild(pWrap);
      }

      const actRow = document.createElement("div");
      actRow.className = "welcome-actions";
      for (const a of c.actions) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = a.primary ? "btn-primary btn-sm" : "btn-secondary btn-sm";
        b.textContent = a.label;
        b.addEventListener("click", a.onClick);
        actRow.appendChild(b);
      }
      bodyShell.appendChild(actRow);
      card.appendChild(bodyShell);
      return card;
    };

    if (featuredCards.length > 0) {
      const featRow = document.createElement("div");
      featRow.className = "grid-2 mb-4";
      for (const c of featuredCards) featRow.appendChild(buildCardEl(c));
      el.appendChild(featRow);
    }

    const grid = document.createElement("div");
    grid.className = "grid-2";
    for (const c of regularCards) {
      grid.appendChild(buildCardEl(c));
    }
    el.appendChild(grid);
  }

  private renderStart(): void {
    const el = this.screens.start;
    el.replaceChildren();
    const isMap = this.startMode === "map" && !WORLD.failed;

    const h = document.createElement("h1");
    const iconHolder = document.createElement("span");
    iconHolder.innerHTML = this.globeSvg();
    const titleSpan = document.createElement("span");
    titleSpan.textContent = t(isMap ? "startMapTitle" : "startFlagTitle", this.lang);
    h.append(iconHolder.firstElementChild || iconHolder, titleSpan);
    el.appendChild(h);

    this.renderQuizSwitcher(el, isMap ? "map" : "flag");

    if (!isMap) {
      const learnBar = document.createElement("div");
      learnBar.className = "mb-4";
      const learnFlagsBtn = document.createElement("button");
      learnFlagsBtn.type = "button";
      learnFlagsBtn.className = "btn-secondary btn-sm";
      learnFlagsBtn.textContent = t("btnLearnFlags", this.lang);
      learnFlagsBtn.addEventListener("click", () => {
        this.learnCtrl.setMode("flag");
        this.show("learn");
      });
      learnBar.appendChild(learnFlagsBtn);
      el.appendChild(learnBar);
    }

    const langPanel = document.createElement("div");
    langPanel.className = "glass-panel mb-4";
    const langH = document.createElement("h2");
    langH.textContent = t("optLang", this.lang);
    langPanel.appendChild(langH);
    const langRow = document.createElement("div");
    langRow.className = "chip-row";
    (["en", "ja"] as Lang[]).forEach((l) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "startLang";
      inp.checked = this.lang === l;
      inp.addEventListener("change", () => this.setLang(l));
      const sp = document.createElement("span");
      sp.textContent = l === "en" ? "English" : "日本語";
      lbl.append(inp, sp);
      langRow.appendChild(lbl);
    });
    langPanel.appendChild(langRow);
    el.appendChild(langPanel);

    const grid = document.createElement("div");
    grid.className = "grid-2 mb-4";

    let selectedLine!: HTMLDivElement;
    let statusLine!: HTMLSpanElement;
    let startBtn!: HTMLButtonElement;

    const getPool = (): Country[] => {
      const gdpF = this.startPrefs.gdpFilter ?? "all";
      const active = getActiveCountries(this.listMode).filter(
        (c) =>
          this.startPrefs.regions.includes(c.region) &&
          (gdpF === "all" || getGlobalGdpTier(c.code, this.listMode) === gdpF)
      );
      if (isMap && this.startPrefs.game === "click" && WORLD.loaded) {
        return active.filter((c) => Boolean(WORLD.shapes[c.code]));
      }
      return active;
    };

    const updateCountSummary = () => {
      const pool = getPool();
      const countTxt = t("countriesSelected", this.lang, { n: pool.length });
      selectedLine.textContent = countTxt;
      statusLine.textContent =
        isMap && !WORLD.loaded
          ? WORLD.failed
            ? t("mapFailed", this.lang)
            : t("mapLoading", this.lang)
          : countTxt;
      const mapAttemptDone = WORLD.loaded || WORLD.failed || !isMap;
      startBtn.disabled = !mapAttemptDone || pool.length === 0;
    };

    const gamePanel = document.createElement("div");
    gamePanel.className = "glass-panel";
    const gH = document.createElement("h2");
    gH.textContent = t("optGame", this.lang);
    gamePanel.appendChild(gH);
    const gRow = document.createElement("div");
    gRow.className = "chip-row";
    if (isMap) {
      (["type", "mc", "click"] as const).forEach((g) => {
        const lbl = document.createElement("label");
        lbl.className = "choice-chip";
        const inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "startGame";
        inp.checked = this.startPrefs.game === g;
        inp.disabled = g === "click" && !WORLD.loaded;
        inp.addEventListener("change", () => {
          this.startPrefs.game = g;
          saveStartPrefs(this.startPrefs);
          updateCountSummary();
        });
        const sp = document.createElement("span");
        sp.textContent =
          g === "type" ? t("optType", this.lang) : g === "mc" ? t("optMc", this.lang) : t("optClick", this.lang);
        lbl.append(inp, sp);
        gRow.appendChild(lbl);
      });
    } else {
      const curFlagGame = this.startPrefs.flagGame === "mc" ? "mc" : "type";
      (["type", "mc"] as const).forEach((g) => {
        const lbl = document.createElement("label");
        lbl.className = "choice-chip";
        const inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "startFlagGame";
        inp.checked = curFlagGame === g;
        inp.addEventListener("change", () => {
          this.startPrefs.flagGame = g;
          saveStartPrefs(this.startPrefs);
          updateCountSummary();
        });
        const sp = document.createElement("span");
        sp.textContent = g === "type" ? t("optType", this.lang) : t("optMc", this.lang);
        lbl.append(inp, sp);
        gRow.appendChild(lbl);
      });
    }
    gamePanel.appendChild(gRow);
    grid.appendChild(gamePanel);

    if (isMap) {
      const stylePanel = document.createElement("div");
      stylePanel.className = "glass-panel";
      const sH = document.createElement("h2");
      sH.textContent = t("optMapStyle", this.lang);
      stylePanel.appendChild(sH);
      const sRow = document.createElement("div");
      sRow.className = "chip-row";
      (["illustrated", "satellite"] as MapStyle[]).forEach((st) => {
        const lbl = document.createElement("label");
        lbl.className = "choice-chip";
        const inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "startMapStyle";
        inp.checked = this.mapStyle === st;
        inp.addEventListener("change", () => this.setMapStyle(st));
        const sp = document.createElement("span");
        sp.textContent =
          st === "illustrated" ? t("optIllustrated", this.lang) : t("optSatellite", this.lang);
        lbl.append(inp, sp);
        sRow.appendChild(lbl);
      });
      stylePanel.appendChild(sRow);
      grid.appendChild(stylePanel);
    }

    const regPanel = document.createElement("div");
    regPanel.className = "glass-panel";
    const regHead = document.createElement("div");
    regHead.className = "flex items-center justify-between gap-2 mb-2";
    const rH = document.createElement("h2");
    rH.className = "m-0";
    rH.textContent = t("optRegions", this.lang);
    const regQuick = document.createElement("div");
    regQuick.className = "flex gap-1.5";
    const bAll = document.createElement("button");
    bAll.type = "button";
    bAll.className = "btn-utility";
    bAll.textContent = t("optSelectAll", this.lang);
    const bNone = document.createElement("button");
    bNone.type = "button";
    bNone.className = "btn-utility";
    bNone.textContent = t("optSelectNone", this.lang);
    regQuick.append(bAll, bNone);
    regHead.append(rH, regQuick);
    regPanel.appendChild(regHead);

    const regRow = document.createElement("div");
    regRow.className = "chip-row mb-2";
    const regCheckboxes: HTMLInputElement[] = [];
    for (const reg of ALL_REGIONS) {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = this.startPrefs.regions.includes(reg);
      inp.addEventListener("change", () => {
        if (inp.checked) {
          if (!this.startPrefs.regions.includes(reg)) this.startPrefs.regions.push(reg);
        } else {
          this.startPrefs.regions = this.startPrefs.regions.filter((r) => r !== reg);
        }
        saveStartPrefs(this.startPrefs);
        updateCountSummary();
      });
      regCheckboxes.push(inp);
      const sp = document.createElement("span");
      sp.textContent = regionDisplayName(reg, this.lang);
      lbl.append(inp, sp);
      regRow.appendChild(lbl);
    }
    bAll.addEventListener("click", () => {
      this.startPrefs.regions = [...ALL_REGIONS];
      regCheckboxes.forEach((cb) => {
        cb.checked = true;
      });
      saveStartPrefs(this.startPrefs);
      updateCountSummary();
    });
    bNone.addEventListener("click", () => {
      this.startPrefs.regions = [];
      regCheckboxes.forEach((cb) => {
        cb.checked = false;
      });
      saveStartPrefs(this.startPrefs);
      updateCountSummary();
    });
    regPanel.appendChild(regRow);

    selectedLine = document.createElement("div");
    selectedLine.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
    regPanel.appendChild(selectedLine);
    grid.appendChild(regPanel);

    const listPanel = document.createElement("div");
    listPanel.className = "glass-panel space-y-4";
    const listWrap = document.createElement("div");
    const lH = document.createElement("h2");
    lH.textContent = t("optList", this.lang);
    listWrap.appendChild(lH);
    const listRow = document.createElement("div");
    listRow.className = "chip-row";
    (
      [
        ["193", t("list193", this.lang)],
        ["195", t("list195", this.lang)],
        ["197", t("list197", this.lang)],
      ] as [ListMode, string][]
    ).forEach(([val, lblTxt]) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "startList";
      inp.checked = this.listMode === val;
      inp.addEventListener("change", () => {
        this.setListMode(val);
        updateCountSummary();
      });
      const sp = document.createElement("span");
      sp.textContent = lblTxt;
      lbl.append(inp, sp);
      listRow.appendChild(lbl);
    });
    listWrap.appendChild(listRow);
    listPanel.appendChild(listWrap);

    const cntWrap = document.createElement("div");
    const cH = document.createElement("h2");
    cH.textContent = t("optCount", this.lang);
    cntWrap.appendChild(cH);
    const cntRow = document.createElement("div");
    cntRow.className = "chip-row";
    [10, 25, 50, 0].forEach((n) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "startCount";
      inp.checked = this.startPrefs.count === n;
      inp.addEventListener("change", () => {
        this.startPrefs.count = n;
        saveStartPrefs(this.startPrefs);
      });
      const sp = document.createElement("span");
      sp.textContent = n === 0 ? t("countAll", this.lang) : String(n);
      lbl.append(inp, sp);
      cntRow.appendChild(lbl);
    });
    cntWrap.appendChild(cntRow);
    listPanel.appendChild(cntWrap);

    const gdpWrap = document.createElement("div");
    const gdpH = document.createElement("h2");
    gdpH.textContent = t("optGdpFilter", this.lang);
    gdpWrap.appendChild(gdpH);
    const gdpRow = document.createElement("div");
    gdpRow.className = "chip-row";
    const curGdp = this.startPrefs.gdpFilter ?? "all";
    (
      [
        ["all", t("gdpAll", this.lang)],
        [1, t("gdpTier1", this.lang)],
        [2, t("gdpTier2", this.lang)],
        [3, t("gdpTier3", this.lang)],
      ] as [GdpFilter, string][]
    ).forEach(([val, lblTxt]) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "startGdpFilter";
      inp.checked = curGdp === val;
      inp.addEventListener("change", () => {
        this.startPrefs.gdpFilter = val;
        saveStartPrefs(this.startPrefs);
        updateCountSummary();
      });
      const sp = document.createElement("span");
      sp.textContent = lblTxt;
      lbl.append(inp, sp);
      gdpRow.appendChild(lbl);
    });
    gdpWrap.appendChild(gdpRow);
    listPanel.appendChild(gdpWrap);

    grid.appendChild(listPanel);
    el.appendChild(grid);

    if (getHistory().games.length > 0) {
      const pPanel = document.createElement("div");
      pPanel.className = "mb-3";
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = this.startPrefs.prioritizeMissed;
      cb.addEventListener("change", () => {
        this.startPrefs.prioritizeMissed = cb.checked;
        saveStartPrefs(this.startPrefs);
      });
      const sp = document.createElement("span");
      sp.textContent = t("optPrioritize", this.lang);
      lbl.append(cb, sp);
      pPanel.appendChild(lbl);
      el.appendChild(pPanel);
    }

    const sticky = document.createElement("div");
    sticky.className = "sticky-start";
    statusLine = document.createElement("span");
    statusLine.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
    startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "btn-primary";
    startBtn.textContent = t("btnStartQuiz", this.lang);
    startBtn.addEventListener("click", () => {
      const pool = getPool();
      const order = this.buildOrder(pool);
      const gameType = isMap ? this.startPrefs.game : this.startPrefs.flagGame || "type";
      this.launchCountryQuiz(order, {
        kind: "free",
        game: gameType,
        mode: isMap ? "map" : "flag",
      });
    });
    sticky.append(statusLine, startBtn);
    el.appendChild(sticky);

    updateCountSummary();
  }

  private buildCountryMcChoices(target: Country, mode: "map" | "flag" = "map"): string[] {
    const active = getActiveCountries(this.listMode);
    const isExcluded = (o: Country) =>
      o.code === target.code || (mode === "flag" && areFlagsInterchangeable(o.code, target.code));
    const sameReg = fisherYates(active.filter((o) => !isExcluded(o) && o.region === target.region));
    const otherReg = fisherYates(active.filter((o) => !isExcluded(o) && o.region !== target.region));
    const distractors = [...sameReg, ...otherReg].slice(0, 3).map((o) => o.code);
    return fisherYates([target.code, ...distractors]);
  }

  private buildOrder(pool: Country[]): Country[] {
    const hist = getHistory();
    let ordered: Country[];
    if (this.startPrefs.prioritizeMissed && hist.games.length > 0) {
      ordered = [...pool]
        .map((c) => {
          const st = hist.countries[c.code];
          const w = !st || st.a === 0 ? 1.5 : 0.6 + 4 * ((st.a - st.c) / st.a);
          return { c, key: Math.pow(Math.random(), 1 / w) };
        })
        .sort((a, b) => b.key - a.key)
        .map((x) => x.c);
    } else {
      ordered = fisherYates(pool);
    }
    if (this.startPrefs.count > 0 && ordered.length > this.startPrefs.count) {
      return ordered.slice(0, this.startPrefs.count);
    }
    return ordered;
  }

  private launchCountryQuiz(countries: Country[], ctx: QuizContext): void {
    let list = fisherYates(countries);
    if (ctx.game === "click" && WORLD.loaded) {
      list = list.filter((c) => Boolean(WORLD.shapes[c.code]));
    }
    if (list.length === 0) return;

    this.quizCtx = ctx;
    this.quizOrder = list;
    this.quizMcChoices =
      ctx.game === "mc" ? list.map((c) => this.buildCountryMcChoices(c, ctx.mode)) : [];
    this.quizIdx = 0;
    this.quizRows = [];
    this.quizDraft = "";
    this.showFinishConfirm = false;
    this.quizStartMs = performance.now();
    this.questionStartMs = performance.now();
    if (this.quizTimerHandle) window.clearInterval(this.quizTimerHandle);

    if (ctx.game === "click") {
      this.show("find");
      this.mascot.say("quizStart");
      this.setupFindScreen();
    } else {
      this.show("quiz");
      this.mascot.say("quizStart");
      this.renderTypeQuiz();
    }
  }

  private renderTypeQuiz(): void {
    const el = this.screens.quiz;
    const ctx = this.quizCtx;
    const current = this.quizOrder[this.quizIdx];
    if (!ctx || !current) return;

    this.quizMapView?.destroy();
    this.quizMapView = null;
    el.replaceChildren();

    const topRow = document.createElement("div");
    topRow.className = "flex justify-between items-center text-sm font-semibold mb-2 tabular-nums";
    const leftTxt = document.createElement("span");
    leftTxt.textContent = t("quizCountryOf", this.lang, {
      n: this.quizIdx + 1,
      m: this.quizOrder.length,
    });
    const timerTxt = document.createElement("span");
    timerTxt.textContent = fmtClock(performance.now() - this.quizStartMs);
    const rightTxt = document.createElement("span");
    rightTxt.textContent = t("quizLeft", this.lang, { k: this.quizOrder.length - this.quizIdx });
    topRow.append(leftTxt, timerTxt, rightTxt);
    el.appendChild(topRow);

    if (this.quizTimerHandle) window.clearInterval(this.quizTimerHandle);
    this.quizTimerHandle = window.setInterval(() => {
      if (!timerTxt.isConnected) {
        if (this.quizTimerHandle) window.clearInterval(this.quizTimerHandle);
        return;
      }
      timerTxt.textContent = fmtClock(performance.now() - this.quizStartMs);
    }, 500);

    const track = document.createElement("div");
    track.className = "progress-track mb-2";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${Math.round((this.quizIdx / this.quizOrder.length) * 100)}%`;
    track.appendChild(fill);
    el.appendChild(track);

    const hiddenNote = document.createElement("div");
    hiddenNote.className = "text-xs text-[var(--muted)] mb-4";
    hiddenNote.textContent = t("quizHiddenNote", this.lang, { n: this.quizRows.length });
    el.appendChild(hiddenNote);

    const nextItem = this.quizOrder[this.quizIdx + 1];
    if (ctx.mode === "flag" && nextItem) {
      const pre = new Image();
      pre.src = flagUrl(nextItem.code);
    }

    const hasShape = Boolean(WORLD.shapes[current.code]);
    if (ctx.mode === "map" && WORLD.loaded && hasShape) {
      const mapBox = document.createElement("div");
      mapBox.className = "mb-4";
      el.appendChild(mapBox);
      this.quizMapView = new MapView({
        container: mapBox,
        style: this.mapStyle,
        onStyleChange: (s) => this.setMapStyle(s),
        onSatFail: () => this.mascot.say("satFail"),
      });
      this.quizMapView.show(current.code, true, ctx.lessonCodes);
    } else {
      const flagBox = document.createElement("div");
      flagBox.className = "flag-stage mb-4";
      flagBox.appendChild(renderFlagImgOrEmoji(current.code, current.name, "flag-img-lg"));
      el.appendChild(flagBox);
    }

    if (ctx.mode === "map" && WORLD.loaded) {
      const missingInRun = this.quizOrder.filter((c) => !WORLD.shapes[c.code]);
      if (missingInRun.length > 0) {
        const det = document.createElement("details");
        det.className = "text-xs text-[var(--muted)] mb-3";
        const sum = document.createElement("summary");
        sum.className = "cursor-pointer";
        sum.textContent = `${t("microstatesNote", this.lang)} (${missingInRun.length})`;
        const listDiv = document.createElement("div");
        listDiv.className = "mt-1";
        listDiv.textContent = missingInRun
          .map((c) => `${c.emoji} ${countryDisplayName(c, this.lang)}`)
          .join(" · ");
        det.append(sum, listDiv);
        el.appendChild(det);
      }
    }

    let activeInput: HTMLInputElement | null = null;
    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (ctx.game === "mc") {
      const choices =
        this.quizMcChoices[this.quizIdx] || this.buildCountryMcChoices(current, ctx.mode);
      const choiceGrid = document.createElement("div");
      choiceGrid.className = "grid-2 mb-4";
      choices.forEach((chCode, chIdx) => {
        const ch = COUNTRY_BY_CODE[chCode];
        if (!ch) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-answer";
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = String.fromCharCode(65 + chIdx);
        const body = document.createElement("span");
        body.className = "answer-body";
        const chLabel = countryDisplayName(ch, this.lang);
        body.textContent = chLabel;
        b.append(keyBadge, body);
        b.addEventListener("click", () => {
          const ms = performance.now() - this.questionStartMs;
          this.pushAnswer({
            country: current,
            given: chLabel,
            givenCode: ch.code,
            ok:
              ctx.mode === "flag"
                ? areFlagsInterchangeable(ch.code, current.code)
                : ch.code === current.code,
            attempted: true,
            ms,
          });
        });
        choiceGrid.appendChild(b);
      });
      el.appendChild(choiceGrid);
    } else {
      const input = document.createElement("input");
      activeInput = input;
      input.type = "text";
      input.className = "text-input mb-3";
      input.value = this.quizDraft;
      input.placeholder =
        this.lang === "ja" ? t("quizInputPhJa", this.lang) : t("quizInputPh", this.lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.quizDraft = input.value;
      });

      const submitTyped = () => {
        const given = input.value.trim();
        const ok =
          given.length > 0 &&
          (ctx.mode === "flag"
            ? isFlagCorrect(given, current, this.lang)
            : isCorrect(given, current, this.lang));
        const ms = performance.now() - this.questionStartMs;
        this.pushAnswer({
          country: current,
          given,
          givenCode: given ? guessCode(given, this.lang) : null,
          ok,
          attempted: true,
          ms,
        });
      };

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submitTyped();
        }
      });
      el.appendChild(input);
      requestAnimationFrame(() => input.focus());

      const bSub = document.createElement("button");
      bSub.type = "button";
      bSub.className = "btn-primary";
      bSub.textContent = t("btnSubmitNext", this.lang);
      bSub.addEventListener("click", submitTyped);
      mainBtns.appendChild(bSub);
    }

    const bSkip = document.createElement("button");
    bSkip.type = "button";
    bSkip.className = "btn-secondary";
    bSkip.textContent = t("btnSkip", this.lang);
    bSkip.addEventListener("click", () => {
      const ms = performance.now() - this.questionStartMs;
      this.pushAnswer({
        country: current,
        given: "",
        givenCode: null,
        ok: false,
        attempted: true,
        ms,
      });
    });

    const bFin = document.createElement("button");
    bFin.type = "button";
    bFin.className = "btn-danger-soft";
    bFin.textContent = t("btnFinishNow", this.lang);

    const finConfirm = document.createElement("div");
    finConfirm.className = "inline-confirm mt-3";
    finConfirm.style.display = this.showFinishConfirm ? "flex" : "none";

    const renderFinConfirm = () => {
      finConfirm.replaceChildren();
      const typed = activeInput ? activeInput.value.trim() : "";
      const rem = this.quizOrder.length - this.quizIdx - (typed ? 1 : 0);
      const msg = document.createElement("span");
      msg.className = "inline-confirm-msg";
      msg.textContent = t("finishConfirm", this.lang, { n: Math.max(0, rem) });
      const acts = document.createElement("div");
      acts.className = "inline-confirm-actions";
      const yes = document.createElement("button");
      yes.type = "button";
      yes.className = "btn-primary btn-sm";
      yes.textContent = t("finishConfirmYes", this.lang);
      yes.addEventListener("click", () =>
        this.finishNowWithDraft(activeInput ? activeInput.value.trim() : "")
      );
      const no = document.createElement("button");
      no.type = "button";
      no.className = "btn-secondary btn-sm";
      no.textContent = t("finishConfirmNo", this.lang);
      no.addEventListener("click", () => {
        this.showFinishConfirm = false;
        finConfirm.style.display = "none";
      });
      acts.append(yes, no);
      finConfirm.append(msg, acts);
    };

    bFin.addEventListener("click", () => {
      this.showFinishConfirm = true;
      renderFinConfirm();
      finConfirm.style.display = "flex";
    });
    mainBtns.append(bSkip);
    actionBar.append(mainBtns, bFin);
    el.appendChild(actionBar);
    if (this.showFinishConfirm) renderFinConfirm();
    el.appendChild(finConfirm);
  }

  private setupFindScreen(): void {
    const el = this.screens.find;
    el.replaceChildren();

    const topRow = document.createElement("div");
    topRow.className = "flex justify-between items-center text-sm font-semibold mb-2 tabular-nums";
    const fcSpan = document.createElement("span");
    fcSpan.id = "find-count";
    const ftSpan = document.createElement("span");
    ftSpan.id = "find-timer";
    ftSpan.textContent = "00:00";
    const flSpan = document.createElement("span");
    flSpan.id = "find-left";
    topRow.append(fcSpan, ftSpan, flSpan);
    el.appendChild(topRow);

    if (this.quizTimerHandle) window.clearInterval(this.quizTimerHandle);
    this.quizTimerHandle = window.setInterval(() => {
      const tEl = document.getElementById("find-timer");
      if (!tEl) {
        if (this.quizTimerHandle) window.clearInterval(this.quizTimerHandle);
        return;
      }
      tEl.textContent = fmtClock(performance.now() - this.quizStartMs);
    }, 500);

    const track = document.createElement("div");
    track.className = "progress-track mb-2";
    const fBar = document.createElement("div");
    fBar.id = "find-bar";
    fBar.className = "progress-fill";
    fBar.style.width = "0%";
    track.appendChild(fBar);
    el.appendChild(track);

    const promptBar = document.createElement("div");
    promptBar.className = "glass-panel mb-3 flex flex-wrap items-baseline gap-2 py-3";
    const fLbl = document.createElement("span");
    fLbl.id = "find-lbl";
    fLbl.className = "text-sm text-[var(--muted)]";
    const fName = document.createElement("span");
    fName.id = "find-name";
    fName.className = "text-2xl italic font-bold text-[var(--accent)]";
    fName.style.fontFamily = "var(--font-disp)";
    promptBar.append(fLbl, fName);
    el.appendChild(promptBar);

    const mapBox = document.createElement("div");
    mapBox.className = "mb-3";
    el.appendChild(mapBox);

    this.findMapView?.destroy();
    this.findMapView = new MapView({
      container: mapBox,
      style: this.mapStyle,
      clickMode: true,
      onStyleChange: (s) => this.setMapStyle(s),
      onSatFail: () => this.mascot.say("satFail"),
      onCountryClick: (clickedCode) => {
        const current = this.quizOrder[this.quizIdx];
        if (!current) return;
        const clicked = COUNTRY_BY_CODE[clickedCode];
        this.pushAnswer({
          country: current,
          given: clicked ? countryDisplayName(clicked, this.lang) : clickedCode,
          givenCode: clickedCode,
          ok: clickedCode === current.code,
          attempted: true,
          ms: performance.now() - this.questionStartMs,
        });
      },
    });

    const ctx = this.quizCtx!;
    if (ctx.kind === "lesson" && ctx.lessonCodes) {
      this.findMapView.showRegion(ctx.lessonCodes, undefined, "dim");
    } else if (ctx.kind === "region" && ctx.region) {
      this.findMapView.showRegion(ctx.lessonCodes || [], REGION_BOXES[ctx.region], "dim");
    } else {
      const activeRegs = Array.from(new Set(this.quizOrder.map((c) => c.region)));
      if (activeRegs.length === 1 && activeRegs[0] !== "Oceania") {
        this.findMapView.frame(REGION_BOXES[activeRegs[0]]);
      } else if (
        activeRegs.length > 1 &&
        activeRegs.length < ALL_REGIONS.length &&
        !activeRegs.includes("Oceania")
      ) {
        this.findMapView.frameCodes(this.quizOrder.map((c) => c.code));
      }
    }

    const btns = document.createElement("div");
    btns.className = "quiz-action-bar";
    const bSkip = document.createElement("button");
    bSkip.type = "button";
    bSkip.className = "btn-secondary";
    bSkip.id = "find-skip";
    bSkip.addEventListener("click", () => {
      const current = this.quizOrder[this.quizIdx];
      if (!current) return;
      this.pushAnswer({
        country: current,
        given: "",
        givenCode: null,
        ok: false,
        attempted: true,
        ms: performance.now() - this.questionStartMs,
      });
    });

    const finConfirm = document.createElement("div");
    finConfirm.id = "find-fin-confirm";
    finConfirm.className = "inline-confirm mt-3";
    finConfirm.style.display = "none";

    const bFin = document.createElement("button");
    bFin.type = "button";
    bFin.className = "btn-danger-soft";
    bFin.id = "find-fin";
    bFin.addEventListener("click", () => {
      const rem = this.quizOrder.length - this.quizIdx;
      finConfirm.replaceChildren();
      const msg = document.createElement("span");
      msg.className = "inline-confirm-msg";
      msg.textContent = t("finishConfirm", this.lang, { n: rem });
      const acts = document.createElement("div");
      acts.className = "inline-confirm-actions";
      const yes = document.createElement("button");
      yes.type = "button";
      yes.className = "btn-primary btn-sm";
      yes.textContent = t("finishConfirmYes", this.lang);
      yes.addEventListener("click", () => this.finishNowWithDraft(""));
      const no = document.createElement("button");
      no.type = "button";
      no.className = "btn-secondary btn-sm";
      no.textContent = t("finishConfirmNo", this.lang);
      no.addEventListener("click", () => {
        finConfirm.style.display = "none";
      });
      acts.append(yes, no);
      finConfirm.append(msg, acts);
      finConfirm.style.display = "flex";
    });

    btns.append(bSkip, bFin);
    el.appendChild(btns);
    el.appendChild(finConfirm);
    this.renderFindPrompt();
  }

  private renderFindPrompt(): void {
    const current = this.quizOrder[this.quizIdx];
    if (!current) return;
    const cEl = document.getElementById("find-count");
    const lEl = document.getElementById("find-left");
    const barEl = document.getElementById("find-bar");
    const lblEl = document.getElementById("find-lbl");
    const nmEl = document.getElementById("find-name");
    const skipBtn = document.getElementById("find-skip");
    const finBtn = document.getElementById("find-fin");

    if (cEl) {
      cEl.textContent = t("quizCountryOf", this.lang, {
        n: this.quizIdx + 1,
        m: this.quizOrder.length,
      });
    }
    if (lEl) lEl.textContent = t("quizLeft", this.lang, { k: this.quizOrder.length - this.quizIdx });
    if (barEl) barEl.style.width = `${Math.round((this.quizIdx / this.quizOrder.length) * 100)}%`;
    if (lblEl) lblEl.textContent = t("findPrompt", this.lang);
    if (nmEl) nmEl.textContent = countryDisplayName(current, this.lang);
    if (skipBtn) skipBtn.textContent = t("btnSkip", this.lang);
    if (finBtn) finBtn.textContent = t("btnFinishNow", this.lang);
  }

  private pushAnswer(row: QuizRow): void {
    this.quizRows.push(row);
    this.quizDraft = "";
    this.showFinishConfirm = false;
    this.quizIdx++;
    const total = this.quizOrder.length;
    if (total >= 8 && this.quizIdx < total) {
      if (this.quizIdx === total - 1) this.mascot.say("last");
      else if (this.quizIdx === Math.floor(total * 0.75)) this.mascot.say("q75");
      else if (this.quizIdx === Math.floor(total * 0.5)) this.mascot.say("q50");
      else if (this.quizIdx === Math.floor(total * 0.25)) this.mascot.say("q25");
    }
    if (this.quizIdx >= total) {
      this.finishCountryQuiz();
    } else {
      this.questionStartMs = performance.now();
      if (this.quizCtx?.game === "click") {
        this.findMapView?.resetView();
        this.renderFindPrompt();
      } else {
        this.renderTypeQuiz();
      }
    }
  }

  private finishNowWithDraft(draft: string): void {
    if (draft && this.quizIdx < this.quizOrder.length) {
      const current = this.quizOrder[this.quizIdx];
      const isFlag = this.quizCtx?.mode === "flag";
      this.quizRows.push({
        country: current,
        given: draft,
        givenCode: guessCode(draft, this.lang),
        ok: isFlag
          ? isFlagCorrect(draft, current, this.lang)
          : isCorrect(draft, current, this.lang),
        attempted: true,
        ms: performance.now() - this.questionStartMs,
      });
      this.quizIdx++;
    }
    while (this.quizIdx < this.quizOrder.length) {
      this.quizRows.push({
        country: this.quizOrder[this.quizIdx],
        given: "",
        givenCode: null,
        ok: false,
        attempted: false,
        ms: 0,
      });
      this.quizIdx++;
    }
    this.finishCountryQuiz();
  }

  private finishCountryQuiz(): void {
    if (this.quizTimerHandle) {
      window.clearInterval(this.quizTimerHandle);
      this.quizTimerHandle = null;
    }
    const ctx = this.quizCtx!;
    const rows = [...this.quizRows];
    const totalMs = performance.now() - this.quizStartMs;
    const total = rows.length;
    const score = rows.filter((r) => r.ok).length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const attemptedCount = rows.filter((r) => r.attempted).length;
    const notReached = total - attemptedCount;

    const hist = getHistory();
    const prevGamesCount = hist.games.length;
    const prevAvgPct = prevGamesCount
      ? Math.round(hist.games.reduce((s, g) => s + g.pct, 0) / prevGamesCount)
      : null;

    hist.games.push({
      t: Date.now(),
      game: `${ctx.mode}:${ctx.game}`,
      total,
      score,
      pct,
      answered: attemptedCount,
      ms: Math.round(totalMs),
    });
    if (hist.games.length > 60) hist.games = hist.games.slice(-60);

    for (const r of rows) {
      if (!r.attempted) continue;
      const cur = hist.countries[r.country.code] || { a: 0, c: 0, ms: 0, n: 0 };
      cur.a++;
      if (r.ok) cur.c++;
      cur.ms += Math.round(r.ms);
      cur.n++;
      hist.countries[r.country.code] = cur;
    }
    saveHistory(hist);

    let newlyUnlockedCosmetic: CourseCosmeticId | null = null;
    if (ctx.kind === "lesson" || ctx.kind === "region") {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const isFlag = ctx.mode === "flag";
      const learn = isFlag ? getFlagLearnProgress() : getLearnProgress();
      const passed = pct >= (ctx.kind === "lesson" ? 80 : 85) && notReached === 0;
      const bucket = ctx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = ctx.id || "";
      const prev = bucket[id] || { best: 0, tries: 0, ok: false };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        tries: prev.tries + 1,
        ok: prev.ok || passed,
      };
      if (isFlag) saveFlagLearnProgress(learn);
      else saveLearnProgress(learn);

      const afterCosmetics = getUnlockedCosmeticsSet();
      for (const cid of afterCosmetics) {
        if (!beforeCosmetics.has(cid)) {
          newlyUnlockedCosmetic = cid;
          break;
        }
      }

      if (passed) {
        this.mascot.setMood("cheer", 2600);
        this.mascot.say("pass");
      } else {
        this.mascot.say("fail");
      }
    } else if (pct >= 90) {
      this.mascot.setMood("cheer", 2200);
      this.mascot.say("great");
    } else if (pct >= 60) {
      this.mascot.say("good");
    } else {
      this.mascot.say("keep");
    }

    this.lastResultsPayload = {
      rows,
      totalMs,
      ctx,
      prevAvgPct,
      prevGamesCount,
      newlyUnlockedCosmetic,
    };
    this.quizCtx = null;
    this.show("results");
    this.renderResults();
  }

  private renderResults(): void {
    const p = this.lastResultsPayload;
    if (!p) return;

    let hasNextLesson = false;
    let nextLessonId: string | null = null;
    let regionQuizUnlocked = false;
    let courseMastered = false;

    if (p.ctx.kind === "lesson" && p.ctx.region) {
      const lessons = getLessonPeersForId(
        p.ctx.region,
        this.listMode,
        p.ctx.id,
        getLessonsForRegion
      );
      const idx = lessons.findIndex((l) => l.id === p.ctx.id);
      if (idx !== -1 && idx + 1 < lessons.length) {
        hasNextLesson = true;
        nextLessonId = lessons[idx + 1].id;
      }
      regionQuizUnlocked = true;
    }

    if (p.ctx.kind === "region") {
      const total = p.rows.length;
      const correct = p.rows.filter((r) => r.ok).length;
      const pct = total ? Math.round((correct / total) * 100) : 0;
      const notReached = p.rows.filter((r) => !r.attempted).length;
      const passed = pct >= 85 && notReached === 0;
      const prog = p.ctx.mode === "flag" ? getFlagLearnProgress() : getLearnProgress();
      if (passed && ALL_REGIONS.every((r) => prog.regions[r]?.ok)) {
        courseMastered = true;
      }
    }

    renderResultsScreen(this.screens.results, {
      rows: p.rows,
      totalMs: p.totalMs,
      ctx: p.ctx,
      lang: this.lang,
      mapStyle: this.mapStyle,
      prevAvgPct: p.prevAvgPct,
      prevGamesCount: p.prevGamesCount,
      hasNextLesson,
      regionQuizUnlocked,
      courseMastered,
      unlockedCosmetic: p.newlyUnlockedCosmetic ?? null,
      onCosmeticEquipped: () => this.renderTopbar(),
      onOpenProfile: () => openProfileDialog(this.lang, () => this.handleExternalProfileChange()),
      onStartFinalQuiz: () => this.launchFinalQuizForTopic(p.ctx.mode),
      onPracticeMissed: (codes) => {
        const list = codes
          .map((c) => COUNTRY_BY_CODE[c])
          .filter((c): c is Country => Boolean(c));
        this.launchCountryQuiz(list, {
          kind: "free",
          game: p.ctx.game,
          mode: p.ctx.mode,
        });
      },
      onStudyRegion: (reg) => {
        this.learnCtrl.setMode(p.ctx.mode);
        this.show("learn");
        this.learnCtrl.openRegion(reg, p.ctx.mode);
      },
      onPlayAgain: () => {
        if (p.ctx.kind === "lesson" || p.ctx.kind === "region") {
          const list = p.rows.map((r) => r.country);
          this.launchCountryQuiz(list, p.ctx);
        } else {
          this.startMode = p.ctx.mode;
          this.show("start");
        }
      },
      onBackToLearn: () => {
        this.learnCtrl.setMode(p.ctx.mode);
        this.show("learn");
        if (p.ctx.region) this.learnCtrl.openRegion(p.ctx.region, p.ctx.mode);
      },
      onNextLesson: () => {
        if (!nextLessonId) return;
        this.learnCtrl.setMode(p.ctx.mode);
        this.show("learn");
        this.learnCtrl.openLessonById(nextLessonId, p.ctx.mode);
      },
      onStartRegionQuiz: () => {
        if (!p.ctx.region) return;
        const regCountries = getActiveCountries(this.listMode).filter(
          (c) => c.region === p.ctx.region
        );
        this.launchCountryQuiz(regCountries, {
          kind: "region",
          id: p.ctx.region,
          region: p.ctx.region,
          lessonCodes: regCountries.map((c) => c.code),
          game: p.ctx.game,
          mode: p.ctx.mode,
        });
      },
    });
  }
}
