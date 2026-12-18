import {
  AC_CODE_TO_STATE,
  AC_NOTES,
  AC_REGIONS,
  AC_STATE_BY_ID,
  getAcLessonsForRegion,
} from "../data/areaCodes";
import {
  COUNTRY_BY_CODE,
  FLAG_REGION_TIPS,
  REGION_BOXES,
  REGION_TIPS,
  getActiveCountries,
  getLessonsForRegion,
} from "../data/countries";
import { COUNTRY_FACTS } from "../data/countryFacts";
import {
  findAnyLessonById,
  formatGdpUsd,
  getCountryGdpB,
  getGdpLessonsForRegion,
  isGdpLessonId,
} from "../data/countryGdp";
import {
  BONE_BY_ID,
  BONE_ITEMS,
  BONE_REGIONS,
  getBoneLessonsForRegion,
} from "../data/bones";
import {
  MUSCLE_BY_ID,
  MUSCLE_ITEMS,
  MUSCLE_REGIONS,
  getMuscleLessonsForRegion,
} from "../data/muscles";
import {
  US_STATE_BY_ID,
  US_STATE_REGIONS,
  getUsLessonsForRegion,
} from "../data/usStates";
import {
  areFlagsInterchangeable,
  countryDisplayName,
  countryTip,
  getInterchangeableFlagCodes,
  regionDisplayName,
  subRegionDisplayName,
  t,
  tList,
} from "../i18n";
import { MapView, WORLD } from "../mapEngine";
import type { MascotGuide } from "../mascot";
import {
  ALL_REGIONS,
  clearAreaCodeProgress,
  clearBonesProgress,
  clearCapitalsProgress,
  clearCurrencyProgress,
  clearDialLangProgress,
  clearFlagLearnProgress,
  clearGeoFactsProgress,
  clearLearnProgress,
  clearMusclesProgress,
  clearUsStatesProgress,
  getAreaCodeLearn,
  getAreaCodeStats,
  getBonesLearn,
  getBonesStats,
  getCapitalsLearn,
  getCapitalsStats,
  getCurrencyLearn,
  getCurrencyStats,
  getDialLangLearn,
  getDialLangStats,
  getFlagLearnProgress,
  getGeoFactsLearn,
  getGeoFactsStats,
  getHistory,
  getLearnProgress,
  getMusclesLearn,
  getMusclesStats,
  getUsStatesLearn,
  getUsStatesStats,
} from "../storage";
import type {
  AnatomyItem,
  AnatomyKind,
  AnatomyLesson,
  AreaCodeLesson,
  Lang,
  Lesson,
  ListMode,
  MapStyle,
  RegionId,
  UsStateLesson,
} from "../types";
import {
  buildAnatomyDiagramSlot,
  buildInteractiveAnatomyViewport,
  type AnatomyViewportHandle,
} from "./anatomyDiagram";
import { buildAreaCodeMapSlot } from "./areaCodesMode";
import { buildAnatomyPlateBanner } from "./courseVisuals";
import { openCountryModal, renderFlagImgOrEmoji } from "./resultsAnalysis";

export type LearnTopic =
  | "map"
  | "flag"
  | "cap"
  | "curr"
  | "dial"
  | "lang"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "bones"
  | "muscles";

