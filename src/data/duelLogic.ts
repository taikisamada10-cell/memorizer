import { AC_CODE_TO_STATE } from "./areaCodes.ts";
import { COUNTRY_BY_CODE, SUBS } from "./countries.ts";
import { COUNTRY_FACTS } from "./countryFacts.ts";
import { US_STATE_BY_ID } from "./usStates.ts";
import {
  isAreaCodeStateCorrect,
  isCapitalCorrect,
  isCorrect,
  levenshtein,
  norm,
  normJa,
} from "../i18n.ts";
import type { CountryFact, Lang, UsStateItem } from "../types.ts";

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
  if (nJa && (jaFullTokens.includes(nJa) || jaTokens.includes(nJa.replace(/語$/, "")))) return true;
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

  if (kind === "flag" || kind === "map" || kind === "tld") {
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
  return cName;
}
