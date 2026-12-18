import { AC_STATES, AC_CODE_TO_STATE } from "./areaCodes.ts";
import { COUNTRY_BY_CODE, SUBS, getActiveCountries } from "./countries.ts";
import { COUNTRY_FACTS } from "./countryFacts.ts";
import { US_STATES, US_STATE_BY_ID } from "./usStates.ts";
import {
  areFlagsInterchangeable,
  flagAnswerDisplayName,
  isAreaCodeStateCorrect,
  isCapitalCorrect,
  isCorrect,
  isFlagCorrect,
  levenshtein,
  norm,
  normJa,
} from "../i18n.ts";
import type { Country, CountryFact, Lang, RegionId, UsStateItem } from "../types.ts";

export type DuelCategory =
  | "flag"
  | "map"
  | "cap"
  | "curr"
  | "dial"
  | "lang"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "mixed";

export type RoundKind = Exclude<DuelCategory, "mixed">;
export type DuelInputMode = "type" | "mc";
export type DuelStatus = "lobby" | "countdown" | "playing" | "round_end" | "finished";

export interface DuelRound {
  kind: RoundKind;
  code: string;
  options: string[];
}

export interface RoundHistoryEntry {
  round: number;
  kind: RoundKind;
  code: string;
  winnerId: string | null;
  winnerName: string | null;
  reactionMs: number | null;
}

export interface DuelPlayerInfo {
  id: string;
  name: string;
  avatar: string;
  score: number;
  correctCount: number;
  fastestMs: number | null;
  avgMs: number | null;
  ready: boolean;
  connected: boolean;
  isTyping: boolean;
}

export interface DuelRoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  status: DuelStatus;
  mode: DuelCategory;
  inputMode: DuelInputMode;
  region: "ALL" | RegionId;
  totalRounds: number;
  roundIdx: number;
  serverNow: number;
  updatedAt: number;
  countdownEndsAt: number;
  roundStartedAt: number;
  roundDeadlineAt: number;
  roundEndAt: number;
  roundWinnerId: string | null;
  roundWinnerName: string | null;
  roundWinnerMs: number | null;
  currentRound: DuelRound | null;
  roundHistory: RoundHistoryEntry[];
  players: DuelPlayerInfo[];
}

export interface OpenRoomSummary {
  code: string;
  hostName: string;
  mode: DuelCategory;
  inputMode: DuelInputMode;
  region: "ALL" | RegionId;
  totalRounds: number;
  playerCount: number;
}

export const DUEL_ROUND_LIMIT_MS = 18_000;
export const DUEL_COUNTDOWN_MS = 3_000;
export const DUEL_ROUND_PAUSE_MS = 2_400;
export const DUEL_WRONG_COOLDOWN_MS = 650;
export const DUEL_MAX_PLAYERS = 6;
const DUEL_ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const VALID_DUEL_REGIONS = new Set<string>([
  "ALL",
  "Africa",
  "Asia",
  "Europe",
  "North America",
  "South America",
  "Caribbean",
  "Oceania",
]);
export const VALID_DUEL_ROUNDS = new Set<number>([5, 7, 10, 15]);

export const ALL_DUEL_MODES: DuelCategory[] = [
  "flag",
  "map",
  "cap",
  "curr",
  "dial",
  "lang",
  "tld",
  "drive",
  "sub",
  "us",
  "ac",
  "mixed",
];

export const COUNTRY_ROUND_KINDS: RoundKind[] = [
  "flag",
  "map",
  "cap",
  "curr",
  "dial",
  "lang",
  "tld",
  "drive",
  "sub",
];

export const ALL_ROUND_KINDS: RoundKind[] = [...COUNTRY_ROUND_KINDS, "us", "ac"];

const VALID_MODE_SET = new Set<string>(ALL_DUEL_MODES);

export function parseDuelMode(val: unknown): DuelCategory {
  return typeof val === "string" && VALID_MODE_SET.has(val) ? (val as DuelCategory) : "flag";
}

