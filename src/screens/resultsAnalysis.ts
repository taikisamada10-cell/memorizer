import {
  COUNTRY_BY_CODE,
  REGION_BOXES,
  REGION_LABELS,
  flagUrl,
} from "../data/countries";
import {
  capitalDisplayName,
  countryDisplayName,
  countryTip,
  flagAnswerDisplayName,
  levenshtein,
  norm,
  regionDisplayName,
  subRegionDisplayName,
  t,
} from "../i18n";
import { type CourseCosmeticId, renderCourseUnlockBanner } from "../cosmetics";
import { MapView, WORLD } from "../mapEngine";
import { clearHistoryStorage, getHistory } from "../storage";
import type { Country, Lang, MapStyle, QuizContext, QuizRow, RegionId } from "../types";

export interface ResultsPayload {
  rows: QuizRow[];
  totalMs: number;
  ctx: QuizContext;
  lang: Lang;
  mapStyle: MapStyle;
  prevAvgPct: number | null;
  prevGamesCount: number;
  hasNextLesson?: boolean;
  regionQuizUnlocked?: boolean;
  courseMastered?: boolean;
  unlockedCosmetic?: CourseCosmeticId | null;
  onCosmeticEquipped?: () => void;
  onOpenProfile?: () => void;
  onPracticeMissed: (codes: string[]) => void;
  onStudyRegion: (region: RegionId) => void;
  onPlayAgain: () => void;
  onNextLesson?: () => void;
  onStartRegionQuiz?: () => void;
  onStartFinalQuiz?: () => void;
  onBackToLearn?: (stayOnRegion?: boolean) => void;
}

