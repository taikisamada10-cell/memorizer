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
import { countryDisplayName, isCorrect, norm, normJa, regionDisplayName, t } from "../i18n";
import {
  type CourseCosmeticId,
  getUnlockedCosmeticsSet,
  renderCourseUnlockBanner,
} from "../cosmetics";
import type { MascotGuide } from "../mascot";
import {
  ALL_REGIONS,
  clearCurrencyProgress,
  getCurrencyLearn,
  getCurrencyStats,
  saveCurrencyLearn,
  saveCurrencyStats,
} from "../storage";
import type { Country, CountryFact, GdpFilter, Lang, Lesson, ListMode, RegionId } from "../types";
import { openProfileDialog } from "./profileDialog";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

type CurrDirection = "c2curr" | "curr2c_name" | "curr2c_logo" | "curr2c_full" | "mixed";
type ResolvedCurrDir = "c2curr" | "curr2c_name" | "curr2c_logo" | "curr2c_full";
type CurrFormat = "mc" | "type" | "mixed";

interface CurrQuestion {
  country: Country;
  facts: CountryFact;
  dir: ResolvedCurrDir;
  fmt: "mc" | "type";
  choices?: string[];
}

interface CurrAnswer {
  q: CurrQuestion;
  given: string;
  ok: boolean;
  attempted: boolean;
}

interface CurrRunCtx {
  kind: "quick" | "lesson" | "region";
  id?: string;
  region?: RegionId;
  dir: CurrDirection;
  fmt: CurrFormat;
}

const UNIT_EN_OVERRIDES: Record<string, string> = {
  "Euro": "Euro",
  "Pound sterling": "Pound sterling",
  "West African CFA franc": "CFA franc",
  "Central African CFA franc": "CFA franc",
  "East Caribbean dollar": "Dollar",
  "Chinese yuan (Renminbi)": "Yuan (Renminbi)",
  "Israeli new shekel": "New shekel",
  "Israeli new shekel / Jordanian dinar": "New shekel / Dinar",
  "Bosnia convertible mark": "Convertible mark",
  "Panamanian balboa / USD": "Balboa",
  "Tuvaluan dollar / AUD": "Dollar",
  "Zimbabwe Gold": "Gold",
  "New Taiwan dollar": "Dollar",
  "US dollar": "Dollar",
};

const UNIT_JA_OVERRIDES: Record<string, string> = {
  "ユーロ": "ユーロ",
  "日本円": "円",
  "米ドル": "ドル",
  "英ポンド": "ポンド",
  "韓国ウォン": "ウォン",
  "北朝鮮ウォン": "ウォン",
  "ニュー台湾ドル": "ドル",
  "ソロモン諸島ドル": "ドル",
  "西アフリカCFAフラン": "CFAフラン",
  "中部アフリカCFAフラン": "CFAフラン",
  "人民元": "人民元",
  "新シェケル": "新シェケル",
  "新シェケル・ディナール": "新シェケル・ディナール",
  "兌換マルク": "兌換マルク",
  "UAEディルハム": "ディルハム",
  "パナマ・バルボア・米ドル": "バルボア",
  "ツバル・ドル・豪ドル": "ドル",
  "東カリブ・ドル": "ドル",
  "ジンバブエ・ゴールド": "ゴールド",
};

