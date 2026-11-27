import { COUNTRIES, COUNTRY_BY_CODE, getActiveCountries } from "./countries";
import type { Country, GdpFilter, GdpTier, Lang, Lesson, ListMode, RegionId } from "../types";

export type { GdpTier, GdpFilter };

// Approximate nominal GDP in billions of USD (IMF / World Bank / UN estimates) across all 197 countries
export const COUNTRY_GDP_BILLIONS: Record<string, number> = {
  // Africa
  dz: 266.8,
  eg: 380.1,
  ly: 44.8,
  ma: 154.4,
  sd: 28.2,
  tn: 52.6,
  sn: 33.7,
  gm: 2.7,
  gw: 2.2,
  gn: 25.4,
  sl: 4.5,
  lr: 4.7,
  ci: 86.9,
  gh: 75.3,
  cv: 2.8,
  mr: 10.6,
  ml: 21.7,
  bf: 21.9,
  ne: 19.6,
  tg: 9.8,
  bj: 21.4,
  ng: 199.7,
  ao: 113.3,
  cm: 53.4,
  cf: 2.8,
  td: 18.7,
  cg: 15.5,
  cd: 72.5,
  gq: 12.9,
  ga: 20.9,
  st: 0.75,
  dj: 4.4,
  er: 2.4,
  et: 145.0,
  so: 12.8,
  ss: 5.3,
  ke: 116.3,
  ug: 55.6,
  rw: 13.7,
  bi: 3.1,
  tz: 79.9,
  mw: 11.2,
  zm: 29.8,
  zw: 35.9,
  mz: 22.9,
  mg: 17.2,
  mu: 15.9,
  sc: 2.2,
  km: 1.4,
  bw: 19.9,
  sz: 5.1,
  ls: 2.3,
  na: 13.2,
  za: 403.0,

  // Asia
  tr: 1344.0,
  cy: 34.8,
  sy: 20.0,
  lb: 21.8,
  il: 530.7,
  ps: 14.0,
  jo: 53.4,
  iq: 264.2,
  sa: 1100.7,
  ye: 16.2,
  om: 109.9,
  ae: 545.1,
  qa: 221.4,
  bh: 47.8,
  kw: 161.9,
  ge: 33.2,
  am: 25.4,
  az: 75.6,
  ir: 434.2,
  kz: 292.6,
  uz: 112.7,
  tm: 83.9,
  kg: 15.8,
  tj: 13.0,
  af: 17.3,
  pk: 374.6,
  in: 3889.1,
  np: 43.7,
  bt: 3.1,
  bd: 451.5,
  lk: 84.4,
  mv: 7.0,
  mm: 64.2,
  th: 528.9,
  la: 15.2,
  kh: 47.1,
  vn: 468.5,
  my: 439.8,
  sg: 530.7,
  id: 1402.6,
  bn: 16.0,
  ph: 470.1,
  tl: 2.0,
  cn: 18273.4,
  mn: 23.6,
  kp: 16.5,
  kr: 1869.9,
  jp: 4070.1,
  tw: 775.0,

  // Europe
  fr: 3174.1,
  be: 662.2,
  nl: 1218.4,
  lu: 91.2,
  de: 4710.0,
  ch: 942.3,
  at: 535.8,
  li: 8.3,
  mc: 10.0,
  gb: 3587.5,
  ie: 560.6,
  is: 32.9,
  no: 503.8,
  se: 609.0,
  fi: 306.1,
  dk: 412.3,
  ee: 43.1,
  lv: 45.5,
  lt: 82.8,
  by: 73.1,
  pl: 862.9,
  ua: 189.8,
  md: 18.4,
  cz: 342.9,
  sk: 142.7,
  hu: 228.8,
  ro: 380.6,
  bg: 108.4,
  ru: 2184.3,
  pt: 303.0,
  es: 1731.5,
  ad: 3.9,
  it: 2376.5,
  sm: 2.0,
  va: 0.02,
  mt: 24.4,
  si: 73.2,
  hr: 89.7,
  ba: 29.1,
  rs: 82.5,
  me: 8.1,
  xk: 11.3,
  mk: 15.9,
  al: 25.4,
  gr: 252.7,

  // North America
  ca: 2214.8,
  us: 29167.8,
  mx: 1848.1,
  gt: 112.4,
  bz: 3.4,
  sv: 35.8,
  hn: 36.7,
  ni: 19.7,
  cr: 95.1,
  pa: 87.3,

  // Caribbean
  cu: 107.4,
  jm: 20.1,
  ht: 24.0,
  do: 126.2,
  bs: 14.8,
  ag: 2.2,
  kn: 1.1,
  dm: 0.71,
  lc: 2.6,
  vc: 1.1,
  bb: 6.9,
  gd: 1.4,
  tt: 28.4,

  // South America
  co: 417.3,
  ve: 106.3,
  gy: 23.0,
  sr: 4.8,
  ec: 121.4,
  pe: 283.3,
  bo: 48.2,
  br: 2188.4,
  py: 44.9,
  uy: 82.6,
  ar: 604.4,
  cl: 328.7,

  // Oceania
  au: 1802.0,
  nz: 252.2,
  pg: 31.7,
  sb: 1.7,
  vu: 1.2,
  fj: 5.8,
  pw: 0.31,
  fm: 0.48,
  mh: 0.3,
  nr: 0.16,
  ki: 0.31,
  ws: 1.07,
  to: 0.56,
  tv: 0.07,
};

export function getCountryGdpB(code: string): number {
  return COUNTRY_GDP_BILLIONS[code] ?? 0;
}