export function parseDuelInputMode(val: unknown): DuelInputMode {
  return val === "mc" ? "mc" : "type";
}

export function parseDuelRegion(val: unknown): "ALL" | RegionId {
  return typeof val === "string" && VALID_DUEL_REGIONS.has(val) ? (val as "ALL" | RegionId) : "ALL";
}

export function parseDuelRounds(val: unknown): number {
  const n = typeof val === "number" ? val : Number(val);
  return VALID_DUEL_ROUNDS.has(n) ? n : 7;
}

export function normalizeDuelRoomCode(val: unknown): string {
  if (typeof val !== "string") return "";
  return val.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function generateDuelRoomCode(): string {
  let code = "";
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      code += DUEL_ROOM_CHARS[bytes[i] % DUEL_ROOM_CHARS.length];
    }
    return code;
  }
  for (let i = 0; i < 6; i++) {
    code += DUEL_ROOM_CHARS[Math.floor(Math.random() * DUEL_ROOM_CHARS.length)];
  }
  return code;
}

function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    let j: number;
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      j = buf[0] % (i + 1);
    } else {
      j = Math.floor(Math.random() * (i + 1));
    }
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

const ALL_AC_PAIRS: { code: string; stateId: string }[] = AC_STATES.flatMap((st) =>
  st.codes.map((code) => ({ code, stateId: st.id }))
);

function buildSingleDuelRound(
  kind: RoundKind,
  inputMode: DuelInputMode,
  regionPool: Country[],
  allCountries: Country[],
  usedTargets: Set<string>
): DuelRound {
  if (kind === "us") {
    const fresh = shuffleArr(US_STATES.filter((s) => !usedTargets.has(`us:${s.id}`)));
    const st = (fresh.length > 0 ? fresh : shuffleArr(US_STATES))[0];
    usedTargets.add(`us:${st.id}`);
    let options: string[] = [];
    if (inputMode === "mc") {
      const dist = shuffleArr(US_STATES.filter((x) => x.id !== st.id))
        .slice(0, 3)
        .map((x) => x.id);
      options = shuffleArr([st.id, ...dist]);
    }
    return { kind, code: st.id, options };
  }

  if (kind === "ac") {
    const fresh = shuffleArr(ALL_AC_PAIRS.filter((p) => !usedTargets.has(`ac:${p.code}`)));
    const item = (fresh.length > 0 ? fresh : shuffleArr(ALL_AC_PAIRS))[0];
    usedTargets.add(`ac:${item.code}`);
    let options: string[] = [];
    if (inputMode === "mc") {
      const dist = shuffleArr(AC_STATES.filter((x) => x.id !== item.stateId))
        .slice(0, 3)
        .map((x) => x.id);
      options = shuffleArr([item.stateId, ...dist]);
    }
    return { kind, code: item.code, options };
  }

  const needsFact =
    kind === "curr" || kind === "dial" || kind === "lang" || kind === "tld" || kind === "drive";
  const isEligible = (c: Country): boolean => {
    if (kind === "cap" && !c.capEn) return false;
    if (needsFact && !COUNTRY_FACTS[c.code]) return false;
    return true;
  };

  const scopedEligible = regionPool.filter(isEligible);
  const allEligible = allCountries.filter(isEligible);
  const basePool = scopedEligible.length >= 4 ? scopedEligible : allEligible;
  const fresh = shuffleArr(basePool.filter((c) => !usedTargets.has(`${kind}:${c.code}`)));
  const country = (fresh.length > 0 ? fresh : shuffleArr(basePool))[0];
  usedTargets.add(`${kind}:${country.code}`);

  let options: string[] = [];
  if (kind === "drive") {
    options = ["L", "R"];
  } else if (inputMode === "mc") {
    if (kind === "sub") {
      const distSubs = shuffleArr(SUBS.filter((s) => s.id !== country.subRegion))
        .slice(0, 3)
        .map((s) => s.id);
      options = shuffleArr([country.subRegion, ...distSubs]);
    } else {
      const f = COUNTRY_FACTS[country.code];
      const sameReg = shuffleArr(
        basePool.filter((c) => c.code !== country.code && c.region === country.region)
      );
      const fallback = shuffleArr(allEligible.filter((c) => c.code !== country.code));
      const distractors: string[] = [];
      const seenLabels = new Set<string>();
      const targetToks = f
        ? new Set(f.langsEn.split(/[,/]/).map((s) => norm(s)).filter(Boolean))
        : new Set<string>();

      for (const cand of [...sameReg, ...fallback]) {
        if (distractors.includes(cand.code)) continue;
        if (kind === "flag" && areFlagsInterchangeable(cand.code, country.code)) continue;
        const cf = COUNTRY_FACTS[cand.code];
        if (kind === "curr" && f && cf) {
          if (cf.currencyCode === f.currencyCode || norm(cf.currencyEn) === norm(f.currencyEn)) {
            continue;
          }
          if (seenLabels.has(cf.currencyCode)) continue;
          seenLabels.add(cf.currencyCode);
        } else if (kind === "dial" && f && cf) {
          if (cf.dialCode === f.dialCode || seenLabels.has(cf.dialCode)) continue;
          seenLabels.add(cf.dialCode);
        } else if (kind === "lang" && f && cf) {
          const candToks = cf.langsEn.split(/[,/]/).map((s) => norm(s)).filter(Boolean);
          if (candToks.some((tk) => targetToks.has(tk))) continue;
          const lbl = norm(cf.langsEn);
          if (seenLabels.has(lbl)) continue;
          seenLabels.add(lbl);
        }
        distractors.push(cand.code);
        if (distractors.length >= 3) break;
      }
      options = shuffleArr([country.code, ...distractors]);
    }
  }

  return {
    kind,
    code: country.code,
    options,
  };
}

