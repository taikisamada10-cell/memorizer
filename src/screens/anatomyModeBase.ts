import { getUnlockedCosmeticsSet, renderCourseUnlockBanner, type CourseCosmeticId } from "../cosmetics";
import { isAnatomyAnswerCorrect, t } from "../i18n";
import type { MascotGuide } from "../mascot";
import type {
  AnatomyItem,
  AnatomyKind,
  AnatomyLesson,
  AnatomyRegion,
  CourseProgress,
  Lang,
  PairStats,
} from "../types";
import {
  buildAnatomyDiagramSlot,
  buildInteractiveAnatomyViewport,
  type AnatomyViewportHandle,
} from "./anatomyDiagram";
import { buildAnatomyPlateBanner } from "./courseVisuals";
import { openProfileDialog } from "./profileDialog";

export type AnatomyDirection = "diag2name" | "fn2name";
export type AnatomyQuickDir = AnatomyDirection | "mixed";
export type AnatomyFormat = "mc" | "type" | "click";
export type AnatomyQuickFmt = AnatomyFormat | "mixed";

interface AnatomyQuestion {
  item: AnatomyItem;
  dir: AnatomyDirection;
  fmt: AnatomyFormat;
  choices?: string[];
}

interface AnatomyAnswer {
  q: AnatomyQuestion;
  given: string;
  ok: boolean;
  attempted: boolean;
}

interface AnatomyRunCtx {
  kind: "quick" | "lesson" | "region";
  id?: string;
  region?: string;
  dir: AnatomyQuickDir;
  fmt: AnatomyQuickFmt;
}

export interface AnatomyCourseConfig {
  kind: AnatomyKind;
  items: AnatomyItem[];
  itemById: Record<string, AnatomyItem>;
  regions: AnatomyRegion[];
  lessons: AnatomyLesson[];
  getLessonsForRegion: (regionId: string) => AnatomyLesson[];
  titleKey: string;
  selectedKey: string;
  inputPhKey: string;
  getLearn: () => CourseProgress;
  saveLearn: (p: CourseProgress) => void;
  getStats: () => PairStats;
  saveStats: (s: PairStats) => void;
}

