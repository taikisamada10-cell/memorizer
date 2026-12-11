import { COUNTRY_BY_CODE, SUBS, getActiveCountries, getLessonsForRegion } from "../data/countries";
import { COUNTRY_FACTS } from "../data/countryFacts";
import { getGlobalGdpTier, getLessonPeersForId } from "../data/countryGdp";
import {
  countryDisplayName,
  isCorrect,
  norm,
  regionDisplayName,
  subRegionDisplayName,
  t,
} from "../i18n";
import {
  type CourseCosmeticId,
  getUnlockedCosmeticsSet,
  renderCourseUnlockBanner,
} from "../cosmetics";
import type { MascotGuide } from "../mascot";
import {
  ALL_REGIONS,
  getGeoFactsLearn,
  getGeoFactsStats,
  saveGeoFactsLearn,
  saveGeoFactsStats,
} from "../storage";
import type { Country, CountryFact, GdpFilter, Lang, Lesson, ListMode, RegionId } from "../types";
import { openProfileDialog } from "./profileDialog";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

export type GeoTrack = "tld" | "drive" | "sub";
type TldDir = "c2tld" | "tld2c" | "mixed";
type GeoFmt = "mc" | "type" | "mixed";

interface GeoQuestion {
  country: Country;
  facts: CountryFact;
  track: GeoTrack;
  dir: "c2tld" | "tld2c" | "forward";
  fmt: "mc" | "type";
  choices?: string[];
}

interface GeoAnswer {
  q: GeoQuestion;
  given: string;
  ok: boolean;
  attempted: boolean;
}

interface GeoRunCtx {
  kind: "quick" | "lesson" | "region";
  track: GeoTrack;
  id?: string;
  region?: RegionId;
  dir: TldDir;
  fmt: GeoFmt;
}

function normalizeTld(raw: string): string {
  return norm(raw).replace(/[^a-z0-9]/g, "");
}

function isTldMatch(input: string, q: GeoQuestion): boolean {
  const n = normalizeTld(input);
  if (!n) return false;
  if (n === normalizeTld(q.facts.tld)) return true;
  if (q.country.code === "gb" && (n === "gb" || n === "uk")) return true;
  return false;
}

