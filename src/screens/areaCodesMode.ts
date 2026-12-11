import {
  AC_CODE_TO_STATE,
  AC_NOTES,
  AC_REGIONS,
  AC_STATE_BY_ID,
  AC_STATES,
  getAcLessonsForRegion,
} from "../data/areaCodes";
import { isAreaCodeStateCorrect, norm, parseAreaCodeInput, t, tList } from "../i18n";
import {
  type CourseCosmeticId,
  getUnlockedCosmeticsSet,
  renderCourseUnlockBanner,
} from "../cosmetics";
import type { MascotGuide } from "../mascot";
import {
  clearAreaCodeProgress,
  getAreaCodeLearn,
  getAreaCodeStats,
  saveAreaCodeLearn,
  saveAreaCodeStats,
} from "../storage";
import type { AreaCodeLesson, AreaCodeState, Lang } from "../types";
import { US_ATLAS, buildUsSvgMap, loadUsAtlas } from "../usMapEngine";
import { openProfileDialog } from "./profileDialog";

interface TileMapOptions {
  mini?: boolean;
  clickable?: boolean;
  dimNonLit?: boolean;
  hideTerritories?: boolean;
  onClick?: (stateId: string) => void;
}

interface AreaCodeMapSlotOptions extends TileMapOptions {
  lang: Lang;
  hideLabelsInQuiz?: boolean;
}

type AcDirection = "code2state" | "state2code";
type AcQuickDir = AcDirection | "mixed";
type AcFormat = "type" | "mc" | "click";
type AcQuickFmt = AcFormat | "mixed";

interface AcQuestion {
  code: string;
  state: AreaCodeState;
  dir: AcDirection;
  fmt: AcFormat;
  choices?: string[];
}

interface AcAnswer {
  q: AcQuestion;
  given: string;
  guessedStateId: string | null;
  ok: boolean;
  attempted: boolean;
  ms: number;
}

interface AcRunCtx {
  kind: "quick" | "lesson" | "region";
  id?: string;
  region?: string;
}

function buildTileMap(litStates: Set<string>, opts?: TileMapOptions): HTMLDivElement {
  const TERR = new Set(["PR", "VI", "GU", "MP", "AS"]);
  const grid = document.createElement("div");
  grid.className = `ac-grid ${opts?.mini ? "mini" : ""}`;
  for (const st of AC_STATES) {
    if (opts?.hideTerritories && TERR.has(st.id)) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `ac-tile ${litStates.has(st.id) ? "on" : opts?.dimNonLit ? "dim" : ""}`;
    btn.style.gridColumn = String(st.col);
    btn.style.gridRow = String(st.row);
    btn.textContent = st.id;
    btn.title = st.name;
    if (opts?.clickable && opts.onClick) {
      const clickHandler = opts.onClick;
      btn.addEventListener("click", () => clickHandler(st.id));
    } else {
      btn.tabIndex = -1;
      btn.style.cursor = "default";
    }
    grid.appendChild(btn);
  }
  return grid;
}

export function buildAreaCodeMapSlot(
  litStates: Set<string>,
  useGeoMap: boolean,
  opts: AreaCodeMapSlotOptions
): HTMLDivElement {
  const slot = document.createElement("div");
  const drawInto = () => {
    slot.replaceChildren();
    if (useGeoMap && US_ATLAS.loaded) {
      slot.appendChild(
        buildUsSvgMap({
          litStates,
          mini: opts.mini,
          clickable: opts.clickable,
          dimNonLit: opts.dimNonLit,
          lang: opts.lang,
          hideLabelsInQuiz: opts.hideLabelsInQuiz,
          hideTerritories: opts.hideTerritories,
          onClick: opts.onClick,
        })
      );
    } else {
      const tile = buildTileMap(litStates, {
        mini: opts.mini,
        clickable: opts.clickable,
        dimNonLit: opts.dimNonLit,
        hideTerritories: opts.hideTerritories,
        onClick: opts.onClick,
      });
      if (opts.mini) tile.classList.add("mx-auto");
      slot.appendChild(tile);
    }
  };
  drawInto();
  if (useGeoMap && !US_ATLAS.loaded && !US_ATLAS.failed) {
    loadUsAtlas().then((ok) => {
      if (ok && slot.isConnected) drawInto();
    });
  }
  return slot;
}

function weightedSample<T>(items: T[], weightFn: (item: T) => number): T[] {
  return [...items]
    .map((item) => {
      const w = Math.max(0.05, weightFn(item));
      return { item, key: Math.pow(Math.random(), 1 / w) };
    })
    .sort((a, b) => b.key - a.key)
    .map((x) => x.item);
}