export function buildDuelRounds(opts: {
  mode: DuelCategory;
  inputMode: DuelInputMode;
  region: "ALL" | RegionId;
  totalRounds: number;
}): DuelRound[] {
  const allActive = getActiveCountries("197");
  const scoped =
    opts.region === "ALL" ? allActive : allActive.filter((c) => c.region === opts.region);
  const pool = scoped.length >= 4 ? scoped : allActive;
  const usedTargets = new Set<string>();

  const kindsPool: RoundKind[] =
    opts.mode === "mixed"
      ? shuffleArr(opts.region === "ALL" ? ALL_ROUND_KINDS : COUNTRY_ROUND_KINDS)
      : [opts.mode];

  const rounds: DuelRound[] = [];
  for (let i = 0; i < opts.totalRounds; i++) {
    const kind = kindsPool[i % kindsPool.length];
    rounds.push(buildSingleDuelRound(kind, opts.inputMode, pool, allActive, usedTargets));
  }
  return rounds;
}

export function isCurrencyMatch(input: string, f: CountryFact, lang: Lang): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  if (nEn && nEn === norm(f.currencyCode)) return true;
  if (nEn && nEn === norm(f.currencyEn)) return true;
  if (nJa && nJa === normJa(f.currencyJa)) return true;
  for (const alt of f.currencyAlts) {
    if (nEn && nEn === norm(alt)) return true;
    if (nJa && nJa === normJa(alt)) return true;
  }
  const parts = norm(f.currencyEn).split(" ");
  const tail = parts[parts.length - 1];
  if (
    tail &&
    tail.length >= 3 &&
    nEn === tail &&
    !["dollar", "pound", "franc", "peso", "rupee", "dinar", "rial", "riyal"].includes(tail)
  ) {
    return true;
  }
  if (lang === "ja") {
    const jaParts = f.currencyJa.split("・");
    const jaTail = jaParts[jaParts.length - 1];
    if (
      jaTail &&
      jaTail.length >= 2 &&
      nJa === normJa(jaTail) &&
      !["ドル", "ポンド", "フラン", "ペソ", "ルピー", "ディナール", "リアル", "リヤル"].includes(jaTail)
    ) {
      return true;
    }
  }
  return false;
}