export function sortByGdpDesc(list: Country[]): Country[] {
  return [...list].sort(
    (a, b) => getCountryGdpB(b.code) - getCountryGdpB(a.code) || a.code.localeCompare(b.code)
  );
}

export function formatGdpUsd(gdpBillions: number, lang: Lang): string {
  if (!Number.isFinite(gdpBillions) || gdpBillions <= 0) return "—";
  if (gdpBillions >= 1000) {
    const trillions = gdpBillions / 1000;
    return lang === "ja" ? `$${trillions.toFixed(2)}兆` : `$${trillions.toFixed(2)}T`;
  }
  if (gdpBillions >= 100) {
    return lang === "ja" ? `$${Math.round(gdpBillions).toLocaleString()}B` : `$${Math.round(gdpBillions)}B`;
  }
  if (gdpBillions >= 1) {
    return `$${gdpBillions.toFixed(1)}B`;
  }
  const millions = Math.round(gdpBillions * 1000);
  return `$${millions}M`;
}

export function gdpTierLabel(tier: GdpTier, lang: Lang): string {
  if (lang === "ja") {
    return tier === 1 ? "GDP上位 (1/3)" : tier === 2 ? "GDP中位 (1/3)" : "GDP下位 (1/3)";
  }
  return tier === 1
    ? "High GDP (Top 1/3)"
    : tier === 2
      ? "Middle GDP (Mid 1/3)"
      : "Lower GDP (Bottom 1/3)";
}

export function getGlobalGdpRankMap(mode: ListMode = "197"): Map<string, { rank: number; tier: GdpTier }> {
  const active = sortByGdpDesc(getActiveCountries(mode));
  const total = active.length;
  const cut1 = Math.ceil(total / 3);
  const cut2 = Math.ceil((2 * total) / 3);
  const map = new Map<string, { rank: number; tier: GdpTier }>();
  active.forEach((c, idx) => {
    const tier: GdpTier = idx < cut1 ? 1 : idx < cut2 ? 2 : 3;
    map.set(c.code, { rank: idx + 1, tier });
  });
  return map;
}

const DEFAULT_RANK_MAP = getGlobalGdpRankMap("197");

export function getGlobalGdpTier(code: string, mode: ListMode = "197"): GdpTier {
  const map = mode === "197" ? DEFAULT_RANK_MAP : getGlobalGdpRankMap(mode);
  return map.get(code)?.tier ?? 3;
}

export function getGlobalGdpRank(code: string, mode: ListMode = "197"): number {
  const map = mode === "197" ? DEFAULT_RANK_MAP : getGlobalGdpRankMap(mode);
  return map.get(code)?.rank ?? COUNTRIES.length;
}

export function getGdpRangeLabel(codes: string[], lang: Lang): string {
  const vals = codes
    .map((code) => getCountryGdpB(code))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  if (vals.length === 0) return "";
  if (vals.length === 1) return formatGdpUsd(vals[0], lang);
  return `${formatGdpUsd(vals[0], lang)} – ${formatGdpUsd(vals[vals.length - 1], lang)}`;
}

export function getGdpLessonsForRegion(region: RegionId, mode: ListMode): Lesson[] {
  const regSorted = sortByGdpDesc(
    getActiveCountries(mode).filter((c) => c.region === region)
  );
  const n = regSorted.length;
  if (n === 0) return [];
  const cut1 = Math.ceil(n / 3);
  const cut2 = Math.ceil((2 * n) / 3);
  const buckets: { tier: GdpTier; list: Country[] }[] = [
    { tier: 1, list: regSorted.slice(0, cut1) },
    { tier: 2, list: regSorted.slice(cut1, cut2) },
    { tier: 3, list: regSorted.slice(cut2) },
  ];
  return buckets
    .filter((b) => b.list.length > 0)
    .map((b) => {
      const codes = b.list.map((c) => c.code);
      const enRange = getGdpRangeLabel(codes, "en");
      const jaRange = getGdpRangeLabel(codes, "ja");
      return {
        id: `gdp:${region}:${b.tier}`,
        region,
        en: `${gdpTierLabel(b.tier, "en")} · ${enRange}`,
        ja: `${gdpTierLabel(b.tier, "ja")} · ${jaRange}`,
        codes,
      };
    });
}

export function isGdpLessonId(id?: string): boolean {
  if (!id) return false;
  return id.startsWith("gdp:") || id.includes(":gdp:");
}

export function getLessonPeersForId(
  region: RegionId,
  mode: ListMode,
  lessonId: string | undefined,
  getSubLessons: (region: RegionId, mode: ListMode) => Lesson[]
): Lesson[] {
  if (isGdpLessonId(lessonId)) return getGdpLessonsForRegion(region, mode);
  return getSubLessons(region, mode);
}

export function findAnyLessonById(
  lessonId: string,
  mode: ListMode,
  getSubLessons: (region: RegionId, mode: ListMode) => Lesson[],
  regions: RegionId[]
): { region: RegionId; lesson: Lesson; isGdp: boolean } | null {
  for (const reg of regions) {
    const sub = getSubLessons(reg, mode).find((l) => l.id === lessonId);
    if (sub) return { region: reg, lesson: sub, isGdp: false };
    const gdp = getGdpLessonsForRegion(reg, mode).find((l) => l.id === lessonId);
    if (gdp) return { region: reg, lesson: gdp, isGdp: true };
  }
  return null;
}

export function countAllGdpCodesCheck(): number {
  return COUNTRIES.filter((c) => Boolean(COUNTRY_BY_CODE[c.code]) && getCountryGdpB(c.code) > 0).length;
}
