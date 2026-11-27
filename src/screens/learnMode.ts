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
import { US_STATE_BY_ID, US_STATE_REGIONS, getUsLessonsForRegion } from "../data/usStates";
import {
  countryDisplayName,
  countryTip,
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
  clearCapitalsProgress,
  clearCurrencyProgress,
  clearDialLangProgress,
  clearFlagLearnProgress,
  clearGeoFactsProgress,
  clearLearnProgress,
  clearUsStatesProgress,
  getAreaCodeLearn,
  getCapitalsLearn,
  getCurrencyLearn,
  getDialLangLearn,
  getFlagLearnProgress,
  getGeoFactsLearn,
  getLearnProgress,
  getUsStatesLearn,
} from "../storage";
import type {
  AreaCodeLesson,
  Lang,
  Lesson,
  ListMode,
  MapStyle,
  RegionId,
  UsStateLesson,
} from "../types";
import { buildAreaCodeMapSlot } from "./areaCodesMode";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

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
  | "ac";

export type TopicTestRequest =
  | { topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub"; kind: "lesson"; lesson: Lesson }
  | { topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub"; kind: "region"; region: RegionId }
  | { topic: "us"; kind: "lesson"; lesson: UsStateLesson }
  | { topic: "us"; kind: "region"; regionId: string }
  | { topic: "ac"; kind: "lesson"; lesson: AreaCodeLesson }
  | { topic: "ac"; kind: "region"; regionId: string };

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

export class LearnController {
  private root: HTMLElement;
  private cb: LearnCallbacks;

  private topic: LearnTopic = "map";
  private currentRegion: RegionId = "Africa";
  private lessonGroupBy: "subregion" | "gdp" = "subregion";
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
  private flashIdx = 0;
  private flashRevealed = false;
  private activeUsLesson: UsStateLesson | null = null;
  private previewUsStateId: string | null = null;
  private revealedUsStates = new Set<string>();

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
      this.selectedCode = null;
      this.showSelectedDetails = false;
      this.previewStateId = null;
      this.previewUsStateId = null;
      this.revealedCodes.clear();
      this.revealedFlagNames.clear();
      this.revealedAcStates.clear();
      this.revealedUsStates.clear();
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
    this.mapView?.destroy();
    this.mapView = null;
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
    ];
    for (const [tp, label] of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = this.topic === tp ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = label;
      b.addEventListener("click", () => {
        this.setTopic(tp);
        this.render();
      });
      bar.appendChild(b);
    }
    this.root.appendChild(bar);
  }

  private buildGroupByRow(lang: Lang): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "flex flex-wrap items-center gap-1.5";
    const lbl = document.createElement("span");
    lbl.className = "text-xs font-semibold text-[var(--muted)] mr-1";
    lbl.textContent = t("learnGroupBy", lang);
    wrap.appendChild(lbl);
    (
      [
        ["subregion", t("learnGroupSubregions", lang)],
        ["gdp", t("learnGroupGdp", lang)],
      ] as ["subregion" | "gdp", string][]
    ).forEach(([val, txt]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = this.lessonGroupBy === val ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = txt;
      b.addEventListener("click", () => {
        if (this.lessonGroupBy !== val) {
          this.lessonGroupBy = val;
          this.render();
        }
      });
      wrap.appendChild(b);
    });
    return wrap;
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

  render(): void {
    this.destroyMap();
    const lang = this.cb.getLang();
    this.root.replaceChildren();

    if (this.topic === "ac" && this.activeAcLesson) {
      this.renderAreaCodeLessonView(this.activeAcLesson, lang);
      return;
    }
    if (this.topic === "us" && this.activeUsLesson) {
      this.renderUsLessonView(this.activeUsLesson, lang);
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
      if (
        this.topic === "cap" ||
        this.topic === "curr" ||
        this.topic === "dial" ||
        this.topic === "lang" ||
        this.topic === "tld" ||
        this.topic === "drive" ||
        this.topic === "sub"
      ) {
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
    if (masteredRegs === ALL_REGIONS.length) this.appendMasteryBanner(lang, this.topic);

    const chips = document.createElement("div");
    chips.className = "chip-row mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const isCur = reg === this.currentRegion;
      const isDone = Boolean(prog.regions[reg]?.ok);
      b.className = isCur ? "btn-primary btn-sm" : "btn-secondary btn-sm";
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
      metaDiv.className = "text-xs text-[var(--muted)]";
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

    const allLessonsMastered =
      subLessons.every((l) => prog.lessons[l.id]?.ok) ||
      gdpLessons.every((l) => prog.lessons[l.id]?.ok);
    const regProg = prog.regions[this.currentRegion];
    const rqCard = document.createElement("div");
    rqCard.className = "glass-panel mb-4";
    const rqTitle = document.createElement("h2");
    rqTitle.textContent = `${t("learnRegionQuiz", lang)}${regProg?.ok ? ` · ✓ ${regProg.best}%` : ""}`;
    rqCard.appendChild(rqTitle);
    const rqDesc = document.createElement("p");
    rqDesc.className = "text-sm text-[var(--muted)] mt-0 mb-3";
    rqDesc.textContent = allLessonsMastered
      ? t("learnRegionUnlocked", lang, {
          n: regCountries.length,
          region: regionDisplayName(this.currentRegion, lang),
        })
      : t("learnRegionLocked", lang, {
          n: lessons.length,
          region: regionDisplayName(this.currentRegion, lang),
        });
    rqCard.appendChild(rqDesc);
    if (allLessonsMastered) {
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
    }
    const rqBtn = document.createElement("button");
    rqBtn.type = "button";
    rqBtn.className = "btn-primary";
    rqBtn.disabled = !allLessonsMastered;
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

  private renderFactsCourseOverview(
    topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub",
    lang: Lang
  ): void {
    const listMode = this.cb.getListMode();
    const getProg = () => {
      if (topic === "cap") return getCapitalsLearn();
      if (topic === "curr") return getCurrencyLearn();
      if (topic === "dial" || topic === "lang") return getDialLangLearn();
      return getGeoFactsLearn();
    };
    const prog = getProg();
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
    if (masteredRegs === ALL_REGIONS.length) this.appendMasteryBanner(lang, topic);

    const chips = document.createElement("div");
    chips.className = "chip-row mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const isCur = reg === this.currentRegion;
      const isDone = Boolean(prog.regions[regionKey(reg)]?.passed);
      b.className = isCur ? "btn-primary btn-sm" : "btn-secondary btn-sm";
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
      metaDiv.className = "text-xs text-[var(--muted)] mb-3";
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
        this.revealedCodes.clear();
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

    const allPassed =
      subLessons.every((l) => prog.lessons[lessonKey(l.id)]?.passed) ||
      gdpLessons.every((l) => prog.lessons[lessonKey(l.id)]?.passed);
    const regCountries = getActiveCountries(listMode).filter((c) => c.region === this.currentRegion);
    const regProg = prog.regions[regionKey(this.currentRegion)];
    const rqCard = document.createElement("div");
    rqCard.className = "glass-panel mb-4";
    const rqTitle = document.createElement("h2");
    rqTitle.textContent = `${t("learnRegionQuiz", lang)}${regProg?.passed ? ` · ✓ ${regProg.best}%` : ""}`;
    rqCard.appendChild(rqTitle);
    const rqDesc = document.createElement("p");
    rqDesc.className = "text-sm text-[var(--muted)] mt-0 mb-3";
    rqDesc.textContent = allPassed
      ? t("learnRegionUnlocked", lang, {
          n: regCountries.length,
          region: regionDisplayName(this.currentRegion, lang),
        })
      : t("learnRegionLocked", lang, {
          n: lessons.length,
          region: regionDisplayName(this.currentRegion, lang),
        });
    rqCard.appendChild(rqDesc);
    const rqBtn = document.createElement("button");
    rqBtn.type = "button";
    rqBtn.className = "btn-primary";
    rqBtn.disabled = !allPassed;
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
        b.className = lp?.passed ? "btn-primary btn-sm" : "btn-secondary btn-sm";
        const label = lang === "ja" ? l.titleJa : l.titleEn;
        b.textContent = `${lp?.passed ? "✓ " : ""}${label} (${l.codes.length})`;
        b.addEventListener("click", () => {
          this.activeAcLesson = l;
          this.revealedAcStates.clear();
          this.flashIdx = 0;
          this.flashRevealed = false;
          this.cb.mascot.say("lessonOpen");
          this.render();
        });
        lRow.appendChild(b);
      }
      regBox.appendChild(lRow);

      const allPassed = lessons.every((l) => learn.lessons[l.id]?.passed);
      const rqBtn = document.createElement("button");
      rqBtn.type = "button";
      rqBtn.className = "btn-primary btn-sm";
      rqBtn.disabled = !allPassed;
      rqBtn.textContent = allPassed
        ? t("learnStartRegionQuiz", lang)
        : t("learnRegionLocked", lang, {
            n: lessons.length,
            region: lang === "ja" ? reg.ja : reg.en,
          });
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
    seg.className = "flex gap-1.5";
    const bGeo = document.createElement("button");
    bGeo.type = "button";
    bGeo.className = this.useAcGeoMap ? "btn-primary btn-sm" : "btn-secondary btn-sm";
    bGeo.textContent = t("acViewGeoMap", lang);
    bGeo.addEventListener("click", () => {
      this.useAcGeoMap = true;
      this.render();
    });
    const bTile = document.createElement("button");
    bTile.type = "button";
    bTile.className = !this.useAcGeoMap ? "btn-primary btn-sm" : "btn-secondary btn-sm";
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
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(backBtn, title);
    this.root.appendChild(top);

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
    goBtn.addEventListener("click", () => {
      this.cb.onStartTest({
        kind: "lesson",
        id: lesson.id,
        region: lesson.region,
        codes: lesson.codes,
        game: this.flagTestFormat,
        mode: "flag",
      });
    });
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
      this.render();
    });
    const title = document.createElement("h1");
    title.className = "m-0 text-xl";
    title.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(backBtn, title);
    this.root.appendChild(top);

    if (WORLD.loaded) {
      const mapBox = document.createElement("div");
      mapBox.className = "mb-4";
      this.root.appendChild(mapBox);
      this.mapView = new MapView({
        container: mapBox,
        style: this.cb.getMapStyle(),
        onStyleChange: (s) => this.cb.setMapStyle(s),
        onSatFail: () => this.cb.mascot.say("satFail"),
      });
      if (this.selectedCode && WORLD.shapes[this.selectedCode]) {
        this.mapView.show(this.selectedCode, false, lesson.codes);
      } else {
        this.mapView.showRegion(lesson.codes, undefined, "learn");
      }
    }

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
      secondary.textContent = lang === "ja" ? c.name : c.ja;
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
          parts.push(
            `${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencyCode})`
          );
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
    goBtn.addEventListener("click", () => {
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
    });
    testBox.appendChild(goBtn);
    this.root.appendChild(testBox);
  }

  private renderFactsStudyView(
    lesson: Lesson,
    topic: "cap" | "curr" | "dial" | "lang" | "tld" | "drive" | "sub",
    lang: Lang
  ): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn-secondary btn-sm";
    back.textContent = t("btnBackToLessons", lang);
    back.addEventListener("click", () => {
      this.activeLesson = null;
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.ja : lesson.en;
    top.append(back, h);
    this.root.appendChild(top);

    const ctrl = document.createElement("div");
    ctrl.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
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

    const toggleAllBtn = document.createElement("button");
    toggleAllBtn.type = "button";
    toggleAllBtn.className = "btn-secondary btn-sm";
    const allShown =
      !this.coverDetails || lesson.codes.every((code) => this.revealedCodes.has(code));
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
    ctrl.append(lbl, toggleAllBtn);
    this.root.appendChild(ctrl);

    const list = document.createElement("div");
    list.className = "glass-panel mb-4 divide-y divide-slate-200";
    for (const code of lesson.codes) {
      const c = COUNTRY_BY_CODE[code];
      const f = COUNTRY_FACTS[code];
      if (!c) continue;
      if (topic !== "cap" && topic !== "sub" && !f) continue;

      const isRevealed = !this.coverDetails || this.revealedCodes.has(code);
      const row = document.createElement("div");
      row.className = `cap-row py-2.5 cursor-pointer ${isRevealed ? "revealed" : ""}`;
      const topRow = document.createElement("div");
      topRow.className = "flex items-center justify-between gap-3";
      const left = document.createElement("div");
      left.className = "flex items-center gap-2.5";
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
        syncSubHint();
      });
      list.appendChild(row);
    }
    this.root.appendChild(list);

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", () => {
      this.cb.onStartTopicTest({ topic, kind: "lesson", lesson });
    });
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
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    top.append(backBtn, h, this.buildAcMapStyleToggle(lang));
    this.root.appendChild(top);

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
          row.className = "flex items-baseline gap-2 text-sm";
          const codeSpan = document.createElement("span");
          codeSpan.className = "code-chip";
          codeSpan.textContent = code;
          const noteSpan = document.createElement("span");
          noteSpan.className = "text-[var(--muted)]";
          noteSpan.textContent = AC_NOTES[code] || "";
          row.append(codeSpan, noteSpan);
          chipsWrap.appendChild(row);
        }
        body.appendChild(chipsWrap);
        card.appendChild(body);
      }
      this.root.appendChild(card);
    }

    const fcBox = document.createElement("div");
    fcBox.className = "glass-panel mb-4";
    const fh = document.createElement("h2");
    fh.textContent = `${t("acFlashcards", lang)} (${this.flashIdx + 1}/${lesson.codes.length})`;
    fcBox.appendChild(fh);

    const curCode = lesson.codes[this.flashIdx] || lesson.codes[0];
    const curState = AC_CODE_TO_STATE[curCode];
    const codeDisplay = document.createElement("div");
    codeDisplay.className = "score-hero text-center my-2";
    codeDisplay.textContent = curCode;
    fcBox.appendChild(codeDisplay);

    if (!this.flashRevealed) {
      const revBtn = document.createElement("button");
      revBtn.type = "button";
      revBtn.className = "btn-secondary mx-auto block mb-3";
      revBtn.textContent = t("acShowAnswer", lang);
      revBtn.addEventListener("click", () => {
        this.flashRevealed = true;
        this.render();
      });
      fcBox.appendChild(revBtn);
    } else if (curState) {
      const ansDiv = document.createElement("div");
      ansDiv.className = "text-center mb-3 space-y-2";
      const stDiv = document.createElement("div");
      stDiv.className = "text-lg font-bold";
      stDiv.textContent = `${lang === "ja" ? curState.ja : curState.name} (${curState.id})`;
      const noteDiv = document.createElement("div");
      noteDiv.className = "text-sm text-[var(--muted)]";
      noteDiv.textContent = AC_NOTES[curCode] || "";
      ansDiv.append(stDiv, noteDiv);

      const mini = buildAreaCodeMapSlot(new Set([curState.id]), this.useAcGeoMap, {
        lang,
        mini: true,
        dimNonLit: true,
      });
      mini.classList.add("mx-auto");
      ansDiv.appendChild(mini);
      fcBox.appendChild(ansDiv);
    }

    const fcNav = document.createElement("div");
    fcNav.className = "flex justify-center gap-2";
    const bPrev = document.createElement("button");
    bPrev.type = "button";
    bPrev.className = "btn-secondary btn-sm";
    bPrev.textContent = t("btnPrev", lang);
    bPrev.disabled = this.flashIdx <= 0;
    bPrev.addEventListener("click", () => {
      if (this.flashIdx > 0) {
        this.flashIdx--;
        this.flashRevealed = false;
        this.render();
      }
    });
    const bNext = document.createElement("button");
    bNext.type = "button";
    bNext.className = "btn-secondary btn-sm";
    bNext.textContent = t("btnNext", lang);
    bNext.disabled = this.flashIdx >= lesson.codes.length - 1;
    bNext.addEventListener("click", () => {
      if (this.flashIdx < lesson.codes.length - 1) {
        this.flashIdx++;
        this.flashRevealed = false;
        this.render();
      }
    });
    fcNav.append(bPrev, bNext);
    fcBox.appendChild(fcNav);
    this.root.appendChild(fcBox);

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("btnTakeMiniTest", lang);
    testBtn.addEventListener("click", () => {
      this.cb.onStartTopicTest({ topic: "ac", kind: "lesson", lesson });
    });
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
        b.className = lp?.passed ? "btn-primary btn-sm" : "btn-secondary btn-sm";
        const label = lang === "ja" ? l.titleJa : l.titleEn;
        b.textContent = `${lp?.passed ? "✓ " : ""}${label} (${l.states.length})`;
        b.addEventListener("click", () => {
          this.activeUsLesson = l;
          this.revealedUsStates.clear();
          this.cb.mascot.say("lessonOpen");
          this.render();
        });
        lRow.appendChild(b);
      }
      regBox.appendChild(lRow);

      const allPassed = lessons.every((l) => learn.lessons[l.id]?.passed);
      const rqBtn = document.createElement("button");
      rqBtn.type = "button";
      rqBtn.className = "btn-primary btn-sm";
      rqBtn.disabled = !allPassed;
      rqBtn.textContent = allPassed
        ? t("learnStartRegionQuiz", lang)
        : t("learnRegionLocked", lang, {
            n: lessons.length,
            region: lang === "ja" ? reg.ja : reg.en,
          });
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
      this.render();
    });
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    top.append(backBtn, h, this.buildAcMapStyleToggle(lang));
    this.root.appendChild(top);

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
      left.className = "flex items-center gap-2.5";
      const idChip = document.createElement("span");
      idChip.className = "code-chip";
      idChip.textContent = st.id;
      const stName = document.createElement("span");
      stName.className = "font-semibold";
      stName.textContent = lang === "ja" ? st.ja : st.name;
      left.append(idChip, stName);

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

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", () => {
      this.cb.onStartTopicTest({ topic: "us", kind: "lesson", lesson });
    });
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
    resetBtn.className = "btn-secondary btn-sm";
    resetBtn.textContent = t(labelKey, lang);
    let armed = false;
    resetBtn.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        resetBtn.textContent = t("confirmClearHistory", lang);
        window.setTimeout(() => {
          armed = false;
          if (resetBtn.isConnected) resetBtn.textContent = t(labelKey, lang);
        }, 3000);
      } else {
        onConfirm();
      }
    });
    this.root.appendChild(resetBtn);
  }
}
