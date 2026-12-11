import { AC_STATE_BY_ID } from "../data/areaCodes";
import {
  US_STATE_BY_ID,
  US_STATE_REGIONS,
  US_STATES,
  getUsLessonsForRegion,
} from "../data/usStates";
import { isAreaCodeStateCorrect, norm, normJa, t } from "../i18n";
import {
  type CourseCosmeticId,
  getUnlockedCosmeticsSet,
  renderCourseUnlockBanner,
} from "../cosmetics";
import type { MascotGuide } from "../mascot";
import {
  getUsStatesLearn,
  getUsStatesStats,
  saveUsStatesLearn,
  saveUsStatesStats,
} from "../storage";
import type { Lang, UsStateItem, UsStateLesson } from "../types";
import { buildAreaCodeMapSlot } from "./areaCodesMode";
import { openProfileDialog } from "./profileDialog";

type UsDirection = "s2cap" | "cap2s";
type UsQuickDir = UsDirection | "mixed";
type UsFormat = "mc" | "type" | "click";
type UsQuickFmt = UsFormat | "mixed";

interface UsQuestion {
  state: UsStateItem;
  dir: UsDirection;
  fmt: UsFormat;
  choices?: string[];
}

interface UsAnswer {
  q: UsQuestion;
  given: string;
  ok: boolean;
  attempted: boolean;
}

interface UsRunCtx {
  kind: "quick" | "lesson" | "region";
  id?: string;
  region?: string;
  dir: UsQuickDir;
  fmt: UsQuickFmt;
}

function editDist1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let diffs = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) diffs++;
  return diffs <= 1;
}

function isUsCapitalMatch(input: string, st: UsStateItem): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  if (nJa && nJa === normJa(st.capJa)) return true;
  const accepted = [st.capEn, ...st.capAlts].map(norm).filter(Boolean);
  if (nEn && accepted.includes(nEn)) return true;
  if (nEn.length >= 5) {
    for (const cand of accepted) {
      if (cand.length >= 5 && editDist1(nEn, cand)) return true;
    }
  }
  return false;
}

function isUsStateNameMatch(input: string, st: UsStateItem): boolean {
  const acSt = AC_STATE_BY_ID[st.id];
  if (acSt && isAreaCodeStateCorrect(input, acSt)) return true;
  const nEn = norm(input);
  const nJa = normJa(input);
  return (
    (Boolean(nEn) && (nEn === norm(st.name) || nEn === norm(st.id))) ||
    (Boolean(nJa) && nJa === normJa(st.ja))
  );
}