export function currencyUnitName(f: CountryFact, lang: Lang): string {
  if (lang === "ja") {
    const raw = f.currencyJa;
    if (UNIT_JA_OVERRIDES[raw]) return UNIT_JA_OVERRIDES[raw];
    const parts = raw.split("・");
    return parts[parts.length - 1] || raw;
  }
  const raw = f.currencyEn;
  if (UNIT_EN_OVERRIDES[raw]) return UNIT_EN_OVERRIDES[raw];
  const parts = raw.trim().split(/\s+/);
  const last = parts[parts.length - 1] || raw;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

export function currencyLabel(f: CountryFact, lang: Lang): string {
  return `${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencyCode} · ${f.currencySymbol})`;
}

function isCountryMatchForCurrQuestion(country: Country, q: CurrQuestion): boolean {
  if (country.code === q.country.code) return true;
  const cf = COUNTRY_FACTS[country.code];
  if (!cf) return false;
  if (cf.currencyCode === q.facts.currencyCode) return true;
  if (q.dir === "curr2c_name") {
    if (norm(currencyUnitName(cf, "en")) === norm(currencyUnitName(q.facts, "en"))) return true;
    if (normJa(currencyUnitName(cf, "ja")) === normJa(currencyUnitName(q.facts, "ja"))) return true;
  }
  if (q.dir === "curr2c_logo") {
    if (cf.currencySymbol.trim().toLowerCase() === q.facts.currencySymbol.trim().toLowerCase()) {
      return true;
    }
  }
  return false;
}

function isCurrencyAnswerMatch(input: string, f: CountryFact, lang: Lang): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  if (nEn && nEn === norm(f.currencyCode)) return true;
  if (nEn && nEn === norm(f.currencyEn)) return true;
  if (nJa && nJa === normJa(f.currencyJa)) return true;
  for (const alt of f.currencyAlts) {
    if (nEn && nEn === norm(alt)) return true;
    if (nJa && nJa === normJa(alt)) return true;
  }
  const parts = norm(f.currencyEn).split(" ");
  const tail = parts[parts.length - 1];
  if (
    tail &&
    tail.length >= 3 &&
    nEn === tail &&
    tail !== "dollar" &&
    tail !== "pound" &&
    tail !== "franc" &&
    tail !== "peso" &&
    tail !== "rupee" &&
    tail !== "dinar" &&
    tail !== "rial" &&
    tail !== "riyal"
  ) {
    return true;
  }
  if (lang === "ja") {
    const jaParts = f.currencyJa.split("・");
    const jaTail = jaParts[jaParts.length - 1];
    if (
      jaTail &&
      jaTail.length >= 2 &&
      nJa === normJa(jaTail) &&
      !["ドル", "ポンド", "フラン", "ペソ", "ルピー", "ディナール", "リアル", "リヤル"].includes(
        jaTail
      )
    ) {
      return true;
    }
  }
  return false;
}