export class AnatomyCourseController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private mascot: MascotGuide;
  private cfg: AnatomyCourseConfig;

  private quizHeaderRenderer: ((host: HTMLElement) => void) | null = null;
  private quickRegions: string[];
  private quickDir: AnatomyQuickDir = "diag2name";
  private quickFmt: AnatomyQuickFmt = "mc";
  private quickCount = 20;
  private prioritizeWeak = false;

  private runCtx: AnatomyRunCtx | null = null;
  private questions: AnatomyQuestion[] = [];
  private idx = 0;
  private answers: AnatomyAnswer[] = [];
  private finished = false;
  private newlyUnlockedCosmetic: CourseCosmeticId | null = null;
  private draftAnswer = "";
  private onReturnToLearn: (() => void) | null = null;
  private activeViewport: AnatomyViewportHandle | null = null;

  constructor(
    root: HTMLElement,
    getLang: () => Lang,
    mascot: MascotGuide,
    cfg: AnatomyCourseConfig
  ) {
    this.root = root;
    this.getLang = getLang;
    this.mascot = mascot;
    this.cfg = cfg;
    this.quickRegions = cfg.regions.map((r) => r.id);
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

  startLessonTest(lesson: AnatomyLesson, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    const list = lesson.items
      .map((id) => this.cfg.itemById[id])
      .filter((x): x is AnatomyItem => Boolean(x));
    this.startRun(list, "diag2name", "mc", {
      kind: "lesson",
      id: lesson.id,
      region: lesson.region,
      dir: "diag2name",
      fmt: "mc",
    });
  }

  startRegionTest(regionId: string, onReturnToLearn?: () => void): void {
    const reg = this.cfg.regions.find((r) => r.id === regionId);
    if (!reg) return;
    this.onReturnToLearn = onReturnToLearn || null;
    const list = reg.items
      .map((id) => this.cfg.itemById[id])
      .filter((x): x is AnatomyItem => Boolean(x));
    this.startRun(list, "mixed", "mc", {
      kind: "region",
      id: reg.id,
      region: reg.id,
      dir: "mixed",
      fmt: "mc",
    });
  }

  startFinalQuiz(onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.startRun([...this.cfg.items], "mixed", "mixed", {
      kind: "quick",
      dir: "mixed",
      fmt: "mixed",
    });
  }

  destroyViewport(): void {
    this.activeViewport?.destroy();
    this.activeViewport = null;
  }

  abortRun(): void {
    this.destroyViewport();
    this.runCtx = null;
    this.questions = [];
    this.answers = [];
    this.finished = false;
    this.draftAnswer = "";
  }

  render(): void {
    const lang = this.getLang();
    this.activeViewport?.destroy();
    this.activeViewport = null;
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
    h.textContent = t(this.cfg.titleKey, lang);
    this.root.appendChild(h);
    if (this.quizHeaderRenderer) this.quizHeaderRenderer(this.root);
    this.renderQuickForm(lang);
  }

  private renderQuickForm(lang: Lang): void {
    this.root.appendChild(
      buildAnatomyPlateBanner(
        this.cfg.kind,
        lang,
        lang === "ja"
          ? "解剖図から4択・入力・部位クリック形式で出題"
          : "Test yourself with diagram spotlight, function clues, typing, or direct click-on-body"
      )
    );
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
      this.cfg.items.filter((it) => this.quickRegions.includes(it.region));

    let countSummaryEl!: HTMLSpanElement;
    let startBtn!: HTMLButtonElement;
    const syncPoolState = () => {
      const n = getFilteredPool().length;
      if (countSummaryEl) countSummaryEl.textContent = t(this.cfg.selectedKey, lang, { n });
      if (startBtn) startBtn.disabled = n === 0;
    };

    const regRow = document.createElement("div");
    regRow.className = "chip-row";
    const regCheckboxes: HTMLInputElement[] = [];
    for (const r of this.cfg.regions) {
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
      this.quickRegions = this.cfg.regions.map((r) => r.id);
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
        ["diag2name", t("anatDirDiag2Name", lang)],
        ["fn2name", t("anatDirFn2Name", lang)],
        ["mixed", t("capDirMixed", lang)],
      ] as [AnatomyQuickDir, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = `anatDir_${this.cfg.kind}`;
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
        ["click", t("anatFmtClick", lang)],
        ["mixed", t("acFmtMixed", lang)],
      ] as [AnatomyQuickFmt, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = `anatFmt_${this.cfg.kind}`;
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
    [10, 20, 0].forEach((n) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = `anatCount_${this.cfg.kind}`;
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

    const weakLbl = document.createElement("label");
    weakLbl.className = "choice-chip mt-2";
    const weakInp = document.createElement("input");
    weakInp.type = "checkbox";
    weakInp.checked = this.prioritizeWeak;
    weakInp.addEventListener("change", () => {
      this.prioritizeWeak = weakInp.checked;
    });
    const weakSp = document.createElement("span");
    weakSp.textContent = t("optMissed", lang);
    weakLbl.append(weakInp, weakSp);
    cntDiv.appendChild(weakLbl);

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
      let ordered = [...pool].sort(() => Math.random() - 0.5);
      if (this.prioritizeWeak) {
        const st = this.cfg.getStats();
        ordered.sort((a, b) => {
          const sa = st[a.id] || [0, 0];
          const sb = st[b.id] || [0, 0];
          const ra = sa[1] - sa[0] * 0.35;
          const rb = sb[1] - sb[0] * 0.35;
          if (rb !== ra) return rb - ra;
          return Math.random() - 0.5;
        });
      }
      ordered = ordered.slice(0, count);
      this.startRun(ordered, this.quickDir, this.quickFmt, {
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

  private buildMcChoices(item: AnatomyItem): string[] {
    const sameReg = this.cfg.items
      .filter((o) => o.id !== item.id && o.region === item.region)
      .sort(() => Math.random() - 0.5);
    const otherReg = this.cfg.items
      .filter((o) => o.id !== item.id && o.region !== item.region)
      .sort(() => Math.random() - 0.5);
    const distractors = [...sameReg, ...otherReg].slice(0, 3);
    return [item.id, ...distractors.map((d) => d.id)].sort(() => Math.random() - 0.5);
  }

  private startRun(
    items: AnatomyItem[],
    dir: AnatomyQuickDir,
    fmt: AnatomyQuickFmt,
    ctx: AnatomyRunCtx
  ): void {
    const shuffled = [...items].sort(() => Math.random() - 0.5);
    this.questions = shuffled.map((item) => {
      const qDir: AnatomyDirection =
        dir === "mixed" ? (Math.random() < 0.5 ? "diag2name" : "fn2name") : dir;
      const qFmt: AnatomyFormat =
        fmt === "mixed"
          ? (["mc", "type", "click"] as AnatomyFormat[])[Math.floor(Math.random() * 3)]
          : fmt;
      return {
        item,
        dir: qDir,
        fmt: qFmt,
        choices: qFmt === "mc" ? this.buildMcChoices(item) : undefined,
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

    const itemName = lang === "ja" ? q.item.ja : q.item.name;
    const itemFn = lang === "ja" ? q.item.functionJa : q.item.functionEn;

    const promptCard = document.createElement("div");
    promptCard.className = "glass-panel mb-4";

    if (q.fmt === "click") {
      const wrap = document.createElement("div");
      wrap.className = "text-center";
      const main = document.createElement("div");
      main.className = "text-2xl font-bold my-1";
      main.style.fontFamily = "var(--font-disp)";
      main.textContent = t("anatClickPrompt", lang, { name: itemName });
      const sub = document.createElement("div");
      sub.className = "text-xs text-[var(--muted)] mt-1";
      sub.textContent = itemFn;
      wrap.append(main, sub);
      promptCard.appendChild(wrap);
      this.root.appendChild(promptCard);

      const vp = buildInteractiveAnatomyViewport(this.cfg.kind, {
        litIds: new Set(),
        lang,
        clickable: true,
        hideLabelsInQuiz: true,
        onClick: (pickedId) => {
          const picked = this.cfg.itemById[pickedId];
          this.answers.push({
            q,
            given: picked ? (lang === "ja" ? picked.ja : picked.name) : pickedId,
            ok: pickedId === q.item.id,
            attempted: true,
          });
          this.advance();
        },
      });
      this.activeViewport = vp;
      vp.el.classList.add("mb-4");
      this.root.appendChild(vp.el);
    } else if (q.dir === "diag2name") {
      const head = document.createElement("div");
      head.className = "text-lg font-bold text-center mb-3";
      head.style.fontFamily = "var(--font-disp)";
      head.textContent = t("anatPromptDiag", lang);
      promptCard.appendChild(head);

      const vp = buildInteractiveAnatomyViewport(this.cfg.kind, {
        litIds: new Set([q.item.id]),
        dimNonLit: true,
        lang,
        hideLabelsInQuiz: true,
      });
      this.activeViewport = vp;
      promptCard.appendChild(vp.el);
      this.root.appendChild(promptCard);
    } else {
      const head = document.createElement("div");
      head.className = "text-xs font-bold uppercase tracking-wider text-[var(--muted)] text-center mb-1.5";
      head.textContent = t("anatPromptFn", lang);
      const fnEl = document.createElement("div");
      fnEl.className = "text-lg font-bold text-center my-1 text-[var(--ink)]";
      fnEl.style.fontFamily = "var(--font-disp)";
      fnEl.textContent = itemFn;
      promptCard.append(head, fnEl);
      this.root.appendChild(promptCard);
    }

    const actionBar = document.createElement("div");
    actionBar.className = "quiz-action-bar";
    const mainBtns = document.createElement("div");
    mainBtns.className = "quiz-action-main";

    if (q.fmt === "mc" && q.choices) {
      const grid = document.createElement("div");
      grid.className = "grid-2 mb-4";
      q.choices.forEach((chId, chIdx) => {
        const chItem = this.cfg.itemById[chId];
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-answer";
        const keyBadge = document.createElement("span");
        keyBadge.className = "answer-key";
        keyBadge.textContent = String.fromCharCode(65 + chIdx);
        const body = document.createElement("span");
        body.className = "answer-body";
        const label = chItem ? (lang === "ja" ? chItem.ja : chItem.name) : chId;
        const sub = chItem ? (lang === "ja" ? chItem.commonJa : chItem.commonEn) : "";
        const mainSpan = document.createElement("span");
        mainSpan.className = "block font-bold";
        mainSpan.textContent = label;
        body.appendChild(mainSpan);
        if (sub && sub.toLowerCase() !== label.toLowerCase()) {
          const subSpan = document.createElement("span");
          subSpan.className = "block text-xs text-[var(--muted)] font-normal";
          subSpan.textContent = sub;
          body.appendChild(subSpan);
        }
        b.append(keyBadge, body);
        b.addEventListener("click", () => {
          this.answers.push({
            q,
            given: label,
            ok: chId === q.item.id,
            attempted: true,
          });
          this.advance();
        });
        grid.appendChild(b);
      });
      this.root.appendChild(grid);
    } else if (q.fmt === "type") {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "text-input mb-3";
      input.value = this.draftAnswer;
      input.placeholder = t(this.cfg.inputPhKey, lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const submitTyped = (skip = false) => {
        const val = skip ? "" : input.value.trim();
        const ok = !skip && Boolean(val) && isAnatomyAnswerCorrect(val, q.item, lang);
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
        const ok = isAnatomyAnswerCorrect(draft, curQ.item, lang);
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

    const stats = this.cfg.getStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.item.id] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.item.id] = cur;
    }
    this.cfg.saveStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = this.cfg.getLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id || "";
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      this.cfg.saveLearn(learn);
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
    scoreEl.className = "score-hero tabular-nums";
    scoreEl.textContent = `${score} / ${total}`;
    this.root.appendChild(scoreEl);

    const sub = document.createElement("p");
    sub.className = "text-[var(--muted)] mt-0 mb-4 tabular-nums";
    sub.textContent = t("scoreCorrectPct", lang, { pct });
    this.root.appendChild(sub);

    if (
      this.runCtx?.kind === "region" &&
      pct >= 85 &&
      allAnswered &&
      this.cfg.regions.every((r) => this.cfg.getLearn().regions[r.id]?.passed)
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
      const lessons = this.cfg.getLessonsForRegion(this.runCtx.region);
      const curIdx = lessons.findIndex((l) => l.id === this.runCtx?.id);
      if (curIdx !== -1 && curIdx + 1 < lessons.length) {
        const nextL = lessons[curIdx + 1];
        const bNext = document.createElement("button");
        bNext.type = "button";
        bNext.className = "btn-primary";
        bNext.textContent = t("btnNextLesson", lang);
        bNext.addEventListener("click", () => {
          const items = nextL.items
            .map((id) => this.cfg.itemById[id])
            .filter((x): x is AnatomyItem => Boolean(x));
          this.startRun(items, "diag2name", "mc", {
            kind: "lesson",
            id: nextL.id,
            region: nextL.region,
            dir: "diag2name",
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

    const misses = this.answers.filter((a) => !a.ok);
    if (misses.length > 0 && this.runCtx?.kind === "quick") {
      const bDrill = document.createElement("button");
      bDrill.type = "button";
      bDrill.className = "btn-primary";
      bDrill.textContent = t("learnBlitzDrillMisses", lang, { n: misses.length });
      bDrill.addEventListener("click", () => {
        const ctx = this.runCtx!;
        const missedItems = misses.map((m) => m.q.item);
        this.startRun(missedItems, ctx.dir, ctx.fmt, ctx);
      });
      actions.appendChild(bDrill);
    }

    const bRetry = document.createElement("button");
    bRetry.type = "button";
    bRetry.className = "btn-secondary";
    bRetry.textContent = t("btnRetry", lang);
    bRetry.addEventListener("click", () => {
      const ctx = this.runCtx!;
      const items = this.questions.map((q) => q.item);
      this.startRun(items, ctx.dir, ctx.fmt, ctx);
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

    if (misses.length > 0) {
      const box = document.createElement("div");
      box.className = "glass-panel";
      const mh = document.createElement("h2");
      mh.textContent = t("capMissesTitle", lang);
      box.appendChild(mh);
      const ul = document.createElement("ul");
      ul.className = "m-0 pl-0 list-none space-y-2.5 text-sm";
      for (const m of misses) {
        const li = document.createElement("li");
        li.className = "flex items-center justify-between gap-3 border-b border-slate-200/70 pb-2";

        const left = document.createElement("div");
        left.className = "flex items-center gap-3 min-w-0";
        const mini = buildAnatomyDiagramSlot(this.cfg.kind, {
          litIds: new Set([m.q.item.id]),
          dimNonLit: true,
          lang,
          mini: true,
        });
        const info = document.createElement("div");
        info.className = "min-w-0";
        const strong = document.createElement("div");
        strong.className = "font-bold text-[var(--ink)]";
        strong.textContent = lang === "ja" ? m.q.item.ja : m.q.item.name;
        const fn = document.createElement("div");
        fn.className = "text-xs text-[var(--muted)]";
        fn.textContent = lang === "ja" ? m.q.item.commonJa : m.q.item.commonEn;
        info.append(strong, fn);
        left.append(mini, info);

        const rightSpan = document.createElement("span");
        rightSpan.className = "text-right shrink-0";
        const badSpan = document.createElement("span");
        badSpan.className = "text-[var(--bad)]";
        badSpan.textContent = `✗ ${
          m.attempted ? m.given || t("skippedLabel", lang) : t("unansweredLabel", lang)
        }`;
        const arrow = document.createTextNode(" → ");
        const goodSpan = document.createElement("span");
        goodSpan.className = "text-[var(--good)] font-bold";
        goodSpan.textContent = `✓ ${lang === "ja" ? m.q.item.ja : m.q.item.name}`;
        rightSpan.append(badSpan, arrow, goodSpan);

        li.append(left, rightSpan);
        ul.appendChild(li);
      }
      box.appendChild(ul);
      this.root.appendChild(box);
    }
  }
}