function normalizeDialDigits(s: string): string {
  return s.replace(/[^0-9]/g, "").replace(/^00/, "");
}

export function isDialMatch(input: string, f: CountryFact): boolean {
  const inD = normalizeDialDigits(input);
  const tgtD = normalizeDialDigits(f.dialCode);
  if (!inD || !tgtD) return false;
  if (inD === tgtD) return true;
  if (f.dialCode.startsWith("+1-") && inD === tgtD.slice(1)) return true;
  return false;
}

export function isLangMatch(input: string, f: CountryFact): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  const enTokens = f.langsEn
    .split(/[,/]/)
    .map((s) => norm(s))
    .filter(Boolean);
  const jaTokens = f.langsJa
    .split(/[・、,/]/)
    .map((s) => normJa(s.replace(/語$/, "")))
    .filter(Boolean);
  const jaFullTokens = f.langsJa
    .split(/[・、,/]/)
    .map((s) => normJa(s))
    .filter(Boolean);

  if (nEn && (enTokens.includes(nEn) || nEn === norm(f.langsEn))) return true;
  if (
    nJa &&
    (nJa === normJa(f.langsJa) ||
      jaFullTokens.includes(nJa) ||
      jaTokens.includes(nJa.replace(/語$/, "")))
  ) {
    return true;
  }
  for (const alt of f.langAlts) {
    if (nEn && nEn === norm(alt)) return true;
    if (nJa && nJa === normJa(alt)) return true;
  }
  return false;
}

export function isDriveMatch(input: string, side: "L" | "R"): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const n = norm(raw);
  const ja = normJa(raw);
  const isLeft =
    n === "l" ||
    n === "left" ||
    n === "left hand" ||
    n === "lhs" ||
    ja === "左" ||
    ja === "左側" ||
    ja === "左側通行";
  const isRight =
    n === "r" ||
    n === "right" ||
    n === "right hand" ||
    n === "rhs" ||
    ja === "右" ||
    ja === "右側" ||
    ja === "右側通行";
  return side === "L" ? isLeft : isRight;
}

export function isSubregionMatch(input: string, subId: string): boolean {
  const sub = SUBS.find((s) => s.id === subId);
  if (!sub) return false;
  const nEn = norm(input);
  const nJa = normJa(input);
  if (nEn && (nEn === norm(sub.en) || nEn === norm(sub.id))) return true;
  if (nJa && nJa === normJa(sub.ja)) return true;
  return false;
}

export function isUsCapitalMatch(input: string, st: UsStateItem): boolean {
  const raw = input.trim();
  if (!raw) return false;
  const nEn = norm(raw);
  const nJa = normJa(raw);
  if (nJa && nJa === normJa(st.capJa)) return true;
  const accepted = [st.capEn, ...st.capAlts].map(norm).filter(Boolean);
  if (nEn && accepted.includes(nEn)) return true;
  if (nEn.length >= 5) {
    for (const cand of accepted) {
      if (cand.length >= 5 && levenshtein(nEn, cand) <= 1) return true;
    }
  }
  return false;
}