export class CurrenciesController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private getListMode: () => ListMode;
  private mascot: MascotGuide;

  private tab: "course" | "quick" = "quick";
  private quizHeaderRenderer: ((host: HTMLElement) => void) | null = null;
  private region: RegionId = "Africa";
  private courseGroupBy: "subregion" | "gdp" = "subregion";
  private studyLesson: Lesson | null = null;
  private coverAnswers = true;
  private revealedCodes = new Set<string>();

  private quickRegions: RegionId[] = [...ALL_REGIONS];
  private quickGdpFilter: GdpFilter = "all";
  private quickDir: CurrDirection = "c2curr";
  private quickFmt: CurrFormat = "mc";
  private quickCount = 25;

  private runCtx: CurrRunCtx | null = null;
  private questions: CurrQuestion[] = [];
  private idx = 0;
  private answers: CurrAnswer[] = [];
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

  startLessonTest(lesson: Lesson, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    this.region = lesson.region;
    this.startRun(
      lesson.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
      "c2curr",
      "mc",
      { kind: "lesson", id: lesson.id, region: lesson.region, dir: "c2curr", fmt: "mc" }
    );
  }

  startRegionTest(region: RegionId, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    this.region = region;
    const regCountries = getActiveCountries(this.getListMode()).filter((c) => c.region === region);
    this.startRun(regCountries, "c2curr", "mc", {
      kind: "region",
      id: region,
      region,
      dir: "c2curr",
      fmt: "mc",
    });
  }

  startFinalQuiz(onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.studyLesson = null;
    const allCountries = getActiveCountries(this.getListMode()).filter((c) =>
      Boolean(COUNTRY_FACTS[c.code])
    );
    this.startRun(allCountries, "mixed", "mixed", {
      kind: "quick",
      dir: "mixed",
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
    h.textContent = t("currTitle", lang);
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
    const prog = getCurrencyLearn();

    const chips = document.createElement("div");
    chips.className = "seg-bar mb-4";
    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const done = Boolean(prog.regions[reg]?.passed);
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
      const lp = prog.lessons[l.id];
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
          "c2curr",
          "mc",
          { kind: "lesson", id: l.id, region: l.region, dir: "c2curr", fmt: "mc" }
        );
      });
      row.append(stBtn, testBtn);
      card.append(topLine, meta, row);
      grid.appendChild(card);
    });
    this.root.appendChild(grid);

    const allPassed =
      subLessons.every((l) => prog.lessons[l.id]?.passed) ||
      gdpLessons.every((l) => prog.lessons[l.id]?.passed);
    const regCountries = getActiveCountries(mode).filter((c) => c.region === this.region);
    const regProg = prog.regions[this.region];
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
      this.startRun(regCountries, "c2curr", "mc", {
        kind: "region",
        id: this.region,
        region: this.region,
        dir: "c2curr",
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
        clearCurrencyProgress();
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
    sp.textContent = t("currHideAnswers", lang);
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
      right.className = "cap-blur font-bold text-[var(--accent)] text-right text-sm sm:text-base";
      right.textContent = currencyLabel(f, lang);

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
      this.startRun(listC, "c2curr", "mc", {
        kind: "lesson",
        id: lesson.id,
        region: lesson.region,
        dir: "c2curr",
        fmt: "mc",
      });
    });
    this.root.appendChild(testBtn);
  }

  private renderQuickForm(lang: Lang): void {
    const mode = this.getListMode();
    const box = document.createElement("div");
    box.className = "glass-panel space-y-4";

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
      inp.name = "currGdpFilter";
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

    const dirDiv = document.createElement("div");
    const dirH = document.createElement("h2");
    dirH.className = "mb-2";
    dirH.textContent = t("capDirection", lang);
    dirDiv.appendChild(dirH);
    const dirRow = document.createElement("div");
    dirRow.className = "chip-row";
    (
      [
        ["c2curr", t("currDirC2Curr", lang)],
        ["curr2c_name", t("currDirCurr2CName", lang)],
        ["curr2c_logo", t("currDirCurr2CLogo", lang)],
        ["curr2c_full", t("currDirCurr2CFull", lang)],
        ["mixed", t("capDirMixed", lang)],
      ] as [CurrDirection, string][]
    ).forEach(([val, label]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "currDir";
      inp.checked = this.quickDir === val;
      inp.addEventListener("change", () => {
        this.quickDir = val;
      });
      const sp = document.createElement("span");
      sp.textContent = label;
      l.append(inp, sp);
      dirRow.appendChild(l);
    });
    dirDiv.appendChild(dirRow);
    box.appendChild(dirDiv);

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
      ] as [CurrFormat, string][]
    ).forEach(([val, label]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "currFmt";
      inp.checked = this.quickFmt === val;
      inp.addEventListener("change", () => {
        this.quickFmt = val;
      });
      const sp = document.createElement("span");
      sp.textContent = label;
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
      inp.name = "currCount";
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
      this.startRun(shuffled, this.quickDir, this.quickFmt, {
        kind: "quick",
        dir: this.quickDir,
        fmt: this.quickFmt,
      });
    });
    footRow.append(startBtn, countSummaryEl);
    box.appendChild(footRow);
    this.root.appendChild(box);
    syncPoolState();
  }

  private buildMcChoices(c: Country, f: CountryFact, dir: ResolvedCurrDir): string[] {
    const allFacts = Object.values(COUNTRY_FACTS);
    if (dir === "c2curr") {
      const picked = new Map<string, string>();
      picked.set(f.currencyCode, c.code);
      const others = allFacts
        .filter((o) => o.currencyCode !== f.currencyCode)
        .sort(() => Math.random() - 0.5);
      for (const o of others) {
        if (picked.size >= 4) break;
        if (!picked.has(o.currencyCode)) picked.set(o.currencyCode, o.code);
      }
      return Array.from(picked.values()).sort(() => Math.random() - 0.5);
    }

    const targetUnitEn = norm(currencyUnitName(f, "en"));
    const targetUnitJa = normJa(currencyUnitName(f, "ja"));
    const targetSym = f.currencySymbol.trim().toLowerCase();

    const isEligibleDistractor = (o: Country): boolean => {
      if (o.code === c.code) return false;
      const of = COUNTRY_FACTS[o.code];
      if (!of || of.currencyCode === f.currencyCode) return false;
      if (dir === "curr2c_name") {
        if (
          norm(currencyUnitName(of, "en")) === targetUnitEn ||
          normJa(currencyUnitName(of, "ja")) === targetUnitJa
        ) {
          return false;
        }
      } else if (dir === "curr2c_logo") {
        if (of.currencySymbol.trim().toLowerCase() === targetSym) return false;
      }
      return true;
    };

    const active = getActiveCountries(this.getListMode());
    const sameReg = active.filter((o) => o.region === c.region && isEligibleDistractor(o));
    const otherReg = active.filter((o) => o.region !== c.region && isEligibleDistractor(o));
    const distractors = [
      ...sameReg.sort(() => Math.random() - 0.5),
      ...otherReg.sort(() => Math.random() - 0.5),
    ]
      .slice(0, 3)
      .map((o) => o.code);
    return [c.code, ...distractors].sort(() => Math.random() - 0.5);
  }

  private startRun(
    countries: Country[],
    dir: CurrDirection,
    fmt: CurrFormat,
    ctx: CurrRunCtx
  ): void {
    const shuffled = [...countries]
      .filter((c) => Boolean(COUNTRY_FACTS[c.code]))
      .sort(() => Math.random() - 0.5);
    const mixedPool: ResolvedCurrDir[] = ["c2curr", "curr2c_name", "curr2c_logo"];
    this.questions = shuffled.map((c) => {
      const f = COUNTRY_FACTS[c.code];
      const qDir: ResolvedCurrDir =
        dir === "mixed" ? mixedPool[Math.floor(Math.random() * mixedPool.length)] : dir;
      const qFmt: "mc" | "type" =
        fmt === "mixed" ? (Math.random() < 0.65 ? "mc" : "type") : fmt;
      return {
        country: c,
        facts: f,
        dir: qDir,
        fmt: qFmt,
        choices: qFmt === "mc" ? this.buildMcChoices(c, f, qDir) : undefined,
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
    if (q.dir === "c2curr") {
      stage.appendChild(renderFlagImgOrEmoji(q.country.code, q.country.name, "flag-img-lg"));
    } else if (q.dir === "curr2c_name") {
      const unitEl = document.createElement("div");
      unitEl.className = "score-hero";
      unitEl.textContent = currencyUnitName(q.facts, lang);
      stage.appendChild(unitEl);
    } else if (q.dir === "curr2c_logo") {
      const logoEl = document.createElement("div");
      logoEl.className = "currency-logo-medallion";
      logoEl.textContent = q.facts.currencySymbol;
      stage.appendChild(logoEl);
    } else {
      const sym = document.createElement("div");
      sym.className = "score-hero";
      sym.textContent = q.facts.currencyCode;
      stage.appendChild(sym);
    }
    const prompt = document.createElement("div");
    prompt.className = "text-xl font-bold";
    prompt.style.fontFamily = "var(--font-disp)";
    if (q.dir === "c2curr") {
      prompt.textContent = t("currPromptC2Curr", lang, {
        country: countryDisplayName(q.country, lang),
      });
    } else if (q.dir === "curr2c_name") {
      prompt.textContent = t("currPromptNameOnly2C", lang);
    } else if (q.dir === "curr2c_logo") {
      prompt.textContent = t("currPromptLogoOnly2C", lang);
    } else {
      prompt.textContent = t("currPromptCurr2C", lang, {
        currency: lang === "ja" ? q.facts.currencyJa : q.facts.currencyEn,
      });
    }
    stage.appendChild(prompt);
    this.root.appendChild(stage);

    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (q.fmt === "mc" && q.choices) {
      const grid = document.createElement("div");
      grid.className = "grid-2 mb-4";
      q.choices.forEach((chCode, chIdx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-answer";
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = String.fromCharCode(65 + chIdx);
        const body = document.createElement("span");
        body.className = "answer-body";
        if (q.dir === "c2curr") {
          const cf = COUNTRY_FACTS[chCode];
          const label = cf ? currencyLabel(cf, lang) : chCode;
          body.textContent = label;
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.answers.push({
              q,
              given: label,
              ok: cf?.currencyCode === q.facts.currencyCode,
              attempted: true,
            });
            this.advance();
          });
        } else {
          const cc = COUNTRY_BY_CODE[chCode];
          if (cc) body.appendChild(renderFlagImgOrEmoji(cc.code, cc.name, "flag-thumb"));
          const label = cc ? countryDisplayName(cc, lang) : chCode;
          const span = document.createElement("span");
          span.textContent = label;
          body.appendChild(span);
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            const ok = cc ? isCountryMatchForCurrQuestion(cc, q) : chCode === q.country.code;
            this.answers.push({
              q,
              given: label,
              ok,
              attempted: true,
            });
            this.advance();
          });
        }
        grid.appendChild(b);
      });
      this.root.appendChild(grid);
    } else {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "text-input mb-3";
      input.value = this.draftAnswer;
      input.placeholder =
        q.dir === "c2curr" ? t("currInputPhCurr", lang) : t("capInputPhCountry", lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const checkTyped = (val: string) => {
        if (!val) return false;
        if (q.dir === "c2curr") return isCurrencyAnswerMatch(val, q.facts, lang);
        return Object.values(COUNTRY_BY_CODE).some(
          (other) => isCountryMatchForCurrQuestion(other, q) && isCorrect(val, other, lang)
        );
      };
      const submitTyped = (skip = false) => {
        const val = skip ? "" : input.value.trim();
        const ok = !skip && checkTyped(val);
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
          curQ.dir === "c2curr"
            ? isCurrencyAnswerMatch(draft, curQ.facts, lang)
            : Object.values(COUNTRY_BY_CODE).some(
                (other) => isCountryMatchForCurrQuestion(other, curQ) && isCorrect(draft, other, lang)
              );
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

    const stats = getCurrencyStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.country.code] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.country.code] = cur;
    }
    saveCurrencyStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = getCurrencyLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id!;
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      saveCurrencyLearn(learn);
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

    if (
      this.runCtx?.kind === "region" &&
      pct >= 85 &&
      allAnswered &&
      ALL_REGIONS.every((r) => getCurrencyLearn().regions[r]?.passed)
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
        this.startFinalQuiz(this.onReturnToLearn || undefined);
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
      const lessons = getLessonPeersForId(
        this.runCtx.region,
        this.getListMode(),
        this.runCtx.id,
        getLessonsForRegion
      );
      const curIdx = lessons.findIndex((l) => l.id === this.runCtx?.id);
      if (curIdx !== -1 && curIdx + 1 < lessons.length) {
        const nextL = lessons[curIdx + 1];
        const bNext = document.createElement("button");
        bNext.type = "button";
        bNext.className = "btn-primary";
        bNext.textContent = t("btnNextLesson", lang);
        bNext.addEventListener("click", () => {
          this.startRun(
            nextL.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
            "c2curr",
            "mc",
            { kind: "lesson", id: nextL.id, region: nextL.region, dir: "c2curr", fmt: "mc" }
          );
        });
        actions.appendChild(bNext);
      }

      const bRev = document.createElement("button");
      bRev.type = "button";
      bRev.className = "btn-secondary";
      bRev.textContent = t("btnReviewLesson", lang);
      bRev.addEventListener("click", () => {
        const found = lessons.find((l) => l.id === this.runCtx?.id) || null;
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
      this.startRun(countries, ctx.dir, ctx.fmt, ctx);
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
        const promptLabel =
          m.q.dir === "c2curr"
            ? countryDisplayName(m.q.country, lang)
            : m.q.dir === "curr2c_name"
              ? `${currencyUnitName(m.q.facts, lang)} (${currencyLabel(m.q.facts, lang)})`
              : m.q.dir === "curr2c_logo"
                ? `${m.q.facts.currencySymbol} (${currencyLabel(m.q.facts, lang)})`
                : currencyLabel(m.q.facts, lang);
        const correctLabel =
          m.q.dir === "c2curr"
            ? currencyLabel(m.q.facts, lang)
            : countryDisplayName(m.q.country, lang);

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
