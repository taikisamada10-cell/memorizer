import {
  DEFAULT_CHARACTER_AVATAR,
  encodeCharacterCode,
  sanitizeCharacterConfig,
} from "./avatarCharacter";
import type {
  CharacterAvatarConfig,
  CourseProgress,
  DuelStats,
  GdpFilter,
  HistoryData,
  Lang,
  LearnProgress,
  ListMode,
  MapStyle,
  PairStats,
  ProfileDataBundle,
  ProfileMeta,
  ProfileSnapshot,
  RegionId,
  StartPrefs,
} from "./types";

export const ALL_REGIONS: RegionId[] = [
  "Africa",
  "Asia",
  "Europe",
  "North America",
  "South America",
  "Caribbean",
  "Oceania",
];

const mutationListeners = new Set<() => void>();
let suppressMutationNotify = false;

export function subscribeStorageMutations(cb: () => void): () => void {
  mutationListeners.add(cb);
  return () => {
    mutationListeners.delete(cb);
  };
}

function notifyStorageMutation(): void {
  if (suppressMutationNotify) return;
  for (const cb of mutationListeners) {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  }
}

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore storage quota/privacy errors
  }
}

function lsJson<T>(key: string, fallback: T): T {
  const raw = lsGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getStoredLang(): Lang {
  return lsGet("quizLang") === "ja" ? "ja" : "en";
}

export function setStoredLang(lang: Lang): void {
  lsSet("quizLang", lang);
  notifyStorageMutation();
}

export function getStoredMapStyle(): MapStyle {
  return lsGet("countryQuizMapStyle") === "satellite" ? "satellite" : "illustrated";
}

export function setStoredMapStyle(style: MapStyle): void {
  lsSet("countryQuizMapStyle", style);
  notifyStorageMutation();
}

export function getStoredListMode(): ListMode {
  const v = lsGet("countryListMode");
  return v === "193" || v === "195" || v === "197" ? v : "197";
}

export function setStoredListMode(mode: ListMode): void {
  lsSet("countryListMode", mode);
  notifyStorageMutation();
}

export function getStartPrefs(): StartPrefs {
  const saved = lsJson<Partial<StartPrefs>>("countryQuizStartV1", {
    game: "type",
    flagGame: "type",
    regions: [...ALL_REGIONS],
    gdpFilter: "all",
    count: 25,
    prioritizeMissed: false,
  });
  const gdpFilter: GdpFilter =
    saved.gdpFilter === 1 || saved.gdpFilter === 2 || saved.gdpFilter === 3
      ? saved.gdpFilter
      : "all";
  return {
    game: saved.game === "click" || saved.game === "mc" ? saved.game : "type",
    flagGame: saved.flagGame === "mc" ? "mc" : "type",
    regions: Array.isArray(saved.regions)
      ? saved.regions.filter((r): r is RegionId => ALL_REGIONS.includes(r as RegionId))
      : [...ALL_REGIONS],
    gdpFilter,
    count: typeof saved.count === "number" ? saved.count : 25,
    prioritizeMissed: Boolean(saved.prioritizeMissed),
  };
}

export function saveStartPrefs(prefs: StartPrefs): void {
  lsSet("countryQuizStartV1", JSON.stringify(prefs));
  notifyStorageMutation();
}

export function getHistory(): HistoryData {
  const data = lsJson<Partial<HistoryData>>("countryQuizHistoryV1", {
    games: [],
    countries: {},
  });
  return {
    games: Array.isArray(data.games) ? data.games : [],
    countries: data.countries && typeof data.countries === "object" ? data.countries : {},
  };
}

export function saveHistory(data: HistoryData): void {
  lsSet("countryQuizHistoryV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearHistoryStorage(): void {
  lsSet("countryQuizHistoryV1", JSON.stringify({ games: [], countries: {} }));
  notifyStorageMutation();
}

export function getLearnProgress(): LearnProgress {
  const data = lsJson<Partial<LearnProgress>>("countryQuizLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveLearnProgress(data: LearnProgress): void {
  lsSet("countryQuizLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearLearnProgress(): void {
  lsSet("countryQuizLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  notifyStorageMutation();
}

export function getFlagLearnProgress(): LearnProgress {
  const data = lsJson<Partial<LearnProgress>>("flagQuizLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveFlagLearnProgress(data: LearnProgress): void {
  lsSet("flagQuizLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearFlagLearnProgress(): void {
  lsSet("flagQuizLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  notifyStorageMutation();
}

export function getCapitalsLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("capitalsLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveCapitalsLearn(data: CourseProgress): void {
  lsSet("capitalsLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getCapitalsStats(): PairStats {
  return lsJson<PairStats>("capitalsStatsV1", {});
}

export function saveCapitalsStats(data: PairStats): void {
  lsSet("capitalsStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearCapitalsProgress(): void {
  lsSet("capitalsLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("capitalsStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getAreaCodeLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("areaCodeLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveAreaCodeLearn(data: CourseProgress): void {
  lsSet("areaCodeLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getAreaCodeStats(): PairStats {
  return lsJson<PairStats>("areaCodeStatsV1", {});
}

export function saveAreaCodeStats(data: PairStats): void {
  lsSet("areaCodeStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearAreaCodeProgress(): void {
  lsSet("areaCodeLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("areaCodeStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getCurrencyLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("currencyLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveCurrencyLearn(data: CourseProgress): void {
  lsSet("currencyLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getCurrencyStats(): PairStats {
  return lsJson<PairStats>("currencyStatsV1", {});
}

export function saveCurrencyStats(data: PairStats): void {
  lsSet("currencyStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearCurrencyProgress(): void {
  lsSet("currencyLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("currencyStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getDialLangLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("dialLangLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveDialLangLearn(data: CourseProgress): void {
  lsSet("dialLangLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getDialLangStats(): PairStats {
  return lsJson<PairStats>("dialLangStatsV1", {});
}

export function saveDialLangStats(data: PairStats): void {
  lsSet("dialLangStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearDialLangProgress(): void {
  lsSet("dialLangLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("dialLangStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getGeoFactsLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("geoFactsLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveGeoFactsLearn(data: CourseProgress): void {
  lsSet("geoFactsLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getGeoFactsStats(): PairStats {
  return lsJson<PairStats>("geoFactsStatsV1", {});
}

export function saveGeoFactsStats(data: PairStats): void {
  lsSet("geoFactsStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearGeoFactsProgress(): void {
  lsSet("geoFactsLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("geoFactsStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getUsStatesLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("usStatesLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveUsStatesLearn(data: CourseProgress): void {
  lsSet("usStatesLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getUsStatesStats(): PairStats {
  return lsJson<PairStats>("usStatesStatsV1", {});
}

export function saveUsStatesStats(data: PairStats): void {
  lsSet("usStatesStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearUsStatesProgress(): void {
  lsSet("usStatesLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("usStatesStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getBonesLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("bonesLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveBonesLearn(data: CourseProgress): void {
  lsSet("bonesLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getBonesStats(): PairStats {
  return lsJson<PairStats>("bonesStatsV1", {});
}

export function saveBonesStats(data: PairStats): void {
  lsSet("bonesStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearBonesProgress(): void {
  lsSet("bonesLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("bonesStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getMusclesLearn(): CourseProgress {
  const data = lsJson<Partial<CourseProgress>>("musclesLearnV1", {
    lessons: {},
    regions: {},
  });
  return {
    lessons: data.lessons && typeof data.lessons === "object" ? data.lessons : {},
    regions: data.regions && typeof data.regions === "object" ? data.regions : {},
  };
}

export function saveMusclesLearn(data: CourseProgress): void {
  lsSet("musclesLearnV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function getMusclesStats(): PairStats {
  return lsJson<PairStats>("musclesStatsV1", {});
}

export function saveMusclesStats(data: PairStats): void {
  lsSet("musclesStatsV1", JSON.stringify(data));
  notifyStorageMutation();
}

export function clearMusclesProgress(): void {
  lsSet("musclesLearnV1", JSON.stringify({ lessons: {}, regions: {} }));
  lsSet("musclesStatsV1", JSON.stringify({}));
  notifyStorageMutation();
}

export function getGuideOff(): boolean {
  return lsGet("guideOff") === "1";
}

export function setGuideOff(off: boolean): void {
  lsSet("guideOff", off ? "1" : "0");
}

export const PROFILE_AVATARS = ["🌍", "🧭", "🗺️", "✈️", "⛵", "🏔️", "🏛️", "🎓"];
const PROFILES_KEY = "worldGeoProfilesV1";

interface ProfilesStore {
  activeId: string;
  profiles: Record<string, ProfileSnapshot>;
}

export function getDuelStats(): DuelStats {
  const raw = lsJson<Partial<DuelStats>>("duelStatsV1", {});
  return {
    played: typeof raw.played === "number" && Number.isFinite(raw.played) ? Math.max(0, raw.played) : 0,
    wins: typeof raw.wins === "number" && Number.isFinite(raw.wins) ? Math.max(0, raw.wins) : 0,
    roundsWon:
      typeof raw.roundsWon === "number" && Number.isFinite(raw.roundsWon)
        ? Math.max(0, raw.roundsWon)
        : 0,
    fastestMs:
      typeof raw.fastestMs === "number" && Number.isFinite(raw.fastestMs) && raw.fastestMs > 0
        ? raw.fastestMs
        : null,
  };
}

export function saveDuelStats(stats: DuelStats): void {
  lsSet("duelStatsV1", JSON.stringify(stats));
  notifyStorageMutation();
}

export function recordDuelMatch(res: { won: boolean; roundsWon: number; fastestMs: number | null }): void {
  const cur = getDuelStats();
  cur.played += 1;
  if (res.won) cur.wins += 1;
  cur.roundsWon += Math.max(0, res.roundsWon);
  if (res.fastestMs !== null && res.fastestMs > 0) {
    cur.fastestMs = cur.fastestMs === null ? res.fastestMs : Math.min(cur.fastestMs, res.fastestMs);
  }
  saveDuelStats(cur);
}

export function emptyDataBundle(
  lang: Lang = getStoredLang(),
  mapStyle: MapStyle = getStoredMapStyle(),
  listMode: ListMode = getStoredListMode()
): Required<ProfileDataBundle> {
  return {
    lang,
    mapStyle,
    listMode,
    startPrefs: {
      game: "type",
      flagGame: "type",
      regions: [...ALL_REGIONS],
      gdpFilter: "all",
      count: 25,
      prioritizeMissed: false,
    },
    history: { games: [], countries: {} },
    learn: { lessons: {}, regions: {} },
    flagLearn: { lessons: {}, regions: {} },
    capLearn: { lessons: {}, regions: {} },
    capStats: {},
    currLearn: { lessons: {}, regions: {} },
    currStats: {},
    dlLearn: { lessons: {}, regions: {} },
    dlStats: {},
    geoLearn: { lessons: {}, regions: {} },
    geoStats: {},
    usLearn: { lessons: {}, regions: {} },
    usStats: {},
    acLearn: { lessons: {}, regions: {} },
    acStats: {},
    bonesLearn: { lessons: {}, regions: {} },
    bonesStats: {},
    musclesLearn: { lessons: {}, regions: {} },
    musclesStats: {},
    duelStats: { played: 0, wins: 0, roundsWon: 0, fastestMs: null },
  };
}

export function captureCurrentProfileData(): Required<ProfileDataBundle> {
  return {
    lang: getStoredLang(),
    mapStyle: getStoredMapStyle(),
    listMode: getStoredListMode(),
    startPrefs: getStartPrefs(),
    history: getHistory(),
    learn: getLearnProgress(),
    flagLearn: getFlagLearnProgress(),
    capLearn: getCapitalsLearn(),
    capStats: getCapitalsStats(),
    currLearn: getCurrencyLearn(),
    currStats: getCurrencyStats(),
    dlLearn: getDialLangLearn(),
    dlStats: getDialLangStats(),
    geoLearn: getGeoFactsLearn(),
    geoStats: getGeoFactsStats(),
    usLearn: getUsStatesLearn(),
    usStats: getUsStatesStats(),
    acLearn: getAreaCodeLearn(),
    acStats: getAreaCodeStats(),
    bonesLearn: getBonesLearn(),
    bonesStats: getBonesStats(),
    musclesLearn: getMusclesLearn(),
    musclesStats: getMusclesStats(),
    duelStats: getDuelStats(),
  };
}

function applyProfileData(data: Required<ProfileDataBundle>): void {
  setStoredLang(data.lang);
  setStoredMapStyle(data.mapStyle);
  setStoredListMode(data.listMode);
  saveStartPrefs(data.startPrefs);
  saveHistory(data.history);
  saveLearnProgress(data.learn);
  saveFlagLearnProgress(data.flagLearn);
  saveCapitalsLearn(data.capLearn);
  saveCapitalsStats(data.capStats);
  saveCurrencyLearn(data.currLearn);
  saveCurrencyStats(data.currStats);
  saveDialLangLearn(data.dlLearn);
  saveDialLangStats(data.dlStats);
  saveGeoFactsLearn(data.geoLearn);
  saveGeoFactsStats(data.geoStats);
  saveUsStatesLearn(data.usLearn);
  saveUsStatesStats(data.usStats);
  saveAreaCodeLearn(data.acLearn);
  saveAreaCodeStats(data.acStats);
  saveBonesLearn(data.bonesLearn);
  saveBonesStats(data.bonesStats);
  saveMusclesLearn(data.musclesLearn);
  saveMusclesStats(data.musclesStats);
  saveDuelStats(data.duelStats);
}

function sanitizeMeta(raw: Partial<ProfileMeta> | undefined, fallbackId: string): ProfileMeta {
  const name =
    typeof raw?.name === "string" && raw.name.trim()
      ? raw.name.trim().slice(0, 32)
      : "Explorer";
  const character = sanitizeCharacterConfig(raw?.character);
  const avatar =
    typeof raw?.avatar === "string" && raw.avatar.trim()
      ? raw.avatar.trim().slice(0, 64)
      : encodeCharacterCode(character);
  const homeCode =
    typeof raw?.homeCode === "string" ? raw.homeCode.trim().toUpperCase().slice(0, 4) : "";
  const bio = typeof raw?.bio === "string" ? raw.bio.trim().slice(0, 120) : "";
  const now = Date.now();
  return {
    id:
      typeof raw?.id === "string" && raw.id.trim()
        ? raw.id.trim().slice(0, 40)
        : fallbackId,
    name,
    avatar,
    character,
    homeCode,
    bio,
    createdAt:
      typeof raw?.createdAt === "number" && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : now,
    updatedAt:
      typeof raw?.updatedAt === "number" && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : now,
  };
}

export function sanitizeDataBundle(raw: unknown): Required<ProfileDataBundle> {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const def = emptyDataBundle(
    r?.lang === "ja" ? "ja" : "en",
    r?.mapStyle === "satellite" ? "satellite" : "illustrated",
    r?.listMode === "193" || r?.listMode === "195" || r?.listMode === "197" ? r.listMode : "197"
  );
  if (!r) return def;

  const sp = r.startPrefs as Partial<StartPrefs> | undefined;
  if (sp && typeof sp === "object") {
    def.startPrefs = {
      game: sp.game === "click" || sp.game === "mc" ? sp.game : "type",
      flagGame: sp.flagGame === "mc" ? "mc" : "type",
      regions: Array.isArray(sp.regions)
        ? sp.regions.filter((reg): reg is RegionId => ALL_REGIONS.includes(reg as RegionId))
        : [...ALL_REGIONS],
      gdpFilter:
        sp.gdpFilter === 1 || sp.gdpFilter === 2 || sp.gdpFilter === 3 ? sp.gdpFilter : "all",
      count: typeof sp.count === "number" && Number.isFinite(sp.count) ? sp.count : 25,
      prioritizeMissed: Boolean(sp.prioritizeMissed),
    };
  }

  const hist = r.history as Partial<HistoryData> | undefined;
  if (hist && typeof hist === "object") {
    def.history = {
      games: Array.isArray(hist.games) ? hist.games : [],
      countries: hist.countries && typeof hist.countries === "object" ? hist.countries : {},
    };
  }

  const sanitizeLearn = (obj: unknown): LearnProgress => {
    const o = (obj && typeof obj === "object" ? obj : {}) as Partial<LearnProgress>;
    return {
      lessons: o.lessons && typeof o.lessons === "object" ? o.lessons : {},
      regions: o.regions && typeof o.regions === "object" ? o.regions : {},
    };
  };

  const sanitizeCourse = (obj: unknown): CourseProgress => {
    const o = (obj && typeof obj === "object" ? obj : {}) as Partial<CourseProgress>;
    return {
      lessons: o.lessons && typeof o.lessons === "object" ? o.lessons : {},
      regions: o.regions && typeof o.regions === "object" ? o.regions : {},
    };
  };

  const sanitizeStats = (obj: unknown): PairStats =>
    obj && typeof obj === "object" && !Array.isArray(obj) ? (obj as PairStats) : {};

  def.learn = sanitizeLearn(r.learn);
  def.flagLearn = sanitizeLearn(r.flagLearn);
  def.capLearn = sanitizeCourse(r.capLearn);
  def.capStats = sanitizeStats(r.capStats);
  def.currLearn = sanitizeCourse(r.currLearn);
  def.currStats = sanitizeStats(r.currStats);
  def.dlLearn = sanitizeCourse(r.dlLearn);
  def.dlStats = sanitizeStats(r.dlStats);
  def.geoLearn = sanitizeCourse(r.geoLearn);
  def.geoStats = sanitizeStats(r.geoStats);
  def.usLearn = sanitizeCourse(r.usLearn);
  def.usStats = sanitizeStats(r.usStats);
  def.acLearn = sanitizeCourse(r.acLearn);
  def.acStats = sanitizeStats(r.acStats);
  def.bonesLearn = sanitizeCourse(r.bonesLearn);
  def.bonesStats = sanitizeStats(r.bonesStats);
  def.musclesLearn = sanitizeCourse(r.musclesLearn);
  def.musclesStats = sanitizeStats(r.musclesStats);
  const ds = r.duelStats as Partial<DuelStats> | undefined;
  if (ds && typeof ds === "object") {
    def.duelStats = {
      played: typeof ds.played === "number" && Number.isFinite(ds.played) ? Math.max(0, ds.played) : 0,
      wins: typeof ds.wins === "number" && Number.isFinite(ds.wins) ? Math.max(0, ds.wins) : 0,
      roundsWon:
        typeof ds.roundsWon === "number" && Number.isFinite(ds.roundsWon)
          ? Math.max(0, ds.roundsWon)
          : 0,
      fastestMs:
        typeof ds.fastestMs === "number" && Number.isFinite(ds.fastestMs) && ds.fastestMs > 0
          ? ds.fastestMs
          : null,
    };
  }
  return def;
}

function getProfilesStore(): ProfilesStore {
  const raw = lsJson<Partial<ProfilesStore> | null>(PROFILES_KEY, null);
  if (raw && raw.profiles && typeof raw.profiles === "object") {
    const keys = Object.keys(raw.profiles);
    if (keys.length > 0) {
      return {
        activeId: raw.activeId && raw.profiles[raw.activeId] ? raw.activeId : keys[0],
        profiles: raw.profiles,
      };
    }
  }
  const lang = getStoredLang();
  const now = Date.now();
  const store: ProfilesStore = {
    activeId: "default",
    profiles: {
      default: {
        version: 1,
        meta: {
          id: "default",
          name: lang === "ja" ? "探検家" : "Explorer",
          avatar: encodeCharacterCode(DEFAULT_CHARACTER_AVATAR),
          character: { ...DEFAULT_CHARACTER_AVATAR },
          homeCode: "",
          bio: "",
          createdAt: now,
          updatedAt: now,
        },
        data: captureCurrentProfileData(),
      },
    },
  };
  lsSet(PROFILES_KEY, JSON.stringify(store));
  return store;
}

function saveProfilesStore(store: ProfilesStore): void {
  lsSet(PROFILES_KEY, JSON.stringify(store));
}

function syncActiveProfileToStore(): ProfilesStore {
  const store = getProfilesStore();
  const cur = store.profiles[store.activeId];
  if (cur) {
    cur.data = captureCurrentProfileData();
    cur.meta.updatedAt = Date.now();
    saveProfilesStore(store);
  }
  return store;
}

export function getActiveProfileMeta(): ProfileMeta {
  const store = getProfilesStore();
  return store.profiles[store.activeId].meta;
}

export function listProfiles(): { activeId: string; items: ProfileSnapshot[] } {
  const store = syncActiveProfileToStore();
  const items = Object.values(store.profiles).sort(
    (a, b) => a.meta.createdAt - b.meta.createdAt
  );
  return { activeId: store.activeId, items };
}

export function updateActiveProfileMeta(patch: Partial<ProfileMeta>): ProfileMeta {
  const store = syncActiveProfileToStore();
  const cur = store.profiles[store.activeId];
  cur.meta = sanitizeMeta(
    { ...cur.meta, ...patch, updatedAt: Date.now() },
    cur.meta.id
  );
  saveProfilesStore(store);
  notifyStorageMutation();
  return cur.meta;
}

export function createProfile(input: {
  name: string;
  avatar?: string;
  character?: CharacterAvatarConfig;
  homeCode?: string;
  bio?: string;
}): ProfileSnapshot {
  const store = syncActiveProfileToStore();
  const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const now = Date.now();
  const charCfg = sanitizeCharacterConfig(input.character);
  const snap: ProfileSnapshot = {
    version: 1,
    meta: sanitizeMeta(
      {
        id,
        name: input.name,
        avatar: input.avatar || encodeCharacterCode(charCfg),
        character: charCfg,
        homeCode: input.homeCode || "",
        bio: input.bio || "",
        createdAt: now,
        updatedAt: now,
      },
      id
    ),
    data: emptyDataBundle(getStoredLang(), getStoredMapStyle(), getStoredListMode()),
  };
  store.profiles[id] = snap;
  store.activeId = id;
  applyProfileData(snap.data);
  saveProfilesStore(store);
  notifyStorageMutation();
  return snap;
}

export function switchProfile(id: string): boolean {
  const store = syncActiveProfileToStore();
  const target = store.profiles[id];
  if (!target) return false;
  store.activeId = id;
  applyProfileData(sanitizeDataBundle(target.data));
  saveProfilesStore(store);
  notifyStorageMutation();
  return true;
}

export function deleteProfile(id: string): boolean {
  const store = syncActiveProfileToStore();
  if (Object.keys(store.profiles).length <= 1 || !store.profiles[id]) return false;
  delete store.profiles[id];
  if (store.activeId === id) {
    const nextId = Object.keys(store.profiles)[0];
    store.activeId = nextId;
    applyProfileData(sanitizeDataBundle(store.profiles[nextId].data));
  }
  saveProfilesStore(store);
  notifyStorageMutation();
  return true;
}

export function applyCloudProfileBundle(
  uid: string,
  metaPatch: Partial<ProfileMeta>,
  rawData: unknown
): void {
  suppressMutationNotify = true;
  try {
    const store = syncActiveProfileToStore();
    const acctProfileId = `acct_${uid.slice(0, 28)}`;
    const cleanData = sanitizeDataBundle(rawData);
    const prev = store.profiles[acctProfileId];
    const now = Date.now();
    const meta = sanitizeMeta(
      {
        ...(prev?.meta || {}),
        ...metaPatch,
        id: acctProfileId,
        createdAt: prev?.meta.createdAt || now,
        updatedAt: now,
      },
      acctProfileId
    );
    store.profiles[acctProfileId] = {
      version: 1,
      meta,
      data: cleanData,
    };
    store.activeId = acctProfileId;
    applyProfileData(cleanData);
    saveProfilesStore(store);
  } finally {
    suppressMutationNotify = false;
  }
}

export function switchToGuestProfile(): void {
  suppressMutationNotify = true;
  try {
    const store = syncActiveProfileToStore();
    if (!store.activeId.startsWith("acct_")) return;
    const guestId =
      Object.keys(store.profiles).find((k) => !k.startsWith("acct_")) || "default";
    if (!store.profiles[guestId]) {
      const lang = getStoredLang();
      const now = Date.now();
      store.profiles[guestId] = {
        version: 1,
        meta: {
          id: guestId,
          name: lang === "ja" ? "探検家" : "Explorer",
          avatar: encodeCharacterCode(DEFAULT_CHARACTER_AVATAR),
          character: { ...DEFAULT_CHARACTER_AVATAR },
          homeCode: "",
          bio: "",
          createdAt: now,
          updatedAt: now,
        },
        data: emptyDataBundle(lang, getStoredMapStyle(), getStoredListMode()),
      };
    }
    store.activeId = guestId;
    applyProfileData(sanitizeDataBundle(store.profiles[guestId].data));
    saveProfilesStore(store);
  } finally {
    suppressMutationNotify = false;
  }
}

export function exportActiveProfileJson(): string {
  const store = syncActiveProfileToStore();
  const snap = store.profiles[store.activeId];
  return JSON.stringify(
    {
      app: "world-geography-studio",
      version: 1,
      meta: snap.meta,
      data: snap.data,
    },
    null,
    2
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function encodeProfileSyncCode(): string {
  const store = syncActiveProfileToStore();
  const snap = store.profiles[store.activeId];
  const json = JSON.stringify({
    version: 1,
    meta: snap.meta,
    data: snap.data,
  });
  return `WGS1:${bytesToBase64(new TextEncoder().encode(json))}`;
}

export function parseProfileImport(raw: string): ProfileSnapshot | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    let jsonStr = trimmed;
    if (trimmed.startsWith("WGS1:")) {
      const bytes = base64ToBytes(trimmed.slice(5).trim());
      jsonStr = new TextDecoder().decode(bytes);
    }
    const parsed = JSON.parse(jsonStr) as { meta?: Partial<ProfileMeta>; data?: unknown };
    if (!parsed || typeof parsed !== "object" || !parsed.data) return null;
    const id = `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return {
      version: 1,
      meta: sanitizeMeta(parsed.meta, id),
      data: sanitizeDataBundle(parsed.data),
    };
  } catch {
    return null;
  }
}

export function importProfileSnapshot(snap: ProfileSnapshot): ProfileSnapshot {
  const store = syncActiveProfileToStore();
  const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanSnap: ProfileSnapshot = {
    version: 1,
    meta: {
      ...sanitizeMeta(snap.meta, id),
      id,
      updatedAt: Date.now(),
    },
    data: sanitizeDataBundle(snap.data),
  };
  store.profiles[id] = cleanSnap;
  store.activeId = id;
  applyProfileData(cleanSnap.data);
  saveProfilesStore(store);
  notifyStorageMutation();
  return cleanSnap;
}

export function computeProfileProgressSummary() {
  const hist = getHistory();
  const learn = getLearnProgress();
  const flagLearn = getFlagLearnProgress();
  const capLearn = getCapitalsLearn();
  const currLearn = getCurrencyLearn();
  const dlLearn = getDialLangLearn();
  const geoLearn = getGeoFactsLearn();
  const usLearn = getUsStatesLearn();
  const acLearn = getAreaCodeLearn();
  const bonesLearn = getBonesLearn();
  const musclesLearn = getMusclesLearn();

  const totalCorrect = Object.values(hist.countries).reduce((s, c) => s + (c.c || 0), 0);
  const passedLessons =
    Object.values(learn.lessons).filter((l) => l.ok).length +
    Object.values(flagLearn.lessons).filter((l) => l.ok).length +
    Object.values(capLearn.lessons).filter((l) => l.passed).length +
    Object.values(currLearn.lessons).filter((l) => l.passed).length +
    Object.values(dlLearn.lessons).filter((l) => l.passed).length +
    Object.values(geoLearn.lessons).filter((l) => l.passed).length +
    Object.values(usLearn.lessons).filter((l) => l.passed).length +
    Object.values(acLearn.lessons).filter((l) => l.passed).length +
    Object.values(bonesLearn.lessons).filter((l) => l.passed).length +
    Object.values(musclesLearn.lessons).filter((l) => l.passed).length;

  const passedRegions =
    Object.values(learn.regions).filter((r) => r.ok).length +
    Object.values(flagLearn.regions).filter((r) => r.ok).length +
    Object.values(capLearn.regions).filter((r) => r.passed).length +
    Object.values(currLearn.regions).filter((r) => r.passed).length +
    Object.values(dlLearn.regions).filter((r) => r.passed).length +
    Object.values(geoLearn.regions).filter((r) => r.passed).length +
    Object.values(usLearn.regions).filter((r) => r.passed).length +
    Object.values(acLearn.regions).filter((r) => r.passed).length +
    Object.values(bonesLearn.regions).filter((r) => r.passed).length +
    Object.values(musclesLearn.regions).filter((r) => r.passed).length;

  const xp =
    hist.games.length * 25 +
    totalCorrect * 2 +
    passedLessons * 40 +
    passedRegions * 120;

  const tiers = [
    { min: 0, level: 1, key: "profRank1" },
    { min: 250, level: 2, key: "profRank2" },
    { min: 800, level: 3, key: "profRank3" },
    { min: 2000, level: 4, key: "profRank4" },
    { min: 4500, level: 5, key: "profRank5" },
  ];

  let curIdx = 0;
  for (let i = 0; i < tiers.length; i++) {
    if (xp >= tiers[i].min) curIdx = i;
  }
  const cur = tiers[curIdx];
  const next = curIdx + 1 < tiers.length ? tiers[curIdx + 1] : null;
  return {
    xp,
    level: cur.level,
    rankKey: cur.key,
    nextRankKey: next ? next.key : null,
    xpIntoLevel: xp - cur.min,
    xpSpan: next ? next.min - cur.min : 1,
    xpToNext: next ? Math.max(0, next.min - xp) : 0,
  };
}
