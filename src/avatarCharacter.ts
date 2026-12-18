import type {
  CharacterAvatarConfig,
  CharacterExpression,
  CharacterGender,
  CharacterHairStyle,
  CharacterQuirk,
  Lang,
  RareCosmeticId,
} from "./types";

export interface ColorOption {
  hex: string;
  en: string;
  ja: string;
}

export interface StyleOption<T extends string> {
  id: T;
  en: string;
  ja: string;
}

export interface RareCosmeticDef {
  id: Exclude<RareCosmeticId, "none">;
  nameEn: string;
  nameJa: string;
  courseEn: string;
  courseJa: string;
  descEn: string;
  descJa: string;
  accentHex: string;
}

export const GENDER_OPTIONS: StyleOption<CharacterGender>[] = [
  { id: "male", en: "Male", ja: "男性" },
  { id: "female", en: "Female", ja: "女性" },
];

export const SKIN_TONES: ColorOption[] = [
  { hex: "#FCE0C8", en: "Porcelain", ja: "ペール" },
  { hex: "#F2C6A0", en: "Peach", ja: "ライト" },
  { hex: "#DCA276", en: "Warm Tan", ja: "タン" },
  { hex: "#B87B50", en: "Caramel", ja: "キャラメル" },
  { hex: "#875332", en: "Chestnut", ja: "ブラウン" },
  { hex: "#54321D", en: "Espresso", ja: "ディープ" },
  { hex: "#9ED9A6", en: "Alien Mint", ja: "エイリアン" },
  { hex: "#98C4EC", en: "Martian Blue", ja: "スカイブルー" },
  { hex: "#F6D155", en: "Golden Sun", ja: "ゴールデン" },
];

export const HAIR_COLORS: ColorOption[] = [
  { hex: "#1F1B18", en: "Jet Black", ja: "ブラック" },
  { hex: "#4A3222", en: "Dark Cocoa", ja: "ダークブラウン" },
  { hex: "#7A4928", en: "Chestnut", ja: "チェスナット" },
  { hex: "#A33E24", en: "Auburn", ja: "オーバーン" },
  { hex: "#D8A449", en: "Honey Blonde", ja: "ブロンド" },
  { hex: "#C4C8CE", en: "Silver Frost", ja: "シルバー" },
  { hex: "#344B6E", en: "Indigo Slate", ja: "インディゴ" },
  { hex: "#4CC44B", en: "Slime Green", ja: "ライム" },
  { hex: "#E86CA8", en: "Bubblegum Pink", ja: "ピンク" },
  { hex: "#26B7D4", en: "Electric Cyan", ja: "シアン" },
  { hex: "#E8641C", en: "Flame Orange", ja: "オレンジ" },
];

export const EYE_COLORS: ColorOption[] = [
  { hex: "#3B2417", en: "Espresso", ja: "ダークブラウン" },
  { hex: "#6E5629", en: "Hazel", ja: "ヘーゼル" },
  { hex: "#2E6642", en: "Forest", ja: "フォレスト" },
  { hex: "#2D669B", en: "Ocean", ja: "オーシャン" },
  { hex: "#9E631D", en: "Amber", ja: "アンバー" },
  { hex: "#C93B6B", en: "Ruby", ja: "ルビー" },
];

export const OUTFIT_COLORS: ColorOption[] = [
  { hex: "#8A2F17", en: "Terracotta", ja: "テラコッタ" },
  { hex: "#2E5E44", en: "Expedition Pine", ja: "フォレスト" },
  { hex: "#233F66", en: "Maritime Navy", ja: "ネイビー" },
  { hex: "#B57B14", en: "Atlas Ochre", ja: "オーカー" },
  { hex: "#63335A", en: "Royal Plum", ja: "プラム" },
  { hex: "#35322F", en: "Charcoal", ja: "チャコール" },
  { hex: "#C43B5C", en: "Berry Rose", ja: "ローズ" },
];

export const BG_COLORS: ColorOption[] = [
  { hex: "#F3E7CF", en: "Parchment", ja: "パーチメント" },
  { hex: "#CFE5DF", en: "Seafoam", ja: "シーフォーム" },
  { hex: "#D4E4F4", en: "Skyline", ja: "スカイ" },
  { hex: "#F5D6C6", en: "Sunburst", ja: "サンセット" },
  { hex: "#D9E4CC", en: "Meadow", ja: "セージ" },
  { hex: "#DDD8EC", en: "Twilight", ja: "ラベンダー" },
];

export const HAIR_STYLES: StyleOption<CharacterHairStyle>[] = [
  { id: "short", en: "Classic Part", ja: "ショート" },
  { id: "wavy", en: "Wavy", ja: "ウェーブ" },
  { id: "long", en: "Flowing Long", ja: "ロング" },
  { id: "bob", en: "Neat Bob", ja: "ボブ" },
  { id: "curly", en: "Curly Crown", ja: "カーリー" },
  { id: "bun", en: "Top Bun", ja: "お団子" },
  { id: "spiky", en: "Anime Spiky", ja: "ツンツン" },
  { id: "mohawk", en: "Wild Mohawk", ja: "モヒカン" },
  { id: "afro", en: "Mega Afro", ja: "ビッグアフロ" },
  { id: "bald", en: "Shiny Bald", ja: "ツルピカ" },
];

export const CHARACTER_EXPRESSIONS: StyleOption<CharacterExpression>[] = [
  { id: "smile", en: "Warm Smile", ja: "スマイル" },
  { id: "cheerful", en: "Big Grin", ja: "元気" },
  { id: "calm", en: "Calm Focus", ja: "クール" },
  { id: "wink", en: "Cheeky Wink", ja: "ウインク" },
  { id: "silly", en: "Goofy Derp", ja: "おとぼけ" },
  { id: "shocked", en: "Mind Blown", ja: "びっくり" },
  { id: "smug", en: "Cool Smirk", ja: "ドヤ顔" },
  { id: "dizzy", en: "Brain Fried", ja: "目が回る" },
  { id: "angry", en: "Tiny Rage", ja: "ぷんぷん" },
];

export const CHARACTER_QUIRKS: StyleOption<CharacterQuirk>[] = [
  { id: "none", en: "None", ja: "なし" },
  { id: "mustache", en: "Handlebar Stache", ja: "クルクルひげ" },
  { id: "beard", en: "Wizard Beard", ja: "もふもふヒゲ" },
  { id: "blush", en: "Anime Sparkles", ja: "キラキラ照れ" },
  { id: "freckles", en: "Bandage & Freckles", ja: "絆創膏＆そばかす" },
  { id: "bucktooth", en: "Buck Tooth", ja: "出っ歯スマイル" },
  { id: "googly", en: "Swirl Glasses", ja: "ぐるぐるメガネ" },
  { id: "clown", en: "Clown Nose", ja: "ピエロの赤鼻" },
  { id: "catwhiskers", en: "Cat Whiskers", ja: "ネコひげ" },
  { id: "unibrow", en: "Unibrow & Sweat", ja: "一本眉＆汗" },
];

