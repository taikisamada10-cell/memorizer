import { COUNTRY_BY_CODE, getActiveCountries, getLessonsForRegion } from "../data/countries";
import { COUNTRY_FACTS } from "../data/countryFacts";
import {
  formatGdpUsd,
  getCountryGdpB,
  getGdpLessonsForRegion,
  getGlobalGdpTier,
  getLessonPeersForId,
  isGdpLessonId,
} from "../data/countryGdp";
import { countryDisplayName, norm, normJa, regionDisplayName, t } from "../i18n";
import {
  type CourseCosmeticId,
  getUnlockedCosmeticsSet,
  renderCourseUnlockBanner,
} from "../cosmetics";
import type { MascotGuide } from "../mascot";
import {
  ALL_REGIONS,
  clearDialLangProgress,
  getDialLangLearn,
  getDialLangStats,
  saveDialLangLearn,
  saveDialLangStats,
} from "../storage";
import type { Country, CountryFact, GdpFilter, Lang, Lesson, ListMode, RegionId } from "../types";
import { openProfileDialog } from "./profileDialog";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

type DlTopic = "dial" | "lang" | "mixed";
type DlFormat = "mc" | "type" | "mixed";

interface DlQuestion {
  country: Country;
  facts: CountryFact;
  topic: "dial" | "lang";
  fmt: "mc" | "type";
  choices?: string[];
}

interface DlAnswer {
  q: DlQuestion;
  given: string;
  ok: boolean;
  attempted: boolean;
}

interface DlRunCtx {
  kind: "quick" | "lesson" | "region";
  id?: string;
  region?: RegionId;
  topic: DlTopic;
  fmt: DlFormat;
}

function normalizeDialDigits(s: string): string {
  return s.replace(/[^0-9]/g, "").replace(/^00/, "");
}

function isDialMatch(input: string, f: CountryFact): boolean {
  const inD = normalizeDialDigits(input);
  const tgtD = normalizeDialDigits(f.dialCode);
  if (!inD || !tgtD) return false;
  if (inD === tgtD) return true;
  if (f.dialCode.startsWith("+1-") && inD === tgtD.slice(1)) return true;
  return false;
}

function isLangMatch(input: string, f: CountryFact): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  const enTokens = f.langsEn
    .split(/[,/]/)
    .map((s) => norm(s))
    .filter(Boolean);
  const jaTokens = f.langsJa
    .split(/[・、,/]/)
    .map((s) => normJa(s.replace(/語$/, "")))
    .filter(Boolean);
  const jaFullTokens = f.langsJa
    .split(/[・、,/]/)
    .map((s) => normJa(s))
    .filter(Boolean);

  if (nEn && (enTokens.includes(nEn) || nEn === norm(f.langsEn))) return true;
  if (
    nJa &&
    (nJa === normJa(f.langsJa) ||
      jaFullTokens.includes(nJa) ||
      jaTokens.includes(nJa.replace(/語$/, "")))
  ) {
    return true;
  }
  for (const alt of f.langAlts) {
    if (nEn && nEn === norm(alt)) return true;
    if (nJa && nJa === normJa(alt)) return true;
  }
  return false;
}

