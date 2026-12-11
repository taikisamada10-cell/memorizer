import {
  COUNTRIES,
  COUNTRY_BY_CODE,
  LESSONS,
  REGION_BOXES,
} from "../data/countries";
import { COUNTRY_FACTS } from "../data/countryFacts";
import {
  formatGdpUsd,
  gdpTierLabel,
  getCountryGdpB,
  getGlobalGdpRank,
  getGlobalGdpTier,
} from "../data/countryGdp";
import {
  capitalDisplayName,
  countryDisplayName,
  countryTip,
  norm,
  normJa,
  regionDisplayName,
  subRegionDisplayName,
  t,
} from "../i18n";
import { MapView, WORLD, loadWorldAtlas } from "../mapEngine";
import type { MascotGuide } from "../mascot";
import {
  ALL_REGIONS,
  getCapitalsStats,
  getCurrencyStats,
  getDialLangStats,
  getFlagLearnProgress,
  getGeoFactsStats,
  getHistory,
  getLearnProgress,
} from "../storage";
import type { Country, Lang, MapStyle, RegionId } from "../types";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

export interface AtlasCallbacks {
  getLang: () => Lang;
  getMapStyle: () => MapStyle;
  setMapStyle: (style: MapStyle) => void;
  mascot: MascotGuide;
  onJumpLearn: (region: RegionId, mode: "map" | "flag") => void;
  onJumpCourse: (target: "cap" | "curr" | "dial" | "tld") => void;
}

export class AtlasController {
  private root: HTMLElement;
  private cb: AtlasCallbacks;
  private mapView: MapView | null = null;
  private selectedCode: string | null = "jp";
  private activeRegion: RegionId | "world" = "world";
  private searchQuery = "";
  private dossierHost: HTMLElement | null = null;
  private suggestionsHost: HTMLElement | null = null;

  constructor(root: HTMLElement, cb: AtlasCallbacks) {
    this.root = root;
    this.cb = cb;
  }

  destroyMap(): void {
    this.mapView?.destroy();
    this.mapView = null;
  }

  openCountry(code: string): void {
    if (!COUNTRY_BY_CODE[code]) return;
    this.selectedCode = code;
    this.activeRegion = "world";
  }

  selectCountry(code: string, focusMap = false): void {
    if (!COUNTRY_BY_CODE[code]) return;
    this.selectedCode = code;
    this.mapView?.highlightCountry(code, focusMap);
    this.renderDossier();
  }

  render(): void {
    const lang = this.cb.getLang();
    this.destroyMap();
    this.root.replaceChildren();

    const head = document.createElement("div");
    head.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
    const h = document.createElement("h1");
    h.className = "m-0";
    h.textContent = t("atlasTitle", lang);
    const headActs = document.createElement("div");
    headActs.className = "flex flex-wrap gap-2 items-center";

    const randBtn = document.createElement("button");
    randBtn.type = "button";
    randBtn.className = "btn-secondary btn-sm";
    randBtn.textContent = t("atlasRandomBtn", lang);
    randBtn.addEventListener("click", () => {
      const shaped = COUNTRIES.filter((c) => Boolean(WORLD.shapes[c.code]));
      const pool = shaped.length > 0 ? shaped : COUNTRIES;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) this.selectCountry(pick.code, true);
    });

    const zoomSelBtn = document.createElement("button");
    zoomSelBtn.type = "button";
    zoomSelBtn.className = "btn-secondary btn-sm";
    zoomSelBtn.textContent = t("atlasFocusSelected", lang);
    zoomSelBtn.addEventListener("click", () => {
      if (this.selectedCode) this.mapView?.highlightCountry(this.selectedCode, true);
    });

    headActs.append(zoomSelBtn, randBtn);
    head.append(h, headActs);
    this.root.appendChild(head);

    const controlsWrap = document.createElement("div");
    controlsWrap.className = "glass-panel mb-3 space-y-2.5";