export const RARE_COSMETICS: RareCosmeticDef[] = [
  {
    id: "map",
    nameEn: "Cartographer's Brass Hat",
    nameJa: "地図職人の真鍮ハット",
    courseEn: "World Map Course",
    courseJa: "世界地図コース",
    descEn: "Safari expedition brim with a gilded compass badge.",
    descJa: "金のコンパス章が輝く探検家ハット。",
    accentHex: "#B57B14",
  },
  {
    id: "flag",
    nameEn: "Heraldic Gold Laurels",
    nameJa: "紋章の黄金ローレル",
    courseEn: "World Flags Course",
    courseJa: "世界の国旗コース",
    descEn: "Ceremonial golden olive wreath & heraldic sash.",
    descJa: "栄誉の黄金オリーブ冠とサッシュ。",
    accentHex: "#C98D1C",
  },
  {
    id: "cap",
    nameEn: "Ambassador's Crown",
    nameJa: "大使のロイヤルクラウン",
    courseEn: "World Capitals Course",
    courseJa: "世界の首都コース",
    descEn: "Sovereign gold crown set with a crimson ruby.",
    descJa: "紅のルビーを戴く黄金の王冠。",
    accentHex: "#A83C21",
  },
  {
    id: "curr",
    nameEn: "Mintmaster's Monocle",
    nameJa: "造幣長の黄金モノクル",
    courseEn: "World Currencies Course",
    courseJa: "世界の通貨コース",
    descEn: "Polished gold monocle with a fine pocket chain.",
    descJa: "繊細な金鎖付きの片眼鏡。",
    accentHex: "#B57B14",
  },
  {
    id: "dial",
    nameEn: "Operator Brass Headset",
    nameJa: "国際通信士の真鍮ヘッドセット",
    courseEn: "Dialing Codes Course",
    courseJa: "国際電話番号コース",
    descEn: "Vintage brass-and-leather long-distance comms set.",
    descJa: "真鍮と革のクラシック通信ヘッドセット。",
    accentHex: "#8A4F17",
  },
  {
    id: "lang",
    nameEn: "Polyglot Velvet Beret",
    nameJa: "多言語学者のベレー帽",
    courseEn: "Languages Course",
    courseJa: "世界の言語コース",
    descEn: "Scholar's velvet beret pinned with a golden quill.",
    descJa: "金の羽根ペンを飾ったベルベットのベレー帽。",
    accentHex: "#6D2E46",
  },
  {
    id: "tld",
    nameEn: "Netrunner Holo-Visor",
    nameJa: "ドメイン・ホロバイザー",
    courseEn: "Internet TLDs Course",
    courseJa: "ドメイン (.tld) コース",
    descEn: "Translucent cyan-gold optical domain visor.",
    descJa: "近未来サイアン＆ゴールドの光学バイザー。",
    accentHex: "#1E88A8",
  },
  {
    id: "drive",
    nameEn: "Grand Prix Rally Goggles",
    nameJa: "グランプリ・ゴーグル",
    courseEn: "Driving Side Course",
    courseJa: "通行区分コース",
    descEn: "Heritage leather & brass touring goggles.",
    descJa: "クラシックレース用の革製真鍮ゴーグル。",
    accentHex: "#8A2F17",
  },
  {
    id: "sub",
    nameEn: "Celestial Astrolabe Halo",
    nameJa: "天体アストロラーベの光輪",
    courseEn: "Subregions Course",
    courseJa: "世界の小地域コース",
    descEn: "Radiant brass astrolabe ring behind your portrait.",
    descJa: "背後に輝く天測儀アストロラーベの光輪。",
    accentHex: "#C98D1C",
  },
  {
    id: "us",
    nameEn: "Federal Ranger Star Hat",
    nameJa: "レンジャー・スターハット",
    courseEn: "U.S. States Course",
    courseJa: "米国の州・州都コース",
    descEn: "Classic frontier hat stamped with a gold star.",
    descJa: "黄金の星が輝くフロンティアハット。",
    accentHex: "#233F66",
  },
  {
    id: "ac",
    nameEn: "Bell-Line Gold Aviators",
    nameJa: "ゴールド・アビエーター",
    courseEn: "U.S. Area Codes Course",
    courseJa: "米国市外局番コース",
    descEn: "Iconic gold-rimmed retro aviator sunglasses.",
    descJa: "金縁のクラシック・アビエーターサングラス。",
    accentHex: "#2F6633",
  },
  {
    id: "bones",
    nameEn: "Calavera Bone Crown",
    nameJa: "ボーンマスター冠",
    courseEn: "Bones Course",
    courseJa: "骨格（骨）コース",
    descEn: "Ivory bone-crest headband topped with an enamel skull emblem.",
    descJa: "象牙色の骨クラウンとスカル紋章の冠。",
    accentHex: "#6B5B45",
  },
  {
    id: "muscles",
    nameEn: "Olympian Champion Band",
    nameJa: "オリンピアン・アスリートバンド",
    courseEn: "Muscles Course",
    courseJa: "筋肉コース",
    descEn: "Crimson-gold athletic headband & laurel clasp for anatomical mastery.",
    descJa: "紅と金のアスリートヘッドバンドと月桂留め具。",
    accentHex: "#B52B2B",
  },
];

export const RARE_COSMETIC_BY_ID: Record<string, RareCosmeticDef> = Object.fromEntries(
  RARE_COSMETICS.map((c) => [c.id, c])
);

export const DEFAULT_CHARACTER_AVATAR: CharacterAvatarConfig = {
  gender: "male",
  skinTone: SKIN_TONES[1].hex,
  hairStyle: "short",
  hairColor: HAIR_COLORS[1].hex,
  eyeColor: EYE_COLORS[0].hex,
  outfitColor: OUTFIT_COLORS[0].hex,
  bgColor: BG_COLORS[0].hex,
  expression: "smile",
  quirk: "none",
  cosmetic: "none",
};

const VALID_HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_HAIR = new Set<string>(HAIR_STYLES.map((h) => h.id));
const VALID_EXPR = new Set<string>(CHARACTER_EXPRESSIONS.map((e) => e.id));
const VALID_QUIRK = new Set<string>(CHARACTER_QUIRKS.map((q) => q.id));
const VALID_COSMETICS = new Set<string>(["none", ...RARE_COSMETICS.map((c) => c.id)]);

function pickHex(val: unknown, fallback: string): string {
  return typeof val === "string" && VALID_HEX_RE.test(val.trim()) ? val.trim().toUpperCase() : fallback;
}

export function sanitizeCharacterConfig(
  raw?: Partial<CharacterAvatarConfig> | null
): CharacterAvatarConfig {
  return {
    gender: raw?.gender === "female" ? "female" : "male",
    skinTone: pickHex(raw?.skinTone, DEFAULT_CHARACTER_AVATAR.skinTone),
    hairStyle:
      typeof raw?.hairStyle === "string" && VALID_HAIR.has(raw.hairStyle)
        ? (raw.hairStyle as CharacterHairStyle)
        : DEFAULT_CHARACTER_AVATAR.hairStyle,
    hairColor: pickHex(raw?.hairColor, DEFAULT_CHARACTER_AVATAR.hairColor),
    eyeColor: pickHex(raw?.eyeColor, DEFAULT_CHARACTER_AVATAR.eyeColor),
    outfitColor: pickHex(raw?.outfitColor, DEFAULT_CHARACTER_AVATAR.outfitColor),
    bgColor: pickHex(raw?.bgColor, DEFAULT_CHARACTER_AVATAR.bgColor),
    expression:
      typeof raw?.expression === "string" && VALID_EXPR.has(raw.expression)
        ? (raw.expression as CharacterExpression)
        : DEFAULT_CHARACTER_AVATAR.expression,
    quirk:
      typeof raw?.quirk === "string" && VALID_QUIRK.has(raw.quirk)
        ? (raw.quirk as CharacterQuirk)
        : "none",
    cosmetic:
      typeof raw?.cosmetic === "string" && VALID_COSMETICS.has(raw.cosmetic)
        ? (raw.cosmetic as RareCosmeticId)
        : "none",
  };
}

function idxOrHex(hex: string, list: ColorOption[]): string {
  const up = hex.toUpperCase();
  const idx = list.findIndex((x) => x.hex.toUpperCase() === up);
  return idx >= 0 ? String(idx) : up.slice(1);
}