export class AreaCodesController {
  private root: HTMLElement;
  private getLang: () => Lang;
  private mascot: MascotGuide;

  private tab: "course" | "quick" = "quick";
  private quizHeaderRenderer: ((host: HTMLElement) => void) | null = null;
  private useGeoMap = true;
  private previewStateId: string | null = null;
  private activeLesson: AreaCodeLesson | null = null;
  private flashIdx = 0;
  private flashRevealed = false;

  private quickRegions: string[] = AC_REGIONS.filter((r) => r.id !== "tr").map((r) => r.id);
  private quickDir: AcQuickDir = "code2state";
  private quickFmt: AcQuickFmt = "type";
  private quickCount = 25;
  private focusWeak = false;

  private runCtx: AcRunCtx | null = null;
  private questions: AcQuestion[] = [];
  private idx = 0;
  private qStartMs = 0;
  private answers: AcAnswer[] = [];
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
    this.activeLesson = null;
    this.tab = "quick";
  }

  startLessonTest(lesson: AreaCodeLesson, onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.activeLesson = null;
    const qs: AcQuestion[] = [...lesson.codes]
      .sort(() => Math.random() - 0.5)
      .map((code) => ({
        code,
        state: AC_CODE_TO_STATE[code],
        dir: "code2state" as const,
        fmt: "type" as const,
      }))
      .filter((q) => Boolean(q.state));
    this.startRun(qs, { kind: "lesson", id: lesson.id, region: lesson.region });
  }

  startRegionTest(regionId: string, onReturnToLearn?: () => void): void {
    const reg = AC_REGIONS.find((r) => r.id === regionId);
    if (!reg) return;
    this.onReturnToLearn = onReturnToLearn || null;
    this.activeLesson = null;
    const regCodes = reg.states.flatMap((id) => AC_STATE_BY_ID[id]?.codes || []);
    const stats = getAreaCodeStats();
    const ordered = weightedSample(regCodes, (code) => {
      const st = stats[code];
      if (!st) return 1.6;
      const total = st[0] + st[1];
      return total > 0 ? 1 + 4 * (st[1] / total) : 1.6;
    }).slice(0, 30);
    this.startRun(
      ordered
        .map((code) => ({
          code,
          state: AC_CODE_TO_STATE[code],
          dir: "code2state" as const,
          fmt: "type" as const,
        }))
        .filter((q) => Boolean(q.state)),
      { kind: "region", id: reg.id, region: reg.id }
    );
  }

  startFinalQuiz(onReturnToLearn?: () => void): void {
    this.onReturnToLearn = onReturnToLearn || null;
    this.activeLesson = null;
    const qs: AcQuestion[] = [
      ...AC_REGIONS.flatMap((r) => r.states.flatMap((id) => AC_STATE_BY_ID[id]?.codes || [])),
    ]
      .sort(() => Math.random() - 0.5)
      .map((code) => ({
        code,
        state: AC_CODE_TO_STATE[code],
        dir: "code2state" as const,
        fmt: "type" as const,
      }))
      .filter((q) => Boolean(q.state));
    this.startRun(qs, { kind: "quick" });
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
    if (this.activeLesson) {
      this.renderLessonPage(this.activeLesson, lang);
      return;
    }

    const h = document.createElement("h1");
    h.textContent = t("acTitle", lang);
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
    const learn = getAreaCodeLearn();
    const howBox = document.createElement("div");
    howBox.className = "glass-panel mb-4";
    const howH = document.createElement("h2");
    howH.textContent = t("acHowItWorksTitle", lang);
    const howP = document.createElement("p");
    howP.className = "text-sm m-0";
    howP.textContent = t("acHowItWorks", lang);
    howBox.append(howH, howP);
    this.root.appendChild(howBox);

    const overviewMapBox = document.createElement("div");
    overviewMapBox.className = "glass-panel mb-4";
    const mapHead = document.createElement("div");
    mapHead.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    const mapTitle = document.createElement("h2");
    mapTitle.className = "m-0";
    mapTitle.textContent = t("acUsMapTitle", lang);
    mapHead.appendChild(mapTitle);
    mapHead.appendChild(this.buildMapStyleToggle(lang));
    overviewMapBox.appendChild(mapHead);

    const litSet = new Set(this.previewStateId ? [this.previewStateId] : []);
    overviewMapBox.appendChild(
      buildAreaCodeMapSlot(litSet, this.useGeoMap, {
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
      info.className = "mt-3 pt-3 border-t border-slate-200/80 space-y-1.5";
      const topLine = document.createElement("div");
      topLine.className = "flex flex-wrap items-baseline justify-between gap-2";
      const strong = document.createElement("strong");
      strong.textContent = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      const tipSpan = document.createElement("span");
      tipSpan.className = "text-xs text-[var(--muted)]";
      tipSpan.textContent = lang === "ja" ? st.tipJa : st.tipEn;
      topLine.append(strong, tipSpan);
      info.appendChild(topLine);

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
      overviewMapBox.appendChild(info);
    } else {
      const hint = document.createElement("div");
      hint.className = "text-xs text-[var(--muted)] mt-2";
      hint.textContent = t("acUsMapHint", lang);
      overviewMapBox.appendChild(hint);
    }
    this.root.appendChild(overviewMapBox);

    const trickBox = document.createElement("div");
    trickBox.className = "glass-panel mb-5";
    const th = document.createElement("h2");
    th.textContent = t("acTricksTitle", lang);
    trickBox.appendChild(th);
    const ul = document.createElement("ul");
    ul.className = "m-0 pl-5 space-y-1 text-sm";
    for (const tr of tList("acTricks", lang)) {
      const li = document.createElement("li");
      li.textContent = tr;
      ul.appendChild(li);
    }
    trickBox.appendChild(ul);
    this.root.appendChild(trickBox);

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
          this.activeLesson = l;
          this.flashIdx = 0;
          this.flashRevealed = false;
          this.mascot.say("lessonOpen");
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
        const regCodes = reg.states.flatMap((id) => AC_STATE_BY_ID[id]?.codes || []);
        const stats = getAreaCodeStats();
        const ordered = weightedSample(regCodes, (code) => {
          const st = stats[code];
          if (!st) return 1.6;
          const total = st[0] + st[1];
          return total > 0 ? 1 + 4 * (st[1] / total) : 1.6;
        }).slice(0, 30);
        this.startRun(
          ordered
            .map((code) => ({
              code,
              state: AC_CODE_TO_STATE[code],
              dir: "code2state" as const,
              fmt: "type" as const,
            }))
            .filter((q) => Boolean(q.state)),
          { kind: "region", id: reg.id, region: reg.id }
        );
      });
      regBox.appendChild(rqBtn);
      this.root.appendChild(regBox);
    }

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn-danger-soft btn-sm";
    resetBtn.textContent = t("acResetBtn", lang);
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
            resetBtn.textContent = t("acResetBtn", lang);
          }
        }, 3000);
      } else {
        clearAreaCodeProgress();
        this.render();
      }
    });
    this.root.appendChild(resetBtn);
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

  private renderLessonPage(lesson: AreaCodeLesson, lang: Lang): void {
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
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = lang === "ja" ? lesson.titleJa : lesson.titleEn;
    top.append(backBtn, h, this.buildMapStyleToggle(lang));
    this.root.appendChild(top);

    const mapWrap = document.createElement("div");
    mapWrap.className = "mb-4";
    mapWrap.appendChild(
      buildAreaCodeMapSlot(new Set(lesson.states), this.useGeoMap, {
        lang,
        dimNonLit: true,
      })
    );
    this.root.appendChild(mapWrap);

    for (const stId of lesson.states) {
      const st = AC_STATE_BY_ID[stId];
      if (!st) continue;
      const card = document.createElement("div");
      card.className = "glass-panel mb-3";
      const hdr = document.createElement("div");
      hdr.className = "flex items-center justify-between mb-1";
      const strong = document.createElement("strong");
      strong.textContent = `${lang === "ja" ? st.ja : st.name} (${st.id})`;
      hdr.appendChild(strong);
      const tipP = document.createElement("p");
      tipP.className = "text-sm text-[var(--muted)] mt-0 mb-2";
      tipP.textContent = lang === "ja" ? st.tipJa : st.tipEn;
      card.append(hdr, tipP);

      const chipsWrap = document.createElement("div");
      chipsWrap.className = "space-y-1.5";
      for (const code of lesson.codes.filter((c) => st.codes.includes(c))) {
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
      card.appendChild(chipsWrap);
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

      const mini = buildAreaCodeMapSlot(new Set([curState.id]), this.useGeoMap, {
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
      const qs: AcQuestion[] = [...lesson.codes]
        .sort(() => Math.random() - 0.5)
        .map((code) => ({
          code,
          state: AC_CODE_TO_STATE[code],
          dir: "code2state" as const,
          fmt: "type" as const,
        }))
        .filter((q) => Boolean(q.state));
      this.activeLesson = null;
      this.startRun(qs, { kind: "lesson", id: lesson.id, region: lesson.region });
    });
    this.root.appendChild(testBtn);
  }

  private renderQuickForm(lang: Lang): void {
    const stats = getAreaCodeStats();
    const answeredCodesCount = Object.keys(stats).length;
    const box = document.createElement("div");
    box.className = "glass-panel space-y-4";

    const scDiv = document.createElement("div");
    const scHead = document.createElement("div");
    scHead.className = "flex flex-wrap items-center justify-between gap-2 mb-2";
    const scH = document.createElement("h2");
    scH.className = "m-0";
    scH.textContent = t("capScope", lang);
    const scQuick = document.createElement("div");
    scQuick.className = "flex flex-wrap gap-1.5";
    const b50 = document.createElement("button");
    b50.type = "button";
    b50.className = "btn-utility";
    b50.textContent = t("acScope50dc", lang);
    const bAll = document.createElement("button");
    bAll.type = "button";
    bAll.className = "btn-utility";
    bAll.textContent = t("optSelectAll", lang);
    const bNone = document.createElement("button");
    bNone.type = "button";
    bNone.className = "btn-utility";
    bNone.textContent = t("optSelectNone", lang);
    scQuick.append(b50, bAll, bNone);
    scHead.append(scH, scQuick);
    scDiv.appendChild(scHead);

    const getFilteredCodes = () =>
      AC_STATES.filter((s) => this.quickRegions.includes(s.region)).flatMap((s) => s.codes);

    let countSummaryEl!: HTMLSpanElement;
    let startBtn!: HTMLButtonElement;
    const syncPoolState = () => {
      const n = getFilteredCodes().length;
      if (countSummaryEl) countSummaryEl.textContent = t("areaCodesSelected", lang, { n });
      if (startBtn) startBtn.disabled = n === 0;
    };

    const regRow = document.createElement("div");
    regRow.className = "chip-row";
    const regCheckboxes: { id: string; cb: HTMLInputElement }[] = [];
    for (const r of AC_REGIONS) {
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
      regCheckboxes.push({ id: r.id, cb: inp });
      const sp = document.createElement("span");
      sp.textContent = lang === "ja" ? r.ja : r.en;
      lbl.append(inp, sp);
      regRow.appendChild(lbl);
    }
    b50.addEventListener("click", () => {
      this.quickRegions = AC_REGIONS.filter((r) => r.id !== "tr").map((r) => r.id);
      regCheckboxes.forEach(({ id, cb }) => {
        cb.checked = id !== "tr";
      });
      syncPoolState();
    });
    bAll.addEventListener("click", () => {
      this.quickRegions = AC_REGIONS.map((r) => r.id);
      regCheckboxes.forEach(({ cb }) => {
        cb.checked = true;
      });
      syncPoolState();
    });
    bNone.addEventListener("click", () => {
      this.quickRegions = [];
      regCheckboxes.forEach(({ cb }) => {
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
        ["code2state", t("acDirCode2State", lang)],
        ["state2code", t("acDirState2Code", lang)],
        ["mixed", t("capDirMixed", lang)],
      ] as [AcQuickDir, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "acDir";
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
        ["type", t("acFmtType", lang)],
        ["mc", t("acFmtMc", lang)],
        ["click", t("acFmtClick", lang)],
        ["mixed", t("acFmtMixed", lang)],
      ] as [AcQuickFmt, string][]
    ).forEach(([val, lbl]) => {
      const l = document.createElement("label");
      l.className = "choice-chip";
      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = "acFmt";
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
      inp.name = "acCnt";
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

    const weakDiv = document.createElement("div");
    const weakLbl = document.createElement("label");
    weakLbl.className = "choice-chip";
    const weakCb = document.createElement("input");
    weakCb.type = "checkbox";
    weakCb.disabled = answeredCodesCount < 5;
    weakCb.checked = this.focusWeak && answeredCodesCount >= 5;
    weakCb.addEventListener("change", () => {
      this.focusWeak = weakCb.checked;
    });
    const weakSp = document.createElement("span");
    weakSp.textContent = t("acWeakSpots", lang);
    weakLbl.append(weakCb, weakSp);
    weakDiv.appendChild(weakLbl);
    if (answeredCodesCount < 5) {
      const wh = document.createElement("div");
      wh.className = "text-xs text-[var(--muted)] mt-1";
      wh.textContent = t("acWeakHint", lang);
      weakDiv.appendChild(wh);
    }
    box.appendChild(weakDiv);

    const footRow = document.createElement("div");
    footRow.className = "flex flex-wrap items-center justify-between gap-3";
    countSummaryEl = document.createElement("span");
    countSummaryEl.className = "text-xs font-semibold text-[var(--muted)] tabular-nums";
    startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "btn-primary";
    startBtn.textContent = t("btnStartQuiz", lang);
    startBtn.addEventListener("click", () => {
      const qs = this.buildQuickQuestions();
      if (qs.length === 0) return;
      this.startRun(qs, { kind: "quick" });
    });
    footRow.append(startBtn, countSummaryEl);
    box.appendChild(footRow);
    this.root.appendChild(box);
    syncPoolState();
  }

  private buildQuickQuestions(): AcQuestion[] {
    const poolCodes = AC_STATES.filter((s) =>
      this.quickRegions.includes(s.region)
    ).flatMap((s) => s.codes);

    const stats = getAreaCodeStats();
    const orderedCodes =
      this.focusWeak && Object.keys(stats).length >= 5
        ? weightedSample(poolCodes, (code) => {
            const st = stats[code];
            if (!st) return 1.6;
            const total = st[0] + st[1];
            return total > 0 ? 1 + 4 * (st[1] / total) : 1.6;
          })
        : [...poolCodes].sort(() => Math.random() - 0.5);

    const limit =
      this.quickCount === 0 ? orderedCodes.length : Math.min(this.quickCount, orderedCodes.length);
    const usedReverseStates = new Set<string>();
    const out: AcQuestion[] = [];

    for (let i = 0; i < limit; i++) {
      const code = orderedCodes[i];
      const state = AC_CODE_TO_STATE[code];
      if (!state) continue;
      let dir: AcDirection =
        this.quickDir === "mixed"
          ? Math.random() < 0.5
            ? "code2state"
            : "state2code"
          : this.quickDir;
      if (dir === "state2code") {
        if (usedReverseStates.has(state.id)) dir = "code2state";
        else usedReverseStates.add(state.id);
      }

      let fmt: AcFormat;
      if (this.quickFmt === "mixed") {
        const opts: AcFormat[] = dir === "state2code" ? ["type", "mc"] : ["type", "mc", "click"];
        fmt = opts[Math.floor(Math.random() * opts.length)];
      } else {
        fmt = this.quickFmt;
      }
      if (dir === "state2code" && fmt === "click") fmt = "type";

      let choices: string[] | undefined;
      if (fmt === "mc") {
        if (dir === "code2state") {
          const sameReg = AC_STATES.filter((s) => s.id !== state.id && s.region === state.region).sort(
            () => Math.random() - 0.5
          );
          const otherReg = AC_STATES.filter((s) => s.id !== state.id && s.region !== state.region).sort(
            () => Math.random() - 0.5
          );
          const distractors = [...sameReg, ...otherReg].slice(0, 3).map((s) => s.id);
          choices = [state.id, ...distractors].sort(() => Math.random() - 0.5);
        } else {
          choices = [
            state.codes[Math.floor(Math.random() * state.codes.length)],
            ...AC_STATES.filter((s) => s.id !== state.id)
              .flatMap((s) => s.codes)
              .sort(() => Math.random() - 0.5)
              .slice(0, 3),
          ].sort(() => Math.random() - 0.5);
        }
      }
      out.push({ code, state, dir, fmt, choices });
    }
    return out;
  }

  private startRun(questions: AcQuestion[], ctx: AcRunCtx): void {
    this.questions = questions;
    this.idx = 0;
    this.answers = [];
    this.finished = false;
    this.newlyUnlockedCosmetic = null;
    this.draftAnswer = "";
    this.runCtx = ctx;
    this.qStartMs = performance.now();
    this.mascot.say("quizStart");
    this.render();
  }

  private pushAnswer(ans: AcAnswer): void {
    this.answers.push(ans);
    this.draftAnswer = "";
    this.idx++;
    const total = this.questions.length;
    if (total >= 8 && this.idx < total) {
      if (this.idx === total - 1) this.mascot.say("last");
      else if (this.idx === Math.floor(total * 0.75)) this.mascot.say("q75");
      else if (this.idx === Math.floor(total * 0.5)) this.mascot.say("q50");
      else if (this.idx === Math.floor(total * 0.25)) this.mascot.say("q25");
    }
    if (this.idx >= total) {
      this.finishRun();
    } else {
      this.qStartMs = performance.now();
      this.render();
    }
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
    if (q.dir === "code2state") {
      const codeEl = document.createElement("div");
      codeEl.className = "score-hero my-1";
      codeEl.textContent = q.code;
      const pEl = document.createElement("div");
      pEl.className = "text-lg font-semibold";
      pEl.textContent =
        q.fmt === "click"
          ? t("acClickPrompt", lang, { code: q.code })
          : t("acPromptCode", lang, { code: q.code });
      promptCard.append(codeEl, pEl);
    } else {
      const stEl = document.createElement("div");
      stEl.className = "text-2xl font-bold my-2";
      stEl.style.fontFamily = "var(--font-disp)";
      stEl.textContent = t("acPromptState", lang, {
        state: `${lang === "ja" ? q.state.ja : q.state.name} (${q.state.id})`,
      });
      promptCard.appendChild(stEl);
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
        onClick: (stId) => {
          const st = AC_STATE_BY_ID[stId];
          this.pushAnswer({
            q,
            given: st ? `${st.name} (${st.id})` : stId,
            guessedStateId: stId,
            ok: stId === q.state.id,
            attempted: true,
            ms: performance.now() - this.qStartMs,
          });
        },
      });
      mapEl.classList.add("mb-4");
      this.root.appendChild(mapEl);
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
        if (q.dir === "code2state") {
          const st = AC_STATE_BY_ID[ch];
          const label = st ? `${lang === "ja" ? st.ja : st.name} (${st.id})` : ch;
          body.textContent = label;
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.pushAnswer({
              q,
              given: label,
              guessedStateId: ch,
              ok: ch === q.state.id,
              attempted: true,
              ms: performance.now() - this.qStartMs,
            });
          });
        } else {
          body.textContent = ch;
          b.append(keyBadge, body);
          b.addEventListener("click", () => {
            this.pushAnswer({
              q,
              given: ch,
              guessedStateId: AC_CODE_TO_STATE[ch]?.id ?? null,
              ok: q.state.codes.includes(ch),
              attempted: true,
              ms: performance.now() - this.qStartMs,
            });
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
        q.dir === "code2state" ? t("acInputPhState", lang) : t("acInputPhCode", lang);
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        this.draftAnswer = input.value;
      });
      const submitTyped = () => {
        const val = input.value.trim();
        let ok = false;
        let guessedStateId: string | null = null;
        if (val) {
          if (q.dir === "code2state") {
            ok = isAreaCodeStateCorrect(val, q.state);
            guessedStateId =
              AC_STATES.find((s) => isAreaCodeStateCorrect(val, s))?.id ??
              (norm(val).toUpperCase() in AC_STATE_BY_ID ? norm(val).toUpperCase() : null);
          } else {
            const digits = parseAreaCodeInput(val);
            ok = digits.length === 3 && q.state.codes.includes(digits);
            guessedStateId = AC_CODE_TO_STATE[digits]?.id ?? null;
          }
        }
        this.pushAnswer({
          q,
          given: val,
          guessedStateId,
          ok,
          attempted: true,
          ms: performance.now() - this.qStartMs,
        });
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          submitTyped();
        }
      });
      this.root.appendChild(input);
      requestAnimationFrame(() => input.focus());

      const subBtn = document.createElement("button");
      subBtn.type = "button";
      subBtn.className = "btn-primary";
      subBtn.textContent = t("btnSubmitNext", lang);
      subBtn.addEventListener("click", submitTyped);
      mainBtns.appendChild(subBtn);
    }

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "btn-secondary";
    skipBtn.textContent = t("btnSkip", lang);
    skipBtn.addEventListener("click", () => {
      this.pushAnswer({
        q,
        given: "",
        guessedStateId: null,
        ok: false,
        attempted: true,
        ms: performance.now() - this.qStartMs,
      });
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
        let ok = false;
        let guessedStateId: string | null = null;
        if (curQ.dir === "code2state") {
          ok = isAreaCodeStateCorrect(draft, curQ.state);
          guessedStateId =
            AC_STATES.find((s) => isAreaCodeStateCorrect(draft, s))?.id ??
            (norm(draft).toUpperCase() in AC_STATE_BY_ID ? norm(draft).toUpperCase() : null);
        } else {
          const digits = parseAreaCodeInput(draft);
          ok = digits.length === 3 && curQ.state.codes.includes(digits);
          guessedStateId = AC_CODE_TO_STATE[digits]?.id ?? null;
        }
        this.answers.push({
          q: curQ,
          given: draft,
          guessedStateId,
          ok,
          attempted: true,
          ms: performance.now() - this.qStartMs,
        });
        this.idx++;
      }
      while (this.idx < this.questions.length) {
        this.answers.push({
          q: this.questions[this.idx],
          given: "",
          guessedStateId: null,
          ok: false,
          attempted: false,
          ms: 0,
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

  private finishRun(): void {
    this.finished = true;
    const total = this.answers.length;
    const score = this.answers.filter((a) => a.ok).length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const allAnswered = this.answers.every((a) => a.attempted);

    const stats = getAreaCodeStats();
    for (const a of this.answers) {
      if (!a.attempted) continue;
      const cur = stats[a.q.code] || [0, 0];
      if (a.ok) cur[0]++;
      else cur[1]++;
      stats[a.q.code] = cur;
    }
    saveAreaCodeStats(stats);

    if (this.runCtx && (this.runCtx.kind === "lesson" || this.runCtx.kind === "region")) {
      const beforeCosmetics = getUnlockedCosmeticsSet();
      const learn = getAreaCodeLearn();
      const passed = pct >= (this.runCtx.kind === "lesson" ? 80 : 85) && allAnswered;
      const bucket = this.runCtx.kind === "lesson" ? learn.lessons : learn.regions;
      const id = this.runCtx.id || "";
      const prev = bucket[id] || { best: 0, passed: false, tries: 0 };
      bucket[id] = {
        best: Math.max(prev.best, pct),
        passed: prev.passed || passed,
        tries: prev.tries + 1,
      };
      saveAreaCodeLearn(learn);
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
      AC_REGIONS.every((r) => getAreaCodeLearn().regions[r.id]?.passed)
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
      const regLessons = getAcLessonsForRegion(this.runCtx.region);
      const curIdx = regLessons.findIndex((l) => l.id === this.runCtx?.id);
      if (curIdx !== -1 && curIdx + 1 < regLessons.length) {
        const nextL = regLessons[curIdx + 1];
        const bNext = document.createElement("button");
        bNext.type = "button";
        bNext.className = "btn-primary";
        bNext.textContent = t("btnNextLesson", lang);
        bNext.addEventListener("click", () => {
          const qs: AcQuestion[] = [...nextL.codes]
            .sort(() => Math.random() - 0.5)
            .map((code) => ({
              code,
              state: AC_CODE_TO_STATE[code],
              dir: "code2state" as const,
              fmt: "type" as const,
            }))
            .filter((q) => Boolean(q.state));
          this.startRun(qs, { kind: "lesson", id: nextL.id, region: nextL.region });
        });
        actions.appendChild(bNext);
      }
    }

    const bRetry = document.createElement("button");
    bRetry.type = "button";
    bRetry.className = "btn-secondary";
    bRetry.textContent = t("btnRetry", lang);
    bRetry.addEventListener("click", () => {
      const ctx = this.runCtx!;
      const qs = [...this.questions].sort(() => Math.random() - 0.5);
      this.startRun(qs, ctx);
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

    const regMap = new Map<string, { ok: number; total: number }>();
    const stMap = new Map<string, { ok: number; total: number }>();
    const mixUps = new Map<string, number>();

    for (const a of this.answers) {
      const r = a.q.state.region;
      const rc = regMap.get(r) || { ok: 0, total: 0 };
      rc.total++;
      if (a.ok) rc.ok++;
      regMap.set(r, rc);

      const sc = stMap.get(a.q.state.id) || { ok: 0, total: 0 };
      sc.total++;
      if (a.ok) sc.ok++;
      stMap.set(a.q.state.id, sc);

      if (!a.ok && a.guessedStateId && a.guessedStateId !== a.q.state.id) {
        const key = `${a.q.state.id}→${a.guessedStateId}`;
        mixUps.set(key, (mixUps.get(key) || 0) + 1);
      }
    }

    const regBars = Array.from(regMap.entries())
      .map(([id, v]) => ({
        id,
        name:
          (lang === "ja"
            ? AC_REGIONS.find((r) => r.id === id)?.ja
            : AC_REGIONS.find((r) => r.id === id)?.en) || id,
        ok: v.ok,
        total: v.total,
        pct: Math.round((v.ok / v.total) * 100),
      }))
      .sort((a, b) => b.pct - a.pct);

    const weakStates = Array.from(stMap.entries())
      .map(([id, v]) => ({
        id,
        ok: v.ok,
        total: v.total,
        pct: Math.round((v.ok / v.total) * 100),
      }))
      .filter((s) => s.pct < 100)
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 3);

    const slowestCodes = [...this.answers]
      .filter((a) => a.attempted)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 3);

    const topMixups = Array.from(mixUps.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const anaBox = document.createElement("div");
    anaBox.className = "glass-panel mb-4";
    const ah = document.createElement("h2");
    ah.textContent = t("acAnalysisTitle", lang);
    anaBox.appendChild(ah);

    const bullets = document.createElement("ul");
    bullets.className = "m-0 pl-0 list-none space-y-1.5 text-sm mb-3";
    if (regBars[0]) {
      const li = document.createElement("li");
      li.textContent = `${lang === "ja" ? "得意な地域" : "Strongest region"}: ${regBars[0].name} (${regBars[0].ok}/${regBars[0].total}, ${regBars[0].pct}%)`;
      bullets.appendChild(li);
    }
    if (weakStates.length > 0) {
      const li = document.createElement("li");
      li.textContent = `${lang === "ja" ? "要復習の州" : "Weakest states"}: ${weakStates.map((s) => `${s.id} (${s.ok}/${s.total})`).join(", ")}`;
      bullets.appendChild(li);
    }
    if (slowestCodes.length > 0) {
      const li = document.createElement("li");
      li.textContent = `${lang === "ja" ? "時間がかかった局番" : "Slowest codes"}: ${slowestCodes.map((a) => `${a.q.code} (${(a.ms / 1000).toFixed(1)}s)`).join(", ")}`;
      bullets.appendChild(li);
    }
    if (topMixups.length > 0) {
      const li = document.createElement("li");
      li.textContent = `${lang === "ja" ? "よくある混同" : "Common mix-ups"}: ${topMixups
        .map(([k, n]) => {
          const [a, b] = k.split("→");
          return `${a} → ${b} ×${n}`;
        })
        .join(", ")}`;
      bullets.appendChild(li);
    }
    anaBox.appendChild(bullets);

    for (const rb of regBars) {
      const row = document.createElement("div");
      row.className = "bar-row";
      const dName = document.createElement("div");
      dName.className = "truncate";
      dName.textContent = rb.name;
      const dTrack = document.createElement("div");
      dTrack.className = "bar-track";
      const dFill = document.createElement("div");
      dFill.className = "bar-fill";
      dFill.style.width = `${rb.pct}%`;
      dTrack.appendChild(dFill);
      const dStat = document.createElement("div");
      dStat.className = "text-right tabular-nums";
      dStat.textContent = `${rb.ok}/${rb.total} (${rb.pct}%)`;
      row.append(dName, dTrack, dStat);
      anaBox.appendChild(row);
    }
    this.root.appendChild(anaBox);

    const missed = this.answers.filter((a) => !a.ok);
    if (missed.length > 0) {
      const chipBox = document.createElement("div");
      chipBox.className = "glass-panel mb-4";
      const ch = document.createElement("h2");
      ch.textContent = t("acReviewChips", lang);
      chipBox.appendChild(ch);
      const cw = document.createElement("div");
      cw.className = "flex flex-wrap gap-2";
      for (const m of missed) {
        const chip = document.createElement("span");
        chip.className = "code-chip bad";
        chip.textContent = `${m.q.code} (${m.q.state.id})`;
        chip.title = AC_NOTES[m.q.code] || m.q.state.name;
        cw.appendChild(chip);
      }
      chipBox.appendChild(cw);
      this.root.appendChild(chipBox);
    }

    const tblBox = document.createElement("div");
    tblBox.className = "glass-panel overflow-x-auto";
    const tbl = document.createElement("table");
    tbl.className = "data-table";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const label of [
      "Code",
      t("colYourAnswer", lang),
      t("colCorrectAnswer", lang),
      t("colResult", lang),
    ]) {
      const th = document.createElement("th");
      th.textContent = label;
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    tbl.appendChild(thead);

    const tb = document.createElement("tbody");
    for (const a of this.answers) {
      const tr = document.createElement("tr");
      const correctTxt =
        a.q.dir === "code2state"
          ? `${lang === "ja" ? a.q.state.ja : a.q.state.name} (${a.q.state.id})`
          : a.q.state.codes.join(", ");

      const tdCode = document.createElement("td");
      tdCode.className = "font-bold tabular-nums";
      tdCode.textContent = a.q.code;

      const tdGiven = document.createElement("td");
      tdGiven.textContent = a.attempted
        ? a.given || t("skippedLabel", lang)
        : t("unansweredLabel", lang);

      const tdCorrect = document.createElement("td");
      tdCorrect.textContent = correctTxt;

      const tdRes = document.createElement("td");
      tdRes.className = `${a.ok ? "text-[var(--good)]" : "text-[var(--bad)]"} font-bold`;
      tdRes.textContent = a.ok ? "✓" : "✗";

      tr.append(tdCode, tdGiven, tdCorrect, tdRes);
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    tblBox.appendChild(tbl);
    this.root.appendChild(tblBox);
  }
}