    const searchRow = document.createElement("div");
    searchRow.className = "flex flex-wrap items-center gap-2";
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "text-input atlas-search-input flex-1 min-w-[220px]";
    searchInput.placeholder = t("atlasSearchPh", lang);
    searchInput.value = this.searchQuery;
    searchInput.addEventListener("input", () => {
      this.searchQuery = searchInput.value;
      this.renderSuggestions();
    });
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const matches = this.findMatches(this.searchQuery);
        if (matches[0]) {
          e.preventDefault();
          this.selectCountry(matches[0].code, true);
          this.searchQuery = "";
          searchInput.value = "";
          this.renderSuggestions();
        }
      }
    });
    searchRow.appendChild(searchInput);
    controlsWrap.appendChild(searchRow);

    this.suggestionsHost = document.createElement("div");
    this.suggestionsHost.className = "flex flex-wrap gap-1.5";
    controlsWrap.appendChild(this.suggestionsHost);

    const regRow = document.createElement("div");
    regRow.className = "seg-bar";
    const worldBtn = document.createElement("button");
    worldBtn.type = "button";
    worldBtn.className = `seg-btn is-sm${this.activeRegion === "world" ? " is-active" : ""}`;
    worldBtn.setAttribute("aria-pressed", String(this.activeRegion === "world"));
    worldBtn.textContent = t("atlasAllWorld", lang);
    const regBtns: { key: RegionId | "world"; btn: HTMLButtonElement }[] = [
      { key: "world", btn: worldBtn },
    ];
    const updateRegBtns = () => {
      for (const item of regBtns) {
        const isAct = this.activeRegion === item.key;
        item.btn.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
        item.btn.setAttribute("aria-pressed", String(isAct));
      }
    };
    worldBtn.addEventListener("click", () => {
      this.activeRegion = "world";
      this.mapView?.frameWorld(true);
      updateRegBtns();
    });
    regRow.appendChild(worldBtn);

    for (const reg of ALL_REGIONS) {
      const b = document.createElement("button");
      b.type = "button";
      const isAct = this.activeRegion === reg;
      b.className = `seg-btn is-sm${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = regionDisplayName(reg, lang);
      b.addEventListener("click", () => {
        this.activeRegion = reg;
        this.mapView?.animateRegion(REGION_BOXES[reg]);
        updateRegBtns();
      });
      regRow.appendChild(b);
      regBtns.push({ key: reg, btn: b });
    }
    controlsWrap.appendChild(regRow);
    this.root.appendChild(controlsWrap);

    const mapStage = document.createElement("div");
    mapStage.className = "atlas-map-stage mb-4";
    this.root.appendChild(mapStage);

    const initMap = () => {
      if (!mapStage.isConnected) return;
      mapStage.replaceChildren();
      if (!WORLD.loaded) {
        const msg = document.createElement("div");
        msg.className = "glass-panel text-center py-8 text-sm text-[var(--muted)]";
        msg.textContent = WORLD.failed ? t("mapFailed", lang) : t("mapLoading", lang);
        mapStage.appendChild(msg);
        return;
      }
      this.mapView = new MapView({
        container: mapStage,
        style: this.cb.getMapStyle(),
        clickMode: true,
        onStyleChange: (s) => this.cb.setMapStyle(s),
        onSatFail: () => this.cb.mascot.say("satFail"),
        onCountryClick: (code) => {
          this.selectCountry(code, false);
        },
      });
      if (this.activeRegion !== "world") {
        this.mapView.animateRegion(REGION_BOXES[this.activeRegion]);
      }
      if (this.selectedCode) {
        this.mapView.highlightCountry(this.selectedCode, false);
      }
    };

    if (WORLD.loaded) {
      initMap();
    } else {
      initMap();
      loadWorldAtlas().then((ok) => {
        if (ok && mapStage.isConnected) initMap();
      });
    }

    this.dossierHost = document.createElement("div");
    this.root.appendChild(this.dossierHost);

    this.renderSuggestions();
    this.renderDossier();
  }

  private findMatches(raw: string): Country[] {
    const q = raw.trim();
    if (!q) return [];
    const qEn = norm(q);
    const qJa = normJa(q);
    return COUNTRIES.filter((c) => {
      const f = COUNTRY_FACTS[c.code];
      if (qEn && c.code === qEn) return true;
      if (qEn && (norm(c.name).includes(qEn) || norm(c.capEn).includes(qEn))) return true;
      if (qJa && (normJa(c.ja).includes(qJa) || normJa(c.capJa).includes(qJa))) return true;
      if (
        f &&
        ((qEn &&
          (norm(f.currencyEn).includes(qEn) ||
            norm(f.currencyCode) === qEn ||
            f.dialCode.includes(q))) ||
          (qJa && normJa(f.currencyJa).includes(qJa)))
      ) {
        return true;
      }
      return false;
    }).slice(0, 8);
  }

  private renderSuggestions(): void {
    if (!this.suggestionsHost) return;
    const lang = this.cb.getLang();
    this.suggestionsHost.replaceChildren();
    const matches = this.findMatches(this.searchQuery);
    if (matches.length === 0) {
      this.suggestionsHost.style.display = "none";
      return;
    }
    this.suggestionsHost.style.display = "flex";
    for (const c of matches) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn-secondary btn-sm inline-flex items-center gap-1.5";
      b.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
      const sp = document.createElement("span");
      sp.textContent = countryDisplayName(c, lang);
      b.appendChild(sp);
      b.addEventListener("click", () => {
        this.selectCountry(c.code, true);
      });
      this.suggestionsHost.appendChild(b);
    }
  }

  private renderDossier(): void {
    if (!this.dossierHost) return;
    const lang = this.cb.getLang();
    this.dossierHost.replaceChildren();

    if (!this.selectedCode || !COUNTRY_BY_CODE[this.selectedCode]) {
      const empty = document.createElement("div");
      empty.className = "glass-panel text-center py-6 text-sm text-[var(--muted)]";
      empty.textContent = t("atlasSelectPrompt", lang);
      this.dossierHost.appendChild(empty);
      return;
    }

    const c = COUNTRY_BY_CODE[this.selectedCode];
    const f = COUNTRY_FACTS[c.code];
    const panel = document.createElement("div");
    panel.className = "glass-panel atlas-dossier";

    const top = document.createElement("div");
    top.className = "atlas-dossier-head";
    const flagWrap = document.createElement("div");
    flagWrap.className = "atlas-dossier-flag";
    flagWrap.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-img-lg"));

    const meta = document.createElement("div");
    meta.className = "flex-1 min-w-[200px]";

    const titleRow = document.createElement("div");
    titleRow.className = "flex flex-wrap items-baseline gap-2.5 mb-1";
    const h2 = document.createElement("h2");
    h2.className = "m-0 text-2xl font-bold";
    h2.textContent = countryDisplayName(c, lang);
    const altName = document.createElement("span");
    altName.className = "text-sm text-[var(--muted)]";
    altName.textContent = lang === "ja" ? c.name : c.ja;
    titleRow.append(h2, altName);

    const subRow = document.createElement("div");
    subRow.className =
      "flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)] mb-3";
    const addDot = () => {
      const dot = document.createElement("span");
      dot.setAttribute("aria-hidden", "true");
      dot.textContent = "·";
      subRow.appendChild(dot);
    };
    const regSpan = document.createElement("span");
    regSpan.textContent = regionDisplayName(c.region, lang);
    const subSpan = document.createElement("span");
    subSpan.textContent = subRegionDisplayName(c.subRegion, lang);
    const isoSpan = document.createElement("span");
    isoSpan.style.fontFamily = "var(--font-mono)";
    isoSpan.textContent = `ISO ${c.code.toUpperCase()}`;
    subRow.append(regSpan);
    addDot();
    subRow.append(subSpan);
    addDot();
    subRow.append(isoSpan);
    if (f) {
      addDot();
      const tldSpan = document.createElement("span");
      tldSpan.style.fontFamily = "var(--font-mono)";
      tldSpan.textContent = f.tld;
      subRow.appendChild(tldSpan);
    }

    const actionRow = document.createElement("div");
    actionRow.className = "flex flex-wrap gap-2";

    const btnZoom = document.createElement("button");
    btnZoom.type = "button";
    btnZoom.className = "btn-primary btn-sm";
    btnZoom.textContent = t("atlasFocusSelected", lang);
    btnZoom.addEventListener("click", () => {
      this.mapView?.highlightCountry(c.code, true);
    });

    const btnLearnMap = document.createElement("button");
    btnLearnMap.type = "button";
    btnLearnMap.className = "btn-secondary btn-sm";
    btnLearnMap.textContent = t("atlasStudyMap", lang);
    btnLearnMap.addEventListener("click", () => this.cb.onJumpLearn(c.region, "map"));

    const btnLearnFlag = document.createElement("button");
    btnLearnFlag.type = "button";
    btnLearnFlag.className = "btn-secondary btn-sm";
    btnLearnFlag.textContent = t("atlasStudyFlag", lang);
    btnLearnFlag.addEventListener("click", () => this.cb.onJumpLearn(c.region, "flag"));

    actionRow.append(btnZoom, btnLearnMap, btnLearnFlag);
    meta.append(titleRow, subRow, actionRow);
    top.append(flagWrap, meta);
    panel.appendChild(top);

    const factsGrid = document.createElement("div");
    factsGrid.className = "atlas-facts-grid my-4";
    const lessonObj = LESSONS.find((l) => l.codes.includes(c.code));
    const cards: { label: string; value: string; sub?: string }[] = [
      {
        label: t("atlasFactCapital", lang),
        value: capitalDisplayName(c, lang),
        sub: lang === "ja" ? c.capEn : c.capJa,
      },
      {
        label: t("atlasFactCurrency", lang),
        value: f ? (lang === "ja" ? f.currencyJa : f.currencyEn) : "—",
        sub: f ? `${f.currencyCode} · ${f.currencySymbol}` : undefined,
      },
      {
        label: t("atlasFactDial", lang),
        value: f ? f.dialCode : "—",
        sub: f ? `ccTLD ${f.tld}` : undefined,
      },
      {
        label: t("atlasFactLangs", lang),
        value: f ? (lang === "ja" ? f.langsJa : f.langsEn) : "—",
        sub: f ? (lang === "ja" ? f.langsEn : f.langsJa) : undefined,
      },
      {
        label: t("atlasFactDrive", lang),
        value: f
          ? f.driveSide === "L"
            ? t("atlasDriveLeft", lang)
            : t("atlasDriveRight", lang)
          : "—",
        sub: lessonObj ? (lang === "ja" ? lessonObj.ja : lessonObj.en) : undefined,
      },
      {
        label: t("atlasFactGdp", lang),
        value: formatGdpUsd(getCountryGdpB(c.code), lang),
        sub: t("atlasGdpRankSub", lang, {
          rank: getGlobalGdpRank(c.code, "197"),
          tier: gdpTierLabel(getGlobalGdpTier(c.code, "197"), lang),
        }),
      },
      {
        label: t("atlasFactTip", lang),
        value: countryTip(c, lang),
      },
    ];
    for (const fc of cards) {
      const el = document.createElement("div");
      el.className = "atlas-fact-tile";
      const lbl = document.createElement("div");
      lbl.className = "atlas-fact-lbl";
      lbl.textContent = fc.label;
      const val = document.createElement("div");
      val.className = "atlas-fact-val";
      val.textContent = fc.value;
      el.append(lbl, val);
      if (fc.sub) {
        const sub = document.createElement("div");
        sub.className = "atlas-fact-sub";
        sub.textContent = fc.sub;
        el.appendChild(sub);
      }
      factsGrid.appendChild(el);
    }
    panel.appendChild(factsGrid);

    const hist = getHistory();
    const mapLearn = getLearnProgress();
    const flagLearn = getFlagLearnProgress();
    const capStats = getCapitalsStats();
    const currStats = getCurrencyStats();
    const dlStats = getDialLangStats();
    const geoStats = getGeoFactsStats();

    const mHist = hist.countries[c.code];
    const mCap = capStats[c.code];
    const mCurr = currStats[c.code];
    const mDl = dlStats[c.code];
    const mGeo = geoStats[c.code];

    const fmtPair = (pair: [number, number] | undefined) => {
      if (!pair) return t("atlasNotTested", lang);
      const tot = pair[0] + pair[1];
      if (tot === 0) return t("atlasNotTested", lang);
      return `${pair[0]}/${tot} (${Math.round((pair[0] / tot) * 100)}%)`;
    };

    const masteryBox = document.createElement("div");
    masteryBox.className = "atlas-mastery-box";
    const masteryTitle = document.createElement("div");
    masteryTitle.className = "text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-2";
    masteryTitle.textContent = t("atlasYourMemory", lang);
    masteryBox.appendChild(masteryTitle);

    const badgeGrid = document.createElement("div");
    badgeGrid.className = "grid grid-cols-2 sm:grid-cols-5 gap-2";

    const masteryItems: { title: string; val: string; onClick: (() => void) | null }[] = [
      {
        title: t("navMap", lang) + " / " + t("navFlags", lang),
        val:
          mHist && mHist.a > 0
            ? `${mHist.c}/${mHist.a} (${Math.round((mHist.c / mHist.a) * 100)}%)`
            : t("atlasNotTested", lang),
        onClick: null,
      },
      {
        title: t("navCapitals", lang),
        val: fmtPair(mCap),
        onClick: () => this.cb.onJumpCourse("cap"),
      },
      {
        title: t("navCurrencies", lang),
        val: fmtPair(mCurr),
        onClick: () => this.cb.onJumpCourse("curr"),
      },
      {
        title: t("navDialLang", lang),
        val: fmtPair(mDl),
        onClick: () => this.cb.onJumpCourse("dial"),
      },
      {
        title: `${t("navDomains", lang)} / ${t("navDriving", lang)}`,
        val: fmtPair(mGeo),
        onClick: () => this.cb.onJumpCourse("tld"),
      },
    ];

    for (const mi of masteryItems) {
      const tile = document.createElement("div");
      tile.className = "stat-tile text-left";
      if (mi.onClick) {
        tile.style.cursor = "pointer";
        tile.addEventListener("click", mi.onClick);
      }
      const tEl = document.createElement("div");
      tEl.className = "text-xs text-[var(--muted)] mb-0.5";
      tEl.textContent = mi.title;
      const vEl = document.createElement("div");
      vEl.className = "font-bold text-sm tabular-nums";
      vEl.textContent = mi.val;
      tile.append(tEl, vEl);
      badgeGrid.appendChild(tile);
    }

    if (lessonObj) {
      const mapDone = Boolean(mapLearn.lessons[lessonObj.id]?.ok);
      const flagDone = Boolean(flagLearn.lessons[lessonObj.id]?.ok);
      const lessonStatus = document.createElement("div");
      lessonStatus.className =
        "flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-xs text-[var(--muted)]";

      const makeStatusSpan = (label: string, done: boolean) => {
        const wrap = document.createElement("span");
        wrap.textContent = `${label}: `;
        const st = document.createElement("strong");
        st.className = done ? "text-[var(--good)]" : "text-[var(--ink)]";
        st.textContent = done ? "✓ " + t("stampPassed", lang) : t("learnNotPassed", lang);
        wrap.appendChild(st);
        return wrap;
      };
      const sep = document.createElement("span");
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "·";
      lessonStatus.append(
        makeStatusSpan(t("learnModeMap", lang), mapDone),
        sep,
        makeStatusSpan(t("learnModeFlags", lang), flagDone)
      );
      masteryBox.append(badgeGrid, lessonStatus);
    } else {
      masteryBox.appendChild(badgeGrid);
    }

    panel.appendChild(masteryBox);
    this.dossierHost.appendChild(panel);
  }
}