function hexFromToken(tok: string, list: ColorOption[], fallback: string): string {
  if (/^\d+$/.test(tok)) {
    const idx = Number(tok);
    if (idx >= 0 && idx < list.length) return list[idx].hex;
  }
  if (/^[0-9a-fA-F]{6}$/.test(tok)) return `#${tok.toUpperCase()}`;
  return fallback;
}

export function encodeCharacterCode(cfg: CharacterAvatarConfig): string {
  const s = idxOrHex(cfg.skinTone, SKIN_TONES);
  const hs = Math.max(0, HAIR_STYLES.findIndex((h) => h.id === cfg.hairStyle));
  const hc = idxOrHex(cfg.hairColor, HAIR_COLORS);
  const ec = idxOrHex(cfg.eyeColor, EYE_COLORS);
  const oc = idxOrHex(cfg.outfitColor, OUTFIT_COLORS);
  const bc = idxOrHex(cfg.bgColor, BG_COLORS);
  const ex = Math.max(0, CHARACTER_EXPRESSIONS.findIndex((e) => e.id === cfg.expression));
  const cos = cfg.cosmetic === "none" ? "-" : cfg.cosmetic;
  const g = cfg.gender === "female" ? "f" : "m";
  const q = Math.max(0, CHARACTER_QUIRKS.findIndex((x) => x.id === cfg.quirk));
  return `ch:${s}.${hs}.${hc}.${ec}.${oc}.${bc}.${ex}.${cos}.${g}.${q}`;
}

export function decodeCharacterCode(raw: string): CharacterAvatarConfig | null {
  if (!raw || !raw.startsWith("ch:")) return null;
  const parts = raw.slice(3).split(".");
  if (parts.length < 7) return null;
  const hsIdx = Number(parts[1]);
  const exIdx = Number(parts[6]);
  const cosRaw = parts[7] && parts[7] !== "-" ? parts[7] : "none";
  const gender: CharacterGender = parts[8] === "f" ? "female" : "male";
  const qIdx = parts[9] !== undefined ? Number(parts[9]) : 0;
  return sanitizeCharacterConfig({
    gender,
    skinTone: hexFromToken(parts[0], SKIN_TONES, DEFAULT_CHARACTER_AVATAR.skinTone),
    hairStyle: HAIR_STYLES[hsIdx]?.id || DEFAULT_CHARACTER_AVATAR.hairStyle,
    hairColor: hexFromToken(parts[2], HAIR_COLORS, DEFAULT_CHARACTER_AVATAR.hairColor),
    eyeColor: hexFromToken(parts[3], EYE_COLORS, DEFAULT_CHARACTER_AVATAR.eyeColor),
    outfitColor: hexFromToken(parts[4], OUTFIT_COLORS, DEFAULT_CHARACTER_AVATAR.outfitColor),
    bgColor: hexFromToken(parts[5], BG_COLORS, DEFAULT_CHARACTER_AVATAR.bgColor),
    expression: CHARACTER_EXPRESSIONS[exIdx]?.id || DEFAULT_CHARACTER_AVATAR.expression,
    quirk: CHARACTER_QUIRKS[qIdx]?.id || "none",
    cosmetic: VALID_COSMETICS.has(cosRaw) ? (cosRaw as RareCosmeticId) : "none",
  });
}

export function randomCharacterConfig(
  keepCosmetic: RareCosmeticId = "none"
): CharacterAvatarConfig {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const gender: CharacterGender = Math.random() < 0.5 ? "male" : "female";
  const hairPool =
    gender === "female"
      ? HAIR_STYLES.filter((h) => h.id !== "bald" || Math.random() < 0.25)
      : HAIR_STYLES;
  const quirkPool =
    gender === "female"
      ? CHARACTER_QUIRKS.filter((q) => (q.id !== "beard" && q.id !== "mustache") || Math.random() < 0.2)
      : CHARACTER_QUIRKS;
  return {
    gender,
    skinTone: pick(SKIN_TONES).hex,
    hairStyle: pick(hairPool).id,
    hairColor: pick(HAIR_COLORS).hex,
    eyeColor: pick(EYE_COLORS).hex,
    outfitColor: pick(OUTFIT_COLORS).hex,
    bgColor: pick(BG_COLORS).hex,
    expression: pick(CHARACTER_EXPRESSIONS).id,
    quirk: pick(quirkPool).id,
    cosmetic: keepCosmetic,
  };
}