export class UsStatesController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private mascot: MascotGuide;

  private quizHeaderRenderer: ((host: HTMLElement) => void) | null = null;
  private useGeoMap = true;
  private quickRegions: string[] = US_STATE_REGIONS.map((r) => r.id);
  private quickDir: UsQuickDir = "s2cap";
  private quickFmt: UsQuickFmt = "mc";
  private quickCount = 25;

  private runCtx: UsRunCtx | null = null;
  private questions: UsQuestion[] = [];
  private idx = 0;
  private answers: UsAnswer[] = [];
  private finished = false;
  private newlyUnlockedCosmetic: CourseCosmeticId | null = null;
  private draftAnswer = "";
  private onReturnToLearn: (() => void) | null = null;

  constructor(root: HTMLElement, getLang: () => Lang, mascot: MascotGuide) {
    this.root = root;
    this.getLang = getLang;
    this.mascot = mascot;
  }

  isRunning(): boolean {
    return this.runCtx !== null && !this.finished;
  }

  clearReturnHook(): void {
    this.onReturnToLearn = null;
  }

  setQuizHeaderRenderer(fn: (host: HTMLElement) => void): void {
    this.quizHeaderRenderer = fn;
  }

  openQuickQuiz(): void {
    this.abortRun();
    this.onReturnToLearn = null;
  }

  startLessonTest(lesson: UsStateLesson, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    const states = lesson.states
      .map((id) => US_STATE_BY_ID[id])
      .filter((s): s is UsStateItem => Boolean(s));
    this.startRun(states, "s2cap", "mc", {
      kind: "lesson",
      id: lesson.id,
      region: lesson.region,
      dir: "s2cap",
      fmt: "mc",
    });
  }

  startRegionTest(regionId: string, onReturnToLearn?: () => void): void {
    const reg = US_STATE_REGIONS.find((r) => r.id === regionId);
    if (!reg) return;
    this.onReturnToLearn = onReturnToLearn || null;
    const states = reg.states
      .map((id) => US_STATE_BY_ID[id])
      .filter((s): s is UsStateItem => Boolean(s));
    this.startRun(states, "s2cap", "mc", {
      kind: "region",
      id: reg.id,
      region: reg.id,
      dir: "s2cap",
      fmt: "mc",
    });
  }

  startFinalQuiz(onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.startRun([...US_STATES], "mixed", "mixed", {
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
    const h = document.createElement("h1");
    h.textContent = t("usTitle", lang);
    this.root.appendChild(h);
    if (this.quizHeaderRenderer) this.quizHeaderRenderer(this.root);
    this.renderQuickForm(lang);
  }

  private renderQuickForm(lang: Lang): void {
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
      US_STATES.filter((s) => this.quickRegions.includes(s.region));

    let countSummaryEl!: HTMLSpanElement;
    let startBtn!: HTMLButtonElement;
    const syncPoolState = () => {
      const n = getFilteredPool().length;
      if (countSummaryEl) countSummaryEl.textContent = t("statesSelected", lang, { n });
      if (startBtn) startBtn.disabled = n === 0;
    };

    const regRow = document.createElement("div");
    regRow.className = "chip-row";
    const regCheckboxes: HTMLInputElement[] = [];
    for (const r of US_STATE_REGIONS) {
      const lbl = document.createElement("label");
      lbl.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "checkbox";
      inp.checked = this.quickRegions.includes(r.id);
      inp.addEventListener("change", () => {
        if (inp.checked) {
          if (!this.quickRegions.includes(r.id)) this.quickRegions.push(r.id);
        } else {
          this.quickRegions = this.quickRegions.filter((x) => x !== r.id);
        }
        syncPoolState();
      });
      regCheckboxes.push(inp);
      const sp = document.createElement("span");
      sp.textContent = lang === "ja" ? r.ja : r.en;
      lbl.append(inp, sp);
      regRow.appendChild(lbl);
    }
    bAll.addEventListener("click", () => {
      this.quickRegions = US_STATE_REGIONS.map((r) => r.id);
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

    const dirDiv = document.createElement("div");
    const dirH = document.createElement("h2");
    dirH.className = "mb-2";
    dirH.textContent = t("capDirection", lang);
    dirDiv.appendChild(dirH);
    const dirRow = document.createElement("div");
    dirRow.className = "chip-row";
    (
      [
        ["s2cap", t("usDirS2Cap", lang)],
        ["cap2s", t("usDirCap2S", lang)],
        ["mixed", t("capDirMixed", lang)],
      ] as [UsQuickDir, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "usDir";
      inp.checked = this.quickDir === val;
      inp.addEventListener("change", () => {
        this.quickDir = val;
      });
      const sp = document.createElement("span");
      sp.textContent = lbl;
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
        ["click", t("acFmtClick", lang)],
        ["mixed", t("acFmtMixed", lang)],
      ] as [UsQuickFmt, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "usFmt";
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
    [10, 25, 0].forEach((n) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "usCount";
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

  private buildMcChoices(st: UsStateItem): string[] {
    const sameReg = US_STATES.filter((o) => o.id !== st.id && o.region === st.region).sort(
      () => Math.random() - 0.5
    );
    const otherReg = US_STATES.filter((o) => o.id !== st.id && o.region !== st.region).sort(
      () => Math.random() - 0.5
    );
    const distractors = [...sameReg, ...otherReg].slice(0, 3);
    return [st.id, ...distractors.map((d) => d.id)].sort(() => Math.random() - 0.5);
  }

  private startRun(
    states: UsStateItem[],
    dir: UsQuickDir,
    fmt: UsQuickFmt,
    ctx: UsRunCtx
  ): void {
    const shuffled = [...states].sort(() => Math.random() - 0.5);
    this.questions = shuffled.map((st) => {
      const qDir: UsDirection =
        dir === "mixed" ? (Math.random() < 0.5 ? "s2cap" : "cap2s") : dir;
      const qFmt: UsFormat =
        fmt === "mixed"
          ? (["mc", "type", "click"] as UsFormat[])[Math.floor(Math.random() * 3)]
          : fmt;
      return {
        state: st,
        dir: qDir,
        fmt: qFmt,
        choices: qFmt === "mc" ? this.buildMcChoices(st) : undefined,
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

  private buildMapStyleToggle(lang: Lang): HTMLDivElement {
    const seg = document.createElement("div");
    seg.className = "seg-bar seg-pill";
    const bGeo = document.createElement("button");
    bGeo.type = "button";
    bGeo.className = `seg-btn is-sm${this.useGeoMap ? " is-active" : ""}`;
    bGeo.setAttribute("aria-pressed", String(this.useGeoMap));
    bGeo.textContent = t("acViewGeoMap", lang);
    bGeo.addEventListener("click", () => {
      this.useGeoMap = true;
      this.render();
    });
    const bTile = document.createElement("button");
    bTile.type = "button";
    bTile.className = `seg-btn is-sm${!this.useGeoMap ? " is-active" : ""}`;
    bTile.setAttribute("aria-pressed", String(!this.useGeoMap));
    bTile.textContent = t("acViewTileMap", lang);
    bTile.addEventListener("click", () => {
      this.useGeoMap = false;
      this.render();
    });
    seg.append(bGeo, bTile);
    return seg;
  }

  private renderQuiz(lang: Lang): void {
    const q = this.questions[this.idx];
    if (!q) return;

    const topRow = document.createElement("div");
    topRow.className = "flex justify-between items-center text-sm font-semibold mb-2 tabular-nums";
    const sCount = document.createElement("span");
    sCount.textContent = `${this.idx + 1} / ${this.questions.length}`;
    const sLeft = document.createElement("span");
    sLeft.textContent = t("quizLeft", lang, { k: this.questions.length - this.idx });
    topRow.append(sCount, sLeft);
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

    const promptCard = document.createElement("div");
    promptCard.className = "glass-panel mb-4 text-center";
    const stLabel = lang === "ja" ? q.state.ja : q.state.name;
    const capLabel = lang === "ja" ? q.state.capJa : q.state.capEn;
    if (q.fmt === "click") {
      const main = document.createElement("div");
      main.className = "text-2xl font-bold my-1";
      main.style.fontFamily = "var(--font-disp)";
      main.textContent =
        q.dir === "cap2s"
          ? t("usClickCap2SPrompt", lang, { capital: capLabel })
          : t("usClickPrompt", lang, { state: stLabel, capital: capLabel });
      promptCard.appendChild(main);
    } else if (q.dir === "s2cap") {
      const codeEl = document.createElement("div");
      codeEl.className = "score-hero my-1";
      codeEl.textContent = q.state.id;
      const pEl = document.createElement("div");
      pEl.className = "text-lg font-semibold";
      pEl.textContent = t("usPromptS2Cap", lang, { state: `${stLabel} (${q.state.id})` });
      promptCard.append(codeEl, pEl);
    } else {
      const capEl = document.createElement("div");
      capEl.className = "text-2xl font-bold my-1";
      capEl.style.fontFamily = "var(--font-disp)";
      capEl.textContent = t("usPromptCap2S", lang, { capital: capLabel });
      promptCard.appendChild(capEl);
    }
    this.root.appendChild(promptCard);

    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (q.fmt === "click") {
      const mapHeader = document.createElement("div");
      mapHeader.className = "flex justify-end mb-2";
      mapHeader.appendChild(this.buildMapStyleToggle(lang));
      this.root.appendChild(mapHeader);

      const mapEl = buildAreaCodeMapSlot(new Set(), this.useGeoMap, {
        lang,
        clickable: true,
        hideLabelsInQuiz: true,
        hideTerritories: true,
        onClick: (stId) => {
          const picked = US_STATE_BY_ID[stId];
          this.answers.push({
            q,
            given: picked ? `${lang === "ja" ? picked.ja : picked.name} (${picked.id})` : stId,
            ok: stId === q.state.id,
            attempted: true,
          });
          this.advance();
        },
      });
      mapEl.classList.add("mb-4");
      this.root.appendChild(mapEl);
    } else if (q.fmt === "mc" && q.choices) {
      const grid = document.createElement("div");
      grid.className = "grid-2 mb-4";
      q.choices.forEach((chId, chIdx) => {
        const chSt = US_STATE_BY_ID[chId];
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-answer";
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = String.fromCharCode(65 + chIdx);
        const body = document.createElement("span");
        body.className = "answer-body";
        const label = chSt
          ? q.dir === "s2cap"
            ? lang === "ja"
              ? chSt.capJa
              : chSt.capEn
            : `${lang === "ja" ? chSt.ja : chSt.name} (${chSt.id})`
          : chId;
        body.textContent = label;
        b.append(keyBadge, body);
        b.addEventListener("click", () => {
          this.answers.push({
            q,
            given: label,
            ok: chId === q.state.id,
            attempted: true,
          });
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
      input.placeholder = q.dir === "s2cap" ? t("usInputPhCap", lang) : t("usInputPhState", lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const submitTyped = (skip = false) => {
        const val = skip ? "" : input.value.trim();
        const ok =
          !skip &&
          Boolean(val) &&
          (q.dir === "s2cap" ? isUsCapitalMatch(val, q.state) : isUsStateNameMatch(val, q.state));
        this.answers.push({
          q,
          given: val,
          ok,
          attempted: true,
        });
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
      this.answers.push({
        q,
        given: "",
        ok: false,
        attempted: true,
      });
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
          curQ.dir === "s2cap"
            ? isUsCapitalMatch(draft, curQ.state)
            : isUsStateNameMatch(draft, curQ.state);
        this.answers.push({ q: curQ, given: draft, ok, attempted: true });
        this.idx++;
      }
      while (this.idx < this.questions.length) {
        this.answers.push({
          q: this.questions[this.idx],
          given: "",
          ok: false,
          attempted: false,
        });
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

    const stats = getUsStatesStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.state.id] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.state.id] = cur;
    }
    saveUsStatesStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = getUsStatesLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id || "";
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      saveUsStatesLearn(learn);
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
      US_STATE_REGIONS.every((r) => getUsStatesLearn().regions[r.id]?.passed)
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
      const lessons = getUsLessonsForRegion(this.runCtx.region);
      const curIdx = lessons.findIndex((l) => l.id === this.runCtx?.id);
      if (curIdx !== -1 && curIdx + 1 < lessons.length) {
        const nextL = lessons[curIdx + 1];
        const bNext = document.createElement("button");
        bNext.type = "button";
        bNext.className = "btn-primary";
        bNext.textContent = t("btnNextLesson", lang);
        bNext.addEventListener("click", () => {
          const states = nextL.states
            .map((id) => US_STATE_BY_ID[id])
            .filter((s): s is UsStateItem => Boolean(s));
          this.startRun(states, "s2cap", "mc", {
            kind: "lesson",
            id: nextL.id,
            region: nextL.region,
            dir: "s2cap",
            fmt: "mc",
          });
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
      const states = this.questions.map((q) => q.state);
      this.startRun(states, ctx.dir, ctx.fmt, ctx);
    });
    actions.appendChild(bRetry);

    const bBack = document.createElement("button");
    bBack.type = "button";
    bBack.className = "btn-secondary";
    bBack.textContent = this.onReturnToLearn ? t("learnBackToLearn", lang) : t("btnBackToQuizzes", lang);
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
        const stLabel = `${lang === "ja" ? m.q.state.ja : m.q.state.name} (${m.q.state.id})`;
        const capLabel = lang === "ja" ? m.q.state.capJa : m.q.state.capEn;
        const promptLabel = m.q.fmt === "click" || m.q.dir === "s2cap" ? stLabel : capLabel;
        const correctLabel = m.q.fmt === "click" || m.q.dir === "cap2s" ? stLabel : capLabel;

        const leftSpan = document.createElement("span");
        const strong = document.createElement("strong");
        strong.textContent = promptLabel;
        leftSpan.appendChild(strong);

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
