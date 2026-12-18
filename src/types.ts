export type Lang = "en" | "ja";
export type MapStyle = "illustrated" | "satellite";
export type ListMode = "193" | "195" | "197";
export type RegionId =
  | "Africa"
  | "Asia"
  | "Europe"
  | "North America"
  | "South America"
  | "Caribbean"
  | "Oceania";

export interface Country {
  code: string;
  name: string;
  alts: string[];
  ja: string;
  jaAlts: string[];
  tipEn: string;
  tipJa: string;
  capEn: string;
  capJa: string;
  capAlts: string[];
  region: RegionId;
  subRegion: string;
  emoji: string;
  numId: number | null;
  listTier: 193 | 195 | 197;
  shapeFallback?: string;
}

export interface CountryFact {
  code: string;
  currencyEn: string;
  currencyJa: string;
  currencyCode: string;
  currencySymbol: string;
  currencyAlts: string[];
  dialCode: string;
  langsEn: string;
  langsJa: string;
  langAlts: string[];
  tld: string;
  driveSide: "L" | "R";
}

export interface Lesson {
  id: string;
  region: RegionId;
  en: string;
  ja: string;
  codes: string[];
}

export interface SubRegion {
  id: string;
  region: RegionId;
  en: string;
  ja: string;
  codes: string[];
}

export interface AreaCodeState {
  id: string;
  name: string;
  ja: string;
  region: string;
  codes: string[];
  alts?: string[];
  jaAlts?: string[];
  tipEn: string;
  tipJa: string;
  row: number;
  col: number;
  territory?: boolean;
}

export interface AreaCodeRegion {
  id: string;
  en: string;
  ja: string;
  states: string[];
}

export interface AreaCodeLesson {
  id: string;
  region: string;
  titleEn: string;
  titleJa: string;
  states: string[];
  codes: string[];
}

export interface UsStateItem {
  id: string;
  name: string;
  ja: string;
  capEn: string;
  capJa: string;
  capAlts: string[];
  region: string;
  tipEn: string;
  tipJa: string;
}

export interface UsStateRegion {
  id: string;
  en: string;
  ja: string;
  states: string[];
}

export interface UsStateLesson {
  id: string;
  region: string;
  titleEn: string;
  titleJa: string;
  states: string[];
}

export type AnatomyKind = "bones" | "muscles";
export type AnatomyViewSide = "anterior" | "posterior" | "both";

export interface AnatomyItem {
  id: string;
  kind: AnatomyKind;
  name: string;
  ja: string;
  alts: string[];
  jaAlts: string[];
  region: string;
  view: AnatomyViewSide;
  commonEn: string;
  commonJa: string;
  functionEn: string;
  functionJa: string;
  tipEn: string;
  tipJa: string;
}

export interface AnatomyRegion {
  id: string;
  en: string;
  ja: string;
  items: string[];
}

export interface AnatomyLesson {
  id: string;
  region: string;
  titleEn: string;
  titleJa: string;
  items: string[];
}

export interface CourseBucketEntry {
  best: number;
  passed: boolean;
  tries: number;
}

export interface CourseProgress {
  lessons: Record<string, CourseBucketEntry>;
  regions: Record<string, CourseBucketEntry>;
}

export interface LearnBucketEntry {
  best: number;
  tries: number;
  ok: boolean;
}

export interface LearnProgress {
  lessons: Record<string, LearnBucketEntry>;
  regions: Record<string, LearnBucketEntry>;
}

export type PairStats = Record<string, [number, number]>;

export type GdpTier = 1 | 2 | 3;
export type GdpFilter = "all" | GdpTier;

export interface StartPrefs {
  game: "type" | "click" | "mc";
  flagGame?: "type" | "mc";
  regions: RegionId[];
  gdpFilter?: GdpFilter;
  count: number;
  prioritizeMissed: boolean;
}

export interface HistoryGame {
  t: number;
  game: string;
  total: number;
  score: number;
  pct: number;
  answered: number;
  ms: number;
}

export interface HistoryCountryStat {
  a: number;
  c: number;
  ms: number;
  n: number;
}

export interface HistoryData {
  games: HistoryGame[];
  countries: Record<string, HistoryCountryStat>;
}

export type CharacterGender = "male" | "female";
export type CharacterHairStyle =
  | "short"
  | "wavy"
  | "long"
  | "bob"
  | "curly"
  | "bun"
  | "spiky"
  | "mohawk"
  | "afro"
  | "bald";
export type CharacterExpression =
  | "smile"
  | "cheerful"
  | "calm"
  | "wink"
  | "silly"
  | "shocked"
  | "smug"
  | "dizzy"
  | "angry";
export type CharacterQuirk =
  | "none"
  | "mustache"
  | "beard"
  | "blush"
  | "freckles"
  | "bucktooth"
  | "googly"
  | "clown"
  | "catwhiskers"
  | "unibrow";
export type RareCosmeticId =
  | "none"
  | "map"
  | "flag"
  | "cap"
  | "curr"
  | "dial"
  | "lang"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "bones"
  | "muscles";

export interface CharacterAvatarConfig {
  gender: CharacterGender;
  skinTone: string;
  hairStyle: CharacterHairStyle;
  hairColor: string;
  eyeColor: string;
  outfitColor: string;
  bgColor: string;
  expression: CharacterExpression;
  quirk: CharacterQuirk;
  cosmetic: RareCosmeticId;
}

export interface ProfileMeta {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterAvatarConfig;
  homeCode: string;
  bio: string;
  createdAt: number;
  updatedAt?: number;
}

export interface DuelStats {
  played: number;
  wins: number;
  roundsWon: number;
  fastestMs: number | null;
}

export interface ProfileDataBundle {
  lang?: Lang;
  mapStyle?: MapStyle;
  listMode?: ListMode;
  startPrefs?: StartPrefs;
  history?: HistoryData;
  learn?: LearnProgress;
  flagLearn?: LearnProgress;
  capLearn?: CourseProgress;
  capStats?: PairStats;
  currLearn?: CourseProgress;
  currStats?: PairStats;
  dlLearn?: CourseProgress;
  dlStats?: PairStats;
  geoLearn?: CourseProgress;
  geoStats?: PairStats;
  usLearn?: CourseProgress;
  usStats?: PairStats;
  acLearn?: CourseProgress;
  acStats?: PairStats;
  bonesLearn?: CourseProgress;
  bonesStats?: PairStats;
  musclesLearn?: CourseProgress;
  musclesStats?: PairStats;
  duelStats?: DuelStats;
}

export interface ProfileSnapshot {
  version?: number;
  meta: ProfileMeta;
  data: Required<ProfileDataBundle>;
}

export type AccountStatus = "loading" | "signed_out" | "signed_in";

export interface AccountState {
  status: AccountStatus;
  uid: string | null;
  username: string | null;
  email?: string | null;
  photoURL?: string | null;
  providerId: string | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  errorKey: string | null;
}

export interface QuizRow {
  country: Country;
  given: string;
  givenCode: string | null;
  ok: boolean;
  attempted: boolean;
  ms: number;
}

export interface QuizContext {
  kind: "free" | "lesson" | "region";
  id?: string;
  region?: RegionId;
  lessonCodes?: string[];
  game: "type" | "click" | "mc";
  mode: "map" | "flag";
}