export type TopicTestRequest =
  | { topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub"; kind: "lesson"; lesson: Lesson }
  | { topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub"; kind: "region"; region: RegionId }
  | { topic: "us"; kind: "lesson"; lesson: UsStateLesson }
  | { topic: "us"; kind: "region"; regionId: string }
  | { topic: "ac"; kind: "lesson"; lesson: AreaCodeLesson }
  | { topic: "ac"; kind: "region"; regionId: string }
  | { topic: "bones" | "muscles"; kind: "lesson"; lesson: AnatomyLesson }
  | { topic: "bones" | "muscles"; kind: "region"; regionId: string };

export interface LearnCallbacks {
  getLang: () => Lang;
  getListMode: () => ListMode;
  getMapStyle: () => MapStyle;
  setMapStyle: (style: MapStyle) => void;
  mascot: MascotGuide;
  onStartTest: (opts: {
    kind: "lesson" | "region";
    id: string;
    region: RegionId;
    codes: string[];
    game: "type" | "click" | "mc";
    mode: "map" | "flag";
  }) => void;
  onStartTopicTest: (req: TopicTestRequest) => void;
  onStartFinalQuiz: (topic: LearnTopic) => void;
  onTopicChange?: (topic: LearnTopic) => void;
}

export type StudyMode = "explore" | "flashcards" | "match" | "blitz" | "scramble";
export type PracticeMode = "flashcards" | "match" | "blitz" | "scramble";

interface FlashCardItem {
  key: string;
  badgeText?: string;
  flagCode?: string;
  flagName?: string;
  usStateId?: string;
  anatomyKind?: AnatomyKind;
  anatomyId?: string;
  frontTitle: string;
  frontSub?: string;
  backTitle: string;
  backSub?: string;
  tip?: string;
  accuracyText?: string;
}

interface FlashDeckState {
  deckId: string;
  queue: string[];
  mastered: Set<string>;
  total: number;
  flipped: boolean;
  reverse: boolean;
}

interface PracticeItem {
  key: string;
  flagCode?: string;
  flagName?: string;
  badgeText?: string;
  usStateId?: string;
  anatomyKind?: AnatomyKind;
  anatomyId?: string;
  promptText: string;
  promptSub?: string;
  answerText: string;
  answerSub?: string;
  matchLeftLabel: string;
  matchRightLabel: string;
  matchKey: string;
  matchAltRightLabel?: string;
  matchAltKey?: string;
  scrambleTarget: string;
  scramblePrompt: string;
  scrambleSub?: string;
  scrambleDigitBank?: boolean;
  scrambleHideFlag?: boolean;
  tip?: string;
}

interface PracticeDistractor {
  text: string;
  matchKey: string;
}

type CountryFactTopic = "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub";

function isFactTopic(topic: LearnTopic): topic is CountryFactTopic {
  return (
    topic === "cap" ||
    topic === "curr" ||
    topic === "dial" ||
    topic === "lang" ||
    topic === "tld" ||
    topic === "drive" ||
    topic === "sub"
  );
}

function canReverseFlashcard(topic: LearnTopic): boolean {
  return topic !== "drive" && topic !== "sub";
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatElapsedTenths(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const secsTotal = Math.floor(tenths / 10);
  const mins = Math.floor(secsTotal / 60);
  const secs = secsTotal % 60;
  return `${mins}:${String(secs).padStart(2, "0")}.${tenths % 10}`;
}

export class LearnController {
  private root: HTMLElement;
  private cb: LearnCallbacks;

  private topic: LearnTopic = "map";
  private currentRegion: RegionId = "Africa";
  private lessonGroupBy: "subregion" | "gdp" = "subregion";
  private studyMode: StudyMode = "explore";
  private practiceMode: PracticeMode = "flashcards";
  private showFactsMap = true;

  private activeLesson: Lesson | null = null;
  private selectedCode: string | null = null;
  private showSelectedDetails = false;
  private studied = new Set<string>();
  private flagStudied = new Set<string>();
  private coverFlagNames = true;
  private revealedFlagNames = new Set<string>();
  private testFormat: "type" | "click" | "mc" = "type";
  private flagTestFormat: "type" | "mc" = "type";
  private mapView: MapView | null = null;

  private coverDetails = true;
  private revealedCodes = new Set<string>();
  private useAcGeoMap = true;
  private previewStateId: string | null = null;
  private activeAcLesson: AreaCodeLesson | null = null;
  private revealedAcStates = new Set<string>();
  private activeUsLesson: UsStateLesson | null = null;
  private previewUsStateId: string | null = null;
  private revealedUsStates = new Set<string>();
  private activeAnatomyLesson: AnatomyLesson | null = null;
  private previewAnatomyId: string | null = null;
  private revealedAnatomyIds = new Set<string>();
  private anatomyViewport: AnatomyViewportHandle | null = null;

  private weakDeckActive = false;
  private practiceRegionActive = false;
  private practiceSeedKeys: string[] = [];
  private deckState: FlashDeckState | null = null;
  private flashKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private practiceTimerId: number | null = null;
  private practiceTimeoutId: number | null = null;
  private practiceKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  private showTips = false;
  private showOverviewGallery = false;
  private showAcHow = false;
  private showAcTricks = false;

  constructor(root: HTMLElement, cb: LearnCallbacks) {
    this.root = root;
    this.cb = cb;
  }

  setTopic(topic: LearnTopic): void {
    if (this.topic !== topic) {
      this.topic = topic;
      this.activeLesson = null;
      this.activeAcLesson = null;
      this.activeUsLesson = null;
      this.activeAnatomyLesson = null;
      this.weakDeckActive = false;
      this.practiceRegionActive = false;
      this.practiceSeedKeys = [];
      this.deckState = null;
      this.selectedCode = null;
      this.showSelectedDetails = false;
      this.previewStateId = null;
      this.previewUsStateId = null;
      this.previewAnatomyId = null;
      this.revealedCodes.clear();
      this.revealedFlagNames.clear();
      this.revealedAcStates.clear();
      this.revealedUsStates.clear();
      this.revealedAnatomyIds.clear();
      this.cb.onTopicChange?.(topic);
    }
  }

  getTopic(): LearnTopic {
    return this.topic;
  }

  setMode(mode: "map" | "flag"): void {
    this.setTopic(mode);
  }

  getMode(): "map" | "flag" {
    return this.topic === "flag" ? "flag" : "map";
  }

  openRegion(region: RegionId, mode?: "map" | "flag"): void {
    if (mode) this.topic = mode;
    this.currentRegion = region;
    this.activeLesson = null;
    this.activeAcLesson = null;
    this.activeUsLesson = null;
    this.weakDeckActive = false;
    this.practiceRegionActive = false;
    this.practiceSeedKeys = [];
    this.deckState = null;
    this.render();
  }

  openLessonById(lessonId: string, modeOverride?: LearnTopic): void {
    if (modeOverride) this.topic = modeOverride;
    const mode = this.cb.getListMode();
    const hit = findAnyLessonById(lessonId, mode, getLessonsForRegion, ALL_REGIONS);
    if (!hit) return;
    this.lessonGroupBy = hit.isGdp ? "gdp" : "subregion";
    this.currentRegion = hit.region;
    this.activeLesson = hit.lesson;
    this.activeAcLesson = null;
    this.weakDeckActive = false;
    this.practiceRegionActive = false;
    this.practiceSeedKeys = [];
    this.deckState = null;
    this.selectedCode = hit.lesson.codes[0] || null;
    this.showSelectedDetails = false;
    if (this.selectedCode) {
      (this.topic === "flag" ? this.flagStudied : this.studied).add(this.selectedCode);
    }
    this.revealedFlagNames.clear();
    this.revealedCodes.clear();
    this.cb.mascot.say("lessonOpen");
    this.render();
  }

  destroyMap(): void {
    this.detachFlashKeys();
    this.stopPracticeRuntime();
    this.mapView?.destroy();
    this.mapView = null;
    this.anatomyViewport?.destroy();
    this.anatomyViewport = null;
  }

  private detachFlashKeys(): void {
    if (this.flashKeyHandler) {
      window.removeEventListener("keydown", this.flashKeyHandler);
      this.flashKeyHandler = null;
    }
  }

  private stopPracticeRuntime(): void {
    if (this.practiceTimerId !== null) {
      window.clearInterval(this.practiceTimerId);
      this.practiceTimerId = null;
    }
    if (this.practiceTimeoutId !== null) {
      window.clearTimeout(this.practiceTimeoutId);
      this.practiceTimeoutId = null;
    }
    if (this.practiceKeyHandler) {
      window.removeEventListener("keydown", this.practiceKeyHandler);
      this.practiceKeyHandler = null;
    }
  }

  private getTopicMasteryCounts(topic: LearnTopic): { done: number; total: number } {
    if (topic === "bones") {
      const learn = getBonesLearn();
      return {
        done: BONE_REGIONS.filter((r) => learn.regions[r.id]?.passed).length,
        total: BONE_REGIONS.length,
      };
    }
    if (topic === "muscles") {
      const learn = getMusclesLearn();
      return {
        done: MUSCLE_REGIONS.filter((r) => learn.regions[r.id]?.passed).length,
        total: MUSCLE_REGIONS.length,
      };
    }
    if (topic === "ac") {
      const learn = getAreaCodeLearn();
      return {
        done: AC_REGIONS.filter((r) => learn.regions[r.id]?.passed).length,
        total: AC_REGIONS.length,
      };
    }
    if (topic === "us") {
      const learn = getUsStatesLearn();
      return {
        done: US_STATE_REGIONS.filter((r) => learn.regions[r.id]?.passed).length,
        total: US_STATE_REGIONS.length,
      };
    }
    if (topic === "map" || topic === "flag") {
      const prog = topic === "flag" ? getFlagLearnProgress() : getLearnProgress();
      return {
        done: ALL_REGIONS.filter((r) => prog.regions[r]?.ok).length,
        total: ALL_REGIONS.length,
      };
    }
    const prog =
      topic === "cap"
        ? getCapitalsLearn()
        : topic === "curr"
          ? getCurrencyLearn()
          : topic === "dial" || topic === "lang"
            ? getDialLangLearn()
            : getGeoFactsLearn();
    const isPref = topic === "dial" || topic === "lang" || topic === "tld" || topic === "drive" || topic === "sub";
    return {
      done: ALL_REGIONS.filter((r) => prog.regions[isPref ? `${topic}:${r}` : r]?.passed).length,
      total: ALL_REGIONS.length,
    };
  }

  private getStatsForTopic(topic: LearnTopic): Map<string, [number, number]> {
    const out = new Map<string, [number, number]>();
    if (topic === "map" || topic === "flag") {
      const h = getHistory();
      for (const [code, s] of Object.entries(h.countries)) {
        if (s.a > 0) out.set(code, [s.c, Math.max(0, s.a - s.c)]);
      }
      return out;
    }
    const raw =
      topic === "cap"
        ? getCapitalsStats()
        : topic === "curr"
          ? getCurrencyStats()
          : topic === "dial" || topic === "lang"
            ? getDialLangStats()
            : topic === "us"
              ? getUsStatesStats()
              : topic === "ac"
                ? getAreaCodeStats()
                : topic === "bones"
                  ? getBonesStats()
                  : topic === "muscles"
                    ? getMusclesStats()
                    : getGeoFactsStats();
    for (const [k, pair] of Object.entries(raw)) {
      if (pair[0] + pair[1] > 0) out.set(k, [pair[0], pair[1]]);
    }
    return out;
  }

  private getWeakKeys(topic: LearnTopic, limit = 15): string[] {
    const stats = this.getStatsForTopic(topic);
    const mode = this.cb.getListMode();
    const validSet =
      topic === "us"
        ? new Set(Object.keys(US_STATE_BY_ID))
        : topic === "ac"
          ? new Set(Object.keys(AC_CODE_TO_STATE))
          : topic === "bones"
            ? new Set(Object.keys(BONE_BY_ID))
            : topic === "muscles"
              ? new Set(Object.keys(MUSCLE_BY_ID))
              : new Set(getActiveCountries(mode).map((c) => c.code));

    return Array.from(stats.entries())
      .filter(([k, [_ok, bad]]) => {
        if (!validSet.has(k) || bad <= 0) return false;
        if (isFactTopic(topic) && topic !== "cap" && topic !== "sub" && !COUNTRY_FACTS[k]) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ratioA = a[1][1] / (a[1][0] + a[1][1]);
        const ratioB = b[1][1] / (b[1][0] + b[1][1]);
        if (ratioB !== ratioA) return ratioB - ratioA;
        return b[1][1] - a[1][1];
      })
      .slice(0, limit)
      .map(([k]) => k);
  }

  private formatAccuracy(key: string, topic: LearnTopic, lang: Lang): string | undefined {
    const st = this.getStatsForTopic(topic).get(key);
    if (!st) return undefined;
    const total = st[0] + st[1];
    if (total === 0) return undefined;
    return t("learnAccuracyInline", lang, { ok: st[0], total });
  }

  private renderTopicTabs(lang: Lang): void {
    const bar = document.createElement("div");
    bar.className = "learn-topic-bar mb-4";
    const items: [LearnTopic, string][] = [
      ["map", t("learnTopicMap", lang)],
      ["flag", t("learnTopicFlags", lang)],
      ["cap", t("learnTopicCapitals", lang)],
      ["curr", t("learnTopicCurrencies", lang)],
      ["dial", t("learnTopicDial", lang)],
      ["lang", t("learnTopicLang", lang)],
      ["tld", t("learnTopicTld", lang)],
      ["drive", t("learnTopicDrive", lang)],
      ["sub", t("learnTopicSub", lang)],
      ["us", t("learnTopicUs", lang)],
      ["ac", t("learnTopicAreaCodes", lang)],
      ["bones", t("learnTopicBones", lang)],
      ["muscles", t("learnTopicMuscles", lang)],
    ];
    for (const [tp, label] of items) {
      const isAct = this.topic === tp;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""} tabular-nums`;
      b.setAttribute("aria-pressed", String(isAct));
      const { done, total } = this.getTopicMasteryCounts(tp);
      b.textContent =
        done === total
          ? `✓ ${label}`
          : done > 0
            ? `${label} ${done}/${total}`
            : label;
      b.addEventListener("click", () => {
        this.setTopic(tp);
        this.render();
      });
      bar.appendChild(b);
    }
    this.root.appendChild(bar);
  }

  private buildCourseSummaryBar(topic: LearnTopic, lang: Lang): HTMLDivElement {
    const box = document.createElement("div");
    box.className = "glass-panel mb-4 space-y-2.5";

    const listMode = this.cb.getListMode();
    let passedLessons = 0;
    let totalLessons = 0;
    let doneRegions = 0;
    let totalRegions = 0;
    let nextLabel = "";
    let onNext: (() => void) | null = null;

    if (topic === "us") {
      const learn = getUsStatesLearn();
      totalRegions = US_STATE_REGIONS.length;
      for (const reg of US_STATE_REGIONS) {
        if (learn.regions[reg.id]?.passed) doneRegions++;
        const ls = getUsLessonsForRegion(reg.id);
        for (const l of ls) {
          totalLessons++;
          if (learn.lessons[l.id]?.passed) {
            passedLessons++;
          } else if (!onNext) {
            nextLabel = t("learnContinueLesson", lang, {
              lesson: lang === "ja" ? l.titleJa : l.titleEn,
            });
            onNext = () => {
              this.activeUsLesson = l;
              this.revealedUsStates.clear();
              this.cb.mascot.say("lessonOpen");
              this.render();
            };
          }
        }
        if (!onNext && ls.every((l) => learn.lessons[l.id]?.passed) && !learn.regions[reg.id]?.passed) {
          nextLabel = t("learnContinueRegQuiz", lang, {
            region: lang === "ja" ? reg.ja : reg.en,
          });
          onNext = () => {
            this.cb.onStartTopicTest({ topic: "us", kind: "region", regionId: reg.id });
          };
        }
      }
    } else if (topic === "ac") {
      const learn = getAreaCodeLearn();
      totalRegions = AC_REGIONS.length;
      for (const reg of AC_REGIONS) {
        if (learn.regions[reg.id]?.passed) doneRegions++;
        const ls = getAcLessonsForRegion(reg.id);
        for (const l of ls) {
          totalLessons++;
          if (learn.lessons[l.id]?.passed) {
            passedLessons++;
          } else if (!onNext) {
            nextLabel = t("learnContinueLesson", lang, {
              lesson: lang === "ja" ? l.titleJa : l.titleEn,
            });
            onNext = () => {
              this.activeAcLesson = l;
              this.revealedAcStates.clear();
              this.cb.mascot.say("lessonOpen");
              this.render();
            };
          }
        }
        if (!onNext && ls.every((l) => learn.lessons[l.id]?.passed) && !learn.regions[reg.id]?.passed) {
          nextLabel = t("learnContinueRegQuiz", lang, {
            region: lang === "ja" ? reg.ja : reg.en,
          });
          onNext = () => {
            this.cb.onStartTopicTest({ topic: "ac", kind: "region", regionId: reg.id });
          };
        }
      }
    } else if (topic === "bones" || topic === "muscles") {
      const learn = topic === "bones" ? getBonesLearn() : getMusclesLearn();
      const regions = topic === "bones" ? BONE_REGIONS : MUSCLE_REGIONS;
      const getLessons = topic === "bones" ? getBoneLessonsForRegion : getMuscleLessonsForRegion;
      totalRegions = regions.length;
      for (const reg of regions) {
        if (learn.regions[reg.id]?.passed) doneRegions++;
        const ls = getLessons(reg.id);
        for (const l of ls) {
          totalLessons++;
          if (learn.lessons[l.id]?.passed) {
            passedLessons++;
          } else if (!onNext) {
            nextLabel = t("learnContinueLesson", lang, {
              lesson: lang === "ja" ? l.titleJa : l.titleEn,
            });
            onNext = () => {
              this.activeAnatomyLesson = l;
              this.revealedAnatomyIds.clear();
              this.cb.mascot.say("lessonOpen");
              this.render();
            };
          }
        }
        if (!onNext && ls.every((l) => learn.lessons[l.id]?.passed) && !learn.regions[reg.id]?.passed) {
          nextLabel = t("learnContinueRegQuiz", lang, {
            region: lang === "ja" ? reg.ja : reg.en,
          });
          onNext = () => {
            this.cb.onStartTopicTest({ topic, kind: "region", regionId: reg.id });
          };
        }
      }
    } else {
      const isMapFlag = topic === "map" || topic === "flag";
      const mfProg = topic === "flag" ? getFlagLearnProgress() : getLearnProgress();
      const cfProg =
        topic === "cap"
          ? getCapitalsLearn()
          : topic === "curr"
            ? getCurrencyLearn()
            : topic === "dial" || topic === "lang"
              ? getDialLangLearn()
              : getGeoFactsLearn();
      const isPref =
        topic === "dial" || topic === "lang" || topic === "tld" || topic === "drive" || topic === "sub";
      const lessonPassed = (id: string) =>
        isMapFlag
          ? Boolean(mfProg.lessons[id]?.ok)
          : Boolean(cfProg.lessons[isPref ? `${topic}:${id}` : id]?.passed);
      const regionPassed = (r: RegionId) =>
        isMapFlag
          ? Boolean(mfProg.regions[r]?.ok)
          : Boolean(cfProg.regions[isPref ? `${topic}:${r}` : r]?.passed);

      totalRegions = ALL_REGIONS.length;
      const orderedRegions: RegionId[] = [
        this.currentRegion,
        ...ALL_REGIONS.filter((r) => r !== this.currentRegion),
      ];
      for (const r of orderedRegions) {
        if (regionPassed(r)) doneRegions++;
        const subLs = getLessonsForRegion(r, listMode);
        const gdpLs = getGdpLessonsForRegion(r, listMode);
        const activeLs = this.lessonGroupBy === "gdp" ? gdpLs : subLs;
        const altLs = this.lessonGroupBy === "gdp" ? subLs : gdpLs;

        for (const l of activeLs) {
          totalLessons++;
          const ok = lessonPassed(l.id);
          if (ok) {
            passedLessons++;
          } else if (!onNext && !altLs.every((al) => lessonPassed(al.id))) {
            nextLabel = t("learnContinueLesson", lang, {
              lesson: lang === "ja" ? l.ja : l.en,
            });
            onNext = () => {
              this.currentRegion = r;
              this.activeLesson = l;
              this.selectedCode = l.codes[0] || null;
              this.showSelectedDetails = false;
              this.revealedCodes.clear();
              this.revealedFlagNames.clear();
              if (this.selectedCode) {
                (topic === "flag" ? this.flagStudied : this.studied).add(this.selectedCode);
              }
              this.cb.mascot.say("lessonOpen");
              this.render();
            };
          }
        }
        if (
          !onNext &&
          (subLs.every((l) => lessonPassed(l.id)) || gdpLs.every((l) => lessonPassed(l.id))) &&
          !regionPassed(r)
        ) {
          nextLabel = t("learnContinueRegQuiz", lang, { region: regionDisplayName(r, lang) });
          onNext = () => {
            this.currentRegion = r;
            if (isMapFlag) {
              const codes = getActiveCountries(listMode)
                .filter((c) => c.region === r)
                .map((c) => c.code);
              this.cb.onStartTest({
                kind: "region",
                id: r,
                region: r,
                codes,
                game: topic === "flag" ? this.flagTestFormat : this.testFormat,
                mode: topic,
              });
            } else {
              this.cb.onStartTopicTest({ topic, kind: "region", region: r });
            }
          };
        }
      }
    }

    const pct = totalLessons > 0 ? Math.round((passedLessons / totalLessons) * 100) : 0;
    const weakKeys = this.getWeakKeys(topic);

    const topRow = document.createElement("div");
    topRow.className = "flex flex-wrap items-center justify-between gap-3";
    const meta = document.createElement("div");
    meta.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
    meta.textContent = t("learnCourseProgress", lang, {
      passed: passedLessons,
      total: totalLessons,
      done: doneRegions,
      regTotal: totalRegions,
    });

    const acts = document.createElement("div");
    acts.className = "flex flex-wrap items-center gap-2";
    const practiceBtn = document.createElement("button");
    practiceBtn.type = "button";
    practiceBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
    practiceBtn.textContent = t("learnPracticeRegion", lang);
    practiceBtn.addEventListener("click", () => {
      this.weakDeckActive = false;
      this.practiceRegionActive = true;
      this.practiceMode = "match";
      this.deckState = null;
      this.practiceSeedKeys = this.pickPracticeRegionKeys(topic);
      this.cb.mascot.say("lessonOpen");
      this.render();
    });
    acts.appendChild(practiceBtn);

    if (weakKeys.length > 0) {
      const weakBtn = document.createElement("button");
      weakBtn.type = "button";
      weakBtn.className = "btn-secondary btn-sm tabular-nums whitespace-nowrap shrink-0";
      weakBtn.textContent = t("learnWeakSpotsBtn", lang, { n: weakKeys.length });
      weakBtn.addEventListener("click", () => {
        this.practiceRegionActive = false;
        this.weakDeckActive = true;
        this.practiceMode = "flashcards";
        this.deckState = null;
        this.cb.mascot.say("lessonOpen");
        this.render();
      });
      acts.appendChild(weakBtn);
    }
    if (onNext && nextLabel) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn-primary btn-sm whitespace-nowrap shrink-0";
      nextBtn.textContent = nextLabel;
      nextBtn.addEventListener("click", onNext);
      acts.appendChild(nextBtn);
    }
    topRow.append(meta, acts);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = `progress-fill ${doneRegions === totalRegions && totalRegions > 0 ? "gold" : ""}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    box.append(topRow, track);
    return box;
  }

  private pickPracticeRegionKeys(topic: LearnTopic, limit = 12): string[] {
    if (topic === "us") {
      return shuffleArr(Object.keys(US_STATE_BY_ID)).slice(0, limit);
    }
    if (topic === "ac") {
      return shuffleArr(Object.keys(AC_CODE_TO_STATE)).slice(0, limit);
    }
    if (topic === "bones") {
      return shuffleArr(BONE_ITEMS.map((b) => b.id)).slice(0, limit);
    }
    if (topic === "muscles") {
      return shuffleArr(MUSCLE_ITEMS.map((m) => m.id)).slice(0, limit);
    }
    const mode = this.cb.getListMode();
    const pool = getActiveCountries(mode)
      .filter((c) => {
        if (c.region !== this.currentRegion) return false;
        if (isFactTopic(topic) && topic !== "cap" && topic !== "sub" && !COUNTRY_FACTS[c.code]) {
          return false;
        }
        return true;
      })
      .map((c) => c.code);
    return shuffleArr(pool).slice(0, limit);
  }

  private buildGroupByRow(lang: Lang): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "flex flex-wrap items-center gap-2";
    const lbl = document.createElement("span");
    lbl.className = "text-xs font-semibold text-[var(--muted)]";
    lbl.textContent = t("learnGroupBy", lang);
    wrap.appendChild(lbl);
    const bar = document.createElement("div");
    bar.className = "seg-bar seg-pill";
    (
      [
        ["subregion", t("learnGroupSubregions", lang)],
        ["gdp", t("learnGroupGdp", lang)],
      ] as ["subregion" | "gdp", string][]
    ).forEach(([val, txt]) => {
      const isAct = this.lessonGroupBy === val;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = txt;
      b.addEventListener("click", () => {
        if (this.lessonGroupBy !== val) {
          this.lessonGroupBy = val;
          this.render();
        }
      });
      bar.appendChild(b);
    });
    wrap.appendChild(bar);
    return wrap;
  }

  private buildStudyModeToggle(lang: Lang): HTMLDivElement {
    const seg = document.createElement("div");
    seg.className = "seg-bar";
    (
      [
        ["explore", t("learnModeExplore", lang)],
        ["flashcards", t("learnModeFlashcards", lang)],
        ["match", t("learnModeMatch", lang)],
        ["blitz", t("learnModeBlitz", lang)],
        ["scramble", t("learnModeScramble", lang)],
      ] as [StudyMode, string][]
    ).forEach(([val, label]) => {
      const isAct = this.studyMode === val;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""} whitespace-nowrap shrink-0`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = label;
      b.addEventListener("click", () => {
        if (this.studyMode !== val) {
          this.studyMode = val;
          this.deckState = null;
          this.render();
        }
      });
      seg.appendChild(b);
    });
    return seg;
  }

  private buildPracticeModeToggle(lang: Lang): HTMLDivElement {
    const seg = document.createElement("div");
    seg.className = "seg-bar";
    (
      [
        ["flashcards", t("learnModeFlashcards", lang)],
        ["match", t("learnModeMatch", lang)],
        ["blitz", t("learnModeBlitz", lang)],
        ["scramble", t("learnModeScramble", lang)],
      ] as [PracticeMode, string][]
    ).forEach(([val, label]) => {
      const isAct = this.practiceMode === val;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""} whitespace-nowrap shrink-0`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = label;
      b.addEventListener("click", () => {
        if (this.practiceMode !== val) {
          this.practiceMode = val;
          this.deckState = null;
          this.render();
        }
      });
      seg.appendChild(b);
    });
    return seg;
  }

  private buildDisclosurePanel(
    title: string,
    isOpen: boolean,
    onToggle: () => void,
    buildBody: (body: HTMLElement) => void,
    lang: Lang
  ): HTMLDivElement {
    const box = document.createElement("div");
    box.className = "glass-panel mb-4";
    const hdrBtn = document.createElement("button");
    hdrBtn.type = "button";
    hdrBtn.className = "learn-disclosure-btn";
    hdrBtn.setAttribute("aria-expanded", String(isOpen));
    const left = document.createElement("span");
    left.className = "font-bold text-base";
    left.style.fontFamily = "var(--font-disp)";
    left.textContent = title;
    const right = document.createElement("span");
    right.className =
      "text-xs font-semibold text-[var(--muted)] flex items-center gap-1.5 shrink-0";
    right.textContent = isOpen
      ? `${t("learnHideDetails", lang)} ▾`
      : `${t("learnClickToShow", lang)} ▸`;
    hdrBtn.append(left, right);
    hdrBtn.addEventListener("click", onToggle);
    box.appendChild(hdrBtn);
    if (isOpen) {
      const body = document.createElement("div");
      body.className = "mt-3 pt-3 border-t border-[var(--line)]";
      buildBody(body);
      box.appendChild(body);
    }
    return box;
  }

  private buildCountryFlashCards(
    codes: string[],
    topic: Exclude<LearnTopic, "us" | "ac" | "bones" | "muscles">,
    lang: Lang,
    reverse: boolean
  ): FlashCardItem[] {
    const out: FlashCardItem[] = [];
    for (const code of codes) {
      const c = COUNTRY_BY_CODE[code];
      if (!c) continue;
      const f = COUNTRY_FACTS[code];
      if (isFactTopic(topic) && topic !== "cap" && topic !== "sub" && !f) continue;

      const cName = countryDisplayName(c, lang);
      const otherName = lang === "ja" ? c.name : c.ja;
      const gdpText = `${t("atlasFactGdp", lang)}: ${formatGdpUsd(getCountryGdpB(c.code), lang)}`;
      const tip = `${countryTip(c, lang)} (${gdpText})`;
      const accuracyText = this.formatAccuracy(c.code, topic, lang);

      if (topic === "flag") {
        if (!reverse) {
          out.push({
            key: code,
            flagCode: code,
            flagName: c.name,
            frontTitle: regionDisplayName(c.region, lang),
            frontSub: t("learnFlashTapReveal", lang),
            backTitle: cName,
            backSub: otherName,
            tip,
            accuracyText,
          });
        } else {
          out.push({
            key: code,
            frontTitle: cName,
            frontSub: otherName,
            backTitle: cName,
            backSub: regionDisplayName(c.region, lang),
            flagCode: code,
            flagName: c.name,
            tip,
            accuracyText,
          });
        }
        continue;
      }

      if (topic === "map") {
        const cap = lang === "ja" ? `${c.capJa} (${c.capEn})` : `${c.capEn} (${c.capJa})`;
        if (!reverse) {
          out.push({
            key: code,
            flagCode: code,
            flagName: c.name,
            frontTitle: cName,
            frontSub: `${regionDisplayName(c.region, lang)} · ${subRegionDisplayName(c.subRegion, lang)}`,
            backTitle: cap,
            backSub: otherName,
            tip,
            accuracyText,
          });
        } else {
          out.push({
            key: code,
            frontTitle: cap,
            frontSub: subRegionDisplayName(c.subRegion, lang),
            backTitle: cName,
            backSub: otherName,
            flagCode: code,
            flagName: c.name,
            tip,
            accuracyText,
          });
        }
        continue;
      }

      let ansTitle = "";
      let ansSub = "";
      if (topic === "cap") {
        ansTitle = lang === "ja" ? c.capJa : c.capEn;
        ansSub = lang === "ja" ? c.capEn : c.capJa;
      } else if (topic === "curr" && f) {
        ansTitle = `${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencySymbol})`;
        ansSub = `ISO: ${f.currencyCode}`;
      } else if (topic === "dial" && f) {
        ansTitle = f.dialCode;
        ansSub = regionDisplayName(c.region, lang);
      } else if (topic === "lang" && f) {
        ansTitle = lang === "ja" ? f.langsJa : f.langsEn;
        ansSub = regionDisplayName(c.region, lang);
      } else if (topic === "tld" && f) {
        ansTitle = f.tld;
        ansSub = `ISO: .${c.code.toLowerCase()}`;
      } else if (topic === "drive" && f) {
        ansTitle = f.driveSide === "L" ? t("driveLeft", lang) : t("driveRight", lang);
        ansSub = regionDisplayName(c.region, lang);
      } else if (topic === "sub") {
        ansTitle = subRegionDisplayName(c.subRegion, lang);
        ansSub = regionDisplayName(c.region, lang);
      }

      if (!reverse || !canReverseFlashcard(topic)) {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          frontTitle: cName,
          frontSub: otherName,
          backTitle: ansTitle,
          backSub: ansSub,
          tip,
          accuracyText,
        });
      } else {
        out.push({
          key: code,
          frontTitle: ansTitle,
          frontSub: ansSub,
          backTitle: cName,
          backSub: otherName,
          flagCode: code,
          flagName: c.name,
          tip,
          accuracyText,
        });
      }
    }
    return out;
  }

  private buildUsFlashCards(stateIds: string[], lang: Lang, reverse: boolean): FlashCardItem[] {
    const out: FlashCardItem[] = [];
    for (const id of stateIds) {
      const st = US_STATE_BY_ID[id];
      if (!st) continue;
      const stName = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      const capName = lang === "ja" ? `${st.capJa} (${st.capEn})` : `${st.capEn} (${st.capJa})`;
      const tip = lang === "ja" ? st.tipJa : st.tipEn;
      const accuracyText = this.formatAccuracy(st.id, "us", lang);

      if (!reverse) {
        out.push({
          key: id,
          badgeText: st.id,
          frontTitle: lang === "ja" ? st.ja : st.name,
          frontSub: lang === "ja" ? st.name : st.ja,
          backTitle: capName,
          backSub: stName,
          usStateId: st.id,
          tip,
          accuracyText,
        });
      } else {
        out.push({
          key: id,
          frontTitle: lang === "ja" ? st.capJa : st.capEn,
          frontSub: lang === "ja" ? st.capEn : st.capJa,
          backTitle: stName,
          usStateId: st.id,
          tip,
          accuracyText,
        });
      }
    }
    return out;
  }

  private buildAcFlashCards(codes: string[], lang: Lang, reverse: boolean): FlashCardItem[] {
    const out: FlashCardItem[] = [];
    for (const code of codes) {
      const st = AC_CODE_TO_STATE[code];
      if (!st) continue;
      const stName = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      const note = AC_NOTES[code] || "";
      const tip = lang === "ja" ? st.tipJa : st.tipEn;
      const accuracyText = this.formatAccuracy(code, "ac", lang);

      if (!reverse) {
        out.push({
          key: code,
          frontTitle: code,
          frontSub: t("acTitle", lang),
          backTitle: stName,
          backSub: note,
          usStateId: st.id,
          tip,
          accuracyText,
        });
      } else {
        out.push({
          key: code,
          badgeText: st.id,
          frontTitle: lang === "ja" ? st.ja : st.name,
          frontSub: note || tip,
          backTitle: code,
          backSub: stName,
          usStateId: st.id,
          tip,
          accuracyText,
        });
      }
    }
    return out;
  }

  private buildAnatomyFlashCards(
    ids: string[],
    kind: AnatomyKind,
    lang: Lang,
    reverse: boolean
  ): FlashCardItem[] {
    const dict = kind === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;
    const out: FlashCardItem[] = [];
    for (const id of ids) {
      const it = dict[id];
      if (!it) continue;
      const name = lang === "ja" ? it.ja : it.name;
      const otherName = lang === "ja" ? it.name : it.ja;
      const common = lang === "ja" ? it.commonJa : it.commonEn;
      const fn = lang === "ja" ? it.functionJa : it.functionEn;
      const tip = lang === "ja" ? it.tipJa : it.tipEn;
      const accuracyText = this.formatAccuracy(it.id, kind, lang);

      if (!reverse) {
        out.push({
          key: it.id,
          anatomyKind: kind,
          anatomyId: it.id,
          frontTitle: lang === "ja" ? "ハイライトされた部位は？" : "Name the highlighted structure",
          frontSub: common,
          backTitle: name,
          backSub: `${otherName} — ${fn}`,
          tip,
          accuracyText,
        });
      } else {
        out.push({
          key: it.id,
          anatomyKind: kind,
          anatomyId: it.id,
          frontTitle: name,
          frontSub: `${otherName} · ${common}`,
          backTitle: common,
          backSub: fn,
          tip,
          accuracyText,
        });
      }
    }
    return out;
  }

  private renderFlashcardDeck(
    deckId: string,
    topic: LearnTopic,
    buildItems: (reverse: boolean) => FlashCardItem[],
    lang: Lang,
    onTakeTest?: () => void
  ): void {
    this.detachFlashKeys();
    const host = document.createElement("div");
    host.className = "space-y-4 mb-4";
    this.root.appendChild(host);

    if (!this.deckState || this.deckState.deckId !== deckId) {
      const initial = buildItems(false);
      this.deckState = {
        deckId,
        queue: initial.map((c) => c.key),
        mastered: new Set<string>(),
        total: initial.length,
        flipped: false,
        reverse: false,
      };
    }

    const renderDeckBody = () => {
      const state = this.deckState!;
      const items = buildItems(state.reverse);
      const byKey = new Map(items.map((c) => [c.key, c]));
      host.replaceChildren();

      const bar = document.createElement("div");
      bar.className = "glass-panel space-y-2.5";

      const barTop = document.createElement("div");
      barTop.className = "flex flex-wrap items-center justify-between gap-2";
      const statsEl = document.createElement("span");
      statsEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
      statsEl.textContent = t("learnFlashStats", lang, {
        done: state.mastered.size,
        total: state.total,
        left: state.queue.length,
      });

      const controls = document.createElement("div");
      controls.className = "flex flex-wrap gap-1.5";
      if (canReverseFlashcard(topic)) {
        const swapBtn = document.createElement("button");
        swapBtn.type = "button";
        swapBtn.className = state.reverse
          ? "btn-secondary btn-sm !border-[rgba(115,32,12,0.45)] !text-[var(--accent)] !bg-white/95"
          : "btn-secondary btn-sm";
        swapBtn.setAttribute("aria-pressed", String(state.reverse));
        swapBtn.textContent = t("learnFlashSwapDir", lang);
        swapBtn.addEventListener("click", () => {
          state.reverse = !state.reverse;
          state.flipped = false;
          renderDeckBody();
        });
        controls.appendChild(swapBtn);
      }

      const shufBtn = document.createElement("button");
      shufBtn.type = "button";
      shufBtn.className = "btn-secondary btn-sm";
      shufBtn.textContent = t("learnFlashShuffle", lang);
      shufBtn.disabled = state.queue.length <= 1;
      shufBtn.addEventListener("click", () => {
        state.queue = shuffleArr(state.queue);
        state.flipped = false;
        renderDeckBody();
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "btn-secondary btn-sm";
      resetBtn.textContent = t("learnFlashRestart", lang);
      resetBtn.addEventListener("click", () => {
        state.queue = items.map((c) => c.key);
        state.mastered.clear();
        state.flipped = false;
        renderDeckBody();
      });

      controls.append(shufBtn, resetBtn);
      barTop.append(statsEl, controls);

      const progTrack = document.createElement("div");
      progTrack.className = "progress-track";
      const progFill = document.createElement("div");
      progFill.className = `progress-fill ${state.queue.length === 0 ? "gold" : ""}`;
      const pct = state.total > 0 ? Math.round((state.mastered.size / state.total) * 100) : 0;
      progFill.style.width = `${pct}%`;
      progTrack.appendChild(progFill);

      bar.append(barTop, progTrack);
      host.appendChild(bar);

      if (state.queue.length === 0) {
        const doneBox = document.createElement("div");
        doneBox.className = "glass-panel text-center space-y-3 py-6";
        const dh = document.createElement("h2");
        dh.className = "m-0 text-xl text-[var(--good)]";
        dh.textContent = t("learnFlashDoneTitle", lang);
        const dp = document.createElement("p");
        dp.className = "text-sm text-[var(--muted)] m-0";
        dp.textContent = t("learnFlashDoneDesc", lang, { n: state.total });
        const dActs = document.createElement("div");
        dActs.className = "flex flex-wrap justify-center gap-2 pt-1";
        const againBtn = document.createElement("button");
        againBtn.type = "button";
        againBtn.className = "btn-secondary";
        againBtn.textContent = t("learnFlashRestart", lang);
        againBtn.addEventListener("click", () => {
          state.queue = items.map((c) => c.key);
          state.mastered.clear();
          state.flipped = false;
          renderDeckBody();
        });
        dActs.appendChild(againBtn);
        if (onTakeTest) {
          const tBtn = document.createElement("button");
          tBtn.type = "button";
          tBtn.className = "btn-primary";
          tBtn.textContent = t("capTestBtn", lang);
          tBtn.addEventListener("click", onTakeTest);
          dActs.appendChild(tBtn);
        }
        doneBox.append(dh, dp, dActs);
        host.appendChild(doneBox);
        return;
      }

      const curKey = state.queue[0];
      const card = byKey.get(curKey);
      if (!card) return;

      const cardStage = document.createElement("div");
      cardStage.className = `flashcard-stage ${state.flipped ? "is-revealed" : ""}`;
      cardStage.tabIndex = 0;
      cardStage.setAttribute("role", "button");
      cardStage.addEventListener("click", () => {
        state.flipped = !state.flipped;
        renderDeckBody();
      });

      const showFlagOnFront =
        Boolean(card.flagCode) && !(state.reverse && topic === "flag");
      const showFlagOnBack = Boolean(card.flagCode) && state.reverse && topic === "flag";

      if (card.anatomyKind && card.anatomyId && !state.reverse) {
        const mini = buildAnatomyDiagramSlot(card.anatomyKind, {
          litIds: new Set([card.anatomyId]),
          dimNonLit: true,
          lang,
          mini: true,
          hideLabelsInQuiz: true,
        });
        cardStage.appendChild(mini);
      } else if (showFlagOnFront && card.flagCode) {
        cardStage.appendChild(
          renderFlagImgOrEmoji(
            card.flagCode,
            card.flagName || "",
            topic === "flag" ? "flag-img-lg" : "flag-thumb"
          )
        );
      } else if (card.badgeText && !state.flipped) {
        const chip = document.createElement("span");
        chip.className = "code-chip";
        chip.textContent = card.badgeText;
        cardStage.appendChild(chip);
      }

      const frontTitle = document.createElement("div");
      frontTitle.className =
        topic === "ac" && !state.reverse ? "score-hero m-0" : "text-2xl font-bold";
      frontTitle.style.fontFamily = "var(--font-disp)";
      frontTitle.textContent = card.frontTitle;
      cardStage.appendChild(frontTitle);

      if (card.frontSub) {
        const frontSub = document.createElement("div");
        frontSub.className = "text-xs text-[var(--muted)]";
        frontSub.textContent = card.frontSub;
        cardStage.appendChild(frontSub);
      }

      if (card.accuracyText) {
        const acc = document.createElement("div");
        acc.className = "text-xs font-semibold text-[var(--accent)] tabular-nums";
        acc.textContent = card.accuracyText;
        cardStage.appendChild(acc);
      }

      if (!state.flipped) {
        const tapHint = document.createElement("div");
        tapHint.className = "text-xs font-semibold text-[var(--accent)] mt-2";
        tapHint.textContent = t("learnFlashTapReveal", lang);
        cardStage.appendChild(tapHint);
      } else {
        const divider = document.createElement("div");
        divider.className = "w-full max-w-md border-t border-[var(--line)] pt-3 mt-1 space-y-2";

        if (showFlagOnBack && card.flagCode) {
          const fw = document.createElement("div");
          fw.className = "flex justify-center";
          fw.appendChild(renderFlagImgOrEmoji(card.flagCode, card.flagName || "", "flag-img-lg"));
          divider.appendChild(fw);
        }

        const ansMain = document.createElement("div");
        ansMain.className = "text-2xl font-bold text-[var(--accent)]";
        ansMain.style.fontFamily = "var(--font-disp)";
        ansMain.textContent = card.backTitle;
        divider.appendChild(ansMain);

        if (card.backSub) {
          const ansSub = document.createElement("div");
          ansSub.className = "text-sm font-semibold text-[var(--ink)]";
          ansSub.textContent = card.backSub;
          divider.appendChild(ansSub);
        }

        if (card.tip) {
          const tipP = document.createElement("p");
          tipP.className = "text-xs text-[var(--muted)] m-0 max-w-md mx-auto";
          tipP.textContent = card.tip;
          divider.appendChild(tipP);
        }

        if (card.usStateId) {
          const mini = buildAreaCodeMapSlot(new Set([card.usStateId]), this.useAcGeoMap, {
            lang,
            mini: true,
            dimNonLit: true,
            hideTerritories: topic === "us",
          });
          mini.className = `${mini.className} mx-auto mt-2`;
          divider.appendChild(mini);
        } else if (card.anatomyKind && card.anatomyId && state.reverse) {
          const mini = buildAnatomyDiagramSlot(card.anatomyKind, {
            litIds: new Set([card.anatomyId]),
            dimNonLit: true,
            lang,
            mini: true,
            hideLabelsInQuiz: true,
          });
          mini.className = `${mini.className} mx-auto mt-2`;
          divider.appendChild(mini);
        }

        cardStage.appendChild(divider);
      }
      host.appendChild(cardStage);

      const actionRow = document.createElement("div");
      actionRow.className = "flex flex-wrap items-center justify-center gap-3";

      const markAgain = () => {
        const cur = state.queue.shift();
        if (cur !== undefined) {
          const insertAt = Math.min(state.queue.length, 2);
          state.queue.splice(insertAt, 0, cur);
        }
        state.flipped = false;
        renderDeckBody();
      };
      const markGotIt = () => {
        const cur = state.queue.shift();
        if (cur !== undefined) state.mastered.add(cur);
        state.flipped = false;
        renderDeckBody();
      };

      const bAgain = document.createElement("button");
      bAgain.type = "button";
      bAgain.className = "btn-secondary";
      bAgain.textContent = t("learnFlashAgain", lang);
      bAgain.disabled = !state.flipped;
      bAgain.addEventListener("click", markAgain);

      const bGotIt = document.createElement("button");
      bGotIt.type = "button";
      bGotIt.className = "btn-primary";
      bGotIt.textContent = t("learnFlashGotIt", lang);
      bGotIt.disabled = !state.flipped;
      bGotIt.addEventListener("click", markGotIt);

      actionRow.append(bAgain, bGotIt);
      host.appendChild(actionRow);

      const kbHint = document.createElement("div");
      kbHint.className = "text-center text-xs text-[var(--muted)]";
      kbHint.textContent = t("learnFlashShortcutHint", lang);
      host.appendChild(kbHint);

      this.detachFlashKeys();
      this.flashKeyHandler = (e: KeyboardEvent) => {
        if (!host.isConnected) {
          this.detachFlashKeys();
          return;
        }
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.code === "Space" || e.key === " ") {
          e.preventDefault();
          state.flipped = !state.flipped;
          renderDeckBody();
        } else if ((e.key === "1" || e.key === "ArrowLeft") && state.flipped) {
          e.preventDefault();
          markAgain();
        } else if ((e.key === "2" || e.key === "ArrowRight") && state.flipped) {
          e.preventDefault();
          markGotIt();
        }
      };
      window.addEventListener("keydown", this.flashKeyHandler);
    };

    renderDeckBody();
  }

  private buildPracticeItems(keys: string[], topic: LearnTopic, lang: Lang): PracticeItem[] {
    const out: PracticeItem[] = [];
    if (topic === "us") {
      for (const id of keys) {
        const st = US_STATE_BY_ID[id];
        if (!st) continue;
        const stName = lang === "ja" ? st.ja : st.name;
        const cap = lang === "ja" ? st.capJa : st.capEn;
        out.push({
          key: id,
          badgeText: st.id,
          usStateId: st.id,
          promptText: stName,
          promptSub: `${st.id} · ${lang === "ja" ? st.name : st.ja}`,
          answerText: cap,
          answerSub: lang === "ja" ? st.capEn : st.capJa,
          matchLeftLabel: `${stName} (${st.id})`,
          matchRightLabel: cap,
          matchKey: cap,
          scrambleTarget: cap,
          scramblePrompt: stName,
          scrambleSub: st.id,
          tip: lang === "ja" ? st.tipJa : st.tipEn,
        });
      }
      return out;
    }

    if (topic === "ac") {
      for (const code of keys) {
        const st = AC_CODE_TO_STATE[code];
        if (!st) continue;
        const stName = lang === "ja" ? st.ja : st.name;
        const note = AC_NOTES[code] || "";
        const stFull = `${stName} (${st.id})`;
        out.push({
          key: code,
          usStateId: st.id,
          promptText: code,
          promptSub: note || t("acTitle", lang),
          answerText: stFull,
          answerSub: note || (lang === "ja" ? st.name : st.ja),
          matchLeftLabel: code,
          matchRightLabel: stFull,
          matchKey: st.id,
          scrambleTarget: stName,
          scramblePrompt: code,
          scrambleSub: note || t("acTitle", lang),
          tip: lang === "ja" ? st.tipJa : st.tipEn,
        });
      }
      return out;
    }

    if (topic === "bones" || topic === "muscles") {
      const dict = topic === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;
      for (const id of keys) {
        const it: AnatomyItem | undefined = dict[id];
        if (!it) continue;
        const name = lang === "ja" ? it.ja : it.name;
        const common = lang === "ja" ? it.commonJa : it.commonEn;
        const fn = lang === "ja" ? it.functionJa : it.functionEn;
        out.push({
          key: it.id,
          anatomyKind: topic,
          anatomyId: it.id,
          promptText: fn,
          promptSub: common,
          answerText: name,
          answerSub: lang === "ja" ? it.name : it.ja,
          matchLeftLabel: name,
          matchRightLabel: common,
          matchKey: it.id,
          scrambleTarget: name,
          scramblePrompt: common,
          scrambleSub: fn,
          tip: lang === "ja" ? it.tipJa : it.tipEn,
        });
      }
      return out;
    }

    for (const code of keys) {
      const c = COUNTRY_BY_CODE[code];
      if (!c) continue;
      const f = COUNTRY_FACTS[code];
      if (isFactTopic(topic) && topic !== "cap" && topic !== "sub" && !f) continue;

      const cName = countryDisplayName(c, lang);
      const otherName = lang === "ja" ? c.name : c.ja;
      const cap = lang === "ja" ? c.capJa : c.capEn;
      const subReg = subRegionDisplayName(c.subRegion, lang);
      const tip = countryTip(c, lang);

      if (topic === "flag") {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: regionDisplayName(c.region, lang),
          promptSub: subReg,
          answerText: cName,
          answerSub: otherName,
          matchLeftLabel: "",
          matchRightLabel: cName,
          matchKey: code,
          scrambleTarget: cName,
          scramblePrompt: regionDisplayName(c.region, lang),
          scrambleSub: subReg,
          tip,
        });
      } else if (topic === "map") {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: subReg,
          answerText: cap,
          answerSub: otherName,
          matchLeftLabel: cName,
          matchRightLabel: cap,
          matchKey: cap,
          scrambleTarget: cName,
          scramblePrompt: `${cap} · ${subReg}`,
          scrambleSub: regionDisplayName(c.region, lang),
          scrambleHideFlag: true,
          tip,
        });
      } else if (topic === "cap") {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: cap,
          answerSub: lang === "ja" ? c.capEn : c.capJa,
          matchLeftLabel: cName,
          matchRightLabel: cap,
          matchKey: cap,
          scrambleTarget: cap,
          scramblePrompt: cName,
          scrambleSub: regionDisplayName(c.region, lang),
          tip,
        });
      } else if (topic === "curr" && f) {
        const currName = lang === "ja" ? f.currencyJa : f.currencyEn;
        const currLabel = `${currName} (${f.currencySymbol})`;
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: otherName,
          answerText: currLabel,
          answerSub: `ISO: ${f.currencyCode}`,
          matchLeftLabel: cName,
          matchRightLabel: currLabel,
          matchKey: `${f.currencyCode}:${f.currencyEn}`,
          scrambleTarget: currName,
          scramblePrompt: cName,
          scrambleSub: `${f.currencyCode} · ${f.currencySymbol}`,
          tip,
        });
      } else if (topic === "dial" && f) {
        const digits = f.dialCode.replace(/[^0-9]/g, "");
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: f.dialCode,
          answerSub: subReg,
          matchLeftLabel: cName,
          matchRightLabel: f.dialCode,
          matchKey: f.dialCode,
          scrambleTarget: digits || f.dialCode,
          scramblePrompt: cName,
          scrambleSub: t("learnTopicDial", lang),
          scrambleDigitBank: true,
          tip,
        });
      } else if (topic === "lang" && f) {
        const langsTxt = lang === "ja" ? f.langsJa : f.langsEn;
        const primaryLang = langsTxt.split(/[、,/]/)[0].trim() || langsTxt;
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: langsTxt,
          answerSub: subReg,
          matchLeftLabel: cName,
          matchRightLabel: langsTxt,
          matchKey: langsTxt,
          scrambleTarget: primaryLang,
          scramblePrompt: cName,
          scrambleSub: regionDisplayName(c.region, lang),
          tip,
        });
      } else if (topic === "tld" && f) {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: f.tld,
          answerSub: subReg,
          matchLeftLabel: cName,
          matchRightLabel: f.tld,
          matchKey: f.tld,
          scrambleTarget: f.tld.replace(/^\./, ""),
          scramblePrompt: cName,
          scrambleSub: t("learnTopicTld", lang),
          tip,
        });
      } else if (topic === "drive" && f) {
        const sideLabel = f.driveSide === "L" ? t("driveLeft", lang) : t("driveRight", lang);
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: sideLabel,
          answerSub: subReg,
          matchLeftLabel: cName,
          matchRightLabel: sideLabel,
          matchKey: f.driveSide,
          matchAltRightLabel: cap,
          matchAltKey: cap,
          scrambleTarget: cName,
          scramblePrompt: `${sideLabel} · ${cap}`,
          scrambleSub: regionDisplayName(c.region, lang),
          scrambleHideFlag: true,
          tip,
        });
      } else if (topic === "sub") {
        out.push({
          key: code,
          flagCode: code,
          flagName: c.name,
          promptText: cName,
          promptSub: regionDisplayName(c.region, lang),
          answerText: subReg,
          answerSub: regionDisplayName(c.region, lang),
          matchLeftLabel: cName,
          matchRightLabel: subReg,
          matchKey: c.subRegion,
          matchAltRightLabel: cap,
          matchAltKey: cap,
          scrambleTarget: cName,
          scramblePrompt: subReg,
          scrambleSub: `${t("atlasFactCapital", lang)}: ${cap}`,
          scrambleHideFlag: true,
          tip,
        });
      }
    }
    return out;
  }

  private buildPracticeDistractors(topic: LearnTopic, lang: Lang): PracticeDistractor[] {
    const out: PracticeDistractor[] = [];
    const seen = new Set<string>();
    const add = (text: string, matchKey: string) => {
      if (!text || seen.has(matchKey)) return;
      seen.add(matchKey);
      out.push({ text, matchKey });
    };

    if (topic === "us") {
      for (const st of Object.values(US_STATE_BY_ID)) {
        const cap = lang === "ja" ? st.capJa : st.capEn;
        add(cap, cap);
      }
      return out;
    }
    if (topic === "ac") {
      for (const st of Object.values(AC_STATE_BY_ID)) {
        add(`${lang === "ja" ? st.ja : st.name} (${st.id})`, st.id);
      }
      return out;
    }
    if (topic === "bones") {
      for (const b of BONE_ITEMS) {
        add(lang === "ja" ? b.ja : b.name, b.id);
      }
      return out;
    }
    if (topic === "muscles") {
      for (const m of MUSCLE_ITEMS) {
        add(lang === "ja" ? m.ja : m.name, m.id);
      }
      return out;
    }

    const active = getActiveCountries(this.cb.getListMode());
    for (const c of active) {
      const f = COUNTRY_FACTS[c.code];
      if (topic === "flag") {
        add(countryDisplayName(c, lang), c.code);
      } else if (topic === "map" || topic === "cap") {
        const cap = lang === "ja" ? c.capJa : c.capEn;
        add(cap, cap);
      } else if (topic === "curr" && f) {
        add(
          `${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencySymbol})`,
          `${f.currencyCode}:${f.currencyEn}`
        );
      } else if (topic === "dial" && f) {
        add(f.dialCode, f.dialCode);
      } else if (topic === "lang" && f) {
        const lTxt = lang === "ja" ? f.langsJa : f.langsEn;
        add(lTxt, lTxt);
      } else if (topic === "tld" && f) {
        add(f.tld, f.tld);
      } else if (topic === "drive" && f) {
        add(f.driveSide === "L" ? t("driveLeft", lang) : t("driveRight", lang), f.driveSide);
      } else if (topic === "sub") {
        add(subRegionDisplayName(c.subRegion, lang), c.subRegion);
      }
    }
    return out;
  }

  private renderPracticeToolHost(
    mode: "match" | "blitz" | "scramble",
    topic: LearnTopic,
    items: PracticeItem[],
    lang: Lang,
    onTakeTest?: () => void
  ): void {
    this.stopPracticeRuntime();
    if (items.length === 0) return;

    const host = document.createElement("div");
    host.className = "space-y-4 mb-4";
    this.root.appendChild(host);

    if (mode === "match") {
      this.renderMatchPractice(host, topic, items, lang, onTakeTest);
    } else if (mode === "blitz") {
      this.renderBlitzPractice(host, topic, items, lang, onTakeTest);
    } else {
      this.renderScramblePractice(host, items, lang, onTakeTest);
    }
  }

  private renderMatchPractice(
    host: HTMLElement,
    topic: LearnTopic,
    allItems: PracticeItem[],
    lang: Lang,
    onTakeTest?: () => void
  ): void {
    const ROUND_SIZE = 6;
    let pool = shuffleArr(allItems);
    const buildRounds = (list: PracticeItem[]) => {
      if (list.length === 0) return [[]];
      const out: PracticeItem[][] = [];
      for (let i = 0; i < list.length; i += ROUND_SIZE) {
        out.push(list.slice(i, i + ROUND_SIZE));
      }
      if (out.length >= 2 && out[out.length - 1].length === 1) {
        const last = out[out.length - 1];
        const prev = out[out.length - 2];
        if (prev.length > 2) {
          last.unshift(prev.pop()!);
        }
      }
      return out;
    };
    let rounds = buildRounds(pool);
    let roundIdx = 0;
    let selectedLeftKey: string | null = null;
    let selectedRightKey: string | null = null;
    let matchedLeft = new Set<string>();
    let matchedRight = new Set<string>();
    let wrongKeys: [string, string] | null = null;
    let mistakes = 0;
    let startedAt = performance.now();
    let elapsedTotalMs = 0;
    let rightOrder: PracticeItem[] = [];
    let useAltRight = false;

    const clearWrongTimer = () => {
      if (this.practiceTimeoutId !== null) {
        window.clearTimeout(this.practiceTimeoutId);
        this.practiceTimeoutId = null;
      }
    };

    const initRound = () => {
      clearWrongTimer();
      const roundItems = rounds[roundIdx] || [];
      const distinctMatchKeys = new Set(roundItems.map((it) => it.matchKey));
      useAltRight =
        distinctMatchKeys.size < 2 && roundItems.every((it) => Boolean(it.matchAltKey));
      matchedLeft = new Set<string>();
      matchedRight = new Set<string>();
      selectedLeftKey = null;
      selectedRightKey = null;
      wrongKeys = null;
      rightOrder = shuffleArr(roundItems);
    };

    initRound();

    const getMatchKey = (it: PracticeItem) =>
      useAltRight && it.matchAltKey ? it.matchAltKey : it.matchKey;
    const getRightLabel = (it: PracticeItem) =>
      useAltRight && it.matchAltRightLabel ? it.matchAltRightLabel : it.matchRightLabel;

    let statsEl: HTMLElement | null = null;
    const updateTimerText = () => {
      if (!host.isConnected) {
        this.stopPracticeRuntime();
        return;
      }
      const roundItems = rounds[roundIdx] || [];
      const curMs = elapsedTotalMs + (startedAt > 0 ? performance.now() - startedAt : 0);
      if (statsEl) {
        statsEl.textContent = t("learnMatchStats", lang, {
          round: roundIdx + 1,
          rounds: rounds.length,
          done: matchedLeft.size,
          total: roundItems.length,
          mistakes,
          time: formatElapsedTenths(curMs),
        });
      }
    };

    this.practiceTimerId = window.setInterval(updateTimerText, 100);

    const draw = () => {
      host.replaceChildren();
      const roundItems = rounds[roundIdx] || [];
      const roundComplete = roundItems.length > 0 && matchedLeft.size === roundItems.length;
      const allComplete = roundComplete && roundIdx >= rounds.length - 1;

      const bar = document.createElement("div");
      bar.className = "glass-panel space-y-2.5";
      const topRow = document.createElement("div");
      topRow.className = "flex flex-wrap items-center justify-between gap-2";

      statsEl = document.createElement("span");
      statsEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
      updateTimerText();

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
      resetBtn.textContent = t("learnFlashRestart", lang);
      resetBtn.addEventListener("click", () => {
        pool = shuffleArr(allItems);
        rounds = buildRounds(pool);
        roundIdx = 0;
        mistakes = 0;
        elapsedTotalMs = 0;
        startedAt = performance.now();
        if (this.practiceTimerId === null) {
          this.practiceTimerId = window.setInterval(updateTimerText, 100);
        }
        initRound();
        draw();
      });
      topRow.append(statsEl, resetBtn);

      const progTrack = document.createElement("div");
      progTrack.className = "progress-track";
      const progFill = document.createElement("div");
      progFill.className = `progress-fill ${allComplete ? "gold" : ""}`;
      const doneTotal =
        rounds.slice(0, roundIdx).reduce((sum, r) => sum + r.length, 0) + matchedLeft.size;
      const pct = pool.length > 0 ? Math.round((doneTotal / pool.length) * 100) : 0;
      progFill.style.width = `${pct}%`;
      progTrack.appendChild(progFill);

      bar.append(topRow, progTrack);
      host.appendChild(bar);

      if (allComplete) {
        this.stopPracticeRuntime();
        const doneBox = document.createElement("div");
        doneBox.className = "glass-panel text-center space-y-3 py-6";
        const dh = document.createElement("h2");
        dh.className = "m-0 text-xl text-[var(--good)]";
        dh.textContent = t("learnMatchDoneTitle", lang);
        const dp = document.createElement("p");
        dp.className = "text-sm text-[var(--muted)] m-0 tabular-nums";
        dp.textContent = t("learnMatchDoneDesc", lang, {
          total: pool.length,
          time: formatElapsedTenths(elapsedTotalMs),
          mistakes,
        });
        const dActs = document.createElement("div");
        dActs.className = "flex flex-wrap justify-center gap-2 pt-1";
        const againBtn = document.createElement("button");
        againBtn.type = "button";
        againBtn.className = "btn-secondary";
        againBtn.textContent = t("learnFlashRestart", lang);
        againBtn.addEventListener("click", () => resetBtn.click());
        dActs.appendChild(againBtn);
        if (onTakeTest) {
          const tBtn = document.createElement("button");
          tBtn.type = "button";
          tBtn.className = "btn-primary";
          tBtn.textContent = t("capTestBtn", lang);
          tBtn.addEventListener("click", onTakeTest);
          dActs.appendChild(tBtn);
        }
        doneBox.append(dh, dp, dActs);
        host.appendChild(doneBox);
        return;
      }

      if (roundComplete) {
        const nextRoundBox = document.createElement("div");
        nextRoundBox.className = "glass-panel text-center space-y-3 py-5";
        const nh = document.createElement("div");
        nh.className = "font-bold text-lg text-[var(--good)]";
        nh.textContent = `✓ ${roundIdx + 1}/${rounds.length}`;
        const nBtn = document.createElement("button");
        nBtn.type = "button";
        nBtn.className = "btn-primary";
        nBtn.textContent = t("learnMatchNextRound", lang);
        nBtn.addEventListener("click", () => {
          roundIdx++;
          startedAt = performance.now();
          initRound();
          draw();
        });
        nextRoundBox.append(nh, nBtn);
        host.appendChild(nextRoundBox);
        return;
      }

      const hintBar = document.createElement("div");
      hintBar.className = `text-xs font-semibold ${wrongKeys ? "text-[var(--bad)]" : "text-[var(--muted)]"}`;
      hintBar.textContent = wrongKeys ? `✗ ${t("learnMatchWrong", lang)}` : t("learnMatchHint", lang);
      host.appendChild(hintBar);

      const cols = document.createElement("div");
      cols.className = "grid grid-cols-1 sm:grid-cols-2 gap-3";
      const leftCol = document.createElement("div");
      leftCol.className = "space-y-2";
      const rightCol = document.createElement("div");
      rightCol.className = "space-y-2";

      const checkPair = () => {
        if (!selectedLeftKey || !selectedRightKey) return;
        const lItem = roundItems.find((i) => i.key === selectedLeftKey);
        const rItem = rightOrder.find((i) => i.key === selectedRightKey);
        if (!lItem || !rItem) return;

        const kL = getMatchKey(lItem);
        const kR = getMatchKey(rItem);
        const isPairMatch = topic === "flag" ? areFlagsInterchangeable(kL, kR) : kL === kR;
        if (isPairMatch) {
          clearWrongTimer();
          matchedLeft.add(lItem.key);
          matchedRight.add(rItem.key);
          selectedLeftKey = null;
          selectedRightKey = null;
          wrongKeys = null;
          if (matchedLeft.size === roundItems.length && startedAt > 0) {
            elapsedTotalMs += performance.now() - startedAt;
            startedAt = 0;
          }
          draw();
        } else {
          clearWrongTimer();
          mistakes++;
          wrongKeys = [lItem.key, rItem.key];
          selectedLeftKey = null;
          selectedRightKey = null;
          draw();
          const curRound = roundIdx;
          this.practiceTimeoutId = window.setTimeout(() => {
            this.practiceTimeoutId = null;
            if (!host.isConnected || roundIdx !== curRound) return;
            wrongKeys = null;
            draw();
          }, 420);
        }
      };

      for (const it of roundItems) {
        const isMatched = matchedLeft.has(it.key);
        const isSel = selectedLeftKey === it.key;
        const isWrong = wrongKeys?.[0] === it.key;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = isMatched;
        btn.className = `match-card ${isMatched ? "is-matched" : ""} ${isSel ? "is-selected" : ""} ${isWrong ? "is-wrong" : ""}`;
        if (topic === "flag" && it.flagCode) {
          btn.className += " justify-center";
          btn.appendChild(renderFlagImgOrEmoji(it.flagCode, it.flagName || "", "flag-thumb"));
        } else {
          if (it.flagCode) {
            btn.appendChild(renderFlagImgOrEmoji(it.flagCode, it.flagName || "", "flag-thumb"));
          } else if (it.badgeText) {
            const chip = document.createElement("span");
            chip.className = "code-chip";
            chip.textContent = it.badgeText;
            btn.appendChild(chip);
          }
          const lbl = document.createElement("span");
          lbl.textContent = isMatched ? `✓ ${it.matchLeftLabel}` : it.matchLeftLabel;
          btn.appendChild(lbl);
        }
        btn.addEventListener("click", () => {
          if (isMatched) return;
          wrongKeys = null;
          selectedLeftKey = selectedLeftKey === it.key ? null : it.key;
          if (selectedLeftKey && selectedRightKey) checkPair();
          else draw();
        });
        leftCol.appendChild(btn);
      }

      for (const it of rightOrder) {
        const isMatched = matchedRight.has(it.key);
        const isSel = selectedRightKey === it.key;
        const isWrong = wrongKeys?.[1] === it.key;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = isMatched;
        btn.className = `match-card ${isMatched ? "is-matched" : ""} ${isSel ? "is-selected" : ""} ${isWrong ? "is-wrong" : ""}`;
        const lbl = document.createElement("span");
        lbl.textContent = isMatched ? `✓ ${getRightLabel(it)}` : getRightLabel(it);
        btn.appendChild(lbl);
        btn.addEventListener("click", () => {
          if (isMatched) return;
          wrongKeys = null;
          selectedRightKey = selectedRightKey === it.key ? null : it.key;
          if (selectedLeftKey && selectedRightKey) checkPair();
          else draw();
        });
        rightCol.appendChild(btn);
      }

      cols.append(leftCol, rightCol);
      host.appendChild(cols);
    };

    draw();
  }

  private renderBlitzPractice(
    host: HTMLElement,
    topic: LearnTopic,
    allItems: PracticeItem[],
    lang: Lang,
    onTakeTest?: () => void
  ): void {
    const globalDistractors = this.buildPracticeDistractors(topic, lang);
    let deck = shuffleArr(allItems);
    let idx = 0;
    let streak = 0;
    let bestStreak = 0;
    let correctCount = 0;
    let missedItems: PracticeItem[] = [];
    let chosenKey: string | null = null;
    let currentOpts: PracticeDistractor[] = [];
    let startedAt = performance.now();
    let finalTimeMs = 0;

    const buildOpts = (cur: PracticeItem): PracticeDistractor[] => {
      if (topic === "drive") {
        const opts: PracticeDistractor[] = [
          { text: t("driveLeft", lang), matchKey: "L" },
          { text: t("driveRight", lang), matchKey: "R" },
        ];
        return cur.matchKey === "R" ? [opts[1], opts[0]] : opts;
      }
      const seen = new Set<string>(
        topic === "flag" ? getInterchangeableFlagCodes(cur.matchKey) : [cur.matchKey]
      );
      const dist: PracticeDistractor[] = [];
      for (const it of shuffleArr(allItems)) {
        if (!seen.has(it.matchKey)) {
          seen.add(it.matchKey);
          dist.push({ text: it.answerText, matchKey: it.matchKey });
          if (dist.length >= 3) break;
        }
      }
      if (dist.length < 3) {
        for (const g of shuffleArr(globalDistractors)) {
          if (!seen.has(g.matchKey)) {
            seen.add(g.matchKey);
            dist.push(g);
            if (dist.length >= 3) break;
          }
        }
      }
      return shuffleArr([{ text: cur.answerText, matchKey: cur.matchKey }, ...dist]);
    };

    if (deck.length > 0) currentOpts = buildOpts(deck[0]);

    let statsEl: HTMLElement | null = null;
    const updateTimer = () => {
      if (!host.isConnected) {
        this.stopPracticeRuntime();
        return;
      }
      if (statsEl && idx < deck.length) {
        statsEl.textContent = t("learnBlitzStats", lang, {
          idx: idx + 1,
          total: deck.length,
          streak,
          ok: correctCount,
          time: formatElapsedTenths(performance.now() - startedAt),
        });
      }
    };
    this.practiceTimerId = window.setInterval(updateTimer, 100);

    const draw = () => {
      host.replaceChildren();
      const finished = idx >= deck.length;

      const bar = document.createElement("div");
      bar.className = "glass-panel space-y-2.5";
      const topRow = document.createElement("div");
      topRow.className = "flex flex-wrap items-center justify-between gap-2";
      statsEl = document.createElement("span");
      statsEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
      if (finished) {
        statsEl.textContent = `${deck.length}/${deck.length} · ${formatElapsedTenths(finalTimeMs)}`;
      } else {
        updateTimer();
      }
      const restartBtn = document.createElement("button");
      restartBtn.type = "button";
      restartBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
      restartBtn.textContent = t("learnFlashRestart", lang);
      restartBtn.addEventListener("click", () => {
        deck = shuffleArr(allItems);
        idx = 0;
        streak = 0;
        bestStreak = 0;
        correctCount = 0;
        missedItems = [];
        chosenKey = null;
        startedAt = performance.now();
        currentOpts = buildOpts(deck[0]);
        if (this.practiceTimerId === null) {
          this.practiceTimerId = window.setInterval(updateTimer, 100);
        }
        draw();
      });
      topRow.append(statsEl, restartBtn);

      const progTrack = document.createElement("div");
      progTrack.className = "progress-track";
      const progFill = document.createElement("div");
      progFill.className = `progress-fill ${finished ? "gold" : ""}`;
      const pctDone = deck.length > 0 ? Math.round((idx / deck.length) * 100) : 0;
      progFill.style.width = `${pctDone}%`;
      progTrack.appendChild(progFill);

      bar.append(topRow, progTrack);
      host.appendChild(bar);

      if (finished) {
        this.stopPracticeRuntime();
        const doneBox = document.createElement("div");
        doneBox.className = "glass-panel text-center space-y-3 py-6";
        const pct = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 100;
        const dh = document.createElement("h2");
        dh.className = `m-0 text-xl ${pct >= 80 ? "text-[var(--good)]" : ""}`;
        dh.textContent = t("learnBlitzDoneTitle", lang);
        const dp = document.createElement("p");
        dp.className = "text-sm text-[var(--muted)] m-0 tabular-nums";
        dp.textContent = t("learnBlitzDoneDesc", lang, {
          ok: correctCount,
          total: deck.length,
          pct,
          time: formatElapsedTenths(finalTimeMs),
          streak: bestStreak,
        });
        const dActs = document.createElement("div");
        dActs.className = "flex flex-wrap justify-center gap-2 pt-1";
        if (missedItems.length > 0) {
          const mBtn = document.createElement("button");
          mBtn.type = "button";
          mBtn.className = "btn-secondary";
          mBtn.textContent = t("learnBlitzDrillMisses", lang, { n: missedItems.length });
          mBtn.addEventListener("click", () => {
            deck = shuffleArr(missedItems);
            idx = 0;
            streak = 0;
            bestStreak = 0;
            correctCount = 0;
            missedItems = [];
            chosenKey = null;
            startedAt = performance.now();
            currentOpts = buildOpts(deck[0]);
            this.practiceTimerId = window.setInterval(updateTimer, 100);
            draw();
          });
          dActs.appendChild(mBtn);
        }
        const againBtn = document.createElement("button");
        againBtn.type = "button";
        againBtn.className = "btn-secondary";
        againBtn.textContent = t("learnFlashRestart", lang);
        againBtn.addEventListener("click", () => restartBtn.click());
        dActs.appendChild(againBtn);
        if (onTakeTest) {
          const tBtn = document.createElement("button");
          tBtn.type = "button";
          tBtn.className = "btn-primary";
          tBtn.textContent = t("capTestBtn", lang);
          tBtn.addEventListener("click", onTakeTest);
          dActs.appendChild(tBtn);
        }
        doneBox.append(dh, dp, dActs);
        host.appendChild(doneBox);
        return;
      }

      const cur = deck[idx];
      const stage = document.createElement("div");
      stage.className = "glass-panel space-y-4";

      const qHead = document.createElement("div");
      qHead.className = "flex flex-col items-center text-center gap-2";
      if (cur.anatomyKind && cur.anatomyId) {
        qHead.appendChild(
          buildAnatomyDiagramSlot(cur.anatomyKind, {
            litIds: new Set([cur.anatomyId]),
            dimNonLit: true,
            lang,
            mini: true,
            hideLabelsInQuiz: true,
          })
        );
      } else if (cur.flagCode && topic !== "map") {
        qHead.appendChild(
          renderFlagImgOrEmoji(
            cur.flagCode,
            cur.flagName || "",
            topic === "flag" ? "flag-img-lg" : "flag-thumb"
          )
        );
      } else if (cur.badgeText) {
        const chip = document.createElement("span");
        chip.className = "code-chip";
        chip.textContent = cur.badgeText;
        qHead.appendChild(chip);
      }
      const qTitle = document.createElement("div");
      qTitle.className = topic === "ac" ? "score-hero m-0" : "text-2xl font-bold";
      qTitle.style.fontFamily = "var(--font-disp)";
      qTitle.textContent = cur.promptText;
      qHead.appendChild(qTitle);
      if (cur.promptSub) {
        const qSub = document.createElement("div");
        qSub.className = "text-xs text-[var(--muted)]";
        qSub.textContent = cur.promptSub;
        qHead.appendChild(qSub);
      }
      stage.appendChild(qHead);

      const optsGrid = document.createElement("div");
      optsGrid.className = "grid grid-cols-1 sm:grid-cols-2 gap-2.5";
      const isOptCorrect = (optKey: string) =>
        topic === "flag" ? areFlagsInterchangeable(optKey, cur.matchKey) : optKey === cur.matchKey;

      const pickOption = (opt: PracticeDistractor) => {
        if (chosenKey !== null) return;
        chosenKey = opt.matchKey;
        if (isOptCorrect(opt.matchKey)) {
          correctCount++;
          streak++;
          if (streak > bestStreak) bestStreak = streak;
        } else {
          streak = 0;
          missedItems.push(cur);
        }
        draw();
      };

      currentOpts.forEach((opt, optIdx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.disabled = chosenKey !== null;
        let cls = "mc-btn";
        let keyLabel = String(optIdx + 1);
        if (chosenKey !== null) {
          if (isOptCorrect(opt.matchKey)) {
            cls += " is-right";
            keyLabel = "✓";
          } else if (opt.matchKey === chosenKey) {
            cls += " is-wrong";
            keyLabel = "✗";
          }
        }
        btn.className = cls;
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = keyLabel;
        const body = document.createElement("span");
        body.className = "answer-body";
        body.textContent = opt.text;
        btn.append(keyBadge, body);
        btn.addEventListener("click", () => pickOption(opt));
        optsGrid.appendChild(btn);
      });
      stage.appendChild(optsGrid);

      const advance = () => {
        idx++;
        chosenKey = null;
        if (idx >= deck.length) {
          finalTimeMs = performance.now() - startedAt;
        } else {
          currentOpts = buildOpts(deck[idx]);
        }
        draw();
      };

      if (chosenKey !== null) {
        const ok = isOptCorrect(chosenKey);
        const fbRow = document.createElement("div");
        fbRow.className =
          "pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3";
        const fbText = document.createElement("div");
        fbText.className = "space-y-0.5";
        const verdict = document.createElement("div");
        verdict.className = `font-bold text-sm ${ok ? "text-[var(--good)]" : "text-[var(--bad)]"}`;
        verdict.textContent = ok ? `✓ ${cur.answerText}` : `✗ ${cur.answerText}`;
        fbText.appendChild(verdict);
        if (cur.tip) {
          const tipP = document.createElement("div");
          tipP.className = "text-xs text-[var(--muted)]";
          tipP.textContent = cur.tip;
          fbText.appendChild(tipP);
        }
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn-primary btn-sm whitespace-nowrap shrink-0";
        nextBtn.textContent = t("learnBlitzNext", lang);
        nextBtn.addEventListener("click", advance);
        fbRow.append(fbText, nextBtn);
        stage.appendChild(fbRow);
      } else {
        const hintP = document.createElement("div");
        hintP.className = "text-center text-xs text-[var(--muted)]";
        hintP.textContent = t("learnBlitzHint", lang);
        stage.appendChild(hintP);
      }

      host.appendChild(stage);

      if (this.practiceKeyHandler) {
        window.removeEventListener("keydown", this.practiceKeyHandler);
      }
      this.practiceKeyHandler = (e: KeyboardEvent) => {
        if (!host.isConnected) {
          this.stopPracticeRuntime();
          return;
        }
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (chosenKey === null) {
          const num = Number(e.key);
          if (num >= 1 && num <= currentOpts.length) {
            e.preventDefault();
            pickOption(currentOpts[num - 1]);
          }
        } else if (e.key === "Enter" || e.code === "Space" || e.key === " ") {
          e.preventDefault();
          advance();
        }
      };
      window.addEventListener("keydown", this.practiceKeyHandler);
    };

    draw();
  }

  private renderScramblePractice(
    host: HTMLElement,
    allItems: PracticeItem[],
    lang: Lang,
    onTakeTest?: () => void
  ): void {
    interface Tile {
      id: number;
      ch: string;
      used: boolean;
    }
    interface Slot {
      expected: string;
      isSep: boolean;
      tileId: number | null;
      ch: string | null;
    }

    let deck = shuffleArr(allItems);
    let idx = 0;
    let solvedCount = 0;
    let hintCount = 0;
    let slots: Slot[] = [];
    let tiles: Tile[] = [];
    let status: "playing" | "wrong" | "solved" | "skipped" = "playing";

    const setupWord = (item: PracticeItem) => {
      const chars = Array.from(item.scrambleTarget);
      const isSepChar = (ch: string) => /^[\s.\-'()・,&/]$/.test(ch);
      const editableChars: string[] = [];
      slots = chars.map((ch) => {
        const sep = isSepChar(ch);
        if (!sep) editableChars.push(ch);
        return {
          expected: ch,
          isSep: sep,
          tileId: null,
          ch: sep ? ch : null,
        };
      });
      if (editableChars.length === 0) {
        slots = chars.map((ch) => {
          editableChars.push(ch);
          return { expected: ch, isSep: false, tileId: null, ch: null };
        });
      }

      const bankChars = [...editableChars];
      if (item.scrambleDigitBank && bankChars.length < 5) {
        const decoys = shuffleArr(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]).slice(0, 4);
        bankChars.push(...decoys);
      } else if (!item.scrambleDigitBank && bankChars.length < 4 && /^[a-zA-Z]+$/.test(editableChars.join(""))) {
        const decoys = shuffleArr(["a", "e", "i", "o", "r", "s", "t", "n"]).slice(0, 3);
        bankChars.push(...decoys);
      }
      tiles = shuffleArr(bankChars).map((ch, i) => ({
        id: i,
        ch,
        used: false,
      }));
      status = "playing";
    };

    if (deck.length > 0) setupWord(deck[0]);

    const norm = (s: string) => s.toLocaleLowerCase("en-US");

    const draw = () => {
      host.replaceChildren();
      const finished = idx >= deck.length;

      const bar = document.createElement("div");
      bar.className = "glass-panel space-y-2.5";
      const topRow = document.createElement("div");
      topRow.className = "flex flex-wrap items-center justify-between gap-2";
      const statsEl = document.createElement("span");
      statsEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
      statsEl.textContent = t("learnScrambleStats", lang, {
        idx: Math.min(idx + (finished ? 0 : 1), deck.length),
        total: deck.length,
        ok: solvedCount,
        hints: hintCount,
      });

      const restartBtn = document.createElement("button");
      restartBtn.type = "button";
      restartBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
      restartBtn.textContent = t("learnFlashRestart", lang);
      restartBtn.addEventListener("click", () => {
        deck = shuffleArr(allItems);
        idx = 0;
        solvedCount = 0;
        hintCount = 0;
        setupWord(deck[0]);
        draw();
      });
      topRow.append(statsEl, restartBtn);

      const progTrack = document.createElement("div");
      progTrack.className = "progress-track";
      const progFill = document.createElement("div");
      progFill.className = `progress-fill ${finished ? "gold" : ""}`;
      const pct = deck.length > 0 ? Math.round((idx / deck.length) * 100) : 0;
      progFill.style.width = `${pct}%`;
      progTrack.appendChild(progFill);

      bar.append(topRow, progTrack);
      host.appendChild(bar);

      if (finished) {
        this.stopPracticeRuntime();
        const doneBox = document.createElement("div");
        doneBox.className = "glass-panel text-center space-y-3 py-6";
        const dh = document.createElement("h2");
        dh.className = "m-0 text-xl text-[var(--good)]";
        dh.textContent = t("learnScrambleDoneTitle", lang);
        const dp = document.createElement("p");
        dp.className = "text-sm text-[var(--muted)] m-0 tabular-nums";
        dp.textContent = t("learnScrambleDoneDesc", lang, {
          ok: solvedCount,
          total: deck.length,
        });
        const dActs = document.createElement("div");
        dActs.className = "flex flex-wrap justify-center gap-2 pt-1";
        const againBtn = document.createElement("button");
        againBtn.type = "button";
        againBtn.className = "btn-secondary";
        againBtn.textContent = t("learnFlashRestart", lang);
        againBtn.addEventListener("click", () => restartBtn.click());
        dActs.appendChild(againBtn);
        if (onTakeTest) {
          const tBtn = document.createElement("button");
          tBtn.type = "button";
          tBtn.className = "btn-primary";
          tBtn.textContent = t("capTestBtn", lang);
          tBtn.addEventListener("click", onTakeTest);
          dActs.appendChild(tBtn);
        }
        doneBox.append(dh, dp, dActs);
        host.appendChild(doneBox);
        return;
      }

      const cur = deck[idx];
      const stage = document.createElement("div");
      stage.className = "glass-panel space-y-4";

      const pHead = document.createElement("div");
      pHead.className = "flex flex-col items-center text-center gap-1.5";
      if (cur.anatomyKind && cur.anatomyId) {
        pHead.appendChild(
          buildAnatomyDiagramSlot(cur.anatomyKind, {
            litIds: new Set([cur.anatomyId]),
            dimNonLit: true,
            lang,
            mini: true,
            hideLabelsInQuiz: true,
          })
        );
      } else if (cur.flagCode && !cur.scrambleHideFlag) {
        pHead.appendChild(renderFlagImgOrEmoji(cur.flagCode, cur.flagName || "", "flag-thumb"));
      } else if (cur.badgeText) {
        const chip = document.createElement("span");
        chip.className = "code-chip";
        chip.textContent = cur.badgeText;
        pHead.appendChild(chip);
      }
      const pTitle = document.createElement("div");
      pTitle.className = "text-xl font-bold";
      pTitle.style.fontFamily = "var(--font-disp)";
      pTitle.textContent = cur.scramblePrompt;
      pHead.appendChild(pTitle);
      if (cur.scrambleSub) {
        const pSub = document.createElement("div");
        pSub.className = "text-xs text-[var(--muted)]";
        pSub.textContent = cur.scrambleSub;
        pHead.appendChild(pSub);
      }
      stage.appendChild(pHead);

      const checkCompleted = () => {
        if (slots.some((s) => !s.isSep && s.ch === null)) {
          status = "playing";
          return;
        }
        const built = slots.map((s) => s.ch || "").join("");
        if (norm(built) === norm(cur.scrambleTarget)) {
          status = "solved";
          solvedCount++;
        } else {
          status = "wrong";
        }
      };

      const placeTile = (tile: Tile) => {
        if (tile.used || status === "solved" || status === "skipped") return;
        const targetSlot = slots.find((s) => !s.isSep && s.ch === null);
        if (!targetSlot) return;
        tile.used = true;
        targetSlot.tileId = tile.id;
        targetSlot.ch = tile.ch;
        checkCompleted();
        draw();
      };

      const removeSlot = (slot: Slot) => {
        if (slot.isSep || slot.ch === null || status === "solved" || status === "skipped") return;
        if (slot.tileId !== null) {
          const tObj = tiles.find((tItem) => tItem.id === slot.tileId);
          if (tObj) tObj.used = false;
        }
        slot.tileId = null;
        slot.ch = null;
        status = "playing";
        draw();
      };

      const clearAll = () => {
        if (status === "solved" || status === "skipped") return;
        for (const s of slots) {
          if (!s.isSep) {
            s.tileId = null;
            s.ch = null;
          }
        }
        for (const tObj of tiles) tObj.used = false;
        status = "playing";
        draw();
      };

      const useHintLetter = () => {
        if (status === "solved" || status === "skipped") return;
        let slotIdx = slots.findIndex((s) => !s.isSep && s.ch === null);
        if (slotIdx === -1) {
          slotIdx = slots.findIndex(
            (s) => !s.isSep && norm(s.ch || "") !== norm(s.expected)
          );
        }
        if (slotIdx === -1) return;
        const targetSlot = slots[slotIdx];
        if (targetSlot.tileId !== null) {
          const oldTile = tiles.find((tObj) => tObj.id === targetSlot.tileId);
          if (oldTile) oldTile.used = false;
          targetSlot.tileId = null;
          targetSlot.ch = null;
        }
        let matchTile = tiles.find(
          (tObj) => !tObj.used && norm(tObj.ch) === norm(targetSlot.expected)
        );
        if (!matchTile) {
          const donorSlot = slots.find(
            (s, sIdx) =>
              sIdx !== slotIdx &&
              !s.isSep &&
              s.tileId !== null &&
              norm(s.ch || "") === norm(targetSlot.expected) &&
              norm(s.ch || "") !== norm(s.expected)
          );
          if (donorSlot && donorSlot.tileId !== null) {
            matchTile = tiles.find((tObj) => tObj.id === donorSlot.tileId);
            donorSlot.tileId = null;
            donorSlot.ch = null;
          }
        }
        if (matchTile) {
          matchTile.used = true;
          targetSlot.tileId = matchTile.id;
          targetSlot.ch = matchTile.ch;
        } else {
          targetSlot.ch = targetSlot.expected;
        }
        hintCount++;
        checkCompleted();
        draw();
      };

      const advanceWord = () => {
        idx++;
        if (idx < deck.length) setupWord(deck[idx]);
        draw();
      };

      const slotsWrap = document.createElement("div");
      slotsWrap.className = "flex flex-wrap justify-center gap-1.5";
      for (const s of slots) {
        if (s.isSep) {
          const sepEl = document.createElement("span");
          sepEl.className = "letter-slot sep";
          sepEl.textContent = s.expected === " " ? "" : s.expected;
          slotsWrap.appendChild(sepEl);
        } else {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `letter-slot ${s.ch !== null ? "filled cursor-pointer" : ""}`;
          btn.disabled = s.ch === null || status === "solved" || status === "skipped";
          btn.textContent = s.ch ?? "";
          btn.addEventListener("click", () => removeSlot(s));
          slotsWrap.appendChild(btn);
        }
      }
      stage.appendChild(slotsWrap);

      const bankWrap = document.createElement("div");
      bankWrap.className = "flex flex-wrap justify-center gap-2";
      for (const tile of tiles) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "letter-tile";
        btn.disabled = tile.used || status === "solved" || status === "skipped";
        btn.textContent = tile.ch;
        btn.addEventListener("click", () => placeTile(tile));
        bankWrap.appendChild(btn);
      }
      stage.appendChild(bankWrap);

      if (status === "solved" || status === "skipped") {
        const fbRow = document.createElement("div");
        fbRow.className =
          "pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3";
        const fbText = document.createElement("div");
        fbText.className = "space-y-0.5";
        const verdict = document.createElement("div");
        verdict.className = `font-bold text-sm ${status === "solved" ? "text-[var(--good)]" : "text-[var(--muted)]"}`;
        verdict.textContent =
          status === "solved" ? `✓ ${cur.scrambleTarget}` : cur.scrambleTarget;
        fbText.appendChild(verdict);
        if (cur.tip) {
          const tipP = document.createElement("div");
          tipP.className = "text-xs text-[var(--muted)]";
          tipP.textContent = cur.tip;
          fbText.appendChild(tipP);
        }
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn-primary btn-sm whitespace-nowrap shrink-0";
        nextBtn.textContent = t("learnBlitzNext", lang);
        nextBtn.addEventListener("click", advanceWord);
        fbRow.append(fbText, nextBtn);
        stage.appendChild(fbRow);
      } else {
        if (status === "wrong") {
          const errDiv = document.createElement("div");
          errDiv.className = "text-center text-xs font-semibold text-[var(--bad)]";
          errDiv.textContent = `✗ ${t("learnScrambleWrong", lang)}`;
          stage.appendChild(errDiv);
        } else {
          const hintDiv = document.createElement("div");
          hintDiv.className = "text-center text-xs text-[var(--muted)]";
          hintDiv.textContent = t("learnScramblePlaceholder", lang);
          stage.appendChild(hintDiv);
        }

        const ctrlRow = document.createElement("div");
        ctrlRow.className = "flex flex-wrap justify-center gap-2";
        const clrBtn = document.createElement("button");
        clrBtn.type = "button";
        clrBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
        clrBtn.textContent = t("learnScrambleClear", lang);
        clrBtn.addEventListener("click", clearAll);

        const hintBtn = document.createElement("button");
        hintBtn.type = "button";
        hintBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
        hintBtn.textContent = t("learnScrambleHintBtn", lang);
        hintBtn.addEventListener("click", useHintLetter);

        const skipBtn = document.createElement("button");
        skipBtn.type = "button";
        skipBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
        skipBtn.textContent = t("learnScrambleSkip", lang);
        skipBtn.addEventListener("click", () => {
          status = "skipped";
          draw();
        });
        ctrlRow.append(clrBtn, hintBtn, skipBtn);
        stage.appendChild(ctrlRow);
      }

      host.appendChild(stage);

      if (this.practiceKeyHandler) {
        window.removeEventListener("keydown", this.practiceKeyHandler);
      }
      this.practiceKeyHandler = (e: KeyboardEvent) => {
        if (!host.isConnected) {
          this.stopPracticeRuntime();
          return;
        }
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (status === "solved" || status === "skipped") {
          if (e.key === "Enter" || e.code === "Space" || e.key === " ") {
            e.preventDefault();
            advanceWord();
          }
          return;
        }
        if (e.key === "Backspace") {
          e.preventDefault();
          const lastFilled = [...slots].reverse().find((s) => !s.isSep && s.ch !== null);
          if (lastFilled) removeSlot(lastFilled);
          return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const match = tiles.find((tObj) => !tObj.used && norm(tObj.ch) === norm(e.key));
          if (match) {
            e.preventDefault();
            placeTile(match);
          }
        }
      };
      window.addEventListener("keydown", this.practiceKeyHandler);
    };

    draw();
  }

  private renderWeakSpotsDeckView(lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn-secondary btn-sm";
    back.textContent = t("btnBackToLessons", lang);
    back.addEventListener("click", () => {
      this.weakDeckActive = false;
      this.deckState = null;
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = t("learnWeakSpotsTitle", lang);
    top.append(back, title, this.buildPracticeModeToggle(lang));
    this.root.appendChild(top);

    const sub = document.createElement("p");
    sub.className = "text-xs text-[var(--muted)] mt-0 mb-3";
    sub.textContent = t("learnWeakSpotsSub", lang);
    this.root.appendChild(sub);

    const keys = this.getWeakKeys(this.topic);
    if (keys.length === 0) {
      this.weakDeckActive = false;
      this.render();
      return;
    }

    if (this.practiceMode === "flashcards") {
      const deckId = `weak:${this.topic}:${keys.join(",")}`;
      this.renderFlashcardDeck(
        deckId,
        this.topic,
        (rev) => {
          if (this.topic === "us") return this.buildUsFlashCards(keys, lang, rev);
          if (this.topic === "ac") return this.buildAcFlashCards(keys, lang, rev);
          if (this.topic === "bones" || this.topic === "muscles") {
            return this.buildAnatomyFlashCards(keys, this.topic, lang, rev);
          }
          return this.buildCountryFlashCards(keys, this.topic, lang, rev);
        },
        lang
      );
    } else {
      const items = this.buildPracticeItems(keys, this.topic, lang);
      this.renderPracticeToolHost(this.practiceMode, this.topic, items, lang);
    }
  }

  private renderRegionPracticeView(lang: Lang): void {
    const regionLabel =
      this.topic === "us" || this.topic === "ac"
        ? lang === "ja"
          ? "米国"
          : "USA"
        : this.topic === "bones"
          ? t("learnTopicBones", lang)
          : this.topic === "muscles"
            ? t("learnTopicMuscles", lang)
            : regionDisplayName(this.currentRegion, lang);

    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn-secondary btn-sm";
    back.textContent = t("btnBackToLessons", lang);
    back.addEventListener("click", () => {
      this.practiceRegionActive = false;
      this.deckState = null;
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = t("learnPracticeRegionTitle", lang, { region: regionLabel });
    top.append(back, title, this.buildPracticeModeToggle(lang));
    this.root.appendChild(top);

    const subRow = document.createElement("div");
    subRow.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const sub = document.createElement("p");
    sub.className = "text-xs text-[var(--muted)] m-0";
    sub.textContent = t("learnPracticeRegionSub", lang, { region: regionLabel });
    const newSetBtn = document.createElement("button");
    newSetBtn.type = "button";
    newSetBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
    newSetBtn.textContent = t("learnNewSet", lang);
    newSetBtn.addEventListener("click", () => {
      this.practiceSeedKeys = this.pickPracticeRegionKeys(this.topic);
      this.deckState = null;
      this.render();
    });
    subRow.append(sub, newSetBtn);
    this.root.appendChild(subRow);

    if (this.practiceSeedKeys.length === 0) {
      this.practiceSeedKeys = this.pickPracticeRegionKeys(this.topic);
    }
    const keys = this.practiceSeedKeys;
    if (keys.length === 0) {
      this.practiceRegionActive = false;
      this.render();
      return;
    }

    if (this.practiceMode === "flashcards") {
      const deckId = `prac:${this.topic}:${this.currentRegion}:${keys.join(",")}`;
      this.renderFlashcardDeck(
        deckId,
        this.topic,
        (rev) => {
          if (this.topic === "us") return this.buildUsFlashCards(keys, lang, rev);
          if (this.topic === "ac") return this.buildAcFlashCards(keys, lang, rev);
          if (this.topic === "bones" || this.topic === "muscles") {
            return this.buildAnatomyFlashCards(keys, this.topic, lang, rev);
          }
          return this.buildCountryFlashCards(keys, this.topic, lang, rev);
        },
        lang
      );
    } else {
      const items = this.buildPracticeItems(keys, this.topic, lang);
      this.renderPracticeToolHost(this.practiceMode, this.topic, items, lang);
    }
  }

  render(): void {
    this.destroyMap();
    const lang = this.cb.getLang();
    this.root.replaceChildren();

    if (this.weakDeckActive) {
      this.renderWeakSpotsDeckView(lang);
      return;
    }
    if (this.practiceRegionActive) {
      this.renderRegionPracticeView(lang);
      return;
    }
    if (this.topic === "ac" && this.activeAcLesson) {
      this.renderAreaCodeLessonView(this.activeAcLesson, lang);
      return;
    }
    if (this.topic === "us" && this.activeUsLesson) {
      this.renderUsLessonView(this.activeUsLesson, lang);
      return;
    }
    if ((this.topic === "bones" || this.topic === "muscles") && this.activeAnatomyLesson) {
      this.renderAnatomyLessonView(this.topic, this.activeAnatomyLesson, lang);
      return;
    }
    if (this.activeLesson) {
      if (this.topic === "flag") {
        this.renderFlagLessonView(this.activeLesson, lang);
        return;
      }
      if (this.topic === "map") {
        this.renderLessonView(this.activeLesson, lang);
        return;
      }
      if (isFactTopic(this.topic)) {
        this.renderFactsStudyView(this.activeLesson, this.topic, lang);
        return;
      }
    }
    if (this.topic === "ac") {
      this.renderAreaCodesOverview(lang);
      return;
    }
    if (this.topic === "us") {
      this.renderUsStatesOverview(lang);
      return;
    }
    if (this.topic === "bones" || this.topic === "muscles") {
      this.renderAnatomyOverview(this.topic, lang);
      return;
    }
    if (this.topic === "map" || this.topic === "flag") {
      this.renderMapOrFlagOverview(lang);
      return;
    }
    this.renderFactsCourseOverview(this.topic, lang);
  }

  private renderMapOrFlagOverview(lang: Lang): void {
    const listMode = this.cb.getListMode();
    const isFlag = this.topic === "flag";
    const prog = isFlag ? getFlagLearnProgress() : getLearnProgress();

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = isFlag ? t("learnFlagTitle", lang) : t("learnTitle", lang);
    const masteredRegs = ALL_REGIONS.filter((r) => prog.regions[r]?.ok).length;
    const countSpan = document.createElement("span");
    countSpan.className = "text-sm font-semibold text-[var(--muted)] tabular-nums";
    countSpan.textContent = t("learnMasteredCount", lang, {
      done: masteredRegs,
      total: ALL_REGIONS.length,
    });
    head.append(h, countSpan);
    this.root.appendChild(head);

    this.renderTopicTabs(lang);
    this.root.appendChild(this.buildCourseSummaryBar(this.topic, lang));
    if (masteredRegs === ALL_REGIONS.length) this.appendMasteryBanner(lang, this.topic);

    const chips = document.createElement("div");
    chips.className = "seg-bar mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const isCur = reg === this.currentRegion;
      const isDone = Boolean(prog.regions[reg]?.ok);
      b.className = `seg-btn is-sm${isCur ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isCur));
      b.textContent = `${isDone ? "✓ " : ""}${regionDisplayName(reg, lang)}`;
      b.addEventListener("click", () => {
        this.currentRegion = reg;
        this.render();
      });
      chips.appendChild(b);
    }
    this.root.appendChild(chips);

    const tips = isFlag
      ? FLAG_REGION_TIPS[this.currentRegion][lang]
      : REGION_TIPS[this.currentRegion][lang];
    this.root.appendChild(
      this.buildDisclosurePanel(
        isFlag ? t("learnFlagTips", lang) : t("learnRegionTips", lang),
        this.showTips,
        () => {
          this.showTips = !this.showTips;
          this.render();
        },
        (body) => {
          const ul = document.createElement("ul");
          ul.className = "m-0 pl-5 space-y-1 text-sm";
          for (const tip of tips) {
            const li = document.createElement("li");
            li.textContent = tip;
            ul.appendChild(li);
          }
          body.appendChild(ul);
        },
        lang
      )
    );

    const regCountriesList = getActiveCountries(listMode).filter(
      (c) => c.region === this.currentRegion
    );
    const regCountries = regCountriesList.map((c) => c.code);
    const subLessons = getLessonsForRegion(this.currentRegion, listMode);
    const gdpLessons = getGdpLessonsForRegion(this.currentRegion, listMode);
    const lessons = this.lessonGroupBy === "gdp" ? gdpLessons : subLessons;

    if (isFlag) {
      this.root.appendChild(
        this.buildDisclosurePanel(
          `${t("learnFlagGallery", lang)} (${regCountriesList.length})`,
          this.showOverviewGallery,
          () => {
            this.showOverviewGallery = !this.showOverviewGallery;
            this.render();
          },
          (body) => {
            const galGrid = document.createElement("div");
            galGrid.className = "flag-gallery-grid";
            for (const c of regCountriesList) {
              const revealed = this.revealedFlagNames.has(c.code);
              const item = document.createElement("button");
              item.type = "button";
              item.className = `flag-gallery-item cursor-pointer hover:border-[var(--accent)] ${revealed ? "revealed" : ""}`;
              item.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
              const nm = document.createElement("span");
              nm.className = "flag-name-blur";
              nm.textContent = countryDisplayName(c, lang);
              item.appendChild(nm);
              item.addEventListener("click", () => {
                if (!this.revealedFlagNames.has(c.code)) {
                  this.revealedFlagNames.add(c.code);
                  item.classList.add("revealed");
                  return;
                }
                const targetLesson =
                  lessons.find((l) => l.codes.includes(c.code)) || lessons[0];
                if (targetLesson) {
                  this.activeLesson = targetLesson;
                  this.selectedCode = c.code;
                  this.flagStudied.add(c.code);
                  this.revealedFlagNames.clear();
                  this.cb.mascot.say("lessonOpen");
                  this.render();
                }
              });
              galGrid.appendChild(item);
            }
            body.appendChild(galGrid);
          },
          lang
        )
      );
    } else if (WORLD.loaded) {
      const mapBox = document.createElement("div");
      mapBox.className = "mb-4";
      this.root.appendChild(mapBox);
      this.mapView = new MapView({
        container: mapBox,
        style: this.cb.getMapStyle(),
        onStyleChange: (s) => this.cb.setMapStyle(s),
        onSatFail: () => this.cb.mascot.say("satFail"),
      });
      this.mapView.showRegion(regCountries, REGION_BOXES[this.currentRegion], "learn");
    }

    const lhRow = document.createElement("div");
    lhRow.className = "flex flex-wrap items-center justify-between gap-2 mb-2";
    const lh = document.createElement("h2");
    lh.className = "m-0";
    lh.textContent = t("learnLessons", lang);
    lhRow.append(lh, this.buildGroupByRow(lang));
    this.root.appendChild(lhRow);

    if (this.lessonGroupBy === "gdp") {
      const hint = document.createElement("p");
      hint.className = "text-xs text-[var(--muted)] mt-0 mb-3";
      hint.textContent = t("learnGdpHint", lang, {
        region: regionDisplayName(this.currentRegion, lang),
      });
      this.root.appendChild(hint);
    }

    const grid = document.createElement("div");
    grid.className = "lesson-grid mb-5";
    lessons.forEach((lesson, idx) => {
      const lp = prog.lessons[lesson.id];
      const done = Boolean(lp?.ok);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "lesson-card";
      const statusText = lp
        ? lp.ok
          ? t("learnBest", lang, { pct: lp.best })
          : `${t("learnNotPassed", lang)} (${lp.best}%)`
        : t("learnNotStarted", lang);

      const topRow = document.createElement("div");
      topRow.className = "flex items-center gap-2.5 mb-2";
      const badge = document.createElement("span");
      badge.className = `lesson-badge ${done ? "done" : ""}`;
      badge.textContent = done ? "✓" : String(idx + 1);
      const title = document.createElement("strong");
      title.className = "text-sm leading-tight";
      title.textContent = lang === "ja" ? lesson.ja : lesson.en;
      topRow.append(badge, title);

      const metaDiv = document.createElement("div");
      metaDiv.className = "text-xs text-[var(--muted)] tabular-nums";
      metaDiv.textContent = `${t("learnLessonCountries", lang, { n: lesson.codes.length })} · ${statusText}`;
      card.append(topRow, metaDiv);

      if (isFlag) {
        const strip = document.createElement("div");
        strip.className = "flag-mini-strip mt-2.5";
        for (const code of lesson.codes) {
          const c = COUNTRY_BY_CODE[code];
          if (c) strip.appendChild(renderFlagImgOrEmoji(code, c.name, "flag-thumb"));
        }
        card.appendChild(strip);
      }

      card.addEventListener("click", () => {
        this.activeLesson = lesson;
        this.selectedCode = lesson.codes[0] || null;
        this.showSelectedDetails = false;
        this.deckState = null;
        if (this.selectedCode) {
          (isFlag ? this.flagStudied : this.studied).add(this.selectedCode);
        }
        this.revealedFlagNames.clear();
        this.cb.mascot.say("lessonOpen");
        this.render();
      });
      grid.appendChild(card);
    });
    this.root.appendChild(grid);

    const regProg = prog.regions[this.currentRegion];
    const rqCard = document.createElement("div");
    rqCard.className = "glass-panel mb-4";
    const rqTitle = document.createElement("h2");
    rqTitle.textContent = `${t("learnRegionQuiz", lang)}${regProg?.ok ? ` · ✓ ${regProg.best}%` : ""}`;
    rqCard.appendChild(rqTitle);
    const rqDesc = document.createElement("p");
    rqDesc.className = "text-sm text-[var(--muted)] mt-0 mb-3";
    rqDesc.textContent = t("learnRegionUnlocked", lang, {
      n: regCountries.length,
      region: regionDisplayName(this.currentRegion, lang),
    });
    rqCard.appendChild(rqDesc);
    const rqFmtRow = document.createElement("div");
    rqFmtRow.className = "chip-row mb-3";
    const opts = isFlag ? (["type", "mc"] as const) : (["type", "mc", "click"] as const);
    opts.forEach((fmt) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = isFlag ? "learnFlagRegFmt" : "learnMapRegFmt";
      inp.checked = (isFlag ? this.flagTestFormat : this.testFormat) === fmt;
      inp.disabled = fmt === "click" && !WORLD.loaded;
      inp.addEventListener("change", () => {
        if (isFlag) this.flagTestFormat = fmt as "type" | "mc";
        else this.testFormat = fmt;
      });
      const sp = document.createElement("span");
      sp.textContent =
        fmt === "type" ? t("optType", lang) : fmt === "mc" ? t("optMc", lang) : t("optClick", lang);
      lbl.append(inp, sp);
      rqFmtRow.appendChild(lbl);
    });
    rqCard.appendChild(rqFmtRow);
    const rqBtn = document.createElement("button");
    rqBtn.type = "button";
    rqBtn.className = "btn-primary";
    rqBtn.textContent = t("learnStartRegionQuiz", lang);
    rqBtn.addEventListener("click", () => {
      const selectedGame = isFlag
        ? this.flagTestFormat
        : !WORLD.loaded && this.testFormat === "click"
          ? "type"
          : this.testFormat;
      this.cb.onStartTest({
        kind: "region",
        id: this.currentRegion,
        region: this.currentRegion,
        codes: regCountries,
        game: selectedGame,
        mode: isFlag ? "flag" : "map",
      });
    });
    rqCard.appendChild(rqBtn);
    this.root.appendChild(rqCard);

    this.appendResetButton(lang, () => {
      if (isFlag) {
        clearFlagLearnProgress();
        this.flagStudied.clear();
      } else {
        clearLearnProgress();
        this.studied.clear();
      }
      this.render();
    });
  }

  private renderFactsCourseOverview(topic: CountryFactTopic, lang: Lang): void {
    const listMode = this.cb.getListMode();
    const prog =
      topic === "cap"
        ? getCapitalsLearn()
        : topic === "curr"
          ? getCurrencyLearn()
          : topic === "dial" || topic === "lang"
            ? getDialLangLearn()
            : getGeoFactsLearn();
    const isPrefixed =
      topic === "dial" ||
      topic === "lang" ||
      topic === "tld" ||
      topic === "drive" ||
      topic === "sub";
    const lessonKey = (id: string) => (isPrefixed ? `${topic}:${id}` : id);
    const regionKey = (reg: RegionId) => (isPrefixed ? `${topic}:${reg}` : reg);
    const titleKey =
      topic === "cap"
        ? "learnCapTitle"
        : topic === "curr"
          ? "learnCurrTitle"
          : topic === "dial"
            ? "learnDialTitle"
            : topic === "lang"
              ? "learnLangTitle"
              : topic === "tld"
                ? "learnTldTitle"
                : topic === "drive"
                  ? "learnDriveTitle"
                  : "learnSubTitle";

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t(titleKey, lang);
    const masteredRegs = ALL_REGIONS.filter((r) => prog.regions[regionKey(r)]?.passed).length;
    const countSpan = document.createElement("span");
    countSpan.className = "text-sm font-semibold text-[var(--muted)] tabular-nums";
    countSpan.textContent = t("learnMasteredCount", lang, {
      done: masteredRegs,
      total: ALL_REGIONS.length,
    });
    head.append(h, countSpan);
    this.root.appendChild(head);

    this.renderTopicTabs(lang);
    this.root.appendChild(this.buildCourseSummaryBar(topic, lang));
    if (masteredRegs === ALL_REGIONS.length) this.appendMasteryBanner(lang, topic);

    const chips = document.createElement("div");
    chips.className = "seg-bar mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const isCur = reg === this.currentRegion;
      const isDone = Boolean(prog.regions[regionKey(reg)]?.passed);
      b.className = `seg-btn is-sm${isCur ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isCur));
      b.textContent = `${isDone ? "✓ " : ""}${regionDisplayName(reg, lang)}`;
      b.addEventListener("click", () => {
        this.currentRegion = reg;
        this.render();
      });
      chips.appendChild(b);
    }
    this.root.appendChild(chips);

    const subLessons = getLessonsForRegion(this.currentRegion, listMode);
    const gdpLessons = getGdpLessonsForRegion(this.currentRegion, listMode);
    const lessons = this.lessonGroupBy === "gdp" ? gdpLessons : subLessons;
    const lhRow = document.createElement("div");
    lhRow.className = "flex flex-wrap items-center justify-between gap-2 mb-2";
    const lh = document.createElement("h2");
    lh.className = "m-0";
    lh.textContent = t("learnLessons", lang);
    lhRow.append(lh, this.buildGroupByRow(lang));
    this.root.appendChild(lhRow);

    if (this.lessonGroupBy === "gdp") {
      const hint = document.createElement("p");
      hint.className = "text-xs text-[var(--muted)] mt-0 mb-3";
      hint.textContent = t("learnGdpHint", lang, {
        region: regionDisplayName(this.currentRegion, lang),
      });
      this.root.appendChild(hint);
    }

    const grid = document.createElement("div");
    grid.className = "lesson-grid mb-5";
    lessons.forEach((l, i) => {
      const lp = prog.lessons[lessonKey(l.id)];
      const passed = Boolean(lp?.passed);
      const card = document.createElement("div");
      card.className = "lesson-card cursor-default";
      const status = lp
        ? lp.passed
          ? t("learnBest", lang, { pct: lp.best })
          : `${t("learnNotPassed", lang)} (${lp.best}%)`
        : t("learnNotStarted", lang);

      const topRow = document.createElement("div");
      topRow.className = "flex items-center gap-2 mb-2";
      const badge = document.createElement("span");
      badge.className = `lesson-badge ${passed ? "done" : ""}`;
      badge.textContent = passed ? "✓" : String(i + 1);
      const title = document.createElement("strong");
      title.className = "text-sm leading-tight";
      title.textContent = lang === "ja" ? l.ja : l.en;
      topRow.append(badge, title);

      const metaDiv = document.createElement("div");
      metaDiv.className = "text-xs text-[var(--muted)] mb-3 tabular-nums";
      metaDiv.textContent = `${t("learnLessonCountries", lang, { n: l.codes.length })} · ${status}`;
      card.append(topRow, metaDiv);

      const row = document.createElement("div");
      row.className = "flex gap-2";
      const stBtn = document.createElement("button");
      stBtn.type = "button";
      stBtn.className = "btn-secondary btn-sm";
      stBtn.textContent = t("capStudyBtn", lang);
      stBtn.addEventListener("click", () => {
        this.activeLesson = l;
        this.selectedCode = l.codes[0] || null;
        this.revealedCodes.clear();
        this.deckState = null;
        this.cb.mascot.say("lessonOpen");
        this.render();
      });
      const testBtn = document.createElement("button");
      testBtn.type = "button";
      testBtn.className = "btn-primary btn-sm";
      testBtn.textContent = t("capTestBtn", lang);
      testBtn.addEventListener("click", () => {
        this.cb.onStartTopicTest({ topic, kind: "lesson", lesson: l });
      });
      row.append(stBtn, testBtn);
      card.appendChild(row);
      grid.appendChild(card);
    });
    this.root.appendChild(grid);

    const regCountries = getActiveCountries(listMode).filter((c) => c.region === this.currentRegion);
    const regProg = prog.regions[regionKey(this.currentRegion)];
    const rqCard = document.createElement("div");
    rqCard.className = "glass-panel mb-4";
    const rqTitle = document.createElement("h2");
    rqTitle.textContent = `${t("learnRegionQuiz", lang)}${regProg?.passed ? ` · ✓ ${regProg.best}%` : ""}`;
    rqCard.appendChild(rqTitle);
    const rqDesc = document.createElement("p");
    rqDesc.className = "text-sm text-[var(--muted)] mt-0 mb-3";
    rqDesc.textContent = t("learnRegionUnlocked", lang, {
      n: regCountries.length,
      region: regionDisplayName(this.currentRegion, lang),
    });
    rqCard.appendChild(rqDesc);
    const rqBtn = document.createElement("button");
    rqBtn.type = "button";
    rqBtn.className = "btn-primary";
    rqBtn.textContent = t("learnStartRegionQuiz", lang);
    rqBtn.addEventListener("click", () => {
      this.cb.onStartTopicTest({ topic, kind: "region", region: this.currentRegion });
    });
    rqCard.appendChild(rqBtn);
    this.root.appendChild(rqCard);

    this.appendResetButton(lang, () => {
      if (topic === "cap") clearCapitalsProgress();
      else if (topic === "curr") clearCurrencyProgress();
      else if (topic === "dial" || topic === "lang") clearDialLangProgress();
      else clearGeoFactsProgress();
      this.render();
    });
  }

  private renderAreaCodesOverview(lang: Lang): void {
    const learn = getAreaCodeLearn();
    const masteredRegs = AC_REGIONS.filter((r) => learn.regions[r.id]?.passed).length;

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t("learnAcTitle", lang);
    const countSpan = document.createElement("span");
    countSpan.className = "text-sm font-semibold text-[var(--muted)] tabular-nums";
    countSpan.textContent = t("learnMasteredCount", lang, {
      done: masteredRegs,
      total: AC_REGIONS.length,
    });
    head.append(h, countSpan);
    this.root.appendChild(head);

    this.renderTopicTabs(lang);
    this.root.appendChild(this.buildCourseSummaryBar("ac", lang));
    if (masteredRegs === AC_REGIONS.length) this.appendMasteryBanner(lang, "ac");

    this.root.appendChild(
      this.buildDisclosurePanel(
        t("acHowItWorksTitle", lang),
        this.showAcHow,
        () => {
          this.showAcHow = !this.showAcHow;
          this.render();
        },
        (body) => {
          const p = document.createElement("p");
          p.className = "text-sm m-0";
          p.textContent = t("acHowItWorks", lang);
          body.appendChild(p);
        },
        lang
      )
    );

    this.root.appendChild(
      this.buildDisclosurePanel(
        t("acTricksTitle", lang),
        this.showAcTricks,
        () => {
          this.showAcTricks = !this.showAcTricks;
          this.render();
        },
        (body) => {
          const ul = document.createElement("ul");
          ul.className = "m-0 pl-5 space-y-1 text-sm";
          for (const tr of tList("acTricks", lang)) {
            const li = document.createElement("li");
            li.textContent = tr;
            ul.appendChild(li);
          }
          body.appendChild(ul);
        },
        lang
      )
    );

    const mapBox = document.createElement("div");
    mapBox.className = "glass-panel mb-4";
    const mapHead = document.createElement("div");
    mapHead.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const mapTitle = document.createElement("h2");
    mapTitle.className = "m-0";
    mapTitle.textContent = t("acUsMapTitle", lang);
    mapHead.appendChild(mapTitle);
    mapHead.appendChild(this.buildAcMapStyleToggle(lang));
    mapBox.appendChild(mapHead);

    const litSet = new Set(this.previewStateId ? [this.previewStateId] : []);
    mapBox.appendChild(
      buildAreaCodeMapSlot(litSet, this.useAcGeoMap, {
        lang,
        clickable: true,
        onClick: (stId) => {
          this.previewStateId = this.previewStateId === stId ? null : stId;
          this.render();
        },
      })
    );

    if (this.previewStateId && AC_STATE_BY_ID[this.previewStateId]) {
      const st = AC_STATE_BY_ID[this.previewStateId];
      const info = document.createElement("div");
      info.className = "mt-3 pt-3 border-t border-[var(--line)] space-y-1.5";
      const row = document.createElement("div");
      row.className = "flex flex-wrap items-baseline justify-between gap-2";
      const strong = document.createElement("strong");
      strong.textContent = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      const tipSpan = document.createElement("span");
      tipSpan.className = "text-xs text-[var(--muted)]";
      tipSpan.textContent = lang === "ja" ? st.tipJa : st.tipEn;
      row.append(strong, tipSpan);
      info.appendChild(row);

      const codeRow = document.createElement("div");
      codeRow.className = "flex flex-wrap gap-1.5";
      for (const code of st.codes) {
        const chip = document.createElement("span");
        chip.className = "code-chip";
        chip.textContent = code;
        chip.title = AC_NOTES[code] || "";
        codeRow.appendChild(chip);
      }
      info.appendChild(codeRow);
      mapBox.appendChild(info);
    } else {
      const hint = document.createElement("div");
      hint.className = "text-xs text-[var(--muted)] mt-2";
      hint.textContent = t("acUsMapHint", lang);
      mapBox.appendChild(hint);
    }
    this.root.appendChild(mapBox);

    for (const reg of AC_REGIONS) {
      const regBox = document.createElement("div");
      regBox.className = "glass-panel mb-4";
      const lessons = getAcLessonsForRegion(reg.id);
      const regProg = learn.regions[reg.id];
      const rh = document.createElement("div");
      rh.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
      const rhTitle = document.createElement("h2");
      rhTitle.className = "m-0";
      rhTitle.textContent = `${regProg?.passed ? "✓ " : ""}${lang === "ja" ? reg.ja : reg.en}`;
      const rhPct = document.createElement("span");
      rhPct.className = "text-xs text-[var(--muted)] tabular-nums";
      rhPct.textContent = regProg ? `${regProg.best}%` : "";
      rh.append(rhTitle, rhPct);
      regBox.appendChild(rh);

      const lRow = document.createElement("div");
      lRow.className = "flex flex-wrap gap-2 mb-3";
      for (const l of lessons) {
        const lp = learn.lessons[l.id];
        const b = document.createElement("button");
        b.type = "button";
        b.className = lp?.passed ? "btn-lesson-chip is-done" : "btn-lesson-chip";
        const label = lang === "ja" ? l.titleJa : l.titleEn;
        b.textContent = `${lp?.passed ? "✓ " : ""}${label} (${l.codes.length})`;
        b.addEventListener("click", () => {
          this.activeAcLesson = l;
          this.revealedAcStates.clear();
          this.deckState = null;
          this.cb.mascot.say("lessonOpen");
          this.render();
        });
        lRow.appendChild(b);
      }
      regBox.appendChild(lRow);

      const rqBtn = document.createElement("button");
      rqBtn.type = "button";
      rqBtn.className = "btn-primary btn-sm";
      rqBtn.textContent = t("learnStartRegionQuiz", lang);
      rqBtn.addEventListener("click", () => {
        this.cb.onStartTopicTest({ topic: "ac", kind: "region", regionId: reg.id });
      });
      regBox.appendChild(rqBtn);
      this.root.appendChild(regBox);
    }

    this.appendResetButton(
      lang,
      () => {
        clearAreaCodeProgress();
        this.render();
      },
      "acResetBtn"
    );
  }

  private buildAcMapStyleToggle(lang: Lang): HTMLDivElement {
    const seg = document.createElement("div");
    seg.className = "seg-bar seg-pill";
    const bGeo = document.createElement("button");
    bGeo.type = "button";
    bGeo.className = `seg-btn is-sm${this.useAcGeoMap ? " is-active" : ""}`;
    bGeo.setAttribute("aria-pressed", String(this.useAcGeoMap));
    bGeo.textContent = t("acViewGeoMap", lang);
    bGeo.addEventListener("click", () => {
      this.useAcGeoMap = true;
      this.render();
    });
    const bTile = document.createElement("button");
    bTile.type = "button";
    bTile.className = `seg-btn is-sm${!this.useAcGeoMap ? " is-active" : ""}`;
    bTile.setAttribute("aria-pressed", String(!this.useAcGeoMap));
    bTile.textContent = t("acViewTileMap", lang);
    bTile.addEventListener("click", () => {
      this.useAcGeoMap = false;
      this.render();
    });
    seg.append(bGeo, bTile);
    return seg;
  }

  private renderFlagLessonView(lesson: Lesson, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn-secondary btn-sm";
    backBtn.textContent = t("btnBackToLessons", lang);
    backBtn.addEventListener("click", () => {
      this.activeLesson = null;
      this.deckState = null;
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(backBtn, title, this.buildStudyModeToggle(lang));
    this.root.appendChild(top);

    const startLessonTest = () => {
      this.cb.onStartTest({
        kind: "lesson",
        id: lesson.id,
        region: lesson.region,
        codes: lesson.codes,
        game: this.flagTestFormat,
        mode: "flag",
      });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `flag:${lesson.id}`,
        "flag",
        (rev) => this.buildCountryFlashCards(lesson.codes, "flag", lang, rev),
        lang,
        startLessonTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        "flag",
        this.buildPracticeItems(lesson.codes, "flag", lang),
        lang,
        startLessonTest
      );
    } else {
      const controlsBar = document.createElement("div");
      controlsBar.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
      const coverLbl = document.createElement("label");
      coverLbl.className = "choice-chip";
      const coverCb = document.createElement("input");
      coverCb.type = "checkbox";
      coverCb.checked = this.coverFlagNames;
      coverCb.addEventListener("change", () => {
        this.coverFlagNames = coverCb.checked;
        this.revealedFlagNames.clear();
        syncAll();
      });
      const coverSpan = document.createElement("span");
      coverSpan.textContent = t("learnHideNames", lang);
      coverLbl.append(coverCb, coverSpan);
      controlsBar.append(coverLbl);
      this.root.appendChild(controlsBar);

      const spotlight = document.createElement("div");
      spotlight.className = "glass-panel mb-4";
      this.root.appendChild(spotlight);

      const grid = document.createElement("div");
      grid.className = "learn-flag-grid mb-4";
      this.root.appendChild(grid);

      const renderSpotlight = () => {
        spotlight.replaceChildren();
        const code = this.selectedCode || lesson.codes[0];
        const c = COUNTRY_BY_CODE[code];
        if (!c) return;
        const idx = lesson.codes.indexOf(code);
        const isHidden = this.coverFlagNames && !this.revealedFlagNames.has(code);
        const revealThis = () => {
          this.revealedFlagNames.add(code);
          syncAll();
        };

        const stage = document.createElement("div");
        stage.className = `flag-stage mb-3 ${isHidden ? "cursor-pointer" : ""}`;
        stage.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-img-lg"));
        if (isHidden) stage.addEventListener("click", revealThis);
        spotlight.appendChild(stage);

        const detailsBtn = document.createElement("div");
        detailsBtn.className = `rounded-xl p-3 mb-3 transition-colors ${isHidden ? "bg-white/45 border border-dashed border-[rgba(115,32,12,0.4)] cursor-pointer" : ""} ${!isHidden ? "revealed" : ""}`;
        if (isHidden) {
          const hint = document.createElement("div");
          hint.className = "text-xs font-semibold text-[var(--accent)] mb-1.5";
          hint.textContent = t("learnDetailsHidden", lang);
          detailsBtn.appendChild(hint);
          detailsBtn.addEventListener("click", revealThis);
        }
        const primary = document.createElement("div");
        primary.className = `text-xl font-bold ${isHidden ? "flag-name-blur" : ""}`;
        primary.textContent = countryDisplayName(c, lang);
        const secondary = document.createElement("div");
        secondary.className = `text-xs text-[var(--muted)] ${isHidden ? "flag-name-blur" : ""}`;
        secondary.textContent = isGdpLessonId(lesson.id)
          ? `${lang === "ja" ? c.name : c.ja} · ${t("atlasFactGdp", lang)}: ${formatGdpUsd(getCountryGdpB(c.code), lang)}`
          : lang === "ja"
            ? c.name
            : c.ja;
        const tip = document.createElement("p");
        tip.className = `text-sm mb-0 mt-2 ${isHidden ? "flag-name-blur" : ""}`;
        tip.textContent = countryTip(c, lang);
        detailsBtn.append(primary, secondary, tip);
        spotlight.appendChild(detailsBtn);

        const nav = document.createElement("div");
        nav.className = "flex flex-wrap gap-2";
        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "btn-secondary btn-sm";
        prevBtn.textContent = t("btnPrev", lang);
        prevBtn.disabled = idx <= 0;
        prevBtn.addEventListener("click", () => {
          if (idx > 0) selectCode(lesson.codes[idx - 1]);
        });
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn-secondary btn-sm";
        nextBtn.textContent = t("btnNext", lang);
        nextBtn.disabled = idx >= lesson.codes.length - 1;
        nextBtn.addEventListener("click", () => {
          if (idx < lesson.codes.length - 1) selectCode(lesson.codes[idx + 1]);
        });
        nav.append(prevBtn, nextBtn);
        if (!isHidden && WORLD.loaded) {
          const mapBtn = document.createElement("button");
          mapBtn.type = "button";
          mapBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
          mapBtn.textContent = `⤢ ${t("reviewViewOnMap", lang)}`;
          mapBtn.addEventListener("click", () => {
            openCountryModal(c, lang, this.cb.getMapStyle(), { startExpanded: true });
          });
          nav.appendChild(mapBtn);
        }
        spotlight.appendChild(nav);
      };

      const renderGrid = () => {
        grid.replaceChildren();
        for (const code of lesson.codes) {
          const c = COUNTRY_BY_CODE[code];
          if (!c) continue;
          const isSelected = code === this.selectedCode;
          const isRevealed = !this.coverFlagNames || this.revealedFlagNames.has(code);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `learn-flag-btn ${isSelected ? "active" : ""} ${isRevealed ? "revealed" : ""}`;
          btn.appendChild(renderFlagImgOrEmoji(code, c.name, "flag-thumb"));
          const nm = document.createElement("span");
          nm.className = this.coverFlagNames ? "flag-name-blur" : "";
          nm.appendChild(document.createTextNode(countryDisplayName(c, lang)));
          const tick = document.createElement("span");
          tick.className = "study-tick text-[var(--good)] font-bold";
          tick.textContent = this.flagStudied.has(code) ? " ✓" : "";
          nm.appendChild(tick);
          btn.appendChild(nm);
          btn.addEventListener("click", () => {
            if (this.coverFlagNames && this.selectedCode === code && !this.revealedFlagNames.has(code)) {
              this.revealedFlagNames.add(code);
              syncAll();
            } else {
              selectCode(code);
            }
          });
          grid.appendChild(btn);
        }
      };

      const selectCode = (code: string) => {
        this.selectedCode = code;
        this.flagStudied.add(code);
        syncAll();
      };
      const syncAll = () => {
        renderSpotlight();
        renderGrid();
      };
      syncAll();
    }

    const testBox = document.createElement("div");
    testBox.className = "glass-panel";
    const th = document.createElement("h2");
    th.className = "mb-3";
    th.textContent = t("learnTestHeading", lang);
    testBox.appendChild(th);

    const flagFmtRow = document.createElement("div");
    flagFmtRow.className = "chip-row mb-3";
    (["type", "mc"] as const).forEach((fmt) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "learnFlagTestFmt";
      inp.checked = this.flagTestFormat === fmt;
      inp.addEventListener("change", () => {
        this.flagTestFormat = fmt;
      });
      const sp = document.createElement("span");
      sp.textContent = fmt === "type" ? t("optType", lang) : t("optMc", lang);
      lbl.append(inp, sp);
      flagFmtRow.appendChild(lbl);
    });
    testBox.appendChild(flagFmtRow);

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "btn-primary";
    goBtn.textContent = t("btnTakeMiniTest", lang);
    goBtn.addEventListener("click", startLessonTest);
    testBox.appendChild(goBtn);
    this.root.appendChild(testBox);
  }

  private renderLessonView(lesson: Lesson, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn-secondary btn-sm";
    backBtn.textContent = t("btnBackToLessons", lang);
    backBtn.addEventListener("click", () => {
      this.activeLesson = null;
      this.deckState = null;
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(backBtn, title, this.buildStudyModeToggle(lang));
    this.root.appendChild(top);

    const startLessonTest = () => {
      const selectedGame =
        !WORLD.loaded && this.testFormat === "click" ? "type" : this.testFormat;
      this.cb.onStartTest({
        kind: "lesson",
        id: lesson.id,
        region: lesson.region,
        codes: lesson.codes,
        game: selectedGame,
        mode: "map",
      });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `map:${lesson.id}`,
        "map",
        (rev) => this.buildCountryFlashCards(lesson.codes, "map", lang, rev),
        lang,
        startLessonTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        "map",
        this.buildPracticeItems(lesson.codes, "map", lang),
        lang,
        startLessonTest
      );
    } else {
      const grid = document.createElement("div");
      grid.className = "learn-flag-grid mb-4";
      const infoBox = document.createElement("div");
      infoBox.className = "glass-panel mb-4";

      const renderInfo = () => {
        infoBox.replaceChildren();
        const code = this.selectedCode || lesson.codes[0];
        const c = COUNTRY_BY_CODE[code];
        if (!c) return;
        const f = COUNTRY_FACTS[code];
        const idx = lesson.codes.indexOf(code);

        const hdr = document.createElement("div");
        hdr.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
        const hdrLeft = document.createElement("div");
        hdrLeft.className = "flex items-center gap-3";
        hdrLeft.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
        const txt = document.createElement("div");
        const primary = document.createElement("div");
        primary.className = "text-lg font-bold";
        primary.textContent = countryDisplayName(c, lang);
        const secondary = document.createElement("div");
        secondary.className = "text-xs text-[var(--muted)]";
        const accText = this.formatAccuracy(c.code, "map", lang);
        secondary.textContent = accText
          ? `${lang === "ja" ? c.name : c.ja} · ${accText}`
          : lang === "ja"
            ? c.name
            : c.ja;
        txt.append(primary, secondary);
        hdrLeft.appendChild(txt);

        const toggleDetailsBtn = document.createElement("button");
        toggleDetailsBtn.type = "button";
        toggleDetailsBtn.className = "btn-secondary btn-sm";
        toggleDetailsBtn.textContent = this.showSelectedDetails
          ? t("learnHideDetails", lang)
          : t("learnShowDetails", lang);
        toggleDetailsBtn.addEventListener("click", () => {
          this.showSelectedDetails = !this.showSelectedDetails;
          renderInfo();
        });
        hdr.append(hdrLeft, toggleDetailsBtn);
        infoBox.appendChild(hdr);

        if (this.showSelectedDetails) {
          const detBox = document.createElement("div");
          detBox.className = "mb-3 pt-2.5 border-t border-[var(--line)] space-y-2";
          const tip = document.createElement("p");
          tip.className = "text-sm m-0";
          tip.textContent = countryTip(c, lang);
          detBox.appendChild(tip);
          const parts = [
            `${t("atlasFactCapital", lang)}: ${lang === "ja" ? c.capJa : c.capEn}`,
            `${t("atlasFactGdp", lang)}: ${formatGdpUsd(getCountryGdpB(c.code), lang)}`,
          ];
          if (f) {
            parts.push(`${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencyCode})`);
            parts.push(f.dialCode);
          }
          const factsLine = document.createElement("div");
          factsLine.className = "text-xs text-[var(--muted)] tabular-nums";
          factsLine.textContent = parts.join(" · ");
          detBox.appendChild(factsLine);
          infoBox.appendChild(detBox);
        }

        const nav = document.createElement("div");
        nav.className = "flex flex-wrap gap-2";
        const prevBtn = document.createElement("button");
        prevBtn.type = "button";
        prevBtn.className = "btn-secondary btn-sm";
        prevBtn.textContent = t("btnPrev", lang);
        prevBtn.disabled = idx <= 0;
        prevBtn.addEventListener("click", () => {
          if (idx > 0) updateSelection(lesson.codes[idx - 1], true);
        });
        const nextBtn = document.createElement("button");
        nextBtn.type = "button";
        nextBtn.className = "btn-secondary btn-sm";
        nextBtn.textContent = t("btnNext", lang);
        nextBtn.disabled = idx >= lesson.codes.length - 1;
        nextBtn.addEventListener("click", () => {
          if (idx < lesson.codes.length - 1) updateSelection(lesson.codes[idx + 1], true);
        });
        const wholeBtn = document.createElement("button");
        wholeBtn.type = "button";
        wholeBtn.className = "btn-secondary btn-sm";
        wholeBtn.textContent = t("btnWholeLesson", lang);
        wholeBtn.addEventListener("click", () => {
          this.mapView?.showRegion(lesson.codes, undefined, "learn");
        });
        nav.append(prevBtn, nextBtn, wholeBtn);
        infoBox.appendChild(nav);
      };

      const updateSelection = (code: string, glide = true) => {
        this.selectedCode = code;
        this.showSelectedDetails = false;
        if (code) this.studied.add(code);
        Array.from(grid.children).forEach((btn, idx) => {
          const cCode = lesson.codes[idx];
          btn.classList.toggle("active", cCode === this.selectedCode);
          const tick = btn.querySelector(".study-tick");
          if (tick) tick.textContent = this.studied.has(cCode) ? " ✓" : "";
        });
        if (this.mapView) {
          if (code && WORLD.shapes[code]) {
            this.mapView.show(code, glide ? "direct" : false, lesson.codes);
          } else {
            this.mapView.showRegion(lesson.codes, undefined, "learn");
          }
        }
        renderInfo();
      };

      if (WORLD.loaded) {
        const mapBox = document.createElement("div");
        mapBox.className = "mb-4";
        this.root.appendChild(mapBox);
        this.mapView = new MapView({
          container: mapBox,
          style: this.cb.getMapStyle(),
          clickMode: true,
          onStyleChange: (s) => this.cb.setMapStyle(s),
          onSatFail: () => this.cb.mascot.say("satFail"),
          onCountryClick: (clickedCode) => {
            if (lesson.codes.includes(clickedCode)) {
              updateSelection(clickedCode, true);
            }
          },
        });
        if (this.selectedCode && WORLD.shapes[this.selectedCode]) {
          this.mapView.show(this.selectedCode, false, lesson.codes);
        } else {
          this.mapView.showRegion(lesson.codes, undefined, "learn");
        }
      }

      for (const code of lesson.codes) {
        const c = COUNTRY_BY_CODE[code];
        if (!c) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `learn-flag-btn ${code === this.selectedCode ? "active" : ""}`;
        btn.appendChild(renderFlagImgOrEmoji(code, c.name, "flag-thumb"));
        const nm = document.createElement("span");
        nm.appendChild(document.createTextNode(countryDisplayName(c, lang)));
        const tick = document.createElement("span");
        tick.className = "study-tick text-[var(--good)] font-bold";
        tick.textContent = this.studied.has(code) ? " ✓" : "";
        nm.appendChild(tick);
        btn.appendChild(nm);
        btn.addEventListener("click", () => updateSelection(code, true));
        grid.appendChild(btn);
      }
      this.root.appendChild(grid);
      renderInfo();
      this.root.appendChild(infoBox);
    }

    const testBox = document.createElement("div");
    testBox.className = "glass-panel";
    const th = document.createElement("h2");
    th.className = "mb-3";
    th.textContent = t("learnTestHeading", lang);
    testBox.appendChild(th);

    const fmtRow = document.createElement("div");
    fmtRow.className = "chip-row mb-3";
    (["type", "mc", "click"] as const).forEach((fmt) => {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "learnTestFmt";
      inp.checked = this.testFormat === fmt;
      inp.disabled = fmt === "click" && !WORLD.loaded;
      inp.addEventListener("change", () => {
        this.testFormat = fmt;
      });
      const sp = document.createElement("span");
      sp.textContent =
        fmt === "type" ? t("optType", lang) : fmt === "mc" ? t("optMc", lang) : t("optClick", lang);
      lbl.append(inp, sp);
      fmtRow.appendChild(lbl);
    });
    testBox.appendChild(fmtRow);

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "btn-primary";
    goBtn.textContent = t("btnTakeMiniTest", lang);
    goBtn.addEventListener("click", startLessonTest);
    testBox.appendChild(goBtn);
    this.root.appendChild(testBox);
  }

  private renderFactsStudyView(lesson: Lesson, topic: CountryFactTopic, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn-secondary btn-sm";
    back.textContent = t("btnBackToLessons", lang);
    back.addEventListener("click", () => {
      this.activeLesson = null;
      this.deckState = null;
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(back, h, this.buildStudyModeToggle(lang));
    this.root.appendChild(top);

    const startTest = () => {
      this.cb.onStartTopicTest({ topic, kind: "lesson", lesson });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `${topic}:${lesson.id}`,
        topic,
        (rev) => this.buildCountryFlashCards(lesson.codes, topic, lang, rev),
        lang,
        startTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        topic,
        this.buildPracticeItems(lesson.codes, topic, lang),
        lang,
        startTest
      );
    } else {
      const ctrl = document.createElement("div");
      ctrl.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
      const leftCtrl = document.createElement("div");
      leftCtrl.className = "flex flex-wrap items-center gap-2";

      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = this.coverDetails;
      cb.addEventListener("change", () => {
        this.coverDetails = cb.checked;
        this.revealedCodes.clear();
        this.render();
      });
      const sp = document.createElement("span");
      sp.textContent = t("learnHideAnswers", lang);
      lbl.append(cb, sp);
      leftCtrl.appendChild(lbl);

      if (WORLD.loaded) {
        const mapLbl = document.createElement("label");
        mapLbl.className = "choice-chip";
        const mapCb = document.createElement("input");
        mapCb.type = "checkbox";
        mapCb.checked = this.showFactsMap;
        mapCb.addEventListener("change", () => {
          this.showFactsMap = mapCb.checked;
          this.render();
        });
        const mapSp = document.createElement("span");
        mapSp.textContent = t("learnShowMap", lang);
        mapLbl.append(mapCb, mapSp);
        leftCtrl.appendChild(mapLbl);
      }

      const rightCtrl = document.createElement("div");
      rightCtrl.className = "flex flex-wrap gap-2";
      if (WORLD.loaded && this.showFactsMap) {
        const wholeBtn = document.createElement("button");
        wholeBtn.type = "button";
        wholeBtn.className = "btn-secondary btn-sm";
        wholeBtn.textContent = t("btnWholeLesson", lang);
        wholeBtn.addEventListener("click", () => {
          this.selectedCode = null;
          this.mapView?.showRegion(lesson.codes, undefined, "learn");
          syncRowSelection();
        });
        rightCtrl.appendChild(wholeBtn);
      }

      const allShown =
        !this.coverDetails || lesson.codes.every((code) => this.revealedCodes.has(code));
      const toggleAllBtn = document.createElement("button");
      toggleAllBtn.type = "button";
      toggleAllBtn.className = "btn-secondary btn-sm";
      toggleAllBtn.textContent = allShown ? t("learnHideAll", lang) : t("learnRevealAll", lang);
      toggleAllBtn.addEventListener("click", () => {
        if (allShown) {
          this.coverDetails = true;
          this.revealedCodes.clear();
        } else {
          for (const c of lesson.codes) this.revealedCodes.add(c);
        }
        this.render();
      });
      rightCtrl.appendChild(toggleAllBtn);
      ctrl.append(leftCtrl, rightCtrl);
      this.root.appendChild(ctrl);

      const rowByCode = new Map<string, { row: HTMLDivElement; sync: () => void }>();
      const syncRowSelection = () => {
        for (const [cCode, entry] of rowByCode.entries()) {
          entry.row.classList.toggle("is-selected", cCode === this.selectedCode);
        }
      };

      if (WORLD.loaded && this.showFactsMap) {
        const mapBox = document.createElement("div");
        mapBox.className = "mb-4";
        this.root.appendChild(mapBox);
        this.mapView = new MapView({
          container: mapBox,
          style: this.cb.getMapStyle(),
          clickMode: true,
          onStyleChange: (s) => this.cb.setMapStyle(s),
          onSatFail: () => this.cb.mascot.say("satFail"),
          onCountryClick: (clicked) => {
            if (!lesson.codes.includes(clicked)) return;
            this.selectedCode = clicked;
            this.revealedCodes.add(clicked);
            rowByCode.get(clicked)?.sync();
            syncRowSelection();
            this.mapView?.show(clicked, "direct", lesson.codes);
            rowByCode.get(clicked)?.row.scrollIntoView({ block: "nearest", behavior: "smooth" });
          },
        });
        if (this.selectedCode && WORLD.shapes[this.selectedCode] && lesson.codes.includes(this.selectedCode)) {
          this.mapView.show(this.selectedCode, false, lesson.codes);
        } else {
          this.mapView.showRegion(lesson.codes, undefined, "learn");
        }
      }

      const list = document.createElement("div");
      list.className = "glass-panel mb-4 divide-y divide-slate-200";
      for (const code of lesson.codes) {
        const c = COUNTRY_BY_CODE[code];
        const f = COUNTRY_FACTS[code];
        if (!c) continue;
        if (topic !== "cap" && topic !== "sub" && !f) continue;

        const isRevealed = !this.coverDetails || this.revealedCodes.has(code);
        const row = document.createElement("div");
        row.className = `cap-row py-2.5 cursor-pointer ${isRevealed ? "revealed" : ""} ${this.selectedCode === code ? "is-selected" : ""}`;
        const topRow = document.createElement("div");
        topRow.className = "flex items-center justify-between gap-3";
        const left = document.createElement("div");
        left.className = "flex flex-wrap items-center gap-2.5";
        left.appendChild(renderFlagImgOrEmoji(code, c.name, "flag-thumb"));
        const cName = document.createElement("span");
        cName.className = "font-semibold";
        cName.textContent = countryDisplayName(c, lang);
        left.appendChild(cName);
        if (isGdpLessonId(lesson.id)) {
          const gdpTag = document.createElement("span");
          gdpTag.className = "text-xs text-[var(--muted)] tabular-nums";
          gdpTag.textContent = formatGdpUsd(getCountryGdpB(code), lang);
          left.appendChild(gdpTag);
        }
        const acc = this.formatAccuracy(code, topic, lang);
        if (acc) {
          const accEl = document.createElement("span");
          accEl.className = "text-xs text-[var(--accent)] tabular-nums";
          accEl.textContent = `· ${acc}`;
          left.appendChild(accEl);
        }

        const right = document.createElement("div");
        right.className =
          "cap-blur font-bold text-[var(--accent)] text-right text-sm sm:text-base";
        if (topic === "cap") {
          right.textContent =
            lang === "ja" ? `${c.capJa} (${c.capEn})` : `${c.capEn} (${c.capJa})`;
        } else if (topic === "curr" && f) {
          right.textContent = `${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencyCode} · ${f.currencySymbol})`;
        } else if (topic === "dial" && f) {
          const chip = document.createElement("span");
          chip.className = "code-chip";
          chip.textContent = f.dialCode;
          right.appendChild(chip);
        } else if (topic === "lang" && f) {
          right.textContent = lang === "ja" ? f.langsJa : f.langsEn;
        } else if (topic === "tld" && f) {
          const chip = document.createElement("span");
          chip.className = "code-chip";
          chip.textContent = f.tld;
          right.appendChild(chip);
        } else if (topic === "drive" && f) {
          right.textContent = f.driveSide === "L" ? t("driveLeft", lang) : t("driveRight", lang);
        } else if (topic === "sub") {
          right.textContent = subRegionDisplayName(c.subRegion, lang);
        }
        topRow.append(left, right);
        row.appendChild(topRow);

        const subHint = document.createElement("div");
        subHint.className = "text-xs text-[var(--muted)] mt-1 pl-11";
        const syncSubHint = () => {
          const rev = !this.coverDetails || this.revealedCodes.has(code);
          row.classList.toggle("revealed", rev);
          subHint.textContent = rev ? countryTip(c, lang) : t("learnClickRowReveal", lang);
        };
        syncSubHint();
        row.appendChild(subHint);
        row.addEventListener("click", () => {
          if (this.revealedCodes.has(code)) this.revealedCodes.delete(code);
          else this.revealedCodes.add(code);
          this.selectedCode = code;
          syncSubHint();
          syncRowSelection();
          if (this.mapView && WORLD.shapes[code]) {
            this.mapView.show(code, "direct", lesson.codes);
          }
        });
        rowByCode.set(code, { row, sync: syncSubHint });
        list.appendChild(row);
      }
      this.root.appendChild(list);
    }

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", startTest);
    this.root.appendChild(testBtn);
  }

  private renderAreaCodeLessonView(lesson: AreaCodeLesson, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn-secondary btn-sm";
    backBtn.textContent = t("btnBackToLessons", lang);
    backBtn.addEventListener("click", () => {
      this.activeAcLesson = null;
      this.deckState = null;
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    const rightTop = document.createElement("div");
    rightTop.className = "flex flex-wrap items-center gap-2";
    rightTop.append(this.buildStudyModeToggle(lang), this.buildAcMapStyleToggle(lang));
    top.append(backBtn, h, rightTop);
    this.root.appendChild(top);

    const startTest = () => {
      this.cb.onStartTopicTest({ topic: "ac", kind: "lesson", lesson });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `ac:${lesson.id}`,
        "ac",
        (rev) => this.buildAcFlashCards(lesson.codes, lang, rev),
        lang,
        startTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        "ac",
        this.buildPracticeItems(lesson.codes, "ac", lang),
        lang,
        startTest
      );
    } else {
      const mapWrap = document.createElement("div");
      mapWrap.className = "mb-4";
      mapWrap.appendChild(
        buildAreaCodeMapSlot(new Set(lesson.states), this.useAcGeoMap, {
          lang,
          dimNonLit: true,
          clickable: true,
          onClick: (stId) => {
            if (lesson.states.includes(stId)) {
              if (this.revealedAcStates.has(stId)) this.revealedAcStates.delete(stId);
              else this.revealedAcStates.add(stId);
              this.render();
            }
          },
        })
      );
      this.root.appendChild(mapWrap);

      const ctrl = document.createElement("div");
      ctrl.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
      const stHeading = document.createElement("h2");
      stHeading.className = "m-0";
      stHeading.textContent = t("learnAcStatesTitle", lang);
      const allRevealed = lesson.states.every((id) => this.revealedAcStates.has(id));
      const revAllBtn = document.createElement("button");
      revAllBtn.type = "button";
      revAllBtn.className = "btn-secondary btn-sm";
      revAllBtn.textContent = allRevealed ? t("learnHideAll", lang) : t("learnRevealAll", lang);
      revAllBtn.addEventListener("click", () => {
        if (allRevealed) this.revealedAcStates.clear();
        else for (const id of lesson.states) this.revealedAcStates.add(id);
        this.render();
      });
      ctrl.append(stHeading, revAllBtn);
      this.root.appendChild(ctrl);

      const hintP = document.createElement("p");
      hintP.className = "text-xs text-[var(--muted)] mt-0 mb-3";
      hintP.textContent = t("learnAcStateClickHint", lang);
      this.root.appendChild(hintP);

      for (const stId of lesson.states) {
        const st = AC_STATE_BY_ID[stId];
        if (!st) continue;
        const stCodes = lesson.codes.filter((c) => st.codes.includes(c));
        const isRevealed = this.revealedAcStates.has(stId);
        const card = document.createElement("div");
        card.className = "glass-panel mb-3 cursor-pointer";
        card.addEventListener("click", () => {
          if (this.revealedAcStates.has(stId)) this.revealedAcStates.delete(stId);
          else this.revealedAcStates.add(stId);
          this.render();
        });

        const cardHdr = document.createElement("div");
        cardHdr.className = "flex flex-wrap items-center justify-between gap-2";
        const titleEl = document.createElement("strong");
        titleEl.textContent = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
        const statusEl = document.createElement("span");
        statusEl.className = "text-xs font-semibold text-[var(--muted)]";
        statusEl.textContent = isRevealed
          ? `${t("learnHideDetails", lang)} ▾`
          : `${t("learnClickRowReveal", lang)} (${stCodes.length}) ▸`;
        cardHdr.append(titleEl, statusEl);
        card.appendChild(cardHdr);

        if (isRevealed) {
          const body = document.createElement("div");
          body.className = "mt-2.5 pt-2.5 border-t border-[var(--line)]";
          const tipP = document.createElement("p");
          tipP.className = "text-sm text-[var(--muted)] mt-0 mb-2";
          tipP.textContent = lang === "ja" ? st.tipJa : st.tipEn;
          body.appendChild(tipP);

          const chipsWrap = document.createElement("div");
          chipsWrap.className = "space-y-1.5";
          for (const code of stCodes) {
            const row = document.createElement("div");
            row.className = "flex flex-wrap items-baseline gap-2 text-sm";
            const codeSpan = document.createElement("span");
            codeSpan.className = "code-chip";
            codeSpan.textContent = code;
            const noteSpan = document.createElement("span");
            noteSpan.className = "text-[var(--muted)]";
            const acc = this.formatAccuracy(code, "ac", lang);
            noteSpan.textContent = acc
              ? `${AC_NOTES[code] || ""} · ${acc}`
              : AC_NOTES[code] || "";
            row.append(codeSpan, noteSpan);
            chipsWrap.appendChild(row);
          }
          body.appendChild(chipsWrap);
          card.appendChild(body);
        }
        this.root.appendChild(card);
      }
    }

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("btnTakeMiniTest", lang);
    testBtn.addEventListener("click", startTest);
    this.root.appendChild(testBtn);
  }

  private renderUsStatesOverview(lang: Lang): void {
    const learn = getUsStatesLearn();
    const masteredRegs = US_STATE_REGIONS.filter((r) => learn.regions[r.id]?.passed).length;

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t("learnUsTitle", lang);
    const countSpan = document.createElement("span");
    countSpan.className = "text-sm font-semibold text-[var(--muted)] tabular-nums";
    countSpan.textContent = t("learnMasteredCount", lang, {
      done: masteredRegs,
      total: US_STATE_REGIONS.length,
    });
    head.append(h, countSpan);
    this.root.appendChild(head);

    this.renderTopicTabs(lang);
    this.root.appendChild(this.buildCourseSummaryBar("us", lang));
    if (masteredRegs === US_STATE_REGIONS.length) this.appendMasteryBanner(lang, "us");

    const mapBox = document.createElement("div");
    mapBox.className = "glass-panel mb-4";
    const mapHead = document.createElement("div");
    mapHead.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const mapTitle = document.createElement("h2");
    mapTitle.className = "m-0";
    mapTitle.textContent = t("acUsMapTitle", lang);
    mapHead.appendChild(mapTitle);
    mapHead.appendChild(this.buildAcMapStyleToggle(lang));
    mapBox.appendChild(mapHead);

    const litSet = new Set(this.previewUsStateId ? [this.previewUsStateId] : []);
    mapBox.appendChild(
      buildAreaCodeMapSlot(litSet, this.useAcGeoMap, {
        lang,
        clickable: true,
        hideTerritories: true,
        onClick: (stId) => {
          this.previewUsStateId = this.previewUsStateId === stId ? null : stId;
          this.render();
        },
      })
    );

    if (this.previewUsStateId && US_STATE_BY_ID[this.previewUsStateId]) {
      const st = US_STATE_BY_ID[this.previewUsStateId];
      const info = document.createElement("div");
      info.className = "mt-3 pt-3 border-t border-[var(--line)] space-y-1";
      const row = document.createElement("div");
      row.className = "flex flex-wrap items-baseline justify-between gap-2";
      const strong = document.createElement("strong");
      strong.textContent = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      const capSpan = document.createElement("span");
      capSpan.className = "font-bold text-[var(--accent)]";
      capSpan.textContent =
        lang === "ja" ? `${st.capJa} (${st.capEn})` : `${st.capEn} (${st.capJa})`;
      row.append(strong, capSpan);
      const tipDiv = document.createElement("div");
      tipDiv.className = "text-xs text-[var(--muted)]";
      tipDiv.textContent = lang === "ja" ? st.tipJa : st.tipEn;
      info.append(row, tipDiv);
      mapBox.appendChild(info);
    } else {
      const hint = document.createElement("div");
      hint.className = "text-xs text-[var(--muted)] mt-2";
      hint.textContent = t("learnUsClickHint", lang);
      mapBox.appendChild(hint);
    }
    this.root.appendChild(mapBox);

    for (const reg of US_STATE_REGIONS) {
      const regBox = document.createElement("div");
      regBox.className = "glass-panel mb-4";
      const lessons = getUsLessonsForRegion(reg.id);
      const regProg = learn.regions[reg.id];
      const rh = document.createElement("div");
      rh.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
      const rhTitle = document.createElement("h2");
      rhTitle.className = "m-0";
      rhTitle.textContent = `${regProg?.passed ? "✓ " : ""}${lang === "ja" ? reg.ja : reg.en}`;
      const rhPct = document.createElement("span");
      rhPct.className = "text-xs text-[var(--muted)] tabular-nums";
      rhPct.textContent = regProg ? `${regProg.best}%` : "";
      rh.append(rhTitle, rhPct);
      regBox.appendChild(rh);

      const lRow = document.createElement("div");
      lRow.className = "flex flex-wrap gap-2 mb-3";
      for (const l of lessons) {
        const lp = learn.lessons[l.id];
        const b = document.createElement("button");
        b.type = "button";
        b.className = lp?.passed ? "btn-lesson-chip is-done" : "btn-lesson-chip";
        const label = lang === "ja" ? l.titleJa : l.titleEn;
        b.textContent = `${lp?.passed ? "✓ " : ""}${label} (${l.states.length})`;
        b.addEventListener("click", () => {
          this.activeUsLesson = l;
          this.revealedUsStates.clear();
          this.deckState = null;
          this.cb.mascot.say("lessonOpen");
          this.render();
        });
        lRow.appendChild(b);
      }
      regBox.appendChild(lRow);

      const rqBtn = document.createElement("button");
      rqBtn.type = "button";
      rqBtn.className = "btn-primary btn-sm";
      rqBtn.textContent = t("learnStartRegionQuiz", lang);
      rqBtn.addEventListener("click", () => {
        this.cb.onStartTopicTest({ topic: "us", kind: "region", regionId: reg.id });
      });
      regBox.appendChild(rqBtn);
      this.root.appendChild(regBox);
    }

    this.appendResetButton(
      lang,
      () => {
        clearUsStatesProgress();
        this.render();
      },
      "usResetBtn"
    );
  }

  private renderUsLessonView(lesson: UsStateLesson, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn-secondary btn-sm";
    backBtn.textContent = t("btnBackToLessons", lang);
    backBtn.addEventListener("click", () => {
      this.activeUsLesson = null;
      this.deckState = null;
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    const rightTop = document.createElement("div");
    rightTop.className = "flex flex-wrap items-center gap-2";
    rightTop.append(this.buildStudyModeToggle(lang), this.buildAcMapStyleToggle(lang));
    top.append(backBtn, h, rightTop);
    this.root.appendChild(top);

    const startTest = () => {
      this.cb.onStartTopicTest({ topic: "us", kind: "lesson", lesson });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `us:${lesson.id}`,
        "us",
        (rev) => this.buildUsFlashCards(lesson.states, lang, rev),
        lang,
        startTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        "us",
        this.buildPracticeItems(lesson.states, "us", lang),
        lang,
        startTest
      );
    } else {
      const mapWrap = document.createElement("div");
      mapWrap.className = "mb-4";
      mapWrap.appendChild(
        buildAreaCodeMapSlot(new Set(lesson.states), this.useAcGeoMap, {
          lang,
          dimNonLit: true,
          hideTerritories: true,
          clickable: true,
          onClick: (stId) => {
            if (lesson.states.includes(stId)) {
              if (this.revealedUsStates.has(stId)) this.revealedUsStates.delete(stId);
              else this.revealedUsStates.add(stId);
              this.render();
            }
          },
        })
      );
      this.root.appendChild(mapWrap);

      const ctrl = document.createElement("div");
      ctrl.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = this.coverDetails;
      cb.addEventListener("change", () => {
        this.coverDetails = cb.checked;
        this.revealedUsStates.clear();
        this.render();
      });
      const sp = document.createElement("span");
      sp.textContent = t("learnHideAnswers", lang);
      lbl.append(cb, sp);

      const allRevealed =
        !this.coverDetails || lesson.states.every((id) => this.revealedUsStates.has(id));
      const toggleAllBtn = document.createElement("button");
      toggleAllBtn.type = "button";
      toggleAllBtn.className = "btn-secondary btn-sm";
      toggleAllBtn.textContent = allRevealed ? t("learnHideAll", lang) : t("learnRevealAll", lang);
      toggleAllBtn.addEventListener("click", () => {
        if (allRevealed) {
          this.coverDetails = true;
          this.revealedUsStates.clear();
        } else {
          for (const id of lesson.states) this.revealedUsStates.add(id);
        }
        this.render();
      });
      ctrl.append(lbl, toggleAllBtn);
      this.root.appendChild(ctrl);

      const list = document.createElement("div");
      list.className = "glass-panel mb-4 divide-y divide-slate-200";
      for (const stId of lesson.states) {
        const st = US_STATE_BY_ID[stId];
        if (!st) continue;
        const isRevealed = !this.coverDetails || this.revealedUsStates.has(stId);
        const row = document.createElement("div");
        row.className = `cap-row py-2.5 cursor-pointer ${isRevealed ? "revealed" : ""}`;
        const topRow = document.createElement("div");
        topRow.className = "flex items-center justify-between gap-3";
        const left = document.createElement("div");
        left.className = "flex flex-wrap items-center gap-2.5";
        const idChip = document.createElement("span");
        idChip.className = "code-chip";
        idChip.textContent = st.id;
        const stName = document.createElement("span");
        stName.className = "font-semibold";
        stName.textContent = lang === "ja" ? st.ja : st.name;
        left.append(idChip, stName);
        const acc = this.formatAccuracy(st.id, "us", lang);
        if (acc) {
          const accEl = document.createElement("span");
          accEl.className = "text-xs text-[var(--accent)] tabular-nums";
          accEl.textContent = `· ${acc}`;
          left.appendChild(accEl);
        }

        const right = document.createElement("div");
        right.className =
          "cap-blur font-bold text-[var(--accent)] text-right text-sm sm:text-base";
        right.textContent =
          lang === "ja" ? `${st.capJa} (${st.capEn})` : `${st.capEn} (${st.capJa})`;
        topRow.append(left, right);
        row.appendChild(topRow);

        const subHint = document.createElement("div");
        subHint.className = "text-xs text-[var(--muted)] mt-1 pl-11";
        const syncHint = () => {
          const rev = !this.coverDetails || this.revealedUsStates.has(stId);
          row.classList.toggle("revealed", rev);
          subHint.textContent = rev
            ? lang === "ja"
              ? st.tipJa
              : st.tipEn
            : t("learnClickRowReveal", lang);
        };
        syncHint();
        row.appendChild(subHint);
        row.addEventListener("click", () => {
          if (this.revealedUsStates.has(stId)) this.revealedUsStates.delete(stId);
          else this.revealedUsStates.add(stId);
          syncHint();
        });
        list.appendChild(row);
      }
      this.root.appendChild(list);
    }

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", startTest);
    this.root.appendChild(testBtn);
  }

  private renderAnatomyOverview(kind: AnatomyKind, lang: Lang): void {
    const isBones = kind === "bones";
    const learn = isBones ? getBonesLearn() : getMusclesLearn();
    const regions = isBones ? BONE_REGIONS : MUSCLE_REGIONS;
    const dict = isBones ? BONE_BY_ID : MUSCLE_BY_ID;
    const getLessons = isBones ? getBoneLessonsForRegion : getMuscleLessonsForRegion;
    const masteredRegs = regions.filter((r) => learn.regions[r.id]?.passed).length;

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t(isBones ? "learnBonesTitle" : "learnMusclesTitle", lang);
    const countSpan = document.createElement("span");
    countSpan.className = "text-sm font-semibold text-[var(--muted)] tabular-nums";
    countSpan.textContent = t("learnMasteredCount", lang, {
      done: masteredRegs,
      total: regions.length,
    });
    head.append(h, countSpan);
    this.root.appendChild(head);

    this.renderTopicTabs(lang);
    this.root.appendChild(this.buildCourseSummaryBar(kind, lang));
    this.root.appendChild(
      buildAnatomyPlateBanner(
        kind,
        lang,
        lang === "ja"
          ? "30の主要部位を前面・後面の解剖図でインタラクティブに学習"
          : "Explore 30 major structures across anterior & posterior anatomical views",
        lang === "ja"
          ? `${masteredRegs}/${regions.length} エリア合格`
          : `${masteredRegs}/${regions.length} regions mastered`
      )
    );
    if (masteredRegs === regions.length) this.appendMasteryBanner(lang, kind);

    const diagBox = document.createElement("div");
    diagBox.className = "glass-panel mb-4";
    const infoHost = document.createElement("div");

    const renderInspector = () => {
      infoHost.replaceChildren();
      if (this.previewAnatomyId && dict[this.previewAnatomyId]) {
        const it = dict[this.previewAnatomyId];
        const info = document.createElement("div");
        info.className = "mt-3 pt-3 border-t border-[var(--line)] space-y-1";
        const row = document.createElement("div");
        row.className = "flex flex-wrap items-baseline justify-between gap-2";
        const strong = document.createElement("strong");
        strong.textContent =
          lang === "ja" ? `${it.ja} (${it.name})` : `${it.name} (${it.ja})`;
        const commonSpan = document.createElement("span");
        commonSpan.className = "font-bold text-[var(--accent)] text-sm";
        commonSpan.textContent = lang === "ja" ? it.commonJa : it.commonEn;
        row.append(strong, commonSpan);

        const fnDiv = document.createElement("div");
        fnDiv.className = "text-xs text-[var(--ink)]";
        fnDiv.textContent = lang === "ja" ? it.functionJa : it.functionEn;

        const tipDiv = document.createElement("div");
        tipDiv.className = "text-xs text-[var(--muted)]";
        tipDiv.textContent = lang === "ja" ? it.tipJa : it.tipEn;
        info.append(row, fnDiv, tipDiv);
        infoHost.appendChild(info);
      } else {
        const hint = document.createElement("div");
        hint.className = "text-xs text-[var(--muted)] mt-2";
        hint.textContent = t("learnAnatomyClickHint", lang);
        infoHost.appendChild(hint);
      }
    };

    const vp = buildInteractiveAnatomyViewport(kind, {
      litIds: new Set(this.previewAnatomyId ? [this.previewAnatomyId] : []),
      selectedId: this.previewAnatomyId,
      lang,
      clickable: true,
      onClick: (id) => {
        this.previewAnatomyId = this.previewAnatomyId === id ? null : id;
        vp.updateState({
          litIds: new Set(this.previewAnatomyId ? [this.previewAnatomyId] : []),
          selectedId: this.previewAnatomyId,
        });
        renderInspector();
      },
    });
    this.anatomyViewport = vp;
    diagBox.append(vp.el, infoHost);
    renderInspector();
    this.root.appendChild(diagBox);

    for (const reg of regions) {
      const regBox = document.createElement("div");
      regBox.className = "glass-panel mb-4";
      const lessons = getLessons(reg.id);
      const regProg = learn.regions[reg.id];
      const rh = document.createElement("div");
      rh.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
      const rhTitle = document.createElement("h2");
      rhTitle.className = "m-0";
      rhTitle.textContent = `${regProg?.passed ? "✓ " : ""}${lang === "ja" ? reg.ja : reg.en}`;
      const rhPct = document.createElement("span");
      rhPct.className = "text-xs text-[var(--muted)] tabular-nums";
      rhPct.textContent = regProg ? `${regProg.best}%` : "";
      rh.append(rhTitle, rhPct);
      regBox.appendChild(rh);

      const lRow = document.createElement("div");
      lRow.className = "flex flex-wrap gap-2 mb-3";
      for (const l of lessons) {
        const lp = learn.lessons[l.id];
        const b = document.createElement("button");
        b.type = "button";
        b.className = lp?.passed ? "btn-lesson-chip is-done" : "btn-lesson-chip";
        const label = lang === "ja" ? l.titleJa : l.titleEn;
        b.textContent = `${lp?.passed ? "✓ " : ""}${label} (${l.items.length})`;
        b.addEventListener("click", () => {
          this.activeAnatomyLesson = l;
          this.revealedAnatomyIds.clear();
          this.deckState = null;
          this.cb.mascot.say("lessonOpen");
          this.render();
        });
        lRow.appendChild(b);
      }
      regBox.appendChild(lRow);

      const rqBtn = document.createElement("button");
      rqBtn.type = "button";
      rqBtn.className = "btn-primary btn-sm";
      rqBtn.textContent = t("learnStartRegionQuiz", lang);
      rqBtn.addEventListener("click", () => {
        this.cb.onStartTopicTest({ topic: kind, kind: "region", regionId: reg.id });
      });
      regBox.appendChild(rqBtn);
      this.root.appendChild(regBox);
    }

    this.appendResetButton(
      lang,
      () => {
        if (isBones) clearBonesProgress();
        else clearMusclesProgress();
        this.render();
      },
      isBones ? "bonesResetBtn" : "musclesResetBtn"
    );
  }

  private renderAnatomyLessonView(
    kind: AnatomyKind,
    lesson: AnatomyLesson,
    lang: Lang
  ): void {
    const dict = kind === "bones" ? BONE_BY_ID : MUSCLE_BY_ID;

    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "btn-secondary btn-sm";
    backBtn.textContent = t("btnBackToLessons", lang);
    backBtn.addEventListener("click", () => {
      this.activeAnatomyLesson = null;
      this.deckState = null;
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    top.append(backBtn, h, this.buildStudyModeToggle(lang));
    this.root.appendChild(top);

    const startTest = () => {
      this.cb.onStartTopicTest({ topic: kind, kind: "lesson", lesson });
    };

    if (this.studyMode === "flashcards") {
      this.renderFlashcardDeck(
        `${kind}:${lesson.id}`,
        kind,
        (rev) => this.buildAnatomyFlashCards(lesson.items, kind, lang, rev),
        lang,
        startTest
      );
    } else if (this.studyMode !== "explore") {
      this.renderPracticeToolHost(
        this.studyMode,
        kind,
        this.buildPracticeItems(lesson.items, kind, lang),
        lang,
        startTest
      );
    } else {
      let selectedLessonId: string | null = lesson.items[0] || null;
      const rowSyncers = new Map<string, () => void>();
      const rowEls = new Map<string, HTMLDivElement>();
      const diagWrap = document.createElement("div");
      diagWrap.className = "glass-panel mb-4";

      const vp = buildInteractiveAnatomyViewport(kind, {
        litIds: new Set(lesson.items),
        selectedId: selectedLessonId,
        dimNonLit: true,
        clickable: true,
        lang,
        onClick: (id) => {
          if (lesson.items.includes(id)) {
            selectedLessonId = id;
            if (this.revealedAnatomyIds.has(id)) this.revealedAnatomyIds.delete(id);
            else this.revealedAnatomyIds.add(id);
            rowSyncers.get(id)?.();
            for (const [rid, el] of rowEls.entries()) {
              el.classList.toggle("is-selected", rid === selectedLessonId);
            }
            vp.updateState({ selectedId: selectedLessonId });
            syncToggleAllText();
          }
        },
      });
      this.anatomyViewport = vp;
      diagWrap.appendChild(vp.el);
      this.root.appendChild(diagWrap);

      const ctrl = document.createElement("div");
      ctrl.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = this.coverDetails;
      const sp = document.createElement("span");
      sp.textContent = t("learnAnatomyHideAnswers", lang);
      lbl.append(cb, sp);

      const toggleAllBtn = document.createElement("button");
      toggleAllBtn.type = "button";
      toggleAllBtn.className = "btn-secondary btn-sm";
      const syncToggleAllText = () => {
        const allRev =
          !this.coverDetails || lesson.items.every((id) => this.revealedAnatomyIds.has(id));
        toggleAllBtn.textContent = allRev ? t("learnHideAll", lang) : t("learnRevealAll", lang);
      };
      syncToggleAllText();

      cb.addEventListener("change", () => {
        this.coverDetails = cb.checked;
        this.revealedAnatomyIds.clear();
        for (const syncFn of rowSyncers.values()) syncFn();
        syncToggleAllText();
      });

      toggleAllBtn.addEventListener("click", () => {
        const allRev =
          !this.coverDetails || lesson.items.every((id) => this.revealedAnatomyIds.has(id));
        if (allRev) {
          this.coverDetails = true;
          cb.checked = true;
          this.revealedAnatomyIds.clear();
        } else {
          for (const id of lesson.items) this.revealedAnatomyIds.add(id);
        }
        for (const syncFn of rowSyncers.values()) syncFn();
        syncToggleAllText();
      });
      ctrl.append(lbl, toggleAllBtn);
      this.root.appendChild(ctrl);

      const list = document.createElement("div");
      list.className = "glass-panel mb-4 divide-y divide-slate-200";
      for (const id of lesson.items) {
        const it = dict[id];
        if (!it) continue;
        const isRevealed = !this.coverDetails || this.revealedAnatomyIds.has(id);
        const row = document.createElement("div");
        row.className = `cap-row py-2.5 cursor-pointer ${isRevealed ? "revealed" : ""}${
          id === selectedLessonId ? " is-selected" : ""
        }`;

        const topRow = document.createElement("div");
        topRow.className = "flex flex-wrap items-center justify-between gap-3";
        const left = document.createElement("div");
        left.className = "flex flex-wrap items-baseline gap-2";
        const nameEl = document.createElement("span");
        nameEl.className = "font-bold text-[var(--ink)]";
        nameEl.textContent = lang === "ja" ? `${it.ja} (${it.name})` : `${it.name} (${it.ja})`;
        left.appendChild(nameEl);
        const acc = this.formatAccuracy(it.id, kind, lang);
        if (acc) {
          const accEl = document.createElement("span");
          accEl.className = "text-xs text-[var(--accent)] tabular-nums";
          accEl.textContent = `· ${acc}`;
          left.appendChild(accEl);
        }

        const right = document.createElement("div");
        right.className = "cap-blur font-bold text-[var(--accent)] text-sm text-right";
        right.textContent = lang === "ja" ? it.commonJa : it.commonEn;
        topRow.append(left, right);
        row.appendChild(topRow);

        const fnLine = document.createElement("div");
        fnLine.className = "text-xs text-[var(--ink)] mt-1";
        const tipLine = document.createElement("div");
        tipLine.className = "text-xs text-[var(--muted)] mt-0.5";

        const syncHint = () => {
          const rev = !this.coverDetails || this.revealedAnatomyIds.has(id);
          row.classList.toggle("revealed", rev);
          if (rev) {
            fnLine.textContent = lang === "ja" ? it.functionJa : it.functionEn;
            tipLine.textContent = lang === "ja" ? it.tipJa : it.tipEn;
          } else {
            fnLine.textContent = t("learnClickRowReveal", lang);
            tipLine.textContent = "";
          }
        };
        rowSyncers.set(id, syncHint);
        rowEls.set(id, row);
        syncHint();
        row.append(fnLine, tipLine);
        row.addEventListener("click", () => {
          selectedLessonId = id;
          if (this.revealedAnatomyIds.has(id)) this.revealedAnatomyIds.delete(id);
          else this.revealedAnatomyIds.add(id);
          syncHint();
          for (const [rid, el] of rowEls.entries()) {
            el.classList.toggle("is-selected", rid === selectedLessonId);
          }
          vp.updateState({ selectedId: selectedLessonId });
          syncToggleAllText();
        });
        list.appendChild(row);
      }
      this.root.appendChild(list);
    }

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", startTest);
    this.root.appendChild(testBtn);
  }

  private appendMasteryBanner(lang: Lang, topic: LearnTopic): void {
    const banner = document.createElement("div");
    banner.className =
      "glass-panel mb-4 border-[rgba(22,82,27,0.45)] flex flex-wrap items-center justify-between gap-3";
    const info = document.createElement("div");
    const heading = document.createElement("div");
    heading.className = "text-[var(--good)] font-bold text-base";
    heading.textContent = t("learnFinalQuizBanner", lang);
    const desc = document.createElement("div");
    desc.className = "text-xs text-[var(--muted)] mt-0.5";
    desc.textContent = t("learnFinalQuizDesc", lang);
    info.append(heading, desc);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-primary shrink-0";
    btn.textContent = t("btnTakeFinalQuizNow", lang);
    btn.addEventListener("click", () => {
      this.cb.onStartFinalQuiz(topic);
    });
    banner.append(info, btn);
    this.root.appendChild(banner);
  }

  private appendResetButton(
    lang: Lang,
    onConfirm: () => void,
    labelKey = "btnResetLearn"
  ): void {
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn-danger-soft btn-sm";
    resetBtn.textContent = t(labelKey, lang);
    let armed = false;
    resetBtn.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        resetBtn.classList.add("is-armed");
        resetBtn.textContent = t("confirmClearHistory", lang);
        window.setTimeout(() => {
          armed = false;
          if (resetBtn.isConnected) {
            resetBtn.classList.remove("is-armed");
            resetBtn.textContent = t(labelKey, lang);
          }
        }, 3000);
      } else {
        onConfirm();
      }
    });
    this.root.appendChild(resetBtn);
  }
}