function adjustHex(hex: string, amount: number): string {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 0xff) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function renderCharacterSvg(cfg: CharacterAvatarConfig, sizePx = 80): SVGSVGElement {
  const c = sanitizeCharacterConfig(cfg);
  const svg = svgEl("svg", {
    viewBox: "0 0 120 120",
    width: sizePx,
    height: sizePx,
    "aria-hidden": "true",
    class: "char-avatar-svg",
  });

  const skinDark = adjustHex(c.skinTone, -24);
  const skinBlush = adjustHex(c.skinTone, -14);
  const hairDark = adjustHex(c.hairColor, -22);
  const hairLight = adjustHex(c.hairColor, 26);
  const outfitDark = adjustHex(c.outfitColor, -24);
  const outfitLight = adjustHex(c.outfitColor, 26);
  const bgDark = adjustHex(c.bgColor, -14);

  // Backdrop
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: 120, height: 120, fill: c.bgColor }));
  svg.appendChild(
    svgEl("circle", { cx: 36, cy: 28, r: 44, fill: "#FFFFFF", opacity: 0.34 })
  );
  svg.appendChild(
    svgEl("circle", { cx: 92, cy: 98, r: 38, fill: bgDark, opacity: 0.38 })
  );

  // Back cosmetic layer: Celestial Astrolabe Halo (sub)
  if (c.cosmetic === "sub") {
    const halo = svgEl("g", {});
    halo.appendChild(
      svgEl("circle", {
        cx: 60,
        cy: 54,
        r: 44,
        fill: "none",
        stroke: "#E2A933",
        "stroke-width": 2.4,
        "stroke-dasharray": "5 3",
      })
    );
    halo.appendChild(
      svgEl("circle", {
        cx: 60,
        cy: 54,
        r: 38,
        fill: "none",
        stroke: "#FBE398",
        "stroke-width": 1.6,
      })
    );
    for (const [sx, sy] of [
      [18, 42],
      [102, 42],
      [60, 8],
      [25, 22],
      [95, 22],
    ]) {
      halo.appendChild(svgEl("circle", { cx: sx, cy: sy, r: 2.3, fill: "#FFE48A" }));
    }
    svg.appendChild(halo);
  }

  const isFemale = c.gender === "female";

  // Back hair layer for long/wavy/bun/bob/afro
  if (c.hairStyle === "long") {
    svg.appendChild(
      svgEl("path", {
        d: "M27 52 C24 75 24 98 31 118 L89 118 C96 98 96 75 93 52 C90 26 30 26 27 52 Z",
        fill: hairDark,
      })
    );
  } else if (c.hairStyle === "wavy") {
    svg.appendChild(
      svgEl("path", {
        d: "M26 52 C22 70 28 84 26 98 L94 98 C92 84 98 70 94 52 C90 25 30 25 26 52 Z",
        fill: hairDark,
      })
    );
  } else if (c.hairStyle === "bob") {
    svg.appendChild(
      svgEl("path", {
        d: "M28 52 C25 70 27 83 34 89 L86 89 C93 83 95 70 92 52 C88 26 32 26 28 52 Z",
        fill: hairDark,
      })
    );
  } else if (c.hairStyle === "curly") {
    const puffs = [
      [30, 44, 12],
      [90, 44, 12],
      [35, 31, 13],
      [85, 31, 13],
      [48, 22, 13],
      [72, 22, 13],
      [60, 20, 14],
    ];
    for (const [px, py, pr] of puffs) {
      svg.appendChild(svgEl("circle", { cx: px, cy: py, r: pr, fill: hairDark }));
    }
  } else if (c.hairStyle === "bun") {
    svg.appendChild(svgEl("circle", { cx: 60, cy: 19, r: 13, fill: hairDark }));
    svg.appendChild(
      svgEl("path", {
        d: "M51 15 Q60 10 69 16",
        fill: "none",
        stroke: hairLight,
        "stroke-width": 2,
        "stroke-linecap": "round",
        opacity: 0.5,
      })
    );
  } else if (c.hairStyle === "afro") {
    svg.appendChild(svgEl("ellipse", { cx: 60, cy: 42, rx: 38, ry: 31, fill: hairDark }));
    svg.appendChild(svgEl("circle", { cx: 29, cy: 40, r: 12, fill: c.hairColor }));
    svg.appendChild(svgEl("circle", { cx: 91, cy: 40, r: 12, fill: c.hairColor }));
    svg.appendChild(svgEl("circle", { cx: 44, cy: 19, r: 13, fill: c.hairColor }));
    svg.appendChild(svgEl("circle", { cx: 76, cy: 19, r: 13, fill: c.hairColor }));
    svg.appendChild(svgEl("circle", { cx: 60, cy: 16, r: 14, fill: c.hairColor }));
  }

  // Shoulders & Expedition Outfit (tailored slightly for Male vs Female silhouette)
  svg.appendChild(
    svgEl("path", {
      d: isFemale
        ? "M21 122 C23 98 37 88 60 88 C83 88 97 98 99 122 Z"
        : "M16 122 C18 96 34 87 60 87 C86 87 102 96 104 122 Z",
      fill: c.outfitColor,
    })
  );
  svg.appendChild(
    svgEl("path", {
      d: isFemale
        ? "M60 88 C83 88 97 98 99 122 L60 122 Z"
        : "M60 87 C86 87 102 96 104 122 L60 122 Z",
      fill: outfitDark,
      opacity: 0.24,
    })
  );
  // Inner shirt + collar
  if (isFemale) {
    svg.appendChild(
      svgEl("path", {
        d: "M48 88 Q60 102 72 88 Z",
        fill: "#FAF5EB",
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: "M46 88 Q60 104 74 88",
        fill: "none",
        stroke: outfitLight,
        "stroke-width": 3,
        "stroke-linecap": "round",
      })
    );
  } else {
    svg.appendChild(
      svgEl("path", {
        d: "M46 88 L60 106 L74 88 Z",
        fill: "#FAF5EB",
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: "M42 88 L56 105 L47 108 L36 93 Z",
        fill: outfitLight,
        opacity: 0.9,
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: "M78 88 L64 105 L73 108 L84 93 Z",
        fill: outfitLight,
        opacity: 0.85,
      })
    );
  }

  // Flag course ceremonial sash on outfit
  if (c.cosmetic === "flag") {
    svg.appendChild(
      svgEl("path", {
        d: "M28 96 L40 91 L82 122 L67 122 Z",
        fill: "#D8A12A",
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: "M32 94 L37 92 L77 122 L72 122 Z",
        fill: "#9F2D1D",
      })
    );
  }

  // Neck + chin shadow
  svg.appendChild(
    svgEl("rect", {
      x: isFemale ? 52 : 50,
      y: 74,
      width: isFemale ? 16 : 20,
      height: 21,
      rx: 8,
      fill: c.skinTone,
    })
  );
  svg.appendChild(
    svgEl("path", {
      d: isFemale
        ? "M52 76 Q60 84 68 76 L68 82 Q60 87 52 82 Z"
        : "M50 76 Q60 85 70 76 L70 83 Q60 88 50 83 Z",
      fill: skinDark,
      opacity: 0.55,
    })
  );

  // Ears (+ subtle pearl studs for female base)
  svg.appendChild(svgEl("circle", { cx: 33, cy: 58, r: isFemale ? 5.6 : 6.2, fill: c.skinTone }));
  svg.appendChild(svgEl("circle", { cx: 33, cy: 58, r: 2.9, fill: skinDark, opacity: 0.45 }));
  svg.appendChild(svgEl("circle", { cx: 87, cy: 58, r: isFemale ? 5.6 : 6.2, fill: c.skinTone }));
  svg.appendChild(svgEl("circle", { cx: 87, cy: 58, r: 2.9, fill: skinDark, opacity: 0.45 }));
  if (isFemale) {
    svg.appendChild(svgEl("circle", { cx: 32.8, cy: 62.5, r: 1.7, fill: "#FFFDF6", stroke: "#D4A037", "stroke-width": 0.7 }));
    svg.appendChild(svgEl("circle", { cx: 87.2, cy: 62.5, r: 1.7, fill: "#FFFDF6", stroke: "#D4A037", "stroke-width": 0.7 }));
  }

  // Head (tapered softer oval jaw for Female, slightly stronger rounded rect for Male)
  if (isFemale) {
    svg.appendChild(
      svgEl("path", {
        d: "M35 49 C35 33 45 27 60 27 C75 27 85 33 85 49 C85 68 74 83 60 83 C46 83 35 68 35 49 Z",
        fill: c.skinTone,
      })
    );
  } else {
    svg.appendChild(
      svgEl("rect", {
        x: 34,
        y: 28,
        width: 52,
        height: 55,
        rx: 24,
        fill: c.skinTone,
      })
    );
  }

  // Cheek blush (extra bright + anime lines when quirk === "blush")
  if (c.quirk === "blush") {
    svg.appendChild(svgEl("ellipse", { cx: 43, cy: 61.5, rx: 6.5, ry: 3.6, fill: "#EB5E6B", opacity: 0.55 }));
    svg.appendChild(svgEl("ellipse", { cx: 77, cy: 61.5, rx: 6.5, ry: 3.6, fill: "#EB5E6B", opacity: 0.55 }));
    for (const bx of [40.5, 43.2, 75, 77.7]) {
      svg.appendChild(
        svgEl("line", { x1: bx, y1: 60, x2: bx - 1.5, y2: 63.5, stroke: "#D43D4F", "stroke-width": 1.1, "stroke-linecap": "round" })
      );
    }
    // Sparkle stars around cheeks
    svg.appendChild(svgEl("path", { d: "M27 42 L28.5 45.5 L32 47 L28.5 48.5 L27 52 L25.5 48.5 L22 47 L25.5 45.5 Z", fill: "#F7CE46" }));
    svg.appendChild(svgEl("path", { d: "M93 38 L94.2 40.8 L97 42 L94.2 43.2 L93 46 L91.8 43.2 L89 42 L91.8 40.8 Z", fill: "#F7CE46" }));
  } else {
    svg.appendChild(svgEl("ellipse", { cx: 43, cy: 62, rx: 5, ry: 2.8, fill: "#DE7768", opacity: isFemale ? 0.36 : 0.25 }));
    svg.appendChild(svgEl("ellipse", { cx: 77, cy: 62, rx: 5, ry: 2.8, fill: "#DE7768", opacity: isFemale ? 0.36 : 0.25 }));
  }

  // Quirk: Freckles & Comic Nose Bandage
  if (c.quirk === "freckles") {
    for (const [fx, fy] of [
      [41, 60], [44.5, 61.5], [42.5, 63.5],
      [79, 60], [75.5, 61.5], [77.5, 63.5],
    ]) {
      svg.appendChild(svgEl("circle", { cx: fx, cy: fy, r: 0.9, fill: skinDark, opacity: 0.75 }));
    }
  }

  // Quirk: Cat whiskers
  if (c.quirk === "catwhiskers") {
    for (const [x1, y1, x2, y2] of [
      [35, 59, 46, 60], [34, 63, 46, 62.5], [36, 67, 46, 65],
      [85, 59, 74, 60], [86, 63, 74, 62.5], [84, 67, 74, 65],
    ]) {
      svg.appendChild(
        svgEl("line", { x1, y1, x2, y2, stroke: "#3A2B22", "stroke-width": 1.3, "stroke-linecap": "round" })
      );
    }
  }

  // Quirk: Fluffy Wizard Beard (behind mouth)
  if (c.quirk === "beard") {
    svg.appendChild(
      svgEl("path", {
        d: "M35 58 C34 78 44 95 60 97 C76 95 86 78 85 58 C78 65 70 66 60 66 C50 66 42 65 35 58 Z",
        fill: c.hairColor,
      })
    );
    svg.appendChild(
      svgEl("ellipse", { cx: 60, cy: 70.5, rx: 10, ry: 6, fill: c.skinTone })
    );
  }

  // Eyes (expression-aware!)
  const drawNormalEye = (ex: number, ey = 54, rx = 5.1, ry = 5.5, irisOffX = 0, irisOffY = 0) => {
    svg.appendChild(svgEl("ellipse", { cx: ex, cy: ey, rx, ry, fill: "#FFFFFF" }));
    svg.appendChild(svgEl("circle", { cx: ex + irisOffX, cy: ey + 0.4 + irisOffY, r: 3.3, fill: c.eyeColor }));
    svg.appendChild(svgEl("circle", { cx: ex + irisOffX, cy: ey + 0.4 + irisOffY, r: 1.65, fill: "#171310" }));
    svg.appendChild(svgEl("circle", { cx: ex + 1.1 + irisOffX, cy: ey - 1 + irisOffY, r: 1.1, fill: "#FFFFFF" }));
    if (isFemale) {
      const lx = ex < 60 ? ex - 4.5 : ex + 4.5;
      const dir = ex < 60 ? -1 : 1;
      svg.appendChild(
        svgEl("path", {
          d: `M${lx} ${ey - 2} L${lx + dir * 2.5} ${ey - 4.2} M${lx + dir * 0.5} ${ey - 3.8} L${lx + dir * 2.4} ${ey - 6}`,
          stroke: "#1D1612",
          "stroke-width": 1.35,
          "stroke-linecap": "round",
        })
      );
    }
  };

  if (c.expression === "wink") {
    drawNormalEye(47);
    // Happy winking arc on right eye
    svg.appendChild(
      svgEl("path", {
        d: "M67.5 55 Q73 49.5 78.5 55",
        fill: "none",
        stroke: "#231914",
        "stroke-width": 2.6,
        "stroke-linecap": "round",
      })
    );
  } else if (c.expression === "silly") {
    // Mismatched googly-sized cross-eyed look
    drawNormalEye(47, 53.5, 5.7, 6.2, 1.4, -0.8);
    drawNormalEye(73, 55, 4.4, 4.7, -1.3, 1.0);
  } else if (c.expression === "shocked") {
    // Giant wide eyes with tiny pinpoint pupils
    for (const ex of [47, 73]) {
      svg.appendChild(svgEl("circle", { cx: ex, cy: 54, r: 6.4, fill: "#FFFFFF", stroke: skinDark, "stroke-width": 0.6 }));
      svg.appendChild(svgEl("circle", { cx: ex, cy: 54, r: 1.8, fill: "#171310" }));
      svg.appendChild(svgEl("circle", { cx: ex + 0.8, cy: 52.8, r: 0.8, fill: "#FFFFFF" }));
    }
  } else if (c.expression === "smug") {
    for (const ex of [47, 73]) {
      drawNormalEye(ex, 54.5, 5.1, 4.6, 0.8, 0.3);
      // Half-closed cool upper eyelid
      svg.appendChild(
        svgEl("path", {
          d: `M${ex - 5.4} 52.5 Q${ex} 50 ${ex + 5.4} 52.5 L${ex + 5.4} 49 L${ex - 5.4} 49 Z`,
          fill: c.skinTone,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: `M${ex - 5.2} 52.5 Q${ex} 51 ${ex + 5.2} 52.5`,
          fill: "none",
          stroke: "#231914",
          "stroke-width": 1.6,
          "stroke-linecap": "round",
        })
      );
    }
  } else if (c.expression === "dizzy") {
    // Spiral dizzy eyes
    for (const ex of [47, 73]) {
      svg.appendChild(svgEl("circle", { cx: ex, cy: 54, r: 5.5, fill: "#FFFFFF" }));
      svg.appendChild(
        svgEl("path", {
          d: `M${ex} 54 C${ex + 1.5} 52.5 ${ex + 2} 55.5 ${ex} 56 C${ex - 2.5} 56 ${ex - 3} 51.5 ${ex} 51 C${ex + 3.8} 51 ${ex + 4} 57 ${ex} 58`,
          fill: "none",
          stroke: "#231914",
          "stroke-width": 1.4,
          "stroke-linecap": "round",
        })
      );
    }
  } else if (c.expression === "angry") {
    drawNormalEye(47, 54.5, 4.9, 4.9, 0.5, 0);
    drawNormalEye(73, 54.5, 4.9, 4.9, -0.5, 0);
  } else {
    drawNormalEye(47);
    drawNormalEye(73);
  }

  // Eyebrows (or Mega Unibrow quirk!)
  const browStroke = isFemale ? 1.8 : 2.3;
  if (c.quirk === "unibrow") {
    svg.appendChild(
      svgEl("path", {
        d: "M40 46 Q50 43 60 45.5 Q70 43 80 46",
        fill: "none",
        stroke: hairDark,
        "stroke-width": 4.2,
        "stroke-linecap": "round",
      })
    );
    // Anime sweatdrop on temple
    svg.appendChild(
      svgEl("path", {
        d: "M82 37 C85 42 86 46 82 47.5 C78 46 79 42 82 37 Z",
        fill: "#7FD3F7",
        stroke: "#2E84B5",
        "stroke-width": 1,
      })
    );
  } else if (c.expression === "angry") {
    svg.appendChild(svgEl("path", { d: "M41 44 L53 48.5", stroke: hairDark, "stroke-width": 2.6, "stroke-linecap": "round" }));
    svg.appendChild(svgEl("path", { d: "M79 44 L67 48.5", stroke: hairDark, "stroke-width": 2.6, "stroke-linecap": "round" }));
    // Comic anger vein mark
    svg.appendChild(
      svgEl("path", {
        d: "M76 34 Q78 37 81 36 M76 39 Q78 37 77 33 M81 39 Q78 37 82 34",
        fill: "none",
        stroke: "#D13B2E",
        "stroke-width": 1.4,
        "stroke-linecap": "round",
      })
    );
  } else if (c.expression === "shocked") {
    svg.appendChild(svgEl("path", { d: "M41.5 42.5 Q47 39 52.5 42.5", fill: "none", stroke: hairDark, "stroke-width": browStroke, "stroke-linecap": "round" }));
    svg.appendChild(svgEl("path", { d: "M67.5 42.5 Q73 39 78.5 42.5", fill: "none", stroke: hairDark, "stroke-width": browStroke, "stroke-linecap": "round" }));
  } else if (c.expression === "smug") {
    svg.appendChild(svgEl("path", { d: "M41.5 47 Q47 45.8 52.5 46.5", fill: "none", stroke: hairDark, "stroke-width": browStroke, "stroke-linecap": "round" }));
    svg.appendChild(svgEl("path", { d: "M67.5 45 Q73 41.5 78.5 44.5", fill: "none", stroke: hairDark, "stroke-width": browStroke, "stroke-linecap": "round" }));
  } else {
    const browY = c.expression === "cheerful" || c.expression === "wink" ? 45.0 : 46.4;
    const arch = isFemale ? 2.8 : 2.1;
    svg.appendChild(
      svgEl("path", {
        d: `M41.5 ${browY} Q47 ${browY - arch} 52.5 ${browY}`,
        fill: "none",
        stroke: hairDark,
        "stroke-width": browStroke,
        "stroke-linecap": "round",
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: `M67.5 ${browY} Q73 ${browY - arch} 78.5 ${browY}`,
        fill: "none",
        stroke: hairDark,
        "stroke-width": browStroke,
        "stroke-linecap": "round",
      })
    );
  }

  // Nose (or Clown Nose / Cat Nose / Nose Bandage)
  if (c.quirk === "clown") {
    svg.appendChild(svgEl("circle", { cx: 60, cy: 60, r: 5.8, fill: "#E0312B", stroke: "#8F1814", "stroke-width": 1 }));
    svg.appendChild(svgEl("circle", { cx: 58, cy: 58, r: 1.7, fill: "#FFFFFF", opacity: 0.75 }));
  } else if (c.quirk === "catwhiskers") {
    svg.appendChild(svgEl("polygon", { points: "56.5,58.5 63.5,58.5 60,62.5", fill: "#F0718D" }));
  } else {
    svg.appendChild(
      svgEl("path", {
        d: "M59 53 Q61.5 59 58.5 62",
        fill: "none",
        stroke: skinBlush,
        "stroke-width": 2,
        "stroke-linecap": "round",
      })
    );
    if (c.quirk === "freckles") {
      // Comic white/tan plaster bandage across bridge of nose
      svg.appendChild(
        svgEl("rect", {
          x: 52.5,
          y: 55.5,
          width: 15,
          height: 5.5,
          rx: 2,
          fill: "#FFF8EB",
          stroke: "#D4B68C",
          "stroke-width": 0.9,
          transform: "rotate(-6 60 58)",
        })
      );
    }
  }

  // Mouth / Expression (+ Buck Tooth quirk)
  const mouthColor = isFemale ? "#B8474D" : "#7B4437";
  if (c.expression === "cheerful") {
    svg.appendChild(svgEl("path", { d: "M51 67 Q60 76 69 67 Z", fill: "#8A332A" }));
    svg.appendChild(svgEl("path", { d: "M53 67.5 Q60 70 67 67.5 Z", fill: "#FFFFFF" }));
  } else if (c.expression === "wink") {
    svg.appendChild(svgEl("path", { d: "M52 67.5 Q60 73 68 67.5", fill: "none", stroke: mouthColor, "stroke-width": 2.3, "stroke-linecap": "round" }));
    // Playful tongue sticking out
    svg.appendChild(svgEl("path", { d: "M60 69.5 C60 76 66.5 76 66.5 69.5 Z", fill: "#F06B7D", stroke: "#8A332A", "stroke-width": 0.9 }));
  } else if (c.expression === "silly") {
    svg.appendChild(svgEl("path", { d: "M50 68 Q55 72 60 68.5 Q65 65 70 69", fill: "none", stroke: mouthColor, "stroke-width": 2.4, "stroke-linecap": "round" }));
    svg.appendChild(svgEl("path", { d: "M56 70.5 C56 77.5 63.5 77.5 63.5 69 Z", fill: "#F06B7D", stroke: "#8A332A", "stroke-width": 0.9 }));
  } else if (c.expression === "shocked") {
    svg.appendChild(svgEl("ellipse", { cx: 60, cy: 70.5, rx: 4.5, ry: 6, fill: "#7A2922", stroke: "#4B1712", "stroke-width": 1.1 }));
  } else if (c.expression === "smug") {
    svg.appendChild(svgEl("path", { d: "M53 69.5 Q62 71.5 68 66.5", fill: "none", stroke: mouthColor, "stroke-width": 2.3, "stroke-linecap": "round" }));
  } else if (c.expression === "dizzy") {
    svg.appendChild(svgEl("path", { d: "M51 70 Q54 67 57 70 Q60 73 63 70 Q66 67 69 70", fill: "none", stroke: mouthColor, "stroke-width": 2.2, "stroke-linecap": "round" }));
  } else if (c.expression === "angry") {
    // Gritted teeth scowl
    svg.appendChild(svgEl("rect", { x: 52, y: 67.5, width: 16, height: 5.5, rx: 2.5, fill: "#FFFFFF", stroke: "#59221C", "stroke-width": 1.3 }));
    svg.appendChild(svgEl("line", { x1: 52.5, y1: 70.2, x2: 67.5, y2: 70.2, stroke: "#59221C", "stroke-width": 0.9 }));
    svg.appendChild(svgEl("line", { x1: 57, y1: 68, x2: 57, y2: 72.5, stroke: "#59221C", "stroke-width": 0.8 }));
    svg.appendChild(svgEl("line", { x1: 63, y1: 68, x2: 63, y2: 72.5, stroke: "#59221C", "stroke-width": 0.8 }));
  } else if (c.expression === "calm") {
    svg.appendChild(svgEl("path", { d: "M53 69 Q60 72 67 69", fill: "none", stroke: mouthColor, "stroke-width": 2.2, "stroke-linecap": "round" }));
  } else {
    svg.appendChild(svgEl("path", { d: "M51.5 67.5 Q60 74.5 68.5 67.5", fill: "none", stroke: mouthColor, "stroke-width": 2.4, "stroke-linecap": "round" }));
  }

  if (c.quirk === "bucktooth") {
    svg.appendChild(svgEl("rect", { x: 56.8, y: 69.2, width: 3.1, height: 4.2, rx: 0.9, fill: "#FFFFFF", stroke: "#593026", "stroke-width": 0.8 }));
    svg.appendChild(svgEl("rect", { x: 60.1, y: 69.2, width: 3.1, height: 4.2, rx: 0.9, fill: "#FFFFFF", stroke: "#593026", "stroke-width": 0.8 }));
  }

  // Quirk: Handlebar Mustache (sits cleanly over upper lip)
  if (c.quirk === "mustache") {
    svg.appendChild(
      svgEl("path", {
        d: "M60 65.5 C54 61.5 46 66 42 63.5 C40 62 41 59.5 43.5 60 C42.5 63.5 48.5 68.5 60 66.8 C71.5 68.5 77.5 63.5 76.5 60 C79 59.5 80 62 78 63.5 C74 66 66 61.5 60 65.5 Z",
        fill: c.hairColor,
        stroke: hairDark,
        "stroke-width": 0.7,
      })
    );
  }

  // Quirk: Swirl Nerd Glasses (drawn before hats/front hair bangs)
  if (c.quirk === "googly") {
    for (const gx of [47, 73]) {
      svg.appendChild(svgEl("circle", { cx: gx, cy: 54, r: 9.2, fill: "rgba(255,255,255,0.45)", stroke: "#2D251E", "stroke-width": 2.3 }));
      svg.appendChild(
        svgEl("path", {
          d: `M${gx} 54 C${gx + 2} 52 ${gx + 3} 56 ${gx} 57 C${gx - 4} 57 ${gx - 4.5} 50.5 ${gx} 50 C${gx + 5.5} 50 ${gx + 5.5} 58 ${gx} 59`,
          fill: "none",
          stroke: "#483B2E",
          "stroke-width": 1.3,
          "stroke-linecap": "round",
          opacity: 0.6,
        })
      );
    }
    svg.appendChild(svgEl("line", { x1: 56.2, y1: 54, x2: 63.8, y2: 54, stroke: "#2D251E", "stroke-width": 2.3 }));
  }

  // Front hair layer
  if (c.hairStyle === "short") {
    svg.appendChild(
      svgEl("path", {
        d: "M33 49 C32 30 46 21 61 21 C76 21 88 30 87 49 C84 39 75 34 65 36 C56 38 45 36 33 49 Z",
        fill: c.hairColor,
      })
    );
    svg.appendChild(
      svgEl("path", {
        d: "M43 29 Q58 24 72 29",
        fill: "none",
        stroke: hairLight,
        "stroke-width": 2.2,
        "stroke-linecap": "round",
        opacity: 0.45,
      })
    );
  } else if (c.hairStyle === "wavy") {
    svg.appendChild(
      svgEl("path", {
        d: "M32 52 C31 30 45 21 60 21 C75 21 89 30 88 52 C83 41 72 34 62 39 C51 44 41 37 32 52 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "long") {
    svg.appendChild(
      svgEl("path", {
        d: "M31 54 C30 29 45 21 60 21 C75 21 90 29 89 54 C85 40 73 34 60 36 C47 34 35 40 31 54 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "bob") {
    svg.appendChild(
      svgEl("path", {
        d: "M32 50 C32 29 45 21 60 21 C75 21 88 29 88 50 L85 43 C77 38 66 37 60 37 C54 37 43 38 35 43 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "curly") {
    const frontCurls = [
      [38, 35, 9],
      [50, 29, 10],
      [62, 28, 10],
      [74, 30, 10],
      [83, 36, 8.5],
    ];
    for (const [px, py, pr] of frontCurls) {
      svg.appendChild(svgEl("circle", { cx: px, cy: py, r: pr, fill: c.hairColor }));
    }
  } else if (c.hairStyle === "bun") {
    svg.appendChild(
      svgEl("path", {
        d: "M33 48 C34 29 46 23 60 23 C74 23 86 29 87 48 C80 37 70 35 60 35 C50 35 40 37 33 48 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "spiky") {
    svg.appendChild(
      svgEl("path", {
        d: "M33 48 L30 33 L41 34 L41 18 L52 28 L60 12 L68 28 L79 18 L79 34 L90 33 L87 48 C80 39 70 36 60 37 C50 36 40 39 33 48 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "mohawk") {
    svg.appendChild(
      svgEl("path", {
        d: "M51 35 L49 12 L56 17 L60 7 L64 17 L71 12 L69 35 Q60 33 51 35 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "afro") {
    svg.appendChild(
      svgEl("path", {
        d: "M33 45 C34 27 46 22 60 22 C74 22 86 27 87 45 C79 36 70 35 60 35 C50 35 41 36 33 45 Z",
        fill: c.hairColor,
      })
    );
  } else if (c.hairStyle === "bald") {
    // Glossy comic dome highlight
    svg.appendChild(
      svgEl("path", {
        d: "M43 37 Q49 30 57 31",
        fill: "none",
        stroke: "#FFFFFF",
        "stroke-width": 2.6,
        "stroke-linecap": "round",
        opacity: 0.72,
      })
    );
    svg.appendChild(svgEl("circle", { cx: 61, cy: 31.5, r: 1.4, fill: "#FFFFFF", opacity: 0.72 }));
  }

  // Front Rare Cosmetic Layers
  switch (c.cosmetic) {
    case "map": {
      // Cartographer's Brass Explorer Pith / Compass Hat
      svg.appendChild(
        svgEl("ellipse", { cx: 60, cy: 29, rx: 37, ry: 7.5, fill: "#D4AE6E", stroke: "#8A6327", "stroke-width": 1.3 })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M37 28 C39 12 81 12 83 28 Z",
          fill: "#E5C68C",
          stroke: "#8A6327",
          "stroke-width": 1.2,
        })
      );
      svg.appendChild(svgEl("rect", { x: 37, y: 24, width: 46, height: 4.5, rx: 2, fill: "#8A2F17" }));
      svg.appendChild(svgEl("circle", { cx: 60, cy: 21, r: 4.5, fill: "#E2A933", stroke: "#6F4910", "stroke-width": 1 }));
      svg.appendChild(svgEl("polygon", { points: "60,17.8 61.5,21 60,24.2 58.5,21", fill: "#FFFDF6" }));
      break;
    }
    case "flag": {
      // Golden Olive Laurel Crown
      const g = svgEl("g", {});
      const leftLeaves: [number, number, number][] = [
        [33, 39, -35],
        [37, 30, -20],
        [45, 24, -5],
        [53, 21, 10],
      ];
      const rightLeaves: [number, number, number][] = [
        [87, 39, 35],
        [83, 30, 20],
        [75, 24, 5],
        [67, 21, -10],
      ];
      for (const [lx, ly, rot] of [...leftLeaves, ...rightLeaves]) {
        g.appendChild(
          svgEl("ellipse", {
            cx: lx,
            cy: ly,
            rx: 5.2,
            ry: 2.6,
            fill: "#E4B23A",
            stroke: "#9B6D12",
            "stroke-width": 0.9,
            transform: `rotate(${rot} ${lx} ${ly})`,
          })
        );
      }
      svg.appendChild(g);
      break;
    }
    case "cap": {
      // Ambassador's Sovereign Crown
      svg.appendChild(
        svgEl("path", {
          d: "M39 28 L42 12 L52 20 L60 9 L68 20 L78 12 L81 28 Z",
          fill: "#E8B63F",
          stroke: "#8D6010",
          "stroke-width": 1.3,
          "stroke-linejoin": "round",
        })
      );
      svg.appendChild(svgEl("circle", { cx: 60, cy: 22, r: 3, fill: "#A83C21" }));
      svg.appendChild(svgEl("circle", { cx: 48, cy: 23.5, r: 1.8, fill: "#FFFDF5" }));
      svg.appendChild(svgEl("circle", { cx: 72, cy: 23.5, r: 1.8, fill: "#FFFDF5" }));
      break;
    }
    case "curr": {
      // Mintmaster's Gilded Monocle + Chain
      svg.appendChild(
        svgEl("circle", {
          cx: 73,
          cy: 54,
          r: 8.6,
          fill: "rgba(255, 248, 220, 0.25)",
          stroke: "#D49B2A",
          "stroke-width": 2.1,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M81.5 56 Q85 73 77 95",
          fill: "none",
          stroke: "#D49B2A",
          "stroke-width": 1.4,
          "stroke-dasharray": "2 2",
        })
      );
      break;
    }
    case "dial": {
      // Brass Operator Headset
      svg.appendChild(
        svgEl("path", {
          d: "M31 53 C31 23 89 23 89 53",
          fill: "none",
          stroke: "#7A5226",
          "stroke-width": 4.2,
          "stroke-linecap": "round",
        })
      );
      svg.appendChild(
        svgEl("rect", { x: 26.5, y: 48, width: 8, height: 16, rx: 4, fill: "#D49B2A", stroke: "#5C3C18", "stroke-width": 1.2 })
      );
      svg.appendChild(
        svgEl("rect", { x: 85.5, y: 48, width: 8, height: 16, rx: 4, fill: "#D49B2A", stroke: "#5C3C18", "stroke-width": 1.2 })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M88 61 Q84 72 67 71",
          fill: "none",
          stroke: "#5C3C18",
          "stroke-width": 2,
          "stroke-linecap": "round",
        })
      );
      svg.appendChild(svgEl("circle", { cx: 66, cy: 71, r: 2.5, fill: "#D49B2A" }));
      break;
    }
    case "lang": {
      // Polyglot Velvet Beret + Golden Quill
      svg.appendChild(
        svgEl("path", {
          d: "M33 34 C30 16 64 10 88 23 C91 29 86 35 76 34 C61 31 46 31 33 34 Z",
          fill: "#6D2E46",
          stroke: "#481B2C",
          "stroke-width": 1.2,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M76 23 Q92 14 98 8 Q90 22 77 26 Z",
          fill: "#E8BA46",
        })
      );
      break;
    }
    case "tld": {
      // Netrunner Holo-Visor
      svg.appendChild(
        svgEl("path", {
          d: "M36 48 L84 48 L82 60 Q60 62 38 60 Z",
          fill: "rgba(32, 188, 224, 0.36)",
          stroke: "#1B8CA8",
          "stroke-width": 1.8,
        })
      );
      svg.appendChild(
        svgEl("line", { x1: 42, y1: 52, x2: 53, y2: 52, stroke: "#FFFDF6", "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0.85 })
      );
      svg.appendChild(
        svgEl("line", { x1: 68, y1: 56, x2: 79, y2: 56, stroke: "#F5D061", "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.9 })
      );
      break;
    }
    case "drive": {
      // Grand Prix Brass Rally Goggles on Forehead
      svg.appendChild(svgEl("rect", { x: 34, y: 31, width: 52, height: 6, rx: 3, fill: "#5C3B22" }));
      svg.appendChild(
        svgEl("circle", { cx: 48, cy: 34, r: 8, fill: "#CFE7EE", stroke: "#C9932A", "stroke-width": 2.4 })
      );
      svg.appendChild(
        svgEl("circle", { cx: 72, cy: 34, r: 8, fill: "#CFE7EE", stroke: "#C9932A", "stroke-width": 2.4 })
      );
      svg.appendChild(svgEl("path", { d: "M44 31 L50 37", stroke: "#FFFFFF", "stroke-width": 1.6, opacity: 0.75 }));
      svg.appendChild(svgEl("path", { d: "M68 31 L74 37", stroke: "#FFFFFF", "stroke-width": 1.6, opacity: 0.75 }));
      break;
    }
    case "us": {
      // Federal Ranger Star Hat
      svg.appendChild(
        svgEl("ellipse", { cx: 60, cy: 29, rx: 39, ry: 7.5, fill: "#704F2F", stroke: "#48301B", "stroke-width": 1.2 })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M39 28 L44 13 L60 16 L76 13 L81 28 Z",
          fill: "#855E39",
          stroke: "#48301B",
          "stroke-width": 1.2,
        })
      );
      svg.appendChild(svgEl("rect", { x: 39.5, y: 24, width: 41, height: 4, fill: "#233F66" }));
      svg.appendChild(
        svgEl("polygon", {
          points: "60,17 61.4,20.4 65,20.6 62.2,22.8 63.1,26.2 60,24.3 56.9,26.2 57.8,22.8 55,20.6 58.6,20.4",
          fill: "#F0C34B",
        })
      );
      break;
    }
    case "ac": {
      // Bell-Line Gold Aviators
      svg.appendChild(
        svgEl("path", {
          d: "M38 49 Q47 47 56 50 Q55 62 46 62 Q38 62 38 49 Z",
          fill: "rgba(31, 44, 38, 0.85)",
          stroke: "#D49B2A",
          "stroke-width": 1.8,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M64 50 Q73 47 82 49 Q82 62 74 62 Q65 62 64 50 Z",
          fill: "rgba(31, 44, 38, 0.85)",
          stroke: "#D49B2A",
          "stroke-width": 1.8,
        })
      );
      svg.appendChild(svgEl("line", { x1: 56, y1: 50, x2: 64, y2: 50, stroke: "#D49B2A", "stroke-width": 1.8 }));
      svg.appendChild(svgEl("line", { x1: 42, y1: 52, x2: 47, y2: 56, stroke: "#FFFFFF", "stroke-width": 1.3, opacity: 0.45 }));
      svg.appendChild(svgEl("line", { x1: 68, y1: 52, x2: 73, y2: 56, stroke: "#FFFFFF", "stroke-width": 1.3, opacity: 0.45 }));
      break;
    }
    case "bones": {
      // Ivory Bone-Crest Headband & Skull Emblem
      svg.appendChild(
        svgEl("path", {
          d: "M34 32 Q60 25 86 32 L85 37 Q60 31 35 37 Z",
          fill: "#F5F0E4",
          stroke: "#7B6B53",
          "stroke-width": 1.1,
        })
      );
      svg.appendChild(svgEl("circle", { cx: 60, cy: 27, r: 6.2, fill: "#FAF6EC", stroke: "#7B6B53", "stroke-width": 1.1 }));
      svg.appendChild(svgEl("rect", { x: 56.8, y: 31, width: 6.4, height: 3.4, rx: 1, fill: "#FAF6EC", stroke: "#7B6B53", "stroke-width": 0.9 }));
      svg.appendChild(svgEl("circle", { cx: 57.6, cy: 26.8, r: 1.4, fill: "#352C22" }));
      svg.appendChild(svgEl("circle", { cx: 62.4, cy: 26.8, r: 1.4, fill: "#352C22" }));
      break;
    }
    case "muscles": {
      // Crimson-Gold Olympian Champion Band
      svg.appendChild(
        svgEl("path", {
          d: "M33 34 Q60 27 87 34 L86 40 Q60 33 34 40 Z",
          fill: "#B52B2B",
          stroke: "#6B1212",
          "stroke-width": 1,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M35 35.5 Q60 29 85 35.5",
          fill: "none",
          stroke: "#F2C64B",
          "stroke-width": 1.4,
        })
      );
      svg.appendChild(
        svgEl("path", {
          d: "M84 36 L94 42 L89 45 L83 38 Z M85 38 L93 49 L87 50 L82 40 Z",
          fill: "#B52B2B",
          stroke: "#6B1212",
          "stroke-width": 0.8,
        })
      );
      svg.appendChild(svgEl("circle", { cx: 60, cy: 33, r: 3.4, fill: "#F2C64B", stroke: "#8A5F0A", "stroke-width": 0.9 }));
      break;
    }
    default:
      break;
  }

  return svg;
}

export function renderCharacterPortrait(
  cfg: CharacterAvatarConfig,
  opts: { size?: "xs" | "sm" | "md" | "lg" | "xl"; showRareGlow?: boolean } = {}
): HTMLSpanElement {
  const size = opts.size || "md";
  const pxMap = { xs: 22, sm: 28, md: 44, lg: 64, xl: 112 };
  const px = pxMap[size];
  const isRare = cfg.cosmetic !== "none";

  const wrap = document.createElement("span");
  const sizeCls =
    size === "xs"
      ? "w-[22px] h-[22px] rounded-full"
      : size === "sm"
        ? "w-7 h-7 rounded-full"
        : size === "md"
          ? "w-11 h-11 rounded-2xl"
          : size === "lg"
            ? "w-16 h-16 rounded-2xl"
            : "w-28 h-28 rounded-3xl";

  wrap.className = `char-portrait ${sizeCls} ${
    isRare && opts.showRareGlow !== false ? "char-portrait-rare" : ""
  }`;
  wrap.appendChild(renderCharacterSvg(cfg, px));
  return wrap;
}

export function cosmeticName(id: RareCosmeticId, lang: Lang): string {
  if (id === "none") return lang === "ja" ? "なし" : "None";
  const def = RARE_COSMETIC_BY_ID[id];
  return def ? (lang === "ja" ? def.nameJa : def.nameEn) : id;
}

export function cosmeticCourseLabel(id: Exclude<RareCosmeticId, "none">, lang: Lang): string {
  const def = RARE_COSMETIC_BY_ID[id];
  return def ? (lang === "ja" ? def.courseJa : def.courseEn) : id;
}

export function cosmeticDesc(id: Exclude<RareCosmeticId, "none">, lang: Lang): string {
  const def = RARE_COSMETIC_BY_ID[id];
  return def ? (lang === "ja" ? def.descJa : def.descEn) : "";
}