export function fmtTime(ms: number): string {
  const sec = Math.round(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function renderFlagImgOrEmoji(code: string, name: string, cls: string): HTMLSpanElement {
  const wrap = document.createElement("span");
  wrap.className = "inline-flex items-center justify-center";
  const img = document.createElement("img");
  img.src = flagUrl(code);
  img.alt = name;
  img.className = cls;
  img.decoding = "async";
  if (!cls.includes("lg") && !cls.includes("miss-flag") && !cls.includes("modal-flag")) {
    img.loading = "lazy";
  }
  img.referrerPolicy = "no-referrer";
  img.onerror = () => {
    const c = COUNTRY_BY_CODE[code];
    const span = document.createElement("span");
    span.textContent = c?.emoji || "🏳️";
    span.style.fontSize = cls.includes("lg")
      ? "5.2rem"
      : cls.includes("flag-thumb") || cls.includes("ans-flag")
        ? "1.5rem"
        : "3.8rem";
    wrap.replaceChildren(span);
  };
  wrap.appendChild(img);
  return wrap;
}

export interface CountryModalReviewOpts {
  given?: string;
  attempted?: boolean;
  ok?: boolean;
  startExpanded?: boolean;
  startFlagExpanded?: boolean;
}

export function openCountryModal(
  country: Country,
  lang: Lang,
  mapStyle: MapStyle,
  reviewOpts?: CountryModalReviewOpts
): void {
  document.getElementById("country-detail-dialog")?.remove();
  const dlg = document.createElement("dialog");
  dlg.id = "country-detail-dialog";
  dlg.className = `glass-dialog${reviewOpts?.startExpanded ? " is-map-expanded" : ""}`;

  let flagExpanded = Boolean(reviewOpts?.startFlagExpanded);
  let expanded = Boolean(reviewOpts?.startExpanded);

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-start justify-between gap-3 mb-3";

  const titleWrap = document.createElement("div");
  titleWrap.className = "flex flex-wrap sm:flex-nowrap items-center gap-4";
  const flagBtn = document.createElement("button");
  flagBtn.type = "button";
  flagBtn.className = "modal-flag-btn";
  flagBtn.title = t("reviewExpandFlag", lang);
  flagBtn.appendChild(renderFlagImgOrEmoji(country.code, country.name, "modal-flag-img"));
  titleWrap.appendChild(flagBtn);

  const h = document.createElement("h3");
  h.className = "m-0 text-xl font-bold";
  h.textContent = countryDisplayName(country, lang);

  const sub = document.createElement("span");
  sub.className = "text-sm text-[var(--muted)] block";
  sub.textContent =
    lang === "ja"
      ? `${country.name} · ${regionDisplayName(country.region, lang)}`
      : `${country.ja} · ${regionDisplayName(country.region, lang)}`;

  const txtCol = document.createElement("div");
  txtCol.appendChild(h);
  txtCol.appendChild(sub);
  if (reviewOpts && reviewOpts.ok === false) {
    const missNote = document.createElement("div");
    missNote.className = "text-xs font-semibold text-[var(--bad)] mt-0.5";
    const saidTxt = reviewOpts.attempted
      ? reviewOpts.given
        ? lang === "ja"
          ? `あなたの回答: ${reviewOpts.given}`
          : `You said: ${reviewOpts.given}`
        : t("skippedLabel", lang)
      : t("unansweredLabel", lang);
    missNote.textContent = `✗ ${saidTxt}`;
    txtCol.appendChild(missNote);
  }
  titleWrap.appendChild(txtCol);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
  closeBtn.textContent = t("close", lang);

  header.appendChild(titleWrap);
  header.appendChild(closeBtn);
  dlg.appendChild(header);

  const flagStage = document.createElement("div");
  flagStage.className = "flag-stage mb-3 cursor-zoom-out";
  flagStage.style.display = flagExpanded ? "flex" : "none";
  flagStage.appendChild(renderFlagImgOrEmoji(country.code, country.name, "modal-flag-lg"));
  dlg.appendChild(flagStage);

  let mv: MapView | null = null;
  const hasShape = Boolean(WORLD.shapes[country.code]);
  const expandFlagBtn = document.createElement("button");
  expandFlagBtn.type = "button";
  expandFlagBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";

  const syncFlagUi = () => {
    flagStage.style.display = flagExpanded ? "flex" : "none";
    flagBtn.style.display = flagExpanded ? "none" : "inline-flex";
    expandFlagBtn.className = flagExpanded
      ? "btn-secondary btn-sm !border-[rgba(115,32,12,0.45)] !text-[var(--accent)] whitespace-nowrap shrink-0"
      : "btn-secondary btn-sm whitespace-nowrap shrink-0";
    expandFlagBtn.setAttribute("aria-pressed", String(flagExpanded));
    expandFlagBtn.textContent = flagExpanded
      ? `⤡ ${t("reviewShrinkFlag", lang)}`
      : `⤢ ${t("reviewExpandFlag", lang)}`;
  };
  syncFlagUi();

  const toggleFlag = () => {
    flagExpanded = !flagExpanded;
    if (flagExpanded && expanded) {
      expanded = false;
      dlg.classList.remove("is-map-expanded");
      mv?.setExpanded(false);
    }
    syncFlagUi();
  };
  flagBtn.addEventListener("click", toggleFlag);
  flagStage.addEventListener("click", toggleFlag);
  expandFlagBtn.addEventListener("click", toggleFlag);

  if (WORLD.loaded) {
    let scope: "country" | "region" | "world" = hasShape ? "country" : "region";

    const mapBar = document.createElement("div");
    mapBar.className = "flex flex-wrap items-center justify-between gap-2 mb-2";

    const scopeRow = document.createElement("div");
    scopeRow.className = "seg-bar seg-pill";
    const scopeButtons = new Map<"country" | "region" | "world", HTMLButtonElement>();
    const scopes: ("country" | "region" | "world")[] = hasShape
      ? ["country", "region", "world"]
      : ["region", "world"];

    const syncScopeBtns = () => {
      for (const [k, btn] of scopeButtons.entries()) {
        const isAct = scope === k;
        btn.className = `seg-btn is-sm${isAct ? " is-active" : ""} whitespace-nowrap shrink-0`;
        btn.setAttribute("aria-pressed", String(isAct));
      }
    };

    for (const s of scopes) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent =
        s === "country"
          ? t("mapScopeCountry", lang)
          : s === "region"
            ? t("mapScopeRegion", lang)
            : t("mapScopeWorld", lang);
      b.addEventListener("click", () => {
        scope = s;
        syncScopeBtns();
        if (!mv) return;
        if (s === "country") mv.show(country.code, "direct");
        else if (s === "region") mv.animateRegion(REGION_BOXES[country.region]);
        else mv.frameWorld(true);
      });
      scopeButtons.set(s, b);
      scopeRow.appendChild(b);
    }
    syncScopeBtns();

    const expandMapBtn = document.createElement("button");
    expandMapBtn.type = "button";
    expandMapBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
    const syncExpandUi = () => {
      dlg.classList.toggle("is-map-expanded", expanded);
      expandMapBtn.className = expanded
        ? "btn-secondary btn-sm !border-[rgba(115,32,12,0.45)] !text-[var(--accent)] whitespace-nowrap shrink-0"
        : "btn-secondary btn-sm whitespace-nowrap shrink-0";
      expandMapBtn.setAttribute("aria-pressed", String(expanded));
      expandMapBtn.textContent = expanded
        ? `⤡ ${t("reviewShrinkMap", lang)}`
        : `⤢ ${t("reviewExpandMap", lang)}`;
      mv?.setExpanded(expanded);
    };
    expandMapBtn.addEventListener("click", () => {
      expanded = !expanded;
      if (expanded && flagExpanded) {
        flagExpanded = false;
        syncFlagUi();
      }
      syncExpandUi();
    });

    const rightBar = document.createElement("div");
    rightBar.className = "flex flex-wrap gap-1.5";
    rightBar.append(expandFlagBtn, expandMapBtn);

    mapBar.append(scopeRow, rightBar);
    dlg.appendChild(mapBar);

    const mapBox = document.createElement("div");
    mapBox.className = "mb-3";
    dlg.appendChild(mapBox);
    mv = new MapView({
      container: mapBox,
      style: mapStyle,
      expanded,
      onToggleExpand: (next) => {
        expanded = next;
        if (expanded && flagExpanded) {
          flagExpanded = false;
          syncFlagUi();
        }
        syncExpandUi();
      },
    });
    syncExpandUi();
    requestAnimationFrame(() => {
      if (!mv) return;
      if (hasShape) {
        mv.show(country.code, false);
      } else {
        mv.animateRegion(REGION_BOXES[country.region]);
      }
    });
  } else {
    const flagActRow = document.createElement("div");
    flagActRow.className = "flex justify-end mb-2";
    flagActRow.appendChild(expandFlagBtn);
    dlg.appendChild(flagActRow);
  }

  const tipEl = document.createElement("p");
  tipEl.className = "text-sm mb-2";
  tipEl.textContent = countryTip(country, lang);
  dlg.appendChild(tipEl);

  const capEl = document.createElement("p");
  capEl.className = "text-xs text-[var(--muted)] m-0";
  capEl.textContent =
    lang === "ja"
      ? `首都: ${capitalDisplayName(country, "ja")} (${country.capEn})`
      : `Capital: ${capitalDisplayName(country, "en")} (${country.capJa})`;
  dlg.appendChild(capEl);

  const cleanup = () => {
    mv?.destroy();
    mv = null;
    if (dlg.open) dlg.close();
    dlg.remove();
  };
  closeBtn.addEventListener("click", cleanup);
  dlg.addEventListener("cancel", (e) => {
    e.preventDefault();
    cleanup();
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) cleanup();
  });

  document.body.appendChild(dlg);
  dlg.showModal();
}

interface RegEntry {
  reg: RegionId;
  ok: number;
  total: number;
  pct: number;
}