export class GeoFactsController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private getListMode: () => ListMode;
  private mascot: MascotGuide;

  private quizHeaderRenderer: ((host: HTMLElement, track: GeoTrack) => void) | null = null;
  private quickTrack: GeoTrack = "tld";
  private quickRegions: RegionId[] = [...ALL_REGIONS];
  private quickGdpFilter: GdpFilter = "all";
  private quickTldDir: TldDir = "c2tld";
  private quickFmt: GeoFmt = "mc";
  private quickCount = 25;

  private runCtx: GeoRunCtx | null = null;
  private questions: GeoQuestion[] = [];
  private idx = 0;
  private answers: GeoAnswer[] = [];
  private finished = false;
  private newlyUnlockedCosmetic: CourseCosmeticId | null = null;
  private draftAnswer = "";
  private onReturnToLearn: (() => void) | null = null;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;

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

  getTrack(): GeoTrack {
    return this.runCtx?.track ?? this.quickTrack;
  }

  clearReturnHook(): void {
    this.onReturnToLearn = null;
  }

  setQuizHeaderRenderer(fn: ((host: HTMLElement, track: GeoTrack) => void) | null): void {
    this.quizHeaderRenderer = fn;
  }

  openQuickQuiz(track?: GeoTrack): void {
    this.abortRun();
    this.onReturnToLearn = null;
    if (track) this.quickTrack = track;
  }

  startLessonTest(lesson: Lesson, track: GeoTrack, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.quickTrack = track;
    this.startRun(
      lesson.codes.map((c) => COUNTRY_BY_CODE[c]).filter(Boolean),
      track,
      "c2tld",
      "mc",
      {
        kind: "lesson",
        track,
        id: `${track}:${lesson.id}`,
        region: lesson.region,
        dir: "c2tld",
        fmt: "mc",
      }
    );
  }

  startRegionTest(region: RegionId, track: GeoTrack, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.quickTrack = track;
    const regCountries = getActiveCountries(this.getListMode()).filter((c) => c.region === region);
    this.startRun(regCountries, track, "c2tld", "mc", {
      kind: "region",
      track,
      id: `${track}:${region}`,
      region,
      dir: "c2tld",
      fmt: "mc",
    });
  }

  startFinalQuiz(track: GeoTrack, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.quickTrack = track;
    const allCountries = getActiveCountries(this.getListMode()).filter((c) =>
      Boolean(COUNTRY_FACTS[c.code])
    );
    this.startRun(
      allCountries,
      track,
      track === "tld" ? "mixed" : "c2tld",
      track === "tld" ? "mixed" : "mc",
      {
        kind: "quick",
        track,
        dir: track === "tld" ? "mixed" : "c2tld",
        fmt: track === "tld" ? "mixed" : "mc",
      }
    );
  }

  abortRun(): void {
    this.clearKeyListener();
    this.runCtx = null;
    this.questions = [];
    this.answers = [];
    this.finished = false;
    this.draftAnswer = "";
  }

  private clearKeyListener(): void {
    if (this.keyListener) {
      document.removeEventListener("keydown", this.keyListener);
      this.keyListener = null;
    }
  }

  render(): void {
    this.clearKeyListener();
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

    const track = this.quickTrack;
    const h = document.createElement("h1");
    h.textContent = t(
      track === "tld" ? "geoTitleTld" : track === "drive" ? "geoTitleDrive" : "geoTitleSub",
      lang
    );
    this.root.appendChild(h);

    if (this.quizHeaderRenderer) {
      this.quizHeaderRenderer(this.root, track);
    }

    this.renderQuickForm(lang);
  }

  private renderQuickForm(lang: Lang): void {
    const mode = this.getListMode();
    const track = this.quickTrack;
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
      inp.name = "geoGdpFilter";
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

    if (track === "tld") {
      const dirDiv = document.createElement("div");
      const dirH = document.createElement("h2");
      dirH.className = "mb-2";
      dirH.textContent = t("capDirection", lang);
      dirDiv.appendChild(dirH);
      const dirRow = document.createElement("div");
      dirRow.className = "chip-row";
      (
        [
          ["c2tld", t("geoDirC2Tld", lang)],
          ["tld2c", t("geoDirTld2C", lang)],
          ["mixed", t("capDirMixed", lang)],
        ] as [TldDir, string][]
      ).forEach(([val, label]) => {
        const l = document.createElement("label");
        l.className = "choice-chip";
        const inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "geoTldDir";
        inp.checked = this.quickTldDir === val;
        inp.addEventListener("change", () => {
          this.quickTldDir = val;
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
        ] as [GeoFmt, string][]
      ).forEach(([val, label]) => {
        const l = document.createElement("label");
        l.className = "choice-chip";
        const inp = document.createElement("input");
        inp.type = "radio";
        inp.name = "geoFmt";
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
    }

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
      inp.name = "geoCount";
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
      const dir: TldDir = track === "tld" ? this.quickTldDir : "c2tld";
      const fmt: GeoFmt = track === "tld" ? this.quickFmt : "mc";
      this.startRun(shuffled, track, dir, fmt, { kind: "quick", track, dir, fmt });
    });
    footRow.append(startBtn, countSummaryEl);
    box.appendChild(footRow);
    this.root.appendChild(box);
    syncPoolState();
  }

  private buildChoices(
    c: Country,
    f: CountryFact,
    track: GeoTrack,
    dir: "c2tld" | "tld2c" | "forward"
  ): string[] {
    if (track === "drive") return ["L", "R"];
    if (track === "sub") {
      const sameRegSubs = Array.from(
        new Set(
          getActiveCountries(this.getListMode())
            .filter((o) => o.region === c.region && o.subRegion !== c.subRegion)
            .map((o) => o.subRegion)
        )
      ).sort(() => Math.random() - 0.5);
      const otherSubs = SUBS.map((s) => s.id)
        .filter((id) => id !== c.subRegion && !sameRegSubs.includes(id))
        .sort(() => Math.random() - 0.5);
      return [c.subRegion, ...sameRegSubs, ...otherSubs]
        .slice(0, 4)
        .sort(() => Math.random() - 0.5);
    }
    if (dir === "c2tld") {
      const tlds = new Set<string>([f.tld]);
      const sameReg = getActiveCountries(this.getListMode())
        .filter((o) => o.code !== c.code && o.region === c.region)
        .sort(() => Math.random() - 0.5);
      const otherReg = getActiveCountries(this.getListMode())
        .filter((o) => o.code !== c.code && o.region !== c.region)
        .sort(() => Math.random() - 0.5);
      for (const o of [...sameReg, ...otherReg]) {
        if (tlds.size >= 4) break;
        const of = COUNTRY_FACTS[o.code];
        if (of && !tlds.has(of.tld)) tlds.add(of.tld);
      }
      return Array.from(tlds).sort(() => Math.random() - 0.5);
    }
    const sameReg = getActiveCountries(this.getListMode()).filter(
      (o) => o.code !== c.code && o.region === c.region
    );
    const otherReg = getActiveCountries(this.getListMode()).filter(
      (o) => o.code !== c.code && o.region !== c.region
    );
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
    track: GeoTrack,
    dir: TldDir,
    fmt: GeoFmt,
    ctx: GeoRunCtx
  ): void {
    const shuffled = [...countries]
      .filter((c) => Boolean(COUNTRY_FACTS[c.code]))
      .sort(() => Math.random() - 0.5);
    this.questions = shuffled.map((c) => {
      const f = COUNTRY_FACTS[c.code];
      const qDir: "c2tld" | "tld2c" | "forward" =
        track !== "tld"
          ? "forward"
          : dir === "mixed"
            ? Math.random() < 0.5
              ? "c2tld"
              : "tld2c"
            : dir;
      const qFmt: "mc" | "type" =
        track !== "tld" ? "mc" : fmt === "mixed" ? (Math.random() < 0.65 ? "mc" : "type") : fmt;
      return {
        country: c,
        facts: f,
        track,
        dir: qDir,
        fmt: qFmt,
        choices: qFmt === "mc" ? this.buildChoices(c, f, track, qDir) : undefined,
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

    const trackBar = document.createElement("div");
    trackBar.className = "progress-track mb-2";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    fill.style.width = `${Math.round((this.idx / this.questions.length) * 100)}%`;
    trackBar.appendChild(fill);
    this.root.appendChild(trackBar);

    const hiddenNote = document.createElement("div");
    hiddenNote.className = "text-xs text-[var(--muted)] mb-4";
    hiddenNote.textContent = t("quizHiddenNote", lang, { n: this.answers.length });
    this.root.appendChild(hiddenNote);

    const stage = document.createElement("div");
    stage.className = "flag-stage flex-col gap-3 mb-4 text-center";
    if (q.track === "tld" && q.dir === "tld2c") {
      const badge = document.createElement("div");
      badge.className = "score-hero";
      badge.style.fontFamily = "var(--font-mono)";
      badge.textContent = q.facts.tld;
      stage.appendChild(badge);
    } else {
      stage.appendChild(renderFlagImgOrEmoji(q.country.code, q.country.name, "flag-img-lg"));
    }

    const prompt = document.createElement("div");
    prompt.className = "text-xl font-bold";
    prompt.style.fontFamily = "var(--font-disp)";
    const cName = countryDisplayName(q.country, lang);
    if (q.track === "tld") {
      prompt.textContent =
        q.dir === "c2tld"
          ? t("geoPromptC2Tld", lang, { country: cName })
          : t("geoPromptTld2C", lang, { tld: q.facts.tld });
    } else if (q.track === "drive") {
      prompt.textContent = t("drivePrompt", lang, { country: cName });
    } else {
      prompt.textContent = t("subPrompt", lang, { country: cName });
    }
    stage.appendChild(prompt);
    this.root.appendChild(stage);

    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (q.track === "drive") {
      const grid = document.createElement("div");
      grid.className = "grid-2 mb-4";
      const pickDrive = (side: "L" | "R") => {
        const label = side === "L" ? t("driveLeft", lang) : t("driveRight", lang);
        this.answers.push({ q, given: label, ok: side === q.facts.driveSide, attempted: true });
        this.advance();
      };
      const btnL = document.createElement("button");
      btnL.type = "button";
      btnL.className = "btn-answer";
      const keyL = document.createElement("span");
      keyL.className = "answer-key";
      keyL.textContent = "L";
      const bodyL = document.createElement("span");
      bodyL.className = "answer-body";
      bodyL.textContent = t("driveLeft", lang);
      btnL.append(keyL, bodyL);
      btnL.addEventListener("click", () => pickDrive("L"));

      const btnR = document.createElement("button");
      btnR.type = "button";
      btnR.className = "btn-answer";
      const keyR = document.createElement("span");
      keyR.className = "answer-key";
      keyR.textContent = "R";
      const bodyR = document.createElement("span");
      bodyR.className = "answer-body";
      bodyR.textContent = t("driveRight", lang);
      btnR.append(keyR, bodyR);
      btnR.addEventListener("click", () => pickDrive("R"));

      grid.append(btnL, btnR);
      this.root.appendChild(grid);

      this.keyListener = (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        const k = e.key.toLowerCase();
        if (k === "l" || k === "1") {
          e.preventDefault();
          pickDrive("L");
        } else if (k === "r" || k === "2") {
          e.preventDefault();
          pickDrive("R");
        }
      };
      document.addEventListener("keydown", this.keyListener);
    } else if (q.fmt === "mc" && q.choices) {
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
        if (q.track === "sub") {
          const label = subRegionDisplayName(ch, lang);
          body.textContent = label;
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.answers.push({
              q,
              given: label,
              ok: ch === q.country.subRegion,
              attempted: true,
            });
            this.advance();
          });
        } else if (q.dir === "c2tld") {
          body.style.fontFamily = "var(--font-mono)";
          body.textContent = ch;
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.answers.push({ q, given: ch, ok: ch === q.facts.tld, attempted: true });
            this.advance();
          });
        } else {
          const cc = COUNTRY_BY_CODE[ch];
          if (cc) body.appendChild(renderFlagImgOrEmoji(cc.code, cc.name, "flag-thumb"));
          const label = cc ? countryDisplayName(cc, lang) : ch;
          const span = document.createElement("span");
          span.textContent = label;
          body.appendChild(span);
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.answers.push({
              q,
              given: label,
              ok: ch === q.country.code,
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
        q.dir === "c2tld" ? t("geoInputPhTld", lang) : t("capInputPhCountry", lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const submitTyped = (skip = false) => {
        const val = skip ? "" : input.value.trim();
        const ok =
          !skip &&
          Boolean(val) &&
          (q.dir === "c2tld" ? isTldMatch(val, q) : isCorrect(val, q.country, lang));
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
          curQ.dir === "c2tld" ? isTldMatch(draft, curQ) : isCorrect(draft, curQ.country, lang);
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
    this.clearKeyListener();
    this.idx++;
    if (this.idx >= this.questions.length) this.finishRun();
    else this.render();
  }

  private finishRun(): void {
    this.clearKeyListener();
    this.finished = true;
    const total = this.answers.length;
    const score = this.answers.filter((a) => a.ok).length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const allAnswered = this.answers.every((a) => a.attempted);

    const stats = getGeoFactsStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.country.code] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.country.code] = cur;
    }
    saveGeoFactsStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = getGeoFactsLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id!;
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      saveGeoFactsLearn(learn);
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

  private targetDisplay(q: GeoQuestion, lang: Lang): string {
    if (q.track === "tld") {
      return q.dir === "c2tld" ? q.facts.tld : countryDisplayName(q.country, lang);
    }
    if (q.track === "drive") {
      return q.facts.driveSide === "L" ? t("driveLeft", lang) : t("driveRight", lang);
    }
    return subRegionDisplayName(q.country.subRegion, lang);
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

    const track = this.runCtx?.track ?? this.quickTrack;
    if (
      this.runCtx?.kind === "region" &&
      pct >= 85 &&
      allAnswered &&
      ALL_REGIONS.every((r) => getGeoFactsLearn().regions[`${track}:${r}`]?.passed)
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
        this.startFinalQuiz(track, this.onReturnToLearn || undefined);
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

    if (this.runCtx?.kind === "lesson" && this.runCtx.region && this.runCtx.id) {
      const rawId = this.runCtx.id.replace(/^(tld|drive|sub):/, "");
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
            track,
            "c2tld",
            "mc",
            {
              kind: "lesson",
              track,
              id: `${track}:${nextL.id}`,
              region: nextL.region,
              dir: "c2tld",
              fmt: "mc",
            }
          );
        });
        actions.appendChild(bNext);
      }

      if (this.onReturnToLearn) {
        const bRev = document.createElement("button");
        bRev.type = "button";
        bRev.className = "btn-secondary";
        bRev.textContent = t("btnReviewLesson", lang);
        bRev.addEventListener("click", () => {
          const ret = this.onReturnToLearn;
          this.abortRun();
          this.onReturnToLearn = null;
          ret?.();
        });
        actions.appendChild(bRev);
      }
    }

    const bRetry = document.createElement("button");
    bRetry.type = "button";
    bRetry.className = "btn-secondary";
    bRetry.textContent = t("btnRetry", lang);
    bRetry.addEventListener("click", () => {
      const ctx = this.runCtx!;
      const countries = this.questions.map((q) => q.country);
      this.startRun(countries, ctx.track, ctx.dir, ctx.fmt, ctx);
    });
    actions.appendChild(bRetry);

    const bBack = document.createElement("button");
    bBack.type = "button";
    bBack.className = "btn-secondary";
    bBack.textContent = this.onReturnToLearn
      ? t("learnBackToLearn", lang)
      : t("btnBackToQuizzes", lang);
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
          m.q.track === "tld" && m.q.dir === "tld2c"
            ? m.q.facts.tld
            : countryDisplayName(m.q.country, lang);
        const correctLabel = this.targetDisplay(m.q, lang);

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