export function validateRoundGuess(
  kind: RoundKind,
  targetCode: string,
  answer: string,
  inputMode: DuelInputMode,
  lang: Lang
): boolean {
  const clean = answer.trim();
  if (!clean) return false;

  if (kind === "us") {
    const st = US_STATE_BY_ID[targetCode.toUpperCase()];
    if (!st) return false;
    if (inputMode === "mc") {
      return clean.toUpperCase() === st.id;
    }
    return isUsCapitalMatch(clean, st);
  }

  if (kind === "ac") {
    const st = AC_CODE_TO_STATE[targetCode];
    if (!st) return false;
    if (inputMode === "mc") {
      return clean.toUpperCase() === st.id;
    }
    return isAreaCodeStateCorrect(clean, st);
  }

  const country = COUNTRY_BY_CODE[targetCode];
  if (!country) return false;
  const facts = COUNTRY_FACTS[country.code];

  if (kind === "flag") {
    if (inputMode === "mc") {
      return areFlagsInterchangeable(clean, country.code);
    }
    return (
      isFlagCorrect(clean, country, lang) ||
      isFlagCorrect(clean, country, "en") ||
      isFlagCorrect(clean, country, "ja")
    );
  }

  if (kind === "map" || kind === "tld") {
    if (inputMode === "mc") {
      return clean.toLowerCase() === country.code.toLowerCase();
    }
    return (
      isCorrect(clean, country, lang) ||
      isCorrect(clean, country, "en") ||
      isCorrect(clean, country, "ja")
    );
  }

  if (kind === "cap") {
    if (inputMode === "mc") {
      return clean.toLowerCase() === country.code.toLowerCase();
    }
    return isCapitalCorrect(clean, country);
  }

  if (!facts) return false;

  if (kind === "curr") {
    if (inputMode === "mc") {
      return clean.toLowerCase() === country.code.toLowerCase();
    }
    return (
      isCurrencyMatch(clean, facts, lang) ||
      isCurrencyMatch(clean, facts, "en") ||
      isCurrencyMatch(clean, facts, "ja")
    );
  }

  if (kind === "dial") {
    if (inputMode === "mc") {
      return clean.toLowerCase() === country.code.toLowerCase();
    }
    return isDialMatch(clean, facts);
  }

  if (kind === "lang") {
    if (inputMode === "mc") {
      return clean.toLowerCase() === country.code.toLowerCase();
    }
    return isLangMatch(clean, facts);
  }

  if (kind === "drive") {
    return isDriveMatch(clean, facts.driveSide);
  }

  if (kind === "sub") {
    if (inputMode === "mc") {
      return clean === country.subRegion;
    }
    return isSubregionMatch(clean, country.subRegion);
  }

  return false;
}

export function getRoundAnswerDisplay(kind: RoundKind, code: string, lang: Lang): string {
  if (kind === "us") {
    const st = US_STATE_BY_ID[code.toUpperCase()];
    if (!st) return code;
    const stName = lang === "ja" ? st.ja : st.name;
    const cap = lang === "ja" ? st.capJa : st.capEn;
    return `${stName} → ${cap}`;
  }
  if (kind === "ac") {
    const st = AC_CODE_TO_STATE[code];
    if (!st) return code;
    const stName = lang === "ja" ? st.ja : st.name;
    return `${code} → ${stName} (${st.id})`;
  }
  const c = COUNTRY_BY_CODE[code];
  if (!c) return code;
  const cName = lang === "ja" ? c.ja : c.name;
  const f = COUNTRY_FACTS[c.code];

  if (kind === "cap") return `${cName} → ${lang === "ja" ? c.capJa : c.capEn}`;
  if (kind === "curr" && f) {
    return `${cName} → ${lang === "ja" ? f.currencyJa : f.currencyEn} (${f.currencyCode})`;
  }
  if (kind === "dial" && f) return `${cName} → ${f.dialCode}`;
  if (kind === "lang" && f) return `${cName} → ${lang === "ja" ? f.langsJa : f.langsEn}`;
  if (kind === "tld" && f) return `${f.tld} → ${cName}`;
  if (kind === "drive" && f) {
    return `${cName} → ${f.driveSide === "L" ? (lang === "ja" ? "左側 (L)" : "Left (L)") : lang === "ja" ? "右側 (R)" : "Right (R)"}`;
  }
  if (kind === "sub") {
    const sub = SUBS.find((s) => s.id === c.subRegion);
    return `${cName} → ${sub ? sub[lang] : c.subRegion}`;
  }
  if (kind === "flag") return flagAnswerDisplayName(c, lang);
  return cName;
}