export function renderResultsScreen(container: HTMLElement, payload: ResultsPayload): void {
  const { rows, totalMs, ctx, lang, mapStyle } = payload;
  container.replaceChildren();

  const total = rows.length;
  const correct = rows.filter((r) => r.ok).length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  const notReached = rows.filter((r) => !r.attempted).length;

  const head = document.createElement("div");
  head.className = "flex flex-wrap items-center justify-between gap-3 mb-2";
  const title = document.createElement("h1");
  title.className = "m-0";
  title.textContent = t("resultsTitle", lang);
  head.appendChild(title);

  if (ctx.kind === "lesson" || ctx.kind === "region") {
    const passed = pct >= (ctx.kind === "lesson" ? 80 : 85) && notReached === 0;
    const stamp = document.createElement("span");
    stamp.className = `stamp ${passed ? "good" : "bad"}`;
    stamp.textContent = t(passed ? "stampPassed" : "stampFailed", lang);
    head.appendChild(stamp);
  }
  container.appendChild(head);

  const scoreEl = document.createElement("div");
  scoreEl.className = "score-hero";
  scoreEl.textContent = `${correct} / ${total}`;
  container.appendChild(scoreEl);

  const subLine = document.createElement("p");
  subLine.className = "text-base text-[var(--muted)] mt-0 mb-5";
  subLine.textContent =
    t("scoreCorrectPct", lang, { pct }) +
    (notReached > 0 ? " " + t("scoreNotReached", lang, { n: notReached }) : "");
  container.appendChild(subLine);

  if (payload.courseMastered && payload.onStartFinalQuiz) {
    const banner = document.createElement("div");
    banner.className =
      "glass-panel mb-5 border-[rgba(22,82,27,0.45)] flex flex-wrap items-center justify-between gap-3";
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
    btnFinal.addEventListener("click", payload.onStartFinalQuiz);
    banner.append(info, btnFinal);
    container.appendChild(banner);
  }

  if (payload.unlockedCosmetic) {
    container.appendChild(
      renderCourseUnlockBanner(
        payload.unlockedCosmetic,
        lang,
        payload.onCosmeticEquipped,
        payload.onOpenProfile
      )
    );
  }

  const regMap = new Map<RegionId, { ok: number; total: number }>();
  for (const r of rows) {
    const reg = r.country.region;
    const cur = regMap.get(reg) || { ok: 0, total: 0 };
    cur.total++;
    if (r.ok) cur.ok++;
    regMap.set(reg, cur);
  }
  const regList: RegEntry[] = Array.from(regMap.entries()).map(([reg, v]) => ({
    reg,
    ok: v.ok,
    total: v.total,
    pct: Math.round((v.ok / v.total) * 100),
  }));
  regList.sort((a, b) => a.pct - b.pct);
  const weakestReg = regList.find((r) => r.pct < 100)?.reg ?? regList[0]?.reg;
  const strongestReg = [...regList].sort((a, b) => b.pct - a.pct)[0];

  const actions = document.createElement("div");
  actions.className = "flex flex-wrap gap-2 mb-6";
  const missedCodes = rows.filter((r) => !r.ok).map((r) => r.country.code);

  if (missedCodes.length > 0 && ctx.kind === "free") {
    const btnMiss = document.createElement("button");
    btnMiss.type = "button";
    btnMiss.className = "btn-primary";
    btnMiss.textContent = t("btnPractiseMissed", lang, { n: missedCodes.length });
    btnMiss.addEventListener("click", () => payload.onPracticeMissed(missedCodes));
    actions.appendChild(btnMiss);
  }

  if (ctx.kind === "lesson" || ctx.kind === "region") {
    if (payload.hasNextLesson && payload.onNextLesson) {
      const btnNext = document.createElement("button");
      btnNext.type = "button";
      btnNext.className = "btn-primary";
      btnNext.textContent = t("btnNextLesson", lang);
      btnNext.addEventListener("click", payload.onNextLesson);
      actions.appendChild(btnNext);
    }
    if (payload.regionQuizUnlocked && payload.onStartRegionQuiz) {
      const btnRq = document.createElement("button");
      btnRq.type = "button";
      btnRq.className = "btn-primary";
      btnRq.textContent = t("learnStartRegionQuiz", lang);
      btnRq.addEventListener("click", payload.onStartRegionQuiz);
      actions.appendChild(btnRq);
    }
    if (payload.onBackToLearn) {
      const btnBack = document.createElement("button");
      btnBack.type = "button";
      btnBack.className = "btn-secondary";
      btnBack.textContent = t("btnBackToLessons", lang);
      btnBack.addEventListener("click", () => payload.onBackToLearn?.(true));
      actions.appendChild(btnBack);
    }
  }

  if (weakestReg && ctx.kind === "free") {
    const btnStudy = document.createElement("button");
    btnStudy.type = "button";
    btnStudy.className = "btn-secondary";
    btnStudy.textContent = t("btnStudyWeakest", lang, {
      region: regionDisplayName(weakestReg, lang),
    });
    btnStudy.addEventListener("click", () => payload.onStudyRegion(weakestReg));
    actions.appendChild(btnStudy);
  }

  const btnCopy = document.createElement("button");
  btnCopy.type = "button";
  btnCopy.className = "btn-secondary";
  btnCopy.textContent = t("btnCopySummary", lang);
  btnCopy.addEventListener("click", async () => {
    const strongTxt = strongestReg
      ? `${regionDisplayName(strongestReg.reg, lang)} (${strongestReg.pct}%)`
      : "-";
    const weakTxt = regList[0]
      ? `${regionDisplayName(regList[0].reg, lang)} (${regList[0].pct}%)`
      : "-";
    const summary = `Georize: ${correct}/${total} (${pct}%) in ${fmtTime(totalMs)}. Strongest: ${strongTxt} Needs work: ${weakTxt}`;
    try {
      await navigator.clipboard.writeText(summary);
      btnCopy.textContent = t("copiedSummary", lang);
      window.setTimeout(() => {
        if (btnCopy.isConnected) btnCopy.textContent = t("btnCopySummary", lang);
      }, 1800);
    } catch {
      // ignore clipboard restrictions
    }
  });
  actions.appendChild(btnCopy);

  const btnCsv = document.createElement("button");
  btnCsv.type = "button";
  btnCsv.className = "btn-secondary";
  btnCsv.textContent = t("btnDownloadCsv", lang);
  btnCsv.addEventListener("click", () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const header = [
      "Country",
      "Country (Japanese)",
      "Region",
      "Sub-region",
      "Your answer",
      "Result",
      "Seconds",
    ].join(",");
    const lines = rows.map((r) =>
      [
        esc(r.country.name),
        esc(r.country.ja),
        esc(REGION_LABELS[r.country.region].en),
        esc(subRegionDisplayName(r.country.subRegion, "en")),
        esc(r.attempted ? r.given || "skipped" : "not reached"),
        esc(r.ok ? "Correct" : "Missed"),
        (r.ms / 1000).toFixed(1),
      ].join(",")
    );
    const blob = new Blob(["\uFEFF" + header + "\n" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `georize-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  actions.appendChild(btnCsv);

  const btnAgain = document.createElement("button");
  btnAgain.type = "button";
  btnAgain.className =
    ctx.kind === "free" && missedCodes.length === 0 ? "btn-primary" : "btn-secondary";
  btnAgain.textContent = ctx.kind === "lesson" ? t("btnRetry", lang) : t("btnPlayAgain", lang);
  btnAgain.addEventListener("click", payload.onPlayAgain);
  actions.appendChild(btnAgain);

  container.appendChild(actions);

  const tabRow = document.createElement("div");
  tabRow.className = "seg-bar seg-pill mb-4";
  const btnStatsTab = document.createElement("button");
  btnStatsTab.type = "button";
  btnStatsTab.className = "seg-btn is-active";
  btnStatsTab.setAttribute("aria-pressed", "true");
  btnStatsTab.textContent = t("tabShowStats", lang);
  const btnAnsTab = document.createElement("button");
  btnAnsTab.type = "button";
  btnAnsTab.className = "seg-btn";
  btnAnsTab.setAttribute("aria-pressed", "false");
  btnAnsTab.textContent = t("tabShowAnswers", lang);
  tabRow.appendChild(btnStatsTab);
  tabRow.appendChild(btnAnsTab);
  container.appendChild(tabRow);

  const statsPanel = document.createElement("div");
  const ansPanel = document.createElement("div");
  ansPanel.style.display = "none";
  container.appendChild(statsPanel);
  container.appendChild(ansPanel);

  let statsBuilt = false;
  let ansBuilt = false;
  const showStats = () => {
    btnStatsTab.className = "seg-btn is-active";
    btnAnsTab.className = "seg-btn";
    btnStatsTab.setAttribute("aria-pressed", "true");
    btnAnsTab.setAttribute("aria-pressed", "false");
    statsPanel.style.display = "";
    ansPanel.style.display = "none";
    if (!statsBuilt) {
      statsBuilt = true;
      buildAnalysisPanel(statsPanel, payload, regList);
    }
  };
  const showAnswers = () => {
    btnStatsTab.className = "seg-btn";
    btnAnsTab.className = "seg-btn is-active";
    btnStatsTab.setAttribute("aria-pressed", "false");
    btnAnsTab.setAttribute("aria-pressed", "true");
    statsPanel.style.display = "none";
    ansPanel.style.display = "";
    if (!ansBuilt) {
      ansBuilt = true;
      buildAnswersPanel(ansPanel, rows, lang, mapStyle, ctx.mode);
    }
  };
  btnStatsTab.addEventListener("click", showStats);
  btnAnsTab.addEventListener("click", showAnswers);
  showStats();
}

function buildAnalysisPanel(panel: HTMLElement, payload: ResultsPayload, regList: RegEntry[]): void {
  const { rows, totalMs, ctx, lang, mapStyle, prevAvgPct, prevGamesCount } = payload;
  const total = rows.length;
  const correct = rows.filter((r) => r.ok).length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  const attempted = rows.filter((r) => r.attempted);
  const skipped = rows.filter((r) => r.attempted && !r.given.trim()).length;
  const notReached = rows.filter((r) => !r.attempted).length;
  const avgMs = attempted.length
    ? attempted.reduce((s, r) => s + r.ms, 0) / attempted.length
    : 0;

  const tiles = document.createElement("div");
  tiles.className = "stat-tiles mb-5";
  const tileData: [string, string][] = [
    [t("tileScore", lang), `${pct}%`],
    [t("tileAnswered", lang), `${attempted.length}/${total}`],
    [t("tileAvgTime", lang), `${(avgMs / 1000).toFixed(1)}s`],
    [t("tileTotalTime", lang), fmtTime(totalMs)],
    [t("tileSkipped", lang), String(skipped)],
  ];
  for (const [lbl, val] of tileData) {
    const tile = document.createElement("div");
    tile.className = "stat-tile";
    const valDiv = document.createElement("div");
    valDiv.className = "stat-tile-val";
    valDiv.textContent = val;
    const lblDiv = document.createElement("div");
    lblDiv.className = "stat-tile-lbl";
    lblDiv.textContent = lbl;
    tile.append(valDiv, lblDiv);
    tiles.appendChild(tile);
  }
  panel.appendChild(tiles);

  const bullets: { kind: "good" | "warn" | "note"; text: string }[] = [];
  if (correct === total && total > 0) {
    bullets.push({
      kind: "good",
      text: lang === "ja" ? `全 ${total} 問パーフェクト達成！` : `Perfect run — all ${total} correct!`,
    });
  }

  const regAttempts = new Map<RegionId, { ok: number; a: number }>();
  for (const r of attempted) {
    const cur = regAttempts.get(r.country.region) || { ok: 0, a: 0 };
    cur.a++;
    if (r.ok) cur.ok++;
    regAttempts.set(r.country.region, cur);
  }
  const eligRegs = Array.from(regAttempts.entries())
    .filter(([, v]) => v.a >= 3)
    .map(([reg, v]) => ({ reg, pct: Math.round((v.ok / v.a) * 100), a: v.a, ok: v.ok }))
    .sort((a, b) => b.pct - a.pct);
  if (eligRegs.length >= 2) {
    const best = eligRegs[0];
    const worst = eligRegs[eligRegs.length - 1];
    if (best.pct > worst.pct) {
      bullets.push({
        kind: "good",
        text:
          lang === "ja"
            ? `最も得意な地域: ${regionDisplayName(best.reg, lang)}（${best.ok}/${best.a}、${best.pct}%）`
            : `Strongest region: ${regionDisplayName(best.reg, lang)} (${best.ok}/${best.a}, ${best.pct}%)`,
      });
      bullets.push({
        kind: "warn",
        text:
          lang === "ja"
            ? `強化ポイント: ${regionDisplayName(worst.reg, lang)}（${worst.ok}/${worst.a}、${worst.pct}%）`
            : `Weakest region: ${regionDisplayName(worst.reg, lang)} (${worst.ok}/${worst.a}, ${worst.pct}%)`,
      });
    }
  }

  const subMap = new Map<string, { ok: number; total: number; a: number }>();
  for (const r of rows) {
    const cur = subMap.get(r.country.subRegion) || { ok: 0, total: 0, a: 0 };
    cur.total++;
    if (r.attempted) cur.a++;
    if (r.ok) cur.ok++;
    subMap.set(r.country.subRegion, cur);
  }
  const eligSubs = Array.from(subMap.entries())
    .filter(([, v]) => v.a >= 2)
    .map(([id, v]) => ({ id, pct: Math.round((v.ok / v.a) * 100), ok: v.ok, a: v.a }))
    .sort((a, b) => b.pct - a.pct);
  if (eligSubs.length >= 2 && eligSubs[0].pct > eligSubs[eligSubs.length - 1].pct) {
    const b = eligSubs[0];
    const w = eligSubs[eligSubs.length - 1];
    bullets.push({
      kind: "note",
      text:
        lang === "ja"
          ? `小地域別: ${subRegionDisplayName(b.id, lang)} (${b.pct}%) が最高、${subRegionDisplayName(w.id, lang)} (${w.pct}%) が最低`
          : `Sub-regions: ${subRegionDisplayName(b.id, lang)} led (${b.pct}%), while ${subRegionDisplayName(w.id, lang)} trailed (${w.pct}%).`,
    });
  }

  const okRows = attempted.filter((r) => r.ok);
  const badRows = attempted.filter((r) => !r.ok);
  if (okRows.length > 0 && badRows.length > 0) {
    const okAvg = okRows.reduce((s, r) => s + r.ms, 0) / okRows.length / 1000;
    const badAvg = badRows.reduce((s, r) => s + r.ms, 0) / badRows.length / 1000;
    bullets.push({
      kind: "note",
      text:
        lang === "ja"
          ? `平均解答時間: 正解 ${okAvg.toFixed(1)}秒 / 不正解 ${badAvg.toFixed(1)}秒`
          : `Average time: ${(avgMs / 1000).toFixed(1)}s overall (${okAvg.toFixed(1)}s on correct vs ${badAvg.toFixed(1)}s on misses).`,
    });
  }

  if (okRows.length > 0) {
    const slowestOk = [...okRows].sort((a, b) => b.ms - a.ms)[0];
    if (slowestOk.ms > avgMs * 1.5 && slowestOk.ms > 4000) {
      bullets.push({
        kind: "note",
        text:
          lang === "ja"
            ? `最も悩んだ正解: ${countryDisplayName(slowestOk.country, lang)}（${(slowestOk.ms / 1000).toFixed(1)}秒）`
            : `Slowest correct recall: ${countryDisplayName(slowestOk.country, lang)} (${(slowestOk.ms / 1000).toFixed(1)}s).`,
      });
    }
    const fastestOk = [...okRows].sort((a, b) => a.ms - b.ms)[0];
    bullets.push({
      kind: "good",
      text:
        lang === "ja"
          ? `最速の正解: ${countryDisplayName(fastestOk.country, lang)}（${(fastestOk.ms / 1000).toFixed(1)}秒）`
          : `Fastest correct: ${countryDisplayName(fastestOk.country, lang)} (${(fastestOk.ms / 1000).toFixed(1)}s).`,
    });
  }

  const wrongAnswerCounts = new Map<string, { display: string; count: number }>();
  for (const r of badRows) {
    if (!r.given.trim()) continue;
    const key = r.givenCode || norm(r.given);
    if (!key) continue;
    const cur = wrongAnswerCounts.get(key) || { display: r.given, count: 0 };
    cur.count++;
    wrongAnswerCounts.set(key, cur);
  }
  for (const [, info] of wrongAnswerCounts.entries()) {
    if (info.count >= 2) {
      bullets.push({
        kind: "warn",
        text:
          lang === "ja"
            ? `「${info.display}」を ${info.count} つの異なる国に解答しました。`
            : `You answered "${info.display}" for ${info.count} different countries.`,
      });
    }
  }

  if (lang === "en" && ctx.game === "type") {
    const nearMisses = badRows.filter((r) => {
      const q = norm(r.given);
      if (!q) return false;
      return levenshtein(q, norm(r.country.name)) <= 2;
    });
    if (nearMisses.length > 0) {
      bullets.push({
        kind: "note",
        text: `Near-miss spellings (${nearMisses.length}): ${nearMisses
          .slice(0, 3)
          .map((r) => `"${r.given}" → ${r.country.name}`)
          .join(", ")}.`,
      });
    }
  }

  if (skipped > 0 || notReached > 0) {
    bullets.push({
      kind: "note",
      text:
        lang === "ja"
          ? `スキップ ${skipped} 問、未回答 ${notReached} 問。`
          : `Skipped ${skipped}, not reached ${notReached}.`,
    });
  }

  if (prevAvgPct !== null && prevGamesCount > 0) {
    const diff = pct - prevAvgPct;
    const dir =
      diff >= 0
        ? lang === "ja"
          ? `${diff}ポイント上回りました`
          : `${diff} points above`
        : lang === "ja"
          ? `${Math.abs(diff)}ポイント下回りました`
          : `${Math.abs(diff)} points below`;
    bullets.push({
      kind: diff >= 0 ? "good" : "warn",
      text:
        lang === "ja"
          ? `過去 ${prevGamesCount} 回の平均（${prevAvgPct}%）を${dir}。`
          : `${dir} your average of ${prevAvgPct}% over ${prevGamesCount} earlier games.`,
    });
  } else {
    bullets.push({
      kind: "note",
      text: lang === "ja" ? "これが最初の記録です。" : "First game on record.",
    });
  }

  if (bullets.length > 0) {
    const box = document.createElement("div");
    box.className = "glass-panel mb-5";
    const h = document.createElement("h2");
    h.textContent = t("whatStandsOut", lang);
    box.appendChild(h);
    const ul = document.createElement("ul");
    ul.className = "m-0 pl-0 list-none space-y-1.5 text-sm";
    for (const b of bullets) {
      const li = document.createElement("li");
      const markSpan = document.createElement("span");
      markSpan.className =
        (b.kind === "good"
          ? "text-[var(--good)] font-bold"
          : b.kind === "warn"
            ? "text-[var(--bad)] font-bold"
            : "text-[var(--muted)] font-bold") + " mr-1.5";
      markSpan.textContent = b.kind === "good" ? "✓" : b.kind === "warn" ? "↓" : "·";
      const txtSpan = document.createElement("span");
      txtSpan.textContent = b.text;
      li.append(markSpan, txtSpan);
      ul.appendChild(li);
    }
    box.appendChild(ul);
    panel.appendChild(box);
  }

  const buildBarRow = (label: string, ok: number, totalCount: number, rowPct: number, tag: string) => {
    const row = document.createElement("div");
    row.className = "bar-row";
    const lblDiv = document.createElement("div");
    lblDiv.className = "truncate";
    lblDiv.title = label;
    lblDiv.textContent = label;
    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${rowPct}%`;
    track.appendChild(fill);
    const statDiv = document.createElement("div");
    statDiv.className = "text-right tabular-nums";
    statDiv.textContent = `${ok}/${totalCount} (${rowPct}%)`;
    if (tag) {
      const tagEl = document.createElement("span");
      tagEl.className = "block text-[0.7rem] text-[var(--accent)]";
      tagEl.textContent = tag;
      statDiv.appendChild(tagEl);
    }
    row.append(lblDiv, track, statDiv);
    return row;
  };

  if (regList.length > 0) {
    const box = document.createElement("div");
    box.className = "glass-panel mb-5";
    const h = document.createElement("h2");
    h.textContent = t("byRegion", lang);
    box.appendChild(h);
    const maxPct = Math.max(...regList.map((r) => r.pct));
    const minPct = Math.min(...regList.map((r) => r.pct));
    for (const item of regList) {
      let tag = "";
      if (regList.length > 1) {
        if (item.pct === maxPct && item.pct >= 70) tag = t("tagStrongest", lang);
        else if (item.pct === minPct && item.pct < maxPct) tag = t("tagNeedsWork", lang);
      }
      box.appendChild(
        buildBarRow(regionDisplayName(item.reg, lang), item.ok, item.total, item.pct, tag)
      );
    }
    panel.appendChild(box);
  }

  const subBars = Array.from(subMap.entries())
    .map(([id, v]) => ({ id, ok: v.ok, total: v.total, pct: Math.round((v.ok / v.total) * 100) }))
    .sort((a, b) => a.pct - b.pct);
  if (subBars.length > 1) {
    const box = document.createElement("div");
    box.className = "glass-panel mb-5";
    const h = document.createElement("h2");
    h.textContent = t("bySubRegion", lang);
    box.appendChild(h);
    const maxPct = Math.max(...subBars.map((r) => r.pct));
    const minPct = Math.min(...subBars.map((r) => r.pct));
    for (const item of subBars) {
      let tag = "";
      if (item.pct === maxPct && item.pct >= 70) tag = t("tagStrongest", lang);
      else if (item.pct === minPct && item.pct < maxPct) tag = t("tagNeedsWork", lang);
      box.appendChild(
        buildBarRow(subRegionDisplayName(item.id, lang), item.ok, item.total, item.pct, tag)
      );
    }
    panel.appendChild(box);
  }

  const sortedByTime = [...attempted].sort((a, b) => b.ms - a.ms);
  if (sortedByTime.length >= 3 && sortedByTime[0].ms >= 3000) {
    const box = document.createElement("div");
    box.className = "glass-panel mb-5";
    const h = document.createElement("h2");
    h.textContent = t("slowestAnswers", lang);
    box.appendChild(h);
    const tbl = document.createElement("table");
    tbl.className = "data-table";
    const thead = document.createElement("thead");
    const htr = document.createElement("tr");
    [t("colCorrectAnswer", lang), t("colYourAnswer", lang), t("colResult", lang), "s"].forEach(
      (hdr) => {
        const th = document.createElement("th");
        th.textContent = hdr;
        htr.appendChild(th);
      }
    );
    thead.appendChild(htr);
    tbl.appendChild(thead);

    const tb = document.createElement("tbody");
    for (const r of sortedByTime.slice(0, 5)) {
      const tr = document.createElement("tr");
      tr.className = "clickable";
      const tdName = document.createElement("td");
      tdName.textContent = countryDisplayName(r.country, lang);
      const tdGiven = document.createElement("td");
      tdGiven.textContent = r.given || t("skippedLabel", lang);
      const tdRes = document.createElement("td");
      tdRes.textContent = r.ok ? "✓" : "✗";
      const tdSec = document.createElement("td");
      tdSec.textContent = `${(r.ms / 1000).toFixed(1)}s`;
      tr.append(tdName, tdGiven, tdRes, tdSec);
      tr.addEventListener("click", () =>
        openCountryModal(r.country, lang, mapStyle, {
          given: r.given,
          attempted: r.attempted,
          ok: r.ok,
        })
      );
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    box.appendChild(tbl);
    panel.appendChild(box);
  }

  const misses = rows.filter((r) => !r.ok);
  if (misses.length > 0) {
    const box = document.createElement("div");
    box.className = "glass-panel mb-5";
    const h = document.createElement("h2");
    h.textContent = t("reviewMisses", lang);
    box.appendChild(h);
    const grid = document.createElement("div");
    grid.className = "miss-grid";
    const renderMissCards = (limit: number) => {
      grid.replaceChildren();
      const isFlagMode = ctx.mode === "flag";
      for (const r of misses.slice(0, limit)) {
        const mc = document.createElement("div");
        mc.className = "miss-card";
        if (isFlagMode) {
          const flagStage = document.createElement("div");
          flagStage.className = "miss-flag-stage";
          flagStage.appendChild(renderFlagImgOrEmoji(r.country.code, r.country.name, "miss-flag-img"));
          mc.appendChild(flagStage);
          const nm = document.createElement("strong");
          nm.className = "block mb-1";
          nm.textContent = flagAnswerDisplayName(r.country, lang);
          mc.appendChild(nm);
        } else {
          const top = document.createElement("div");
          top.className = "flex items-center gap-2 mb-1";
          top.appendChild(renderFlagImgOrEmoji(r.country.code, r.country.name, "flag-thumb"));
          const nm = document.createElement("strong");
          nm.textContent = countryDisplayName(r.country, lang);
          top.appendChild(nm);
          mc.appendChild(top);
        }
        const said = document.createElement("div");
        said.className = "text-xs text-[var(--bad)] mb-1";
        said.textContent = r.attempted
          ? r.given
            ? lang === "ja"
              ? `あなたの回答: ${r.given}`
              : `You said: ${r.given}`
            : t("skippedLabel", lang)
          : t("unansweredLabel", lang);
        mc.appendChild(said);
        const tip = document.createElement("div");
        tip.className = "text-xs text-[var(--muted)]";
        tip.textContent = countryTip(r.country, lang);
        mc.appendChild(tip);
        const actRow = document.createElement("div");
        actRow.className = "mt-2 pt-2 border-t border-[var(--line)] flex flex-wrap justify-end gap-1.5";
        if (isFlagMode) {
          const expFlagBtn = document.createElement("button");
          expFlagBtn.type = "button";
          expFlagBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
          expFlagBtn.textContent = `⤢ ${t("reviewExpandFlag", lang)}`;
          expFlagBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openCountryModal(r.country, lang, mapStyle, {
              given: r.given,
              attempted: r.attempted,
              ok: r.ok,
              startFlagExpanded: true,
            });
          });
          actRow.appendChild(expFlagBtn);
        }
        if (WORLD.loaded) {
          const expBtn = document.createElement("button");
          expBtn.type = "button";
          expBtn.className = "btn-secondary btn-sm whitespace-nowrap shrink-0";
          expBtn.textContent = `⤢ ${t("reviewExpandMap", lang)}`;
          expBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openCountryModal(r.country, lang, mapStyle, {
              given: r.given,
              attempted: r.attempted,
              ok: r.ok,
              startExpanded: true,
            });
          });
          actRow.appendChild(expBtn);
        }
        if (actRow.childElementCount > 0) mc.appendChild(actRow);
        mc.addEventListener("click", () =>
          openCountryModal(r.country, lang, mapStyle, {
            given: r.given,
            attempted: r.attempted,
            ok: r.ok,
          })
        );
        grid.appendChild(mc);
      }
    };
    renderMissCards(12);
    box.appendChild(grid);
    if (misses.length > 12) {
      const showAllBtn = document.createElement("button");
      showAllBtn.type = "button";
      showAllBtn.className = "btn-secondary btn-sm mt-3";
      showAllBtn.textContent = t("btnShowAll", lang, { n: misses.length });
      showAllBtn.addEventListener("click", () => {
        renderMissCards(misses.length);
        showAllBtn.remove();
      });
      box.appendChild(showAllBtn);
    }
    panel.appendChild(box);
  }

  const hist = getHistory();
  if (hist.games.length > 0) {
    const box = document.createElement("div");
    box.className = "glass-panel";
    const h = document.createElement("h2");
    h.textContent = t("lifetimeHistory", lang);
    box.appendChild(h);

    const avgAll = Math.round(
      hist.games.reduce((s, g) => s + g.pct, 0) / hist.games.length
    );
    const bestAll = Math.max(...hist.games.map((g) => g.pct));
    const summaryRow = document.createElement("div");
    summaryRow.className = "flex flex-wrap gap-5 mb-3 text-sm";
    [
      [t("histGames", lang), String(hist.games.length)],
      [t("histAvg", lang), `${avgAll}%`],
      [t("histBest", lang), `${bestAll}%`],
    ].forEach(([lbl, val]) => {
      const wrap = document.createElement("div");
      const sp = document.createElement("span");
      sp.className = "text-[var(--muted)]";
      sp.textContent = `${lbl}: `;
      const st = document.createElement("strong");
      st.className = "tabular-nums";
      st.textContent = val;
      wrap.append(sp, st);
      summaryRow.appendChild(wrap);
    });
    box.appendChild(summaryRow);

    const recent12 = hist.games.slice(-12);
    const sparkWrap = document.createElement("div");
    sparkWrap.className =
      "flex items-end gap-1.5 h-16 mb-3 px-2 py-2 rounded-xl bg-white/55 border border-white/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]";
    recent12.forEach((g, idx) => {
      const bar = document.createElement("div");
      const isLast = idx === recent12.length - 1;
      bar.style.flex = "1";
      bar.style.height = `${Math.max(8, g.pct)}%`;
      bar.style.borderRadius = "4px 4px 2px 2px";
      bar.style.background = isLast ? "var(--accent)" : "var(--line2)";
      bar.title = `${g.score}/${g.total} (${g.pct}%)`;
      sparkWrap.appendChild(bar);
    });
    box.appendChild(sparkWrap);

    const trouble = Object.entries(hist.countries)
      .filter(([, st]) => st.a >= 2 && (st.a - st.c) / st.a >= 0.5)
      .map(([code, st]) => ({
        code,
        missRate: Math.round(((st.a - st.c) / st.a) * 100),
        c: st.c,
        a: st.a,
      }))
      .sort((a, b) => b.missRate - a.missRate || b.a - a.a)
      .slice(0, 8);
    if (trouble.length > 0) {
      const th = document.createElement("div");
      th.className = "text-xs font-semibold text-[var(--muted)] mb-1.5";
      th.textContent = t("histTrouble", lang);
      box.appendChild(th);
      const tWrap = document.createElement("div");
      tWrap.className = "flex flex-wrap gap-2 mb-3";
      for (const tr of trouble) {
        const c = COUNTRY_BY_CODE[tr.code];
        if (!c) continue;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-secondary btn-sm inline-flex items-center gap-1.5";
        b.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
        const txt = document.createElement("span");
        txt.textContent = `${countryDisplayName(c, lang)} (${tr.c}/${tr.a})`;
        b.appendChild(txt);
        b.addEventListener("click", () => openCountryModal(c, lang, mapStyle));
        tWrap.appendChild(b);
      }
      box.appendChild(tWrap);
    }

    const clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "btn-danger-soft btn-sm";
    clrBtn.textContent = t("btnClearHistory", lang);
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
            clrBtn.textContent = t("btnClearHistory", lang);
          }
        }, 3000);
      } else {
        clearHistoryStorage();
        box.remove();
      }
    });
    box.appendChild(clrBtn);
    panel.appendChild(box);
  }
}