export class DialLangController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private getListMode: () => ListMode;
  private mascot: MascotGuide;

  private tab: "course" | "quick" = "quick";
  private quizHeaderRenderer: ((host: HTMLElement) => void) | null = null;
  private courseTopic: "dial" | "lang" = "dial";
  private region: RegionId = "Africa";
  private courseGroupBy: "subregion" | "gdp" = "subregion";
  private studyLesson: Lesson | null = null;
  private coverAnswers = true;
  private revealedCodes = new Set<string>();

  private quickRegions: RegionId[] = [...ALL_REGIONS];
  private quickGdpFilter: GdpFilter = "all";
  private quickTopic: DlTopic = "dial";
  private quickFmt: DlFormat = "mc";
  private quickCount = 25;

  private runCtx: DlRunCtx | null = null;
  private questions: DlQuestion[] = [];
  private idx = 0;
  private answers: DlAnswer[] = [];
  private finished = false;
  private newlyUnlockedCosmetic: CourseCosmeticId | null = null;
  private draftAnswer = "";
  private onReturnToLearn: (() => void) | null = null;

  constructor(
    root: HTMLElement,
    getLang: () => Lang,
    getListMode: () => ListMode,
    mascot: MascotGuide
  ) {
    this.root = root;
    this.getLang = getLang;
    this.getListMode = getListMode;
    this.mascot = mascot;
  }

  isRunning(): boolean {
    return this.runCtx !== null && !this.finished;
  }

  clearReturnHook(): void {
    this.onReturnToLearn = null;
  }

  setQuizHeaderRenderer(fn: ((host: HTMLElement) => void) | null): void {
    this.quizHeaderRenderer = fn;
  }

  openQuickQuiz(): void {
    this.abortRun();
    this.onReturnToLearn = null;
    this.studyLesson = null;
    this.tab = "quick";
  }

  startLessonTest(lesson: Lesson, topic: "dial" | "lang", onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    this.courseTopic = topic;
    this.region = lesson.region;
    this.startRun(
      lesson.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
      topic,
      "mc",
      {
        kind: "lesson",
        id: `${topic}:${lesson.id}`,
        region: lesson.region,
        topic,
        fmt: "mc",
      }
    );
  }

  startRegionTest(region: RegionId, topic: "dial" | "lang", onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    this.courseTopic = topic;
    this.region = region;
    const regCountries = getActiveCountries(this.getListMode()).filter((c) => c.region === region);
    this.startRun(regCountries, topic, "mc", {
      kind: "region",
      id: `${topic}:${region}`,
      region,
      topic,
      fmt: "mc",
    });
  }

  startFinalQuiz(topic: "dial" | "lang", onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    this.courseTopic = topic;
    const allCountries = getActiveCountries(this.getListMode()).filter((c) =>
      Boolean(COUNTRY_FACTS[c.code])
    );
    this.startRun(allCountries, topic, "mixed", {
      kind: "quick",
      topic,
      fmt: "mixed",
    });
  }

  abortRun(): void {
    this.runCtx = null;
    this.questions = [];
    this.answers = [];
    this.finished = false;
    this.draftAnswer = "";
  }

  private targetLabel(f: CountryFact, topic: "dial" | "lang", lang: Lang): string {
    if (topic === "dial") return f.dialCode;
    return lang === "ja" ? f.langsJa : f.langsEn;
  }

  render(): void {
    const lang = this.getLang();
    this.root.replaceChildren();

    if (this.runCtx && !this.finished) {
      this.renderQuiz(lang);
      return;
    }
    if (this.runCtx && this.finished) {
      this.renderResults(lang);
      return;
    }
    if (this.studyLesson) {
      this.renderStudy(this.studyLesson, lang);
      return;
    }

    const h = document.createElement("h1");
    h.textContent = t("dialTitle", lang);
    this.root.appendChild(h);

    if (this.tab === "quick" && this.quizHeaderRenderer) {
      this.quizHeaderRenderer(this.root);
    } else {
      const tabs = document.createElement("div");
      tabs.className = "seg-bar seg-pill mb-4";
      const bCourse = document.createElement("button");
      bCourse.type = "button";
      bCourse.className = `seg-btn${this.tab === "course" ? " is-active" : ""}`;
      bCourse.setAttribute("aria-pressed", String(this.tab === "course"));
      bCourse.textContent = t("capTabCourse", lang);
      bCourse.addEventListener("click", () => {
        this.tab = "course";
        this.render();
      });
      const bQuick = document.createElement("button");
      bQuick.type = "button";
      bQuick.className = `seg-btn${this.tab === "quick" ? " is-active" : ""}`;
      bQuick.setAttribute("aria-pressed", String(this.tab === "quick"));
      bQuick.textContent = t("capTabQuick", lang);
      bQuick.addEventListener("click", () => {
        this.tab = "quick";
        this.render();
      });
      tabs.append(bCourse, bQuick);
      this.root.appendChild(tabs);
    }

    if (this.tab === "course") this.renderCourse(lang);
    else this.renderQuickForm(lang);
  }

  private renderCourse(lang: Lang): void {
    const mode = this.getListMode();
    const prog = getDialLangLearn();

    const topicRow = document.createElement("div");
    topicRow.className = "seg-bar seg-pill mb-3";
    (
      [
        ["dial", t("dialTrackDial", lang)],
        ["lang", t("dialTrackLang", lang)],
      ] as ["dial" | "lang", string][]
    ).forEach(([tp, lbl]) => {
      const isAct = this.courseTopic === tp;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = lbl;
      b.addEventListener("click", () => {
        this.courseTopic = tp;
        this.render();
      });
      topicRow.appendChild(b);
    });
    this.root.appendChild(topicRow);

    const chips = document.createElement("div");
    chips.className = "seg-bar mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const regKey = `${this.courseTopic}:${reg}`;
      const done = Boolean(prog.regions[regKey]?.passed);
      const isAct = reg === this.region;
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = `${done ? "✓ " : ""}${regionDisplayName(reg, lang)}`;
      b.addEventListener("click", () => {
        this.region = reg;
        this.render();
      });
      chips.appendChild(b);
    }
    this.root.appendChild(chips);

    const groupRow = document.createElement("div");
    groupRow.className = "flex flex-wrap items-center gap-2 mb-3";
    const groupLbl = document.createElement("span");
    groupLbl.className = "text-xs font-semibold text-[var(--muted)]";
    groupLbl.textContent = t("learnGroupBy", lang);
    groupRow.appendChild(groupLbl);
    const groupBar = document.createElement("div");
    groupBar.className = "seg-bar seg-pill";
    (
      [
        ["subregion", t("learnGroupSubregions", lang)],
        ["gdp", t("learnGroupGdp", lang)],
      ] as ["subregion" | "gdp", string][]
    ).forEach(([val, txt]) => {
      const isAct = this.courseGroupBy === val;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = txt;
      b.addEventListener("click", () => {
        if (this.courseGroupBy !== val) {
          this.courseGroupBy = val;
          this.render();
        }
      });
      groupBar.appendChild(b);
    });
    groupRow.appendChild(groupBar);
    this.root.appendChild(groupRow);

    const subLessons = getLessonsForRegion(this.region, mode);
    const gdpLessons = getGdpLessonsForRegion(this.region, mode);
    const lessons = this.courseGroupBy === "gdp" ? gdpLessons : subLessons;
    const grid = document.createElement("div");
    grid.className = "lesson-grid mb-5";
    lessons.forEach((l, i) => {
      const lpKey = `${this.courseTopic}:${l.id}`;
      const lp = prog.lessons[lpKey];
      const passed = Boolean(lp?.passed);
      const card = document.createElement("div");
      card.className = "lesson-card cursor-default";
      const status = lp
        ? lp.passed
          ? t("learnBest", lang, { pct: lp.best })
          : `${t("learnNotPassed", lang)} (${lp.best}%)`
        : t("learnNotStarted", lang);

      const topLine = document.createElement("div");
      topLine.className = "flex items-center gap-2 mb-2";
      const badge = document.createElement("span");
      badge.className = `lesson-badge ${passed ? "done" : ""}`;
      badge.textContent = passed ? "✓" : String(i + 1);
      const title = document.createElement("strong");
      title.className = "text-sm";
      title.textContent = lang === "ja" ? l.ja : l.en;
      topLine.append(badge, title);

      const meta = document.createElement("div");
      meta.className = "text-xs text-[var(--muted)] mb-3";
      meta.textContent = `${t("learnLessonCountries", lang, { n: l.codes.length })} · ${status}`;

      const row = document.createElement("div");
      row.className = "flex gap-2";
      const stBtn = document.createElement("button");
      stBtn.type = "button";
      stBtn.className = "btn-secondary btn-sm";
      stBtn.textContent = t("capStudyBtn", lang);
      stBtn.addEventListener("click", () => {
        this.studyLesson = l;
        this.revealedCodes.clear();
        this.render();
      });
      const testBtn = document.createElement("button");
      testBtn.type = "button";
      testBtn.className = "btn-primary btn-sm";
      testBtn.textContent = t("capTestBtn", lang);
      testBtn.addEventListener("click", () => {
        this.startRun(
          l.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
          this.courseTopic,
          "mc",
          {
            kind: "lesson",
            id: lpKey,
            region: l.region,
            topic: this.courseTopic,
            fmt: "mc",
          }
        );
      });
      row.append(stBtn, testBtn);
      card.append(topLine, meta, row);
      grid.appendChild(card);
    });
    this.root.appendChild(grid);

    const allPassed =
      subLessons.every((l) => prog.lessons[`${this.courseTopic}:${l.id}`]?.passed) ||
      gdpLessons.every((l) => prog.lessons[`${this.courseTopic}:${l.id}`]?.passed);
    const regCountries = getActiveCountries(mode).filter((c) => c.region === this.region);
    const regKey = `${this.courseTopic}:${this.region}`;
    const regProg = prog.regions[regKey];
    const rqBox = document.createElement("div");
    rqBox.className = "glass-panel mb-4";
    const rqh = document.createElement("h2");
    rqh.textContent = `${t("learnRegionQuiz", lang)}${regProg?.passed ? ` · ✓ ${regProg.best}%` : ""}`;
    rqBox.appendChild(rqh);
    const p = document.createElement("p");
    p.className = "text-sm text-[var(--muted)] mt-0 mb-3";
    p.textContent = allPassed
      ? t("learnRegionUnlocked", lang, {
          n: regCountries.length,
          region: regionDisplayName(this.region, lang),
        })
      : t("learnRegionLocked", lang, {
          n: lessons.length,
          region: regionDisplayName(this.region, lang),
        });
    rqBox.appendChild(p);
    const go = document.createElement("button");
    go.type = "button";
    go.className = "btn-primary";
    go.disabled = !allPassed;
    go.textContent = t("learnStartRegionQuiz", lang);
    go.addEventListener("click", () => {
      this.startRun(regCountries, this.courseTopic, "mc", {
        kind: "region",
        id: regKey,
        region: this.region,
        topic: this.courseTopic,
        fmt: "mc",
      });
    });
    rqBox.appendChild(go);
    this.root.appendChild(rqBox);

    const clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "btn-danger-soft btn-sm";
    clrBtn.textContent = t("btnResetLearn", lang);
    let armed = false;
    clrBtn.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        clrBtn.classList.add("is-armed");
        clrBtn.textContent = t("confirmClearHistory", lang);
        window.setTimeout(() => {
          armed = false;
          if (clrBtn.isConnected) {
            clrBtn.classList.remove("is-armed");
            clrBtn.textContent = t("btnResetLearn", lang);
          }
        }, 3000);
      } else {
        clearDialLangProgress();
        this.render();
      }
    });
    this.root.appendChild(clrBtn);
  }

  private renderStudy(lesson: Lesson, lang: Lang): void {
    const top = document.createElement("div");
    top.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "btn-secondary btn-sm";
    back.textContent = t("capBackCourse", lang);
    back.addEventListener("click", () => {
      this.studyLesson = null;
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
    cb.checked = this.coverAnswers;
    cb.addEventListener("change", () => {
      this.coverAnswers = cb.checked;
      this.render();
    });
    const sp = document.createElement("span");
    sp.textContent = t("dialHideAnswers", lang);
    lbl.append(cb, sp);
    ctrl.append(lbl);
    this.root.appendChild(ctrl);

    const list = document.createElement("div");
    list.className = "glass-panel mb-4 divide-y divide-slate-200/70";
    for (const code of lesson.codes) {
      const c = COUNTRY_BY_CODE[code];
      const f = COUNTRY_FACTS[code];
      if (!c || !f) continue;
      const row = document.createElement("div");
      row.className = `cap-row flex items-center justify-between gap-3 py-2.5 cursor-pointer ${
        !this.coverAnswers || this.revealedCodes.has(code) ? "revealed" : ""
      }`;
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
      right.className = "cap-blur text-right flex flex-wrap items-center justify-end gap-2";
      const dialChip = document.createElement("span");
      dialChip.className = "code-chip";
      dialChip.textContent = f.dialCode;
      const langSpan = document.createElement("span");
      langSpan.className = "text-sm font-bold text-[var(--accent)]";
      langSpan.textContent = lang === "ja" ? f.langsJa : f.langsEn;
      right.append(dialChip, langSpan);

      row.append(left, right);
      row.addEventListener("click", () => {
        if (this.revealedCodes.has(code)) this.revealedCodes.delete(code);
        else this.revealedCodes.add(code);
        row.classList.toggle("revealed", !this.coverAnswers || this.revealedCodes.has(code));
      });
      list.appendChild(row);
    }
    this.root.appendChild(list);

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "btn-primary";
    testBtn.textContent = t("capTestBtn", lang);
    testBtn.addEventListener("click", () => {
      const listC = lesson.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean);
      this.studyLesson = null;
      this.startRun(listC, this.courseTopic, "mc", {
        kind: "lesson",
        id: `${this.courseTopic}:${lesson.id}`,
        region: lesson.region,
        topic: this.courseTopic,
        fmt: "mc",
      });
    });
    this.root.appendChild(testBtn);
  }

  private renderQuickForm(lang: Lang): void {
    const mode = this.getListMode();
    const box = document.createElement("div");
    box.className = "glass-panel space-y-4";

    const tpDiv = document.createElement("div");
    const tpH = document.createElement("h2");
    tpH.className = "mb-2";
    tpH.textContent = t("dialTopic", lang);
    tpDiv.appendChild(tpH);
    const tpRow = document.createElement("div");
    tpRow.className = "chip-row";
    (
      [
        ["dial", t("dialTrackDial", lang)],
        ["lang", t("dialTrackLang", lang)],
        ["mixed", t("capDirMixed", lang)],
      ] as [DlTopic, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "dlTopic";
      inp.checked = this.quickTopic === val;
      inp.addEventListener("change", () => {
        this.quickTopic = val;
      });
      const sp = document.createElement("span");
      sp.textContent = lbl;
      l.append(inp, sp);
      tpRow.appendChild(l);
    });
    tpDiv.appendChild(tpRow);
    box.appendChild(tpDiv);

    const scDiv = document.createElement("div");
    const scHead = document.createElement("div");
    scHead.className = "flex items-center justify-between gap-2 mb-2";
    const scH = document.createElement("h2");
    scH.className = "m-0";
    scH.textContent = t("capScope", lang);
    const scQuick = document.createElement("div");
    scQuick.className = "flex gap-1.5";
    const bAll = document.createElement("button");
    bAll.type = "button";
    bAll.className = "btn-utility";
    bAll.textContent = t("optSelectAll", lang);
    const bNone = document.createElement("button");
    bNone.type = "button";
    bNone.className = "btn-utility";
    bNone.textContent = t("optSelectNone", lang);
    scQuick.append(bAll, bNone);
    scHead.append(scH, scQuick);
    scDiv.appendChild(scHead);

    const getFilteredPool = () =>
      getActiveCountries(mode).filter(
        (c) =>
          Boolean(COUNTRY_FACTS[c.code]) &&
          this.quickRegions.includes(c.region) &&
          (this.quickGdpFilter === "all" ||
            getGlobalGdpTier(c.code, mode) === this.quickGdpFilter)
      );

    let countSummaryEl!: HTMLSpanElement;
    let startBtn!: HTMLButtonElement;
    const syncPoolState = () => {
      const n = getFilteredPool().length;
      if (countSummaryEl) countSummaryEl.textContent = t("countriesSelected", lang, { n });
      if (startBtn) startBtn.disabled = n === 0;
    };

    const regRow = document.createElement("div");
    regRow.className = "chip-row";
    const regCheckboxes: HTMLInputElement[] = [];
    for (const r of ALL_REGIONS) {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = this.quickRegions.includes(r);
      inp.addEventListener("change", () => {
        if (inp.checked) {
          if (!this.quickRegions.includes(r)) this.quickRegions.push(r);
        } else {
          this.quickRegions = this.quickRegions.filter((x) => x !== r);
        }
        syncPoolState();
      });
      regCheckboxes.push(inp);
      const sp = document.createElement("span");
      sp.textContent = regionDisplayName(r, lang);
      lbl.append(inp, sp);
      regRow.appendChild(lbl);
    }
    bAll.addEventListener("click", () => {
      this.quickRegions = [...ALL_REGIONS];
      regCheckboxes.forEach((cb) => {
        cb.checked = true;
      });
      syncPoolState();
    });
    bNone.addEventListener("click", () => {
      this.quickRegions = [];
      regCheckboxes.forEach((cb) => {
        cb.checked = false;
      });
      syncPoolState();
    });
    scDiv.appendChild(regRow);
    box.appendChild(scDiv);

    const gdpDiv = document.createElement("div");
    const gdpH = document.createElement("h2");
    gdpH.className = "mb-2";
    gdpH.textContent = t("optGdpFilter", lang);
    gdpDiv.appendChild(gdpH);
    const gdpRow = document.createElement("div");
    gdpRow.className = "chip-row";
    (
      [
        ["all", t("gdpAll", lang)],
        [1, t("gdpTier1", lang)],
        [2, t("gdpTier2", lang)],
        [3, t("gdpTier3", lang)],
      ] as [GdpFilter, string][]
    ).forEach(([val, label]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "dlGdpFilter";
      inp.checked = this.quickGdpFilter === val;
      inp.addEventListener("change", () => {
        this.quickGdpFilter = val;
        syncPoolState();
      });
      const sp = document.createElement("span");
      sp.textContent = label;
      l.append(inp, sp);
      gdpRow.appendChild(l);
    });
    gdpDiv.appendChild(gdpRow);
    box.appendChild(gdpDiv);

    const fmtDiv = document.createElement("div");
    const fmtH = document.createElement("h2");
    fmtH.className = "mb-2";
    fmtH.textContent = t("acFormat", lang);
    fmtDiv.appendChild(fmtH);
    const fmtRow = document.createElement("div");
    fmtRow.className = "chip-row";
    (
      [
        ["mc", t("acFmtMc", lang)],
        ["type", t("acFmtType", lang)],
        ["mixed", t("acFmtMixed", lang)],
      ] as [DlFormat, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "dlFmt";
      inp.checked = this.quickFmt === val;
      inp.addEventListener("change", () => {
        this.quickFmt = val;
      });
      const sp = document.createElement("span");
      sp.textContent = lbl;
      l.append(inp, sp);
      fmtRow.appendChild(l);
    });
    fmtDiv.appendChild(fmtRow);
    box.appendChild(fmtDiv);

    const cntDiv = document.createElement("div");
    const cntH = document.createElement("h2");
    cntH.className = "mb-2";
    cntH.textContent = t("optCount", lang);
    cntDiv.appendChild(cntH);
    const cntRow = document.createElement("div");
    cntRow.className = "chip-row";
    [10, 25, 50, 0].forEach((n) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "dlCount";
      inp.checked = this.quickCount === n;
      inp.addEventListener("change", () => {
        this.quickCount = n;
      });
      const sp = document.createElement("span");
      sp.textContent = n === 0 ? t("countAll", lang) : String(n);
      l.append(inp, sp);
      cntRow.appendChild(l);
    });
    cntDiv.appendChild(cntRow);
    box.appendChild(cntDiv);

    const footRow = document.createElement("div");
    footRow.className = "flex flex-wrap items-center justify-between gap-3";
    countSummaryEl = document.createElement("span");
    countSummaryEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
    startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "btn-primary";
    startBtn.textContent = t("btnStartQuiz", lang);
    startBtn.addEventListener("click", () => {
      const pool = getFilteredPool();
      if (pool.length === 0) return;
      const count = this.quickCount === 0 ? pool.length : Math.min(this.quickCount, pool.length);
      const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
      this.startRun(shuffled, this.quickTopic, this.quickFmt, {
        kind: "quick",
        topic: this.quickTopic,
        fmt: this.quickFmt,
      });
    });
    footRow.append(startBtn, countSummaryEl);
    box.appendChild(footRow);
    this.root.appendChild(box);
    syncPoolState();
  }

  private buildMcChoices(f: CountryFact, topic: "dial" | "lang", lang: Lang): string[] {
    const target = this.targetLabel(f, topic, lang);
    const seen = new Set<string>([target]);
    const pool = Object.values(COUNTRY_FACTS).sort(() => Math.random() - 0.5);
    for (const o of pool) {
      if (seen.size >= 4) break;
      const lbl = this.targetLabel(o, topic, lang);
      if (!seen.has(lbl)) seen.add(lbl);
    }
    return Array.from(seen).sort(() => Math.random() - 0.5);
  }

  private startRun(
    countries: Country[],
    topic: DlTopic,
    fmt: DlFormat,
    ctx: DlRunCtx
  ): void {
    const lang = this.getLang();
    const shuffled = [...countries]
      .filter((c) => Boolean(COUNTRY_FACTS[c.code]))
      .sort(() => Math.random() - 0.5);
    this.questions = shuffled.map((c) => {
      const f = COUNTRY_FACTS[c.code];
      const qTopic: "dial" | "lang" =
        topic === "mixed" ? (Math.random() < 0.5 ? "dial" : "lang") : topic;
      const qFmt: "mc" | "type" =
        fmt === "mixed" ? (Math.random() < 0.65 ? "mc" : "type") : fmt;
      return {
        country: c,
        facts: f,
        topic: qTopic,
        fmt: qFmt,
        choices: qFmt === "mc" ? this.buildMcChoices(f, qTopic, lang) : undefined,
      };
    });
    this.idx = 0;
    this.answers = [];
    this.finished = false;
    this.newlyUnlockedCosmetic = null;
    this.draftAnswer = "";
    this.runCtx = ctx;
    this.mascot.say("quizStart");
    this.render();
  }

  private renderQuiz(lang: Lang): void {
    const q = this.questions[this.idx];
    if (!q) return;

    const topRow = document.createElement("div");
    topRow.className = "flex justify-between items-center text-sm font-semibold mb-2 tabular-nums";
    const sLeft = document.createElement("span");
    sLeft.textContent = `${this.idx + 1} / ${this.questions.length}`;
    const sRight = document.createElement("span");
    sRight.textContent = t("quizLeft", lang, { k: this.questions.length - this.idx });
    topRow.append(sLeft, sRight);
    this.root.appendChild(topRow);

    const track = document.createElement("div");
    track.className = "progress-track mb-2";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${Math.round((this.idx / this.questions.length) * 100)}%`;
    track.appendChild(fill);
    this.root.appendChild(track);

    const hiddenNote = document.createElement("div");
    hiddenNote.className = "text-xs text-[var(--muted)] mb-4";
    hiddenNote.textContent = t("quizHiddenNote", lang, { n: this.answers.length });
    this.root.appendChild(hiddenNote);

    const stage = document.createElement("div");
    stage.className = "flag-stage flex-col gap-3 mb-4 text-center";
    stage.appendChild(renderFlagImgOrEmoji(q.country.code, q.country.name, "flag-img-lg"));
    const prompt = document.createElement("div");
    prompt.className = "text-xl font-bold";
    prompt.style.fontFamily = "var(--font-disp)";
    prompt.textContent =
      q.topic === "dial"
        ? t("dialPromptDial", lang, { country: countryDisplayName(q.country, lang) })
        : t("dialPromptLang", lang, { country: countryDisplayName(q.country, lang) });
    stage.appendChild(prompt);
    this.root.appendChild(stage);

    const target = this.targetLabel(q.facts, q.topic, lang);
    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (q.fmt === "mc" && q.choices) {
      const grid = document.createElement("div");
      grid.className = "grid-2 mb-4";
      q.choices.forEach((ch, chIdx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-answer";
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = String.fromCharCode(65 + chIdx);
        const body = document.createElement("span");
        body.className = "answer-body";
        body.textContent = ch;
        b.append(keyBadge, body);
        b.addEventListener("click", () => {
          this.answers.push({ q, given: ch, ok: ch === target, attempted: true });
          this.advance();
        });
        grid.appendChild(b);
      });
      this.root.appendChild(grid);
    } else {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "text-input mb-3";
      input.value = this.draftAnswer;
      input.placeholder =
        q.topic === "dial" ? t("dialInputPhDial", lang) : t("dialInputPhLang", lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const submitTyped = (skip = false) => {
        const val = skip ? "" : input.value.trim();
        const ok =
          !skip &&
          val.length > 0 &&
          (q.topic === "dial" ? isDialMatch(val, q.facts) : isLangMatch(val, q.facts));
        this.answers.push({ q, given: val, ok, attempted: true });
        this.draftAnswer = "";
        this.advance();
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submitTyped(false);
        }
      });
      this.root.appendChild(input);
      requestAnimationFrame(() => input.focus());

      const subBtn = document.createElement("button");
      subBtn.type = "button";
      subBtn.className = "btn-primary";
      subBtn.textContent = t("btnSubmitNext", lang);
      subBtn.addEventListener("click", () => submitTyped(false));
      mainBtns.appendChild(subBtn);
    }

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "btn-secondary";
    skipBtn.textContent = t("btnSkip", lang);
    skipBtn.addEventListener("click", () => {
      this.answers.push({ q, given: "", ok: false, attempted: true });
      this.draftAnswer = "";
      this.advance();
    });

    const finBtn = document.createElement("button");
    finBtn.type = "button";
    finBtn.className = "btn-danger-soft";
    finBtn.textContent = t("btnFinishNow", lang);
    finBtn.addEventListener("click", () => {
      const activeInput = this.root.querySelector<HTMLInputElement>("input.text-input");
      const draft = activeInput ? activeInput.value.trim() : this.draftAnswer.trim();
      if (draft && q.fmt === "type" && this.idx < this.questions.length) {
        const curQ = this.questions[this.idx];
        const ok =
          curQ.topic === "dial" ? isDialMatch(draft, curQ.facts) : isLangMatch(draft, curQ.facts);
        this.answers.push({ q: curQ, given: draft, ok, attempted: true });
        this.idx++;
      }
      while (this.idx < this.questions.length) {
        this.answers.push({ q: this.questions[this.idx], given: "", ok: false, attempted: false });
        this.idx++;
      }
      this.draftAnswer = "";
      this.finishRun();
    });

    mainBtns.append(skipBtn);
    actionBar.append(mainBtns, finBtn);
    this.root.appendChild(actionBar);
  }

  private advance(): void {
    this.idx++;
    if (this.idx >= this.questions.length) this.finishRun();
    else this.render();
  }

  private finishRun(): void {
    this.finished = true;
    const total = this.answers.length;
    const score = this.answers.filter((a) => a.ok).length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const allAnswered = this.answers.every((a) => a.attempted);

    const stats = getDialLangStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.country.code] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.country.code] = cur;
    }
    saveDialLangStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = getDialLangLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id!;
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      saveDialLangLearn(learn);
      const afterCosmetics = getUnlockedCosmeticsSet();
      for (const cid of afterCosmetics) {
        if (!beforeCosmetics.has(cid)) {
          this.newlyUnlockedCosmetic = cid;
          break;
        }
      }
      if (passed) {
        this.mascot.setMood("cheer", 2400);
        this.mascot.say("pass");
      } else {
        this.mascot.say("fail");
      }
    } else {
      this.mascot.say(pct >= 90 ? "great" : pct >= 60 ? "good" : "keep");
    }

    this.render();
  }

  private renderResults(lang: Lang): void {
    const total = this.answers.length;
    const score = this.answers.filter((a) => a.ok).length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const allAnswered = this.answers.every((a) => a.attempted);

    const head = document.createElement("div");
    head.className = "flex items-center justify-between gap-3 mb-2";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t("resultsTitle", lang);
    head.appendChild(h);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const stamp = document.createElement("span");
      stamp.className = `stamp ${passed ? "good" : "bad"}`;
      stamp.textContent = t(passed ? "stampPassed" : "stampFailed", lang);
      head.appendChild(stamp);
    }
    this.root.appendChild(head);

    const scoreEl = document.createElement("div");
    scoreEl.className = "score-hero";
    scoreEl.textContent = `${score} / ${total}`;
    this.root.appendChild(scoreEl);

    const sub = document.createElement("p");
    sub.className = "text-[var(--muted)] mt-0 mb-4";
    sub.textContent = t("scoreCorrectPct", lang, { pct });
    this.root.appendChild(sub);

    const activeTopic: "dial" | "lang" = this.runCtx?.topic === "lang" ? "lang" : "dial";
    if (
      this.runCtx?.kind === "region" &&
      pct >= 85 &&
      allAnswered &&
      ALL_REGIONS.every((r) => getDialLangLearn().regions[`${activeTopic}:${r}`]?.passed)
    ) {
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
      const btnFinal = document.createElement("button");
      btnFinal.type = "button";
      btnFinal.className = "btn-primary shrink-0";
      btnFinal.textContent = t("btnTakeFinalQuizNow", lang);
      btnFinal.addEventListener("click", () => {
        this.startFinalQuiz(activeTopic, this.onReturnToLearn || undefined);
      });
      banner.append(info, btnFinal);
      this.root.appendChild(banner);
    }

    if (this.newlyUnlockedCosmetic) {
      this.root.appendChild(
        renderCourseUnlockBanner(
          this.newlyUnlockedCosmetic,
          lang,
          () => window.dispatchEvent(new Event("worldquiz:profile-updated")),
          () =>
            openProfileDialog(lang, () =>
              window.dispatchEvent(new Event("worldquiz:profile-updated"))
            )
        )
      );
    }

    const actions = document.createElement("div");
    actions.className = "flex flex-wrap gap-2 mb-5";

    if (this.runCtx?.kind === "lesson" && this.runCtx.region) {
      const rawId = (this.runCtx.id || "").replace(/^(dial|lang):/, "");
      const lessons = getLessonPeersForId(
        this.runCtx.region,
        this.getListMode(),
        rawId,
        getLessonsForRegion
      );
      const curIdx = lessons.findIndex((l) => l.id === rawId);
      if (curIdx !== -1 && curIdx + 1 < lessons.length) {
        const nextL = lessons[curIdx + 1];
        const bNext = document.createElement("button");
        bNext.type = "button";
        bNext.className = "btn-primary";
        bNext.textContent = t("btnNextLesson", lang);
        bNext.addEventListener("click", () => {
          this.startRun(
            nextL.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
            this.courseTopic,
            "mc",
            {
              kind: "lesson",
              id: `${this.courseTopic}:${nextL.id}`,
              region: nextL.region,
              topic: this.courseTopic,
              fmt: "mc",
            }
          );
        });
        actions.appendChild(bNext);
      }

      const bRev = document.createElement("button");
      bRev.type = "button";
      bRev.className = "btn-secondary";
      bRev.textContent = t("btnReviewLesson", lang);
      bRev.addEventListener("click", () => {
        const found = lessons.find((l) => l.id === rawId) || null;
        const ret = this.onReturnToLearn;
        this.abortRun();
        if (ret) {
          this.onReturnToLearn = null;
          ret();
        } else {
          this.studyLesson = found;
          this.revealedCodes.clear();
          this.render();
        }
      });
      actions.appendChild(bRev);
    }

    const bRetry = document.createElement("button");
    bRetry.type = "button";
    bRetry.className = "btn-secondary";
    bRetry.textContent = t("btnRetry", lang);
    bRetry.addEventListener("click", () => {
      const ctx = this.runCtx!;
      const countries = this.questions.map((q) => q.country);
      this.startRun(countries, ctx.topic, ctx.fmt, ctx);
    });
    actions.appendChild(bRetry);

    const bBack = document.createElement("button");
    bBack.type = "button";
    bBack.className = "btn-secondary";
    bBack.textContent = this.onReturnToLearn
      ? t("learnBackToLearn", lang)
      : this.tab === "quick"
        ? t("btnBackToQuizzes", lang)
        : t("capBackCourse", lang);
    bBack.addEventListener("click", () => {
      const ret = this.onReturnToLearn;
      this.abortRun();
      this.onReturnToLearn = null;
      if (ret) ret();
      else this.render();
    });
    actions.appendChild(bBack);

    this.root.appendChild(actions);

    const misses = this.answers.filter((a) => !a.ok);
    if (misses.length > 0) {
      const box = document.createElement("div");
      box.className = "glass-panel";
      const mh = document.createElement("h2");
      mh.textContent = t("capMissesTitle", lang);
      box.appendChild(mh);
      const ul = document.createElement("ul");
      ul.className = "m-0 pl-0 list-none space-y-2 text-sm";
      for (const m of misses) {
        const li = document.createElement("li");
        li.className = "flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5";
        const promptLabel = countryDisplayName(m.q.country, lang);
        const correctLabel = this.targetLabel(m.q.facts, m.q.topic, lang);

        const leftSpan = document.createElement("span");
        const strongPrompt = document.createElement("strong");
        strongPrompt.textContent = promptLabel;
        leftSpan.appendChild(strongPrompt);

        const rightSpan = document.createElement("span");
        rightSpan.className = "text-right";
        const badSpan = document.createElement("span");
        badSpan.className = "text-[var(--bad)]";
        badSpan.textContent = m.attempted
          ? m.given || t("skippedLabel", lang)
          : t("unansweredLabel", lang);
        const arrow = document.createTextNode(" → ");
        const goodSpan = document.createElement("span");
        goodSpan.className = "text-[var(--good)] font-bold";
        goodSpan.textContent = correctLabel;
        rightSpan.append(badSpan, arrow, goodSpan);

        li.append(leftSpan, rightSpan);
        ul.appendChild(li);
      }
      box.appendChild(ul);
      this.root.appendChild(box);
    }
  }
}
