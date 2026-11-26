import { COUNTRIES, NATURAL_EARTH_ALIASES, REGION_LABELS, SUBS } from "./data/countries.ts";
import { AC_STATES } from "./data/areaCodes.ts";
import type { AreaCodeState, Country, Lang, RegionId } from "./types.ts";

export function norm(s: string): string {
  let out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[-_]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ")
    .trim();
  if (out.startsWith("the ")) out = out.slice(4).trim();
  return out;
}

export function normJa(s: string): string {
  let out = s.normalize("NFKC").toLowerCase();
  out = out.replace(/[\u3041-\u3096]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 96)
  );
  out = out
    .replace(/ヴァ/g, "バ")
    .replace(/ヴィ/g, "ビ")
    .replace(/ヴェ/g, "ベ")
    .replace(/ヴォ/g, "ボ")
    .replace(/ヴ/g, "ブ");
  out = out.replace(/[・\s=,、\-ー―‐]/g, "");
  return out;
}

export function hasJapaneseChars(s: string): boolean {
  return /[\u3040-\u30ff\u4e00-\u9fff]/.test(s);
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) dp[j] = prev;
      else dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

export const NAME2CODE: Record<string, string> = {};
export const JA_NAME2CODE: Record<string, string> = {};
const ALL_COUNTRY_NAMES_BY_CODE: Record<string, string[]> = {};
const ALL_JA_NAMES_BY_CODE: Record<string, string[]> = {};
const EXACT_COUNTRY_NAME_OWNER: Record<string, Set<string>> = {};

for (const c of COUNTRIES) {
  const enAll = [c.name, ...c.alts].map(norm).filter(Boolean);
  ALL_COUNTRY_NAMES_BY_CODE[c.code] = Array.from(new Set(enAll));
  for (const n of enAll) {
    if (!NAME2CODE[n]) NAME2CODE[n] = c.code;
    if (!EXACT_COUNTRY_NAME_OWNER[n]) EXACT_COUNTRY_NAME_OWNER[n] = new Set();
    EXACT_COUNTRY_NAME_OWNER[n].add(c.code);
  }
  const jaAll = [c.ja, ...c.jaAlts].map(normJa).filter(Boolean);
  ALL_JA_NAMES_BY_CODE[c.code] = Array.from(new Set(jaAll));
  for (const jn of jaAll) {
    if (!JA_NAME2CODE[jn]) JA_NAME2CODE[jn] = c.code;
  }
}

for (const [alias, code] of Object.entries(NATURAL_EARTH_ALIASES)) {
  const n = norm(alias);
  if (n && !NAME2CODE[n]) NAME2CODE[n] = code;
}

export function isCorrect(input: string, country: Country, lang: Lang): boolean {
  if (lang === "ja") {
    const q = normJa(input);
    if (!q) return false;
    return ALL_JA_NAMES_BY_CODE[country.code].includes(q);
  }
  const q = norm(input);
  if (!q) return false;
  const accepted = ALL_COUNTRY_NAMES_BY_CODE[country.code];
  if (accepted.includes(q)) return true;
  const owners = EXACT_COUNTRY_NAME_OWNER[q];
  if (owners && !owners.has(country.code)) return false;
  if (q.length >= 6) {
    for (const cand of accepted) {
      if (cand.length >= 7 && levenshtein(q, cand) <= 1) return true;
    }
  }
  return false;
}

export function guessCode(text: string, lang: Lang): string | null {
  if (!text.trim()) return null;
  if (lang === "ja" || hasJapaneseChars(text)) {
    return JA_NAME2CODE[normJa(text)] ?? null;
  }
  return NAME2CODE[norm(text)] ?? null;
}

const CAPITAL_OWNER: Record<string, Set<string>> = {};
const COUNTRY_CAP_EN: Record<string, string[]> = {};
const COUNTRY_CAP_JA: Record<string, string[]> = {};

for (const c of COUNTRIES) {
  const enList = [c.capEn, ...c.capAlts.filter((a) => !hasJapaneseChars(a))]
    .map(norm)
    .filter(Boolean);
  const jaList = [c.capJa, ...c.capAlts.filter((a) => hasJapaneseChars(a))]
    .map(normJa)
    .filter(Boolean);
  COUNTRY_CAP_EN[c.code] = Array.from(new Set(enList));
  COUNTRY_CAP_JA[c.code] = Array.from(new Set(jaList));
  for (const cap of enList) {
    if (!CAPITAL_OWNER[cap]) CAPITAL_OWNER[cap] = new Set();
    CAPITAL_OWNER[cap].add(c.code);
  }
}

export function isCapitalCorrect(input: string, country: Country): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (hasJapaneseChars(trimmed)) {
    const q = normJa(trimmed);
    return COUNTRY_CAP_JA[country.code].includes(q);
  }
  const q = norm(trimmed);
  if (!q) return false;
  const accepted = COUNTRY_CAP_EN[country.code];
  if (accepted.includes(q)) return true;
  const owners = CAPITAL_OWNER[q];
  if (owners && !owners.has(country.code)) return false;
  if (q.length >= 6) {
    for (const cand of accepted) {
      if (cand.length >= 6 && levenshtein(q, cand) <= 1) return true;
    }
  }
  return false;
}

const AC_ALIASES_EN: Record<string, string[]> = {
  DC: ["dc", "washington dc", "washington d c", "district of columbia"],
  PR: ["pr", "puerto rico"],
  VI: ["vi", "usvi", "us virgin islands", "virgin islands"],
  GU: ["gu", "guam"],
  MP: ["mp", "cnmi", "northern mariana islands", "northern marianas"],
  AS: ["as", "american samoa"],
  NY: ["ny", "new york", "new york state"],
  WA: ["wa", "washington", "washington state"],
};

const AC_ALIASES_JA: Record<string, string[]> = {
  DC: ["ワシントンdc", "ワシントンd c", "ワシントン", "コロンビア特別区"],
  VI: ["米領バージン諸島", "バージン諸島", "ヴァージン諸島"],
  MP: ["北マリアナ", "北マリアナ諸島"],
  AS: ["アメリカ領サモア", "米領サモア"],
};

const AC_OWNER_EN: Record<string, string> = {};
for (const st of AC_STATES) {
  const cands = [st.name, st.id, ...(AC_ALIASES_EN[st.id] || [])].map(norm);
  for (const c of cands) {
    if (c && !AC_OWNER_EN[c]) AC_OWNER_EN[c] = st.id;
  }
}

export function isAreaCodeStateCorrect(input: string, state: AreaCodeState): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (hasJapaneseChars(trimmed)) {
    const q = normJa(trimmed);
    const base = normJa(state.ja);
    const jaCands = new Set([
      base,
      base + "州",
      ...(AC_ALIASES_JA[state.id] || []).map(normJa),
    ]);
    return jaCands.has(q) || jaCands.has(q.replace(/州$/, ""));
  }
  const q = norm(trimmed);
  if (!q) return false;
  const accepted = Array.from(
    new Set([state.name, state.id, ...(AC_ALIASES_EN[state.id] || [])].map(norm))
  );
  if (accepted.includes(q)) return true;
  if (AC_OWNER_EN[q] && AC_OWNER_EN[q] !== state.id) return false;
  if (q.length >= 6) {
    for (const cand of accepted) {
      if (cand.length >= 6 && levenshtein(q, cand) <= 1) return true;
    }
  }
  return false;
}

export function parseAreaCodeInput(input: string): string {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 4 && digits.startsWith("1")) digits = digits.slice(1);
  return digits;
}

export function countryDisplayName(c: Country, lang: Lang): string {
  return lang === "ja" ? c.ja : c.name;
}

export function countryTip(c: Country, lang: Lang): string {
  return lang === "ja" ? c.tipJa : c.tipEn;
}