function buildAnswersPanel(
  panel: HTMLElement,
  rows: QuizRow[],
  lang: Lang,
  mapStyle: MapStyle,
  mode: "map" | "flag" = "map"
): void {
  let filter: "all" | "missed" | "correct" = "all";
  const subTabs = document.createElement("div");
  subTabs.className = "seg-bar seg-pill mb-3";
  const tblWrap = document.createElement("div");
  tblWrap.className = "glass-panel overflow-x-auto";

  const renderTable = () => {
    const filtered = rows.filter((r) =>
      filter === "all" ? true : filter === "missed" ? !r.ok : r.ok
    );
    tblWrap.replaceChildren();
    const tbl = document.createElement("table");
    tbl.className = "data-table";
    const thead = document.createElement("thead");
    const htr = document.createElement("tr");
    [
      t("colFlag", lang),
      t("colYourAnswer", lang),
      t("colCorrectAnswer", lang),
      t("colResult", lang),
    ].forEach((hdr) => {
      const th = document.createElement("th");
      th.textContent = hdr;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    tbl.appendChild(thead);

    const tb = document.createElement("tbody");
    for (const r of filtered) {
      const tr = document.createElement("tr");
      tr.className = "clickable";
      const tdFlag = document.createElement("td");
      tdFlag.appendChild(
        renderFlagImgOrEmoji(r.country.code, r.country.name, mode === "flag" ? "ans-flag-img" : "flag-thumb")
      );
      const tdGiven = document.createElement("td");
      tdGiven.textContent = r.attempted
        ? r.given || t("skippedLabel", lang)
        : t("unansweredLabel", lang);
      const tdCorrect = document.createElement("td");
      tdCorrect.textContent =
        mode === "flag" ? flagAnswerDisplayName(r.country, lang) : countryDisplayName(r.country, lang);
      const tdRes = document.createElement("td");
      tdRes.className = r.ok ? "text-[var(--good)] font-bold" : "text-[var(--bad)] font-bold";
      tdRes.textContent = r.ok ? "✓" : "✗";
      tr.append(tdFlag, tdGiven, tdCorrect, tdRes);
      tr.addEventListener("click", () =>
        openCountryModal(r.country, lang, mapStyle, {
          given: r.given,
          attempted: r.attempted,
          ok: r.ok,
        })
      );
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    tblWrap.appendChild(tbl);
  };

  (["all", "missed", "correct"] as const).forEach((f) => {
    const isAct = f === filter;
    const b = document.createElement("button");
    b.type = "button";
    b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
    b.setAttribute("aria-pressed", String(isAct));
    b.textContent =
      f === "all" ? t("ansAll", lang) : f === "missed" ? t("ansMissed", lang) : t("ansCorrect", lang);
    b.addEventListener("click", () => {
      filter = f;
      Array.from(subTabs.children).forEach((ch, idx) => {
        const chAct = (["all", "missed", "correct"][idx] === filter);
        (ch as HTMLElement).className = `seg-btn is-sm${chAct ? " is-active" : ""}`;
        (ch as HTMLElement).setAttribute("aria-pressed", String(chAct));
      });
      renderTable();
    });
    subTabs.appendChild(b);
  });

  panel.appendChild(subTabs);
  panel.appendChild(tblWrap);
  renderTable();
}