export function capitalDisplayName(c: Country, lang: Lang): string {
  return lang === "ja" ? c.capJa : c.capEn;
}

export function regionDisplayName(region: RegionId, lang: Lang): string {
  return REGION_LABELS[region]?.[lang] ?? region;
}

export function subRegionDisplayName(subId: string, lang: Lang): string {
  const s = SUBS.find((x) => x.id === subId);
  return s ? s[lang] : subId;
}

type Dict = Record<string, string | string[]>;

export const T: Record<Lang, Dict> = {
  en: {
    appTitle: "World Countries Quiz",
    navBrand: "World Quiz",
    navHomeClean: "Home",
    navHome: "← Home",
    navAtlas: "Atlas",
    navQuizzes: "Quizzes",
    navMap: "Map",
    navFlags: "Flags",
    navLearn: "Learn",
    navCapitals: "Capitals",
    navCurrencies: "Currencies",
    navDialLang: "Calling & Lang",
    navCalling: "Calling (+)",
    navLanguages: "Languages",
    navDomains: "Domains",
    navDriving: "Driving",
    navSubregions: "Subregions",
    navUsStates: "US States",
    navAreaCodes: "Area codes",
    navDuel: "Duel",
    navAuth: "Sign up / Log in",
    authDialogTitle: "Sign up / Log in",
    navProfile: "Profile",
    quizTypeMap: "World Map",
    quizTypeFlags: "Flags",
    quizTypeCapitals: "Capitals",
    quizTypeCurrencies: "Currencies",
    quizTypeDialLang: "Calling & Lang",
    quizTypeDomains: "Domains (.tld)",
    quizTypeDriving: "Driving Side",
    quizTypeSubregions: "Subregions",
    quizTypeUsStates: "US States",
    quizTypeAreaCodes: "US Area Codes",
    btnBackToQuizzes: "← Back to quizzes",
    leaveTitle: "Leave the quiz? Your progress will be lost.",
    leaveYes: "Yes, leave",
    leaveKeep: "Keep going",
    welcomeTitle: "World Geography Studio",
    welcomeLead: "",
    cardAtlasTitle: "Interactive World Atlas",
    cardAtlasDesc: "Giant map · Click any country for capitals, currencies, codes & mastery",
    cardMapTitle: "World Map",
    cardMapDesc: "Illustrated & satellite maps · Type or click countries",
    cardFlagTitle: "National Flags",
    cardFlagDesc: "Recognise flags across any combination of regions",
    cardCapTitle: "World Capitals",
    cardCapDesc: "Country ↔ Capital quizzes & regional lessons",
    cardCurrTitle: "World Currencies",
    cardCurrDesc: "Currencies, ISO codes & symbols across every region",
    cardDialTitle: "Calling Codes & Languages",
    cardDialDesc: "International +dial codes & primary languages by country",
    cardTldTitle: "Internet Domains (.tld)",
    cardTldDesc: "Country-code top-level web domains like .jp, .ch, .za & .uk",
    cardDriveTitle: "Driving Side (L / R)",
    cardDriveDesc: "Left-hand vs right-hand road traffic across all 197 nations",
    cardSubTitle: "World Subregions",
    cardSubDesc: "Classify every country across the 22 global UN subregions",
    cardUsTitle: "US States & Capitals",
    cardUsDesc: "All 50 states & DC with interactive US map click, MC & typing quizzes",
    cardAcTitle: "US Area Codes",
    cardAcDesc: "Interactive US map & NANP codes across all 50 states & DC",
    cardProfileTitle: "Profile & Statistics",
    cardProfileDesc: "Accuracy, trouble spots, mastery & recent runs",
    btnQuiz: "Quiz",
    btnLearn: "Learn",
    btnOpen: "Open",
    btnExplore: "Explore map",
    masteredProgress: "{done}/{total} lessons mastered",
    startMapTitle: "World Countries Quiz",
    startMapLead: "",
    startFlagTitle: "World Flags Quiz",
    startFlagLead: "",
    optLang: "Language",
    optGame: "Game",
    optType: "Type the name",
    optClick: "Click the country",
    optMapStyle: "Map style",
    optIllustrated: "Illustrated",
    optSatellite: "Satellite",
    optRegions: "Regions",
    optSelectAll: "All",
    optSelectNone: "None",
    countriesSelected: "{n} countries selected",
    optList: "Country list",
    list193: "193 UN members",
    list195: "+ Vatican City & Palestine (195)",
    list197: "+ Taiwan & Kosovo (197)",
    optCount: "Number of questions",
    countAll: "All",
    optPrioritize: "Prioritise countries I've missed before",
    btnStartQuiz: "Start quiz",
    mapLoading: "Loading world atlas geometry…",
    mapReady: "World atlas ready",
    mapFailed: "Could not load map geometry — switching to Flags mode.",
    quizCountryOf: "Country {n} of {m}",
    quizLeft: "{k} left",
    quizHiddenNote: "{n} answered · Answers revealed at completion",
    quizInputPh: "Type country name…",
    quizInputPhJa: "国名を入力（日本語）…",
    btnSubmitNext: "Submit & next ↵",
    btnSkip: "Skip",
    btnFinishNow: "Finish now",
    finishConfirm: "{n} countries will count as unanswered.",
    finishConfirmYes: "Finish anyway",
    finishConfirmNo: "Keep going",
    findPrompt: "Find:",
    microstatesNote: "Territories shown by flag in Map mode (omitted in Click mode):",
    resultsTitle: "Quiz Complete",
    scoreCorrectPct: "{pct}% correct",
    scoreNotReached: "({n} not reached)",
    stampPassed: "MASTERED",
    stampFailed: "KEEP PRACTISING",
    btnPractiseMissed: "Practise missed ({n})",
    btnStudyWeakest: "Study {region} in Learn mode",
    btnCopySummary: "Copy summary",
    copiedSummary: "Copied!",
    btnDownloadCsv: "Download CSV",
    btnPlayAgain: "Play again",
    tabShowStats: "Show stats",
    tabShowAnswers: "Show all answers",
    ansAll: "All",
    ansMissed: "Missed",
    ansCorrect: "Correct",
    colFlag: "Flag",
    colYourAnswer: "Your answer",
    colCorrectAnswer: "Correct answer",
    colResult: "Result",
    skippedLabel: "skipped",
    unansweredLabel: "not reached",
    tileScore: "Score",
    tileAnswered: "Answered",
    tileAvgTime: "Avg / answer",
    tileTotalTime: "Total time",
    tileSkipped: "Skipped",
    whatStandsOut: "What stands out",
    byRegion: "By region",
    bySubRegion: "By sub-region",
    tagStrongest: "Strongest",
    tagNeedsWork: "Needs work",
    slowestAnswers: "Slowest answers",
    reviewMisses: "Review misses",
    btnShowAll: "Show all ({n})",
    lifetimeHistory: "Lifetime history",
    histGames: "Games",
    histAvg: "Average",
    histBest: "Best",
    histTrouble: "Trouble spots",
    btnClearHistory: "Clear history",
    confirmClearHistory: "Confirm clear?",
    learnTitle: "Learn the World",
    learnAllDone: "Every region mastered",
    learnFinalQuizBanner: "Course mastered! Take the final quiz now.",
    learnFinalQuizDesc: "Test everything you learned across the entire course in one final quiz.",
    btnTakeFinalQuizNow: "Take the final quiz now",
    learnMasteredCount: "{done}/{total} mastered",
    learnRegionTips: "Region study tips",
    learnLessons: "Lessons",
    learnLessonCountries: "{n} countries",
    learnBest: "best {pct}%",
    learnNotPassed: "not passed yet",
    learnNotStarted: "not started",
    learnRegionQuiz: "Regional Quiz",
    learnRegionLocked: "Pass all {n} lessons in {region} (80%+) to unlock.",
    learnRegionUnlocked: "Pass with 85%+ across all {n} active countries in {region}.",
    learnStartRegionQuiz: "Start regional quiz",
    btnResetLearn: "Reset learning progress",
    btnBackToLessons: "← Back to lessons",
    learnStudied: "studied",
    btnPrev: "← Previous",
    btnNext: "Next →",
    btnWholeLesson: "Show whole lesson",
    learnTestHeading: "Mini test (80% to pass)",
    learnTestHint: "",
    btnTakeMiniTest: "Take mini test",
    btnNextLesson: "Next lesson →",
    btnRetry: "Retry",
    btnReviewLesson: "Review lesson",
    learnModeMap: "Map course",
    learnModeFlags: "Flag course",
    learnTopicMap: "Map",
    learnTopicFlags: "Flags",
    learnTopicCapitals: "Capitals",
    learnTopicCurrencies: "Currencies",
    learnTopicDial: "Calling (+)",
    learnTopicLang: "Languages",
    learnTopicTld: "Domains",
    learnTopicDrive: "Driving",
    learnTopicSub: "Subregions",
    learnTopicUs: "US States",
    learnTopicAreaCodes: "US Area Codes",
    learnCapTitle: "Learn World Capitals",
    learnCurrTitle: "Learn World Currencies",
    learnDialTitle: "Learn Calling Codes",
    learnLangTitle: "Learn World Languages",
    learnTldTitle: "Learn Country Domains (.tld)",
    learnDriveTitle: "Learn Driving Side (L / R)",
    learnSubTitle: "Learn World Subregions",
    learnUsTitle: "Learn US States & Capitals",
    learnUsClickHint: "Click a state to inspect its capital city and memory tip.",
    learnAcTitle: "Learn US Area Codes",
    learnFlagTitle: "Learn World Flags",
    learnFlagTips: "Flag spotting tips",
    learnFlagGallery: "Region flags overview",
    learnHideNames: "Hide names (self-test)",
    learnHideNamesHint: "",
    learnFlagTestHint: "",
    learnClickToShow: "Click to expand",
    learnShowDetails: "Click to reveal details & tip",
    learnHideDetails: "Hide details",
    learnHideAnswers: "Hide answers & details (click to reveal)",
    learnClickRowReveal: "Click to reveal",
    learnDetailsHidden: "Details hidden — click to reveal",
    learnRevealAll: "Reveal all",
    learnHideAll: "Hide all",
    learnBackToLearn: "← Back to Learn",
    learnAcStateClickHint: "Click a state card to reveal its area codes and notes.",
    learnAcStatesTitle: "States & area codes",
    btnLearnFlags: "Learn flags →",
    profFlagLearn: "Flag learn progress",
    capTitle: "World Capitals",
    capTabCourse: "Course",
    capTabQuick: "Quick quiz",
    capStudyBtn: "Study",
    capTestBtn: "Take test",
    capRevealHint: "",
    capHideCapitals: "Hide capitals (self-test)",
    capScope: "Scope",
    capScopeAll: "All countries",
    capDirection: "Direction",
    capDirC2C: "Country → Capital",
    capDirCap2C: "Capital → Country",
    capDirMixed: "Mixed",
    capPromptC2C: "What is the capital of {country}?",
    capPromptCap2C: "{capital} is the capital of which country?",
    capInputPhCap: "Type capital city…",
    capInputPhCapJa: "首都名を入力…",
    capInputPhCountry: "Type country name…",
    capMissesTitle: "Misses to review",
    capBackCourse: "← Back to course",
    acTitle: "US Area Codes",
    acHowItWorksTitle: "How US area codes work",
    acHowItWorks: "North American Numbering Plan (NANP) area codes are 3-digit geographic prefixes. Original 1947 codes gave the fastest-to-dial low digits (like 212, 213, 312) to the largest cities, while modern overlays add new codes onto the exact same territory.",
    acTricksTitle: "Memory tricks",
    acTricks: [
      "Overlays share geography: once you anchor the primary city code, attach its overlays as a bundle.",
      "1947 originals put x1x in mega-cities (212 NYC, 312 Chicago, 213 LA) and x0x in single-code states (207 ME, 302 DE, 401 RI, 603 NH, 802 VT).",
      "Learn the 13 single-code states & territories first as immovable landmarks.",
      "Tie multi-code states to their major metro hubs before memorising rural splits.",
    ],
    acFlashcards: "Flashcards",
    acShowAnswer: "Show answer",
    acFormat: "Format",
    acFmtType: "Typing",
    acFmtMc: "Multiple choice",
    acFmtClick: "Click the map",
    acFmtMixed: "Mixed",
    acDirCode2State: "Code → State",
    acDirState2Code: "State → Code",
    acWeakSpots: "Focus on my weak spots",
    acWeakHint: "Unlocks once at least 5 area codes have been answered.",
    acPromptCode: "Which state or territory uses area code {code}?",
    acPromptState: "Name an area code in {state}",
    acClickPrompt: "Click the state for area code {code}",
    acInputPhState: "Type state name or 2-letter ID…",
    acInputPhCode: "Type 3-digit area code…",
    acAnalysisTitle: "Analysis",
    acReviewChips: "Codes to review",
    acResetBtn: "Reset area-code progress",
    acUsMapTitle: "Interactive US Map",
    acUsMapHint: "Click any state, DC, or territory to inspect its area codes.",
    acViewGeoMap: "US Map",
    acViewTileMap: "Tile Grid",
    currTitle: "World Currencies",
    currHideAnswers: "Hide currencies (self-test)",
    currDirC2Curr: "Country → Currency",
    currDirCurr2C: "Currency → Country",
    currPromptC2Curr: "What is the currency of {country}?",
    currPromptCurr2C: "Which country uses the {currency}?",
    currInputPhCurr: "Type currency name or 3-letter ISO code…",
    dialTitle: "Calling Codes & Languages",
    dialTrackDial: "Calling codes (+)",
    dialTrackLang: "Languages",
    dialTopic: "Topic",
    dialHideAnswers: "Hide codes & languages (self-test)",
    dialPromptDial: "What is the international calling code for {country}?",
    dialPromptLang: "What is a primary language of {country}?",
    dialInputPhDial: "Type dialing code (e.g. +81 or 81)…",
    dialInputPhLang: "Type language name…",
    geoTitleTld: "Internet Domains (.tld)",
    geoTitleDrive: "Driving Side (L / R)",
    geoTitleSub: "World Subregions",
    geoPromptC2Tld: "What is the country-code internet domain for {country}?",
    geoPromptTld2C: "Which country uses the internet domain {tld}?",
    geoInputPhTld: "Type domain (e.g. .jp or jp)…",
    geoDirC2Tld: "Country → Domain",
    geoDirTld2C: "Domain → Country",
    drivePrompt: "Which side of the road does traffic drive on in {country}?",
    driveLeft: "Left-hand (L)",
    driveRight: "Right-hand (R)",
    subPrompt: "Which world subregion is {country} located in?",
    usTitle: "US States & Capitals",
    usScopeAll: "All 50 states + DC",
    usDirS2Cap: "State → Capital",
    usDirCap2S: "Capital → State",
    usPromptS2Cap: "What is the capital of {state}?",
    usPromptCap2S: "{capital} is the capital of which US state?",
    usClickPrompt: "Click {state} on the US map (Capital: {capital})",
    usInputPhCap: "Type state capital…",
    usInputPhState: "Type US state name or 2-letter ID…",
    usResetBtn: "Reset US States progress",
    atlasTitle: "World Atlas Explorer",
    atlasSearchPh: "Search country, capital, currency, ISO or +dial code…",
    atlasAllWorld: "World",
    atlasRandomBtn: "Random country",
    atlasFocusSelected: "Zoom to country",
    atlasSelectPrompt: "Click any country on the map to view its details and memorization progress.",
    atlasStudyMap: "Study in Map Learn",
    atlasStudyFlag: "Study in Flag Learn",
    atlasFactCapital: "Capital city",
    atlasFactCurrency: "Currency",
    atlasFactDial: "Calling code",
    atlasFactLangs: "Language(s)",
    atlasFactDrive: "Driving side & lesson",
    atlasDriveLeft: "Left-hand traffic",
    atlasDriveRight: "Right-hand traffic",
    atlasFactTip: "Memory tip",
    atlasYourMemory: "App memorization progress",
    atlasNotTested: "Not tested yet",
    profileTitle: "Your Geography Profile",
    profOverview: "Overview",
    profByRegion: "Quiz accuracy by region",
    profLearn: "Learn mode progress",
    profTrouble: "Trouble countries",
    profRecent: "Recent games",
    profCapAc: "Capitals & US Area Codes",
    profGames: "Games",
    profAvg: "Average",
    profBest: "Best",
    profAnswered: "Answered",
    profAccuracy: "Accuracy",
    profSeen: "Countries seen",
    profMinutes: "Minutes played",
    profNoData: "No recorded data yet — complete a quiz to build your profile.",
    profDefaultName: "Explorer",
    profEditBtn: "Edit profile",
    profSaveBtn: "Save profile",
    profCancelBtn: "Cancel",
    profNameLabel: "Display name",
    profNamePh: "Enter your name…",
    profAvatarLabel: "Avatar",
    profUseHomeFlag: "Use home flag",
    profHomeLabel: "Home / favorite country",
    profHomeNone: "None selected",
    profBioLabel: "Study goal / bio",
    profBioPh: "e.g. Master all 7 regions…",
    profSwitchTitle: "Profiles & device sync",
    profNewBtn: "+ New profile",
    profNewPh: "New profile name…",
    profCreateBtn: "Create",
    profDeleteBtn: "Delete",
    profActiveTag: "Active",
    profExportJson: "Export .json",
    profImportJson: "Import .json",
    profCopySync: "Copy sync code",
    profCopiedSync: "Sync code copied!",
    profPastePh: "Paste WGS1: sync code…",
    profLoadSync: "Load code",
    profSyncHint: "Saved locally in your browser — works offline and on Netlify. Export JSON or copy a sync code to move your profile between devices.",
    profImportSuccess: "Profile imported and activated!",
    profImportError: "Invalid backup file or sync code.",
    profRankLv: "Lv.{lv}",
    profXpVal: "{xp} XP",
    profNextRank: "{left} XP to {next}",
    profMaxRank: "Max rank reached",
    profRank1: "Traveler",
    profRank2: "Cartographer",
    profRank3: "Navigator",
    profRank4: "Ambassador",
    profRank5: "Grand Atlas Master",
    close: "Close",
    satAttrib: "Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community",
    guideRestore: "Guide",
    accTitle: "Local Account",
    accSubtitle: "Simple browser account with auto-save (Netlify ready, no setup required)",
    accTabSignUp: "Sign up",
    accTabSignIn: "Sign in",
    accUsernameLabel: "Username",
    accUsernamePh: "e.g. geo_explorer",
    accUsernameHint: "3–32 chars: a-z, 0-9, ., _, -",
    accPasswordLabel: "Password",
    accPasswordPh: "At least 6 characters",
    accConfirmLabel: "Confirm password",
    accConfirmPh: "Re-enter password",
    accSignUpBtn: "Create account",
    accSignInBtn: "Sign in",
    accSignOutBtn: "Sign out",
    accSyncNowBtn: "Save now",
    accSyncedBadge: "Saved",
    accSyncingBadge: "Saving…",
    accSignedInAs: "Signed in as @{username}",
    accLastSynced: "Last saved at {time}",
    accErrUsername: "Username must be 3–32 characters using a-z, 0-9, ., _, or -.",
    accErrPassword: "Password must be between 6 and 64 characters.",
    accErrMismatch: "Passwords do not match.",
    accErrTaken: "That username is already taken. Try signing in instead.",
    accErrInvalidCreds: "Incorrect username or password.",
    accErrTooMany: "Too many attempts. Please wait a moment and try again.",
    accErrNetwork: "Storage error. Check browser storage settings and try again.",
    accErrGeneric: "Account action failed. Please try again.",
    accCreatedToast: "Account created and progress saved!",
    accSignedInToast: "Signed in and account progress loaded!",
    accNetlifyTitle: "Netlify Identity Account",
    accNetlifySubtitle: "Sign up or log in using the hosted Netlify Identity modal synced with your Netlify dashboard.",
    accNetlifySignUpBtn: "Sign Up (Netlify)",
    accNetlifyLogInBtn: "Log In (Netlify)",
    accNetlifyLocalToggle: "Or use offline browser account (no Netlify server required)",
    accNetlifyUnavailable: "Netlify Identity endpoint (/.netlify/identity) is only active when deployed on Netlify with Identity enabled. Use an offline browser account below for local preview.",
    accNetlifyBadge: "Netlify Identity",
    cardDuelTitle: "Live Speed Duel",
    cardDuelDesc: "1v1 or group race across Flags, Map, Capitals, Currencies, Calling, Languages, Domains, US States & Area Codes",
    btnDuelOpen: "Duel Arena",
    duelTitle: "Live Speed Duel",
    duelLead: "Race a friend or open challenger across any geography category — first to buzz in wins the round.",
    duelYourName: "Your display name",
    duelNamePh: "Enter nickname…",
    duelCreateCard: "Create a Duel Room",
    duelJoinCard: "Join a Friend's Room",
    duelModeLabel: "Game category",
    duelModeFlag: "Flags",
    duelModeMap: "World Map",
    duelModeCap: "Capitals",
    duelModeCurr: "Currencies",
    duelModeDial: "Calling (+)",
    duelModeLang: "Languages",
    duelModeTld: "Domains (.tld)",
    duelModeDrive: "Driving (L/R)",
    duelModeSub: "Subregions",
    duelModeUs: "US Capitals",
    duelModeAc: "US Area Codes",
    duelModeMixed: "All Categories Blitz",
    duelInputLabel: "Answer method",
    duelInputType: "Type name (fastest)",
    duelInputMc: "4-Choice tap",
    duelScopeLabel: "Region",
    duelScopeAll: "All World",
    duelRoundsLabel: "Rounds",
    duelVisibilityLabel: "Room access",
    duelPrivate: "Private (invite code)",
    duelPublic: "Open (public lobby)",
    duelCreateBtn: "Create Room",
    duelQuickMatchBtn: "Quick Match",
    duelCodePh: "Enter 6-char code (e.g. K7M2P9)…",
    duelJoinBtn: "Join Room",
    duelOpenRoomsTitle: "Open Rooms Waiting",
    duelNoOpenRooms: "No public rooms waiting right now — create one or start a Quick Match!",
    duelJoinOpenBtn: "Join",
    duelConnecting: "Connecting to live duel server…",
    duelConnected: "Live duel server connected",
    duelOffline: "Live duel server unavailable on this static host. Run the Node server or set VITE_DUEL_WS_URL to play real-time matches.",
    duelRetryConn: "Reconnect",
    duelRoomCode: "Room code",
    duelCopyCode: "Copy code",
    duelCopiedCode: "Copied!",
    duelCopyInvite: "Copy invite link",
    duelCopiedInvite: "Invite link copied!",
    duelPlayersTitle: "Players ({n}/6)",
    duelHostTag: "Host",
    duelReadyTag: "Ready",
    duelWaitingTag: "Waiting",
    duelYouTag: "You",
    duelReadyBtn: "Ready Up",
    duelUnreadyBtn: "Cancel Ready",
    duelStartBtn: "Start Duel",
    duelNeedOpponent: "Waiting for at least 1 opponent — share the room code or open another tab to duel!",
    duelLeaveBtn: "Leave Room",
    duelCountdownTitle: "Get Ready!",
    duelCountdownSub: "First player to answer correctly wins the round",
    duelRoundOf: "Round {n} of {total}",
    duelPromptFlag: "Who can name this flag first?",
    duelPromptMap: "What country is highlighted on the map?",
    duelPromptCap: "What is the capital city of {country}?",
    duelPromptCurr: "What currency does {country} use?",
    duelPromptDial: "What is the calling code (+) for {country}?",
    duelPromptLang: "Name a primary language spoken in {country}:",
    duelPromptTld: "Which country uses the web domain {tld}?",
    duelPromptDrive: "Which side of the road do cars drive on in {country}?",
    duelPromptSub: "Which UN subregion is {country} in?",
    duelPromptUs: "What is the capital of {state}?",
    duelPromptAc: "Which US state or territory uses area code {code}?",
    duelTypingHint: "{name} is typing…",
    duelInputPh: "Type country name and press Enter…",
    duelInputPhJa: "国名を入力して Enter…",
    duelInputPhCap: "Type capital city and press Enter…",
    duelInputPhCurr: "Type currency name or ISO code (e.g. JPY)…",
    duelInputPhDial: "Type calling code (e.g. +81 or 81)…",
    duelInputPhLang: "Type primary language…",
    duelInputPhSub: "Type UN subregion or click below…",
    duelInputPhUs: "Type state capital and press Enter…",
    duelInputPhAc: "Type US state name or 2-letter code…",
    duelSubmitBtn: "Submit",
    duelWrongCooldown: "Not quite — wait a moment!",
    duelRoundWonYou: "You won in {sec}s! ({answer})",
    duelRoundWonOther: "{winner} won in {sec}s! ({answer})",
    duelRoundTimeout: "Time's up! Answer: {answer}",
    duelScopeUsAuto: "All 50 States + DC / Territories",
    duelMatchWin: "Victory!",
    duelMatchTie: "Tie Match!",
    duelMatchDone: "Duel Complete",
    duelRoundLog: "Round Breakdown",
    duelRematchBtn: "Rematch",
    duelStatsWins: "Duel Wins",
    duelStatsPlayed: "Matches",
    duelStatsFastest: "Fastest Solve",
    duelStatsRounds: "Rounds Won",
    duelPts: "{n} pts",
  },
  ja: {
    appTitle: "世界国名クイズ",
    navBrand: "世界クイズ",
    navHomeClean: "ホーム",
    navHome: "← ホーム",
    navAtlas: "世界地図",
    navQuizzes: "クイズ",
    navMap: "地図",
    navFlags: "国旗",
    navLearn: "学習",
    navCapitals: "首都",
    navCurrencies: "通貨",
    navDialLang: "国際番号・言語",
    navCalling: "国番号 (+)",
    navLanguages: "言語",
    navDomains: "ドメイン",
    navDriving: "通行区分",
    navSubregions: "小地域",
    navUsStates: "米国州・州都",
    navAreaCodes: "市外局番",
    navDuel: "対戦",
    navAuth: "登録 / ログイン",
    authDialogTitle: "アカウント登録 / ログイン",
    navProfile: "記録",
    quizTypeMap: "世界地図",
    quizTypeFlags: "国旗",
    quizTypeCapitals: "首都",
    quizTypeCurrencies: "通貨",
    quizTypeDialLang: "国番号・言語",
    quizTypeDomains: "ドメイン (.tld)",
    quizTypeDriving: "通行区分 (左/右)",
    quizTypeSubregions: "小地域",
    quizTypeUsStates: "米国州・州都",
    quizTypeAreaCodes: "米国市外局番",
    btnBackToQuizzes: "← クイズ選択へ",
    leaveTitle: "クイズを中断しますか？進行状況は失われます。",
    leaveYes: "中断する",
    leaveKeep: "続ける",
    welcomeTitle: "世界地理スタジオ",
    welcomeLead: "",
    cardAtlasTitle: "インタラクティブ世界地図",
    cardAtlasDesc: "巨大マップ · 国をクリックして首都・通貨・言語・暗記状況を確認",
    cardMapTitle: "世界地図クイズ",
    cardMapDesc: "イラスト・衛星写真 · 入力＆クリック形式",
    cardFlagTitle: "世界の国旗",
    cardFlagDesc: "地域を自由に選んで国旗を学習・出題",
    cardCapTitle: "世界の首都",
    cardCapDesc: "国名 ↔ 首都の両方向クイズと地域別レッスン",
    cardCurrTitle: "世界の通貨",
    cardCurrDesc: "通貨名・ISOコード・記号を地域別レッスンで暗記",
    cardDialTitle: "国際電話番号・公用語",
    cardDialDesc: "国番号（+）と主要言語を地域別に学習・テスト",
    cardTldTitle: "インターネットドメイン (.tld)",
    cardTldDesc: ".jp や .ch、.za、.uk など国のトップレベルドメインを暗記",
    cardDriveTitle: "通行区分（左側 / 右側）",
    cardDriveDesc: "世界197か国の車両通行帯（左側・右側通行）を地域別にマスター",
    cardSubTitle: "世界の小地域区分",
    cardSubDesc: "22の地理的小地域（UN区分）ごとに世界の国々を分類・学習",
    cardUsTitle: "米国の州・州都",
    cardUsDesc: "全50州＋DCの州都と位置を米国マップ・4択・入力でマスター",
    cardAcTitle: "米国市外局番",
    cardAcDesc: "米国マップ＆全50州・DC・領土の3桁局番",
    cardProfileTitle: "学習プロフィール",
    cardProfileDesc: "通算正答率・苦手な国・習得進捗・履歴",
    btnQuiz: "クイズ",
    btnLearn: "学習",
    btnOpen: "開く",
    btnExplore: "地図を開く",
    masteredProgress: "{done}/{total} レッスン習得",
    startMapTitle: "世界国名クイズ",
    startMapLead: "",
    startFlagTitle: "世界国旗クイズ",
    startFlagLead: "",
    optLang: "言語",
    optGame: "出題形式",
    optType: "国名を入力",
    optClick: "地図をクリック",
    optMapStyle: "地図スタイル",
    optIllustrated: "イラスト",
    optSatellite: "衛星写真",
    optRegions: "地域",
    optSelectAll: "すべて",
    optSelectNone: "解除",
    countriesSelected: "{n} か国を選択中",
    optList: "対象国リスト",
    list193: "国連加盟国 (193)",
    list195: "+ バチカン・パレスチナ (195)",
    list197: "+ 台湾・コソボ (197)",
    optCount: "出題数",
    countAll: "すべて",
    optPrioritize: "過去に間違えた国を優先する",
    btnStartQuiz: "クイズ開始",
    mapLoading: "世界地図データを読み込み中…",
    mapReady: "世界地図の準備完了",
    mapFailed: "地図を読み込めませんでした。国旗モードに切り替えます。",
    quizCountryOf: "{n} / {m} 問目",
    quizLeft: "残り {k}",
    quizHiddenNote: "{n} 問回答済み · 正誤は終了後に発表",
    quizInputPh: "国名を入力…",
    quizInputPhJa: "国名を入力（日本語）…",
    btnSubmitNext: "回答して次へ ↵",
    btnSkip: "スキップ",
    btnFinishNow: "今すぐ終了",
    finishConfirm: "残り {n} か国は未回答になります。",
    finishConfirmYes: "終了する",
    finishConfirmNo: "続ける",
    findPrompt: "探す国:",
    microstatesNote: "地図モードでは国旗表示（クリック形式では除外）:",
    resultsTitle: "クイズ結果",
    scoreCorrectPct: "正答率 {pct}%",
    scoreNotReached: "（未回答 {n}）",
    stampPassed: "合格 MASTERED",
    stampFailed: "要復習",
    btnPractiseMissed: "間違えた {n} 問を復習",
    btnStudyWeakest: "学習モードで{region}を復習",
    btnCopySummary: "結果をコピー",
    copiedSummary: "コピーしました",
    btnDownloadCsv: "CSVダウンロード",
    btnPlayAgain: "もう一度",
    tabShowStats: "詳細分析",
    tabShowAnswers: "全回答を見る",
    ansAll: "すべて",
    ansMissed: "不正解",
    ansCorrect: "正解",
    colFlag: "国旗",
    colYourAnswer: "あなたの回答",
    colCorrectAnswer: "正解",
    colResult: "判定",
    skippedLabel: "スキップ",
    unansweredLabel: "未回答",
    tileScore: "正答率",
    tileAnswered: "回答数",
    tileAvgTime: "平均時間",
    tileTotalTime: "合計時間",
    tileSkipped: "スキップ",
    whatStandsOut: "分析ハイライト",
    byRegion: "地域別の正答率",
    bySubRegion: "小地域別の正答率",
    tagStrongest: "得意",
    tagNeedsWork: "要復習",
    slowestAnswers: "時間がかかった問題",
    reviewMisses: "間違えた国を復習",
    btnShowAll: "すべて表示 ({n})",
    lifetimeHistory: "通算記録",
    histGames: "プレイ回数",
    histAvg: "平均正答率",
    histBest: "最高記録",
    histTrouble: "苦手な国",
    btnClearHistory: "履歴を消去",
    confirmClearHistory: "本当に消去？",
    learnTitle: "地域別レッスン",
    learnAllDone: "全地域マスター完了",
    learnFinalQuizBanner: "コースをすべてマスターしました！今すぐ最終クイズに挑戦しよう。",
    learnFinalQuizDesc: "コース全体の内容をまとめた最終クイズに挑戦できます。",
    btnTakeFinalQuizNow: "今すぐ最終クイズを受ける",
    learnMasteredCount: "{done}/{total} 習得",
    learnRegionTips: "地域の覚え方ヒント",
    learnLessons: "レッスン一覧",
    learnLessonCountries: "{n} か国",
    learnBest: "最高 {pct}%",
    learnNotPassed: "未合格",
    learnNotStarted: "未挑戦",
    learnRegionQuiz: "地域まとめテスト",
    learnRegionLocked: "{region}の全 {n} レッスンを80%以上で合格すると解放されます。",
    learnRegionUnlocked: "{region}の有効な全 {n} か国から出題（85%以上で合格）。",
    learnStartRegionQuiz: "地域テストを始める",
    btnResetLearn: "学習記録をリセット",
    btnBackToLessons: "← レッスン一覧へ",
    learnStudied: "確認済み",
    btnPrev: "← 前へ",
    btnNext: "次へ →",
    btnWholeLesson: "全体を表示",
    learnTestHeading: "ミニテスト（80%で合格）",
    learnTestHint: "",
    btnTakeMiniTest: "ミニテストを受ける",
    btnNextLesson: "次のレッスン →",
    btnRetry: "再挑戦",
    btnReviewLesson: "レッスンを見直す",
    learnModeMap: "地図コース",
    learnModeFlags: "国旗コース",
    learnTopicMap: "地図",
    learnTopicFlags: "国旗",
    learnTopicCapitals: "首都",
    learnTopicCurrencies: "通貨",
    learnTopicDial: "国番号 (+)",
    learnTopicLang: "言語",
    learnTopicTld: "ドメイン",
    learnTopicDrive: "通行区分",
    learnTopicSub: "小地域",
    learnTopicUs: "米国州・州都",
    learnTopicAreaCodes: "米国市外局番",
    learnCapTitle: "世界の首都レッスン",
    learnCurrTitle: "世界の通貨レッスン",
    learnDialTitle: "国際電話番号レッスン",
    learnLangTitle: "世界の言語レッスン",
    learnTldTitle: "ドメイン (.tld) レッスン",
    learnDriveTitle: "通行区分（左/右）レッスン",
    learnSubTitle: "世界の小地域レッスン",
    learnUsTitle: "米国の州・州都レッスン",
    learnUsClickHint: "州をクリックすると州都と覚え方ヒントが表示されます。",
    learnAcTitle: "米国市外局番レッスン",
    learnFlagTitle: "世界の国旗レッスン",
    learnFlagTips: "国旗の見分け方ヒント",
    learnFlagGallery: "この地域の国旗一覧",
    learnHideNames: "国名を隠してセルフチェック",
    learnHideNamesHint: "",
    learnFlagTestHint: "",
    learnClickToShow: "クリックして開く",
    learnShowDetails: "クリックして詳細・ヒントを見る",
    learnHideDetails: "詳細を隠す",
    learnHideAnswers: "答え・詳細を隠す（クリックで表示）",
    learnClickRowReveal: "クリックで表示",
    learnDetailsHidden: "詳細は非表示 — クリックして表示",
    learnRevealAll: "すべて表示",
    learnHideAll: "すべて隠す",
    learnBackToLearn: "← 学習へ戻る",
    learnAcStateClickHint: "州カードをクリックすると市外局番と覚え方が表示されます。",
    learnAcStatesTitle: "州と市外局番",
    btnLearnFlags: "国旗レッスンへ →",
    profFlagLearn: "国旗レッスンの進捗",
    capTitle: "世界の首都",
    capTabCourse: "コース",
    capTabQuick: "クイッククイズ",
    capStudyBtn: "暗記する",
    capTestBtn: "テスト",
    capRevealHint: "",
    capHideCapitals: "首都名を隠してセルフチェック",
    capScope: "出題範囲",
    capScopeAll: "すべての国",
    capDirection: "出題方向",
    capDirC2C: "国名 → 首都",
    capDirCap2C: "首都 → 国名",
    capDirMixed: "ミックス",
    capPromptC2C: "{country} の首都は？",
    capPromptCap2C: "{capital} が首都の国は？",
    capInputPhCap: "首都名を入力…",
    capInputPhCapJa: "首都名を入力…",
    capInputPhCountry: "国名を入力…",
    capMissesTitle: "間違えた問題",
    capBackCourse: "← コースに戻る",
    acTitle: "アメリカの市外局番",
    acHowItWorksTitle: "米国の市外局番の仕組み",
    acHowItWorks: "北米電話番号計画（NANP）の3桁の市外局番です。1947年当初は、回転ダイヤルで回しやすい小さな数字（212や312、213など）が大都市に割り当てられました。現在は同じ地域に新しい局番を重ねるオーバーレイ方式が主流です。",
    acTricksTitle: "覚え方のコツ",
    acTricks: [
      "オーバーレイは地域を共有します。主要都市の番号を軸にセットで覚えましょう。",
      "1947年のオリジナル番号は、大都市が x1x（212 NY、312 シカゴ、213 LA）、単一州が x0x（207 ME、302 DE、401 RI、603 NH、802 VT）でした。",
      "まずは1州1局番の13の州・地域をアンカーとして押さえましょう。",
      "複数局番の州は、主要都市の代表番号から広げていくと覚えやすくなります。",
    ],
    acFlashcards: "フラッシュカード",
    acShowAnswer: "答えを見る",
    acFormat: "出題形式",
    acFmtType: "入力",
    acFmtMc: "4択",
    acFmtClick: "地図クリック",
    acFmtMixed: "ミックス",
    acDirCode2State: "局番 → 州",
    acDirState2Code: "州 → 局番",
    acWeakSpots: "苦手な局番を優先する",
    acWeakHint: "5つ以上の局番に回答すると解放されます。",
    acPromptCode: "市外局番 {code} はどの州・地域？",
    acPromptState: "{state} の市外局番を1つ入力",
    acClickPrompt: "市外局番 {code} の州をクリック",
    acInputPhState: "州名または2文字コードを入力…",
    acInputPhCode: "3桁の数字を入力…",
    acAnalysisTitle: "結果分析",
    acReviewChips: "要復習の局番",
    acResetBtn: "市外局番の記録をリセット",
    acUsMapTitle: "アメリカ合衆国マップ",
    acUsMapHint: "州・DC・米国領土をクリックすると市外局番が表示されます。",
    acViewGeoMap: "米国地図",
    acViewTileMap: "タイル図",
    currTitle: "世界の通貨",
    currHideAnswers: "通貨を隠してセルフチェック",
    currDirC2Curr: "国名 → 通貨",
    currDirCurr2C: "通貨 → 国名",
    currPromptC2Curr: "{country} の通貨は？",
    currPromptCurr2C: "{currency} を使っている国は？",
    currInputPhCurr: "通貨名または3文字ISOコードを入力…",
    dialTitle: "国際電話番号・公用語",
    dialTrackDial: "国際電話番号 (+)",
    dialTrackLang: "主要言語",
    dialTopic: "出題テーマ",
    dialHideAnswers: "番号と言語を隠してセルフチェック",
    dialPromptDial: "{country} の国際電話番号は？",
    dialPromptLang: "{country} の主な言語は？",
    dialInputPhDial: "国番号を入力（例: +81 や 81）…",
    dialInputPhLang: "言語名を入力…",
    geoTitleTld: "インターネットドメイン (.tld)",
    geoTitleDrive: "通行区分（左側 / 右側）",
    geoTitleSub: "世界の小地域区分",
    geoPromptC2Tld: "{country} の国別ドメイン（ccTLD）は？",
    geoPromptTld2C: "ドメイン {tld} を使っている国は？",
    geoInputPhTld: "ドメインを入力（例: .jp または jp）…",
    geoDirC2Tld: "国名 → ドメイン",
    geoDirTld2C: "ドメイン → 国名",
    drivePrompt: "{country} の車両通行区分はどちら？",
    driveLeft: "左側通行 (L)",
    driveRight: "右側通行 (R)",
    subPrompt: "{country} が属する小地域はどれ？",
    usTitle: "米国の州・州都",
    usScopeAll: "全50州 + ワシントンD.C.",
    usDirS2Cap: "州名 → 州都",
    usDirCap2S: "州都 → 州名",
    usPromptS2Cap: "{state} の州都は？",
    usPromptCap2S: "{capital} が州都の州はどれ？",
    usClickPrompt: "米国地図で {state} をクリック（州都: {capital}）",
    usInputPhCap: "州都名を入力…",
    usInputPhState: "州名または2文字コードを入力…",
    usResetBtn: "米国州・州都の記録をリセット",
    atlasTitle: "世界地図エクスプローラー",
    atlasSearchPh: "国名・首都・通貨・ISO・+国番号で検索…",
    atlasAllWorld: "世界全体",
    atlasRandomBtn: "ランダムに表示",
    atlasFocusSelected: "この国にズーム",
    atlasSelectPrompt: "地図上の国をクリックすると、詳細情報と暗記進捗が表示されます。",
    atlasStudyMap: "地図レッスンで学ぶ",
    atlasStudyFlag: "国旗レッスンで学ぶ",
    atlasFactCapital: "首都",
    atlasFactCurrency: "通貨",
    atlasFactDial: "国際電話番号",
    atlasFactLangs: "主な言語",
    atlasFactDrive: "通行区分・レッスン",
    atlasDriveLeft: "左側通行",
    atlasDriveRight: "右側通行",
    atlasFactTip: "覚え方ヒント",
    atlasYourMemory: "アプリ内の暗記進捗",
    atlasNotTested: "未テスト",
    profileTitle: "地理学習プロフィール",
    profOverview: "概要",
    profByRegion: "地域別の正答率",
    profLearn: "学習モードの進捗",
    profTrouble: "苦手な国",
    profRecent: "最近のクイズ",
    profCapAc: "首都・米国市外局番の記録",
    profGames: "プレイ回数",
    profAvg: "平均正答率",
    profBest: "最高正答率",
    profAnswered: "総回答数",
    profAccuracy: "通算正答率",
    profSeen: "出題済みの国",
    profMinutes: "合計時間（分）",
    profNoData: "まだ記録がありません。クイズを完了するとここに集計されます。",
    profDefaultName: "探検家",
    profEditBtn: "プロフィール編集",
    profSaveBtn: "保存",
    profCancelBtn: "キャンセル",
    profNameLabel: "表示名",
    profNamePh: "名前を入力…",
    profAvatarLabel: "アバター",
    profUseHomeFlag: "出身国の国旗",
    profHomeLabel: "出身国・お気に入りの国",
    profHomeNone: "未設定",
    profBioLabel: "学習目標・ひとこと",
    profBioPh: "例: 全7地域をマスターする…",
    profSwitchTitle: "プロフィール切替・引き継ぎ",
    profNewBtn: "+ 新しいプロフィール",
    profNewPh: "新しい名前…",
    profCreateBtn: "作成",
    profDeleteBtn: "削除",
    profActiveTag: "使用中",
    profExportJson: ".json を書き出す",
    profImportJson: ".json を読み込む",
    profCopySync: "引き継ぎコードをコピー",
    profCopiedSync: "コピーしました！",
    profPastePh: "WGS1: 引き継ぎコードを貼り付け…",
    profLoadSync: "読み込む",
    profSyncHint: "ブラウザ内に保存されるためNetlifyでもそのまま動作します。JSON書き出しや引き継ぎコードで別端末へ移行できます。",
    profImportSuccess: "プロフィールを読み込みました！",
    profImportError: "無効なバックアップまたはコードです。",
    profRankLv: "Lv.{lv}",
    profXpVal: "{xp} XP",
    profNextRank: "{next} まであと {left} XP",
    profMaxRank: "最高ランク到達",
    profRank1: "旅人",
    profRank2: "地図製作者",
    profRank3: "航海士",
    profRank4: "大使",
    profRank5: "世界地図マスター",
    close: "閉じる",
    satAttrib: "Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community",
    guideRestore: "ガイド",
    accTitle: "ローカルアカウント",
    accSubtitle: "設定不要・Netlifyでそのまま使えるブラウザ保存アカウント",
    accTabSignUp: "新規登録",
    accTabSignIn: "ログイン",
    accUsernameLabel: "ユーザー名",
    accUsernamePh: "例: geo_explorer",
    accUsernameHint: "3〜32文字（英小文字・数字・. _ -）",
    accPasswordLabel: "パスワード",
    accPasswordPh: "6文字以上",
    accConfirmLabel: "パスワード（確認）",
    accConfirmPh: "もう一度入力",
    accSignUpBtn: "アカウント作成",
    accSignInBtn: "ログイン",
    accSignOutBtn: "ログアウト",
    accSyncNowBtn: "今すぐ保存",
    accSyncedBadge: "保存済み",
    accSyncingBadge: "保存中…",
    accSignedInAs: "@{username} でログイン中",
    accLastSynced: "最終保存: {time}",
    accErrUsername: "ユーザー名は3〜32文字の英小文字・数字・. _ - のみ使用できます。",
    accErrPassword: "パスワードは6〜64文字で入力してください。",
    accErrMismatch: "パスワードが一致しません。",
    accErrTaken: "このユーザー名は既に使われています。ログインをお試しください。",
    accErrInvalidCreds: "ユーザー名またはパスワードが正しくありません。",
    accErrTooMany: "試行回数が多すぎます。少し待ってから再度お試しください。",
    accErrNetwork: "ブラウザ保存エラーが発生しました。ストレージ設定を確認して再試行してください。",
    accErrGeneric: "アカウント処理に失敗しました。もう一度お試しください。",
    accCreatedToast: "アカウントを作成し、記録を保存しました！",
    accSignedInToast: "ログインし、アカウントの記録を読み込みました！",
    accNetlifyTitle: "Netlify Identity アカウント",
    accNetlifySubtitle: "Netlifyダッシュボードと連携した公式モーダルで新規登録・ログインします。",
    accNetlifySignUpBtn: "新規登録 (Netlify)",
    accNetlifyLogInBtn: "ログイン (Netlify)",
    accNetlifyLocalToggle: "またはオフラインのブラウザアカウントを使う",
    accNetlifyUnavailable: "Netlify Identity (/.netlify/identity) はNetlifyへデプロイしIdentityを有効化すると動作します。プレビュー環境では下のブラウザアカウントをご利用ください。",
    accNetlifyBadge: "Netlify Identity",
    cardDuelTitle: "リアルタイム早押し対戦",
    cardDuelDesc: "国旗・世界地図・首都・通貨・電話番号・言語・ドメイン・米国の州都＆市外局番まで全ジャンル対応",
    btnDuelOpen: "対戦ロビーへ",
    duelTitle: "早押しスピード対戦",
    duelLead: "友達や他プレイヤーと全ジャンルで早押し競争 — 一番早く正解した人がラウンドを獲得！",
    duelYourName: "プレイヤー名",
    duelNamePh: "ニックネームを入力…",
    duelCreateCard: "対戦ルームを作る",
    duelJoinCard: "友達のルームに参加",
    duelModeLabel: "出題カテゴリー",
    duelModeFlag: "国旗",
    duelModeMap: "世界地図",
    duelModeCap: "首都",
    duelModeCurr: "通貨",
    duelModeDial: "国際電話番号",
    duelModeLang: "公用語・言語",
    duelModeTld: "ドメイン (.tld)",
    duelModeDrive: "通行区分 (L/R)",
    duelModeSub: "世界の下位区分",
    duelModeUs: "米国の州都",
    duelModeAc: "米国市外局番",
    duelModeMixed: "全ジャンルミックス",
    duelInputLabel: "回答形式",
    duelInputType: "タイピング早押し",
    duelInputMc: "4択早押し",
    duelScopeLabel: "出題地域",
    duelScopeAll: "全世界",
    duelRoundsLabel: "ラウンド数",
    duelVisibilityLabel: "公開設定",
    duelPrivate: "非公開（招待コード）",
    duelPublic: "公開ロビー",
    duelCreateBtn: "ルーム作成",
    duelQuickMatchBtn: "クイックマッチ",
    duelCodePh: "6桁コードを入力（例: K7M2P9）…",
    duelJoinBtn: "参加する",
    duelOpenRoomsTitle: "参加待ちの公開ルーム",
    duelNoOpenRooms: "現在待機中の公開ルームはありません。新しく作るかクイックマッチをお試しください。",
    duelJoinOpenBtn: "参加",
    duelConnecting: "対戦サーバーに接続中…",
    duelConnected: "リアルタイム対戦サーバー接続済み",
    duelOffline: "この静的ホスティング環境ではリアルタイムサーバーに接続できません。Nodeサーバーを起動するか VITE_DUEL_WS_URL を設定してください。",
    duelRetryConn: "再接続",
    duelRoomCode: "ルームコード",
    duelCopyCode: "コードをコピー",
    duelCopiedCode: "コピー完了！",
    duelCopyInvite: "招待リンクをコピー",
    duelCopiedInvite: "招待リンクをコピー！",
    duelPlayersTitle: "参加者 ({n}/6)",
    duelHostTag: "ホスト",
    duelReadyTag: "準備完了",
    duelWaitingTag: "待機中",
    duelYouTag: "あなた",
    duelReadyBtn: "準備完了にする",
    duelUnreadyBtn: "準備解除",
    duelStartBtn: "対戦スタート",
    duelNeedOpponent: "対戦相手を待っています — コードを共有するか別タブで開いて対戦できます。",
    duelLeaveBtn: "退出",
    duelCountdownTitle: "まもなく開始！",
    duelCountdownSub: "先に正解したプレイヤーがラウンドを獲得します",
    duelRoundOf: "第 {n} / {total} 問",
    duelPromptFlag: "この国旗を誰よりも早く当てよう！",
    duelPromptMap: "地図でハイライトされている国は？",
    duelPromptCap: "{country} の首都はどこ？",
    duelPromptCurr: "{country} の通貨は？",
    duelPromptDial: "{country} の国際電話番号（+）は？",
    duelPromptLang: "{country} で主に話されている言語は？",
    duelPromptTld: "ドメイン {tld} を使っている国は？",
    duelPromptDrive: "{country} の自動車は左側・右側どちらを通行する？",
    duelPromptSub: "{country} はどの国連地域区分に属する？",
    duelPromptUs: "{state} の州都はどこ？",
    duelPromptAc: "市外局番 {code} を使っている米国の州・地域は？",
    duelTypingHint: "{name} が入力中…",
    duelInputPh: "国名を入力して Enter…",
    duelInputPhJa: "国名を入力して Enter…",
    duelInputPhCap: "首都名を入力して Enter…",
    duelInputPhCurr: "通貨名または3桁コード（例: JPY）を入力…",
    duelInputPhDial: "国番号を入力（例: +81 や 81）…",
    duelInputPhLang: "言語名を入力して Enter…",
    duelInputPhSub: "地域区分名を入力…",
    duelInputPhUs: "米国の州都名を入力して Enter…",
    duelInputPhAc: "州名または2文字コード（例: CA）を入力…",
    duelSubmitBtn: "回答",
    duelWrongCooldown: "不正解 — 少し待って再挑戦！",
    duelRoundWonYou: "あなたが {sec}秒 で先取！（{answer}）",
    duelRoundWonOther: "{winner} が {sec}秒 で先取！（{answer}）",
    duelRoundTimeout: "時間切れ！正解: {answer}",
    duelScopeUsAuto: "全米50州・DC・領土",
    duelMatchWin: "優勝！",
    duelMatchTie: "引き分け！",
    duelMatchDone: "対戦終了",
    duelRoundLog: "ラウンド別結果",
    duelRematchBtn: "もう一度対戦",
    duelStatsWins: "勝利数",
    duelStatsPlayed: "対戦数",
    duelStatsFastest: "最速正解",
    duelStatsRounds: "獲得ラウンド",
    duelPts: "{n} pt",
  },
};

export function t(key: string, lang: Lang, vars?: Record<string, string | number>): string {
  const dict = T[lang];
  const fallback = T.en;
  const raw = dict[key] ?? fallback[key] ?? key;
  let val = typeof raw === "string" ? raw : String(raw);
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      val = val.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }
  return val;
}

export function tList(key: string, lang: Lang): string[] {
  const raw = T[lang][key] ?? T.en[key];
  return Array.isArray(raw) ? raw : [];
}

export function applyLangToDom(root: HTMLElement | Document, lang: Lang): void {
  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key, lang);
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key, lang);
  });
  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-i18n-ph]").forEach((el) => {
    const key = el.getAttribute("data-i18n-ph");
    if (key) el.placeholder = t(key, lang);
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.title = t(key, lang);
  });
}
