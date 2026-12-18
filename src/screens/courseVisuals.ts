import { renderCharacterPortrait } from "../avatarCharacter";
import { getEffectiveCharacter } from "../cosmetics";
import { flagUrl } from "../data/countries";
import { getActiveProfileMeta } from "../storage";
import type { AnatomyKind, Lang } from "../types";

export const GENERATED_IMAGES = {
  atlasHero: "/src/assets/images/hero_atlas_studio_1797558564871.jpg",
  duelHero: "/src/assets/images/hero_duel_arena_1797558564805.jpg",
  worldGeo: "/src/assets/images/course_world_geography_1797558567321.jpg",
  worldCulture: "/src/assets/images/course_world_culture_1797558565605.jpg",
  bonesPlate: "/src/assets/images/course_bones_plate_1797558566683.jpg",
  musclesPlate: "/src/assets/images/course_muscles_plate_1797558568303.jpg",
} as const;

export type CourseVisualKind =
  | "atlas"
  | "duel"
  | "map"
  | "flag"
  | "cap"
  | "curr"
  | "dial"
  | "tld"
  | "drive"
  | "sub"
  | "us"
  | "ac"
  | "bones"
  | "muscles"
  | "profile";

function makePhotoPlate(
  src: string,
  alt: string,
  fallbackSvg: string,
  cls: string
): HTMLDivElement {
  const frame = document.createElement("div");
  frame.className = `visual-plate ${cls}`;

  const fallback = document.createElement("div");
  fallback.className = "visual-plate-fallback";
  fallback.setAttribute("aria-hidden", "true");
  fallback.innerHTML = fallbackSvg;
  frame.appendChild(fallback);

  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  img.className = "visual-plate-img";
  img.decoding = "async";
  img.loading = cls.includes("is-hero") ? "eager" : "lazy";
  img.referrerPolicy = "no-referrer";
  img.onerror = () => {
    img.remove();
    frame.classList.add("is-fallback");
  };
  frame.appendChild(img);

  return frame;
}

function makeVectorPlate(svgHtml: string, variantClass: string): HTMLDivElement {
  const frame = document.createElement("div");
  frame.className = `visual-plate visual-plate-vector ${variantClass}`;
  frame.setAttribute("aria-hidden", "true");
  frame.innerHTML = svgHtml;
  return frame;
}

export function buildWelcomeVisual(kind: CourseVisualKind, lang: Lang): HTMLDivElement {
  switch (kind) {
    case "atlas":
      return makePhotoPlate(
        GENERATED_IMAGES.atlasHero,
        lang === "ja" ? "世界地図アトラススタジオ" : "Illuminated brass globe and topographic atlas",
        `<svg viewBox="0 0 120 68" fill="none"><circle cx="60" cy="34" r="22" stroke="currentColor" stroke-width="1.5"/><ellipse cx="60" cy="34" rx="10" ry="22" stroke="currentColor" stroke-width="1.2"/></svg>`,
        "is-hero"
      );

    case "duel":
      return makePhotoPlate(
        GENERATED_IMAGES.duelHero,
        lang === "ja" ? "ライブ対戦アリーナ" : "Twin globes and brass dividers on glass arena table",
        `<svg viewBox="0 0 120 68" fill="none"><polygon points="64 12 40 38 60 38 56 56 80 30 60 30 64 12" stroke="currentColor" stroke-width="1.5"/></svg>`,
        "is-hero"
      );

    case "map":
      return makePhotoPlate(
        GENERATED_IMAGES.worldGeo,
        lang === "ja" ? "世界地図プレート" : "Embossed topographic world map plate",
        `<svg viewBox="0 0 120 68" fill="none"><rect x="16" y="12" width="88" height="44" rx="4" stroke="currentColor" stroke-width="1.4"/></svg>`,
        "is-card-plate"
      );

    case "curr":
      return makePhotoPlate(
        GENERATED_IMAGES.worldCulture,
        lang === "ja" ? "通貨と国旗コレクション" : "Antique coin medallions and woven flag stamps",
        `<svg viewBox="0 0 120 68" fill="none"><circle cx="60" cy="34" r="18" stroke="currentColor" stroke-width="1.5"/></svg>`,
        "is-card-plate"
      );

    case "bones":
      return makePhotoPlate(
        GENERATED_IMAGES.bonesPlate,
        lang === "ja" ? "人体骨格解剖図版" : "Scientific engraving of cranium and ribcage",
        `<svg viewBox="0 0 120 68" fill="none"><circle cx="60" cy="24" r="12" stroke="currentColor" stroke-width="1.4"/></svg>`,
        "is-card-plate is-anatomy-plate"
      );

    case "muscles":
      return makePhotoPlate(
        GENERATED_IMAGES.musclesPlate,
        lang === "ja" ? "人体筋肉解剖図版" : "Scientific anatomical ecorche plate of torso musculature",
        `<svg viewBox="0 0 120 68" fill="none"><path d="M38 22c14-6 30-6 44 0l-6 26H44z" stroke="currentColor" stroke-width="1.4"/></svg>`,
        "is-card-plate is-anatomy-plate"
      );

    case "flag": {
      const frame = document.createElement("div");
      frame.className = "visual-plate is-card-plate visual-plate-flags";
      frame.setAttribute("aria-hidden", "true");
      const sample = ["jp", "fr", "br", "gb", "ke", "ca", "it", "kr"];
      const grid = document.createElement("div");
      grid.className = "flag-showcase-grid";
      for (const code of sample) {
        const tile = document.createElement("div");
        tile.className = "flag-showcase-tile";
        const img = document.createElement("img");
        img.src = flagUrl(code);
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => {
          tile.textContent = code.toUpperCase();
        };
        tile.appendChild(img);
        grid.appendChild(tile);
      }
      frame.appendChild(grid);
      return frame;
    }

    case "cap":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="capSky" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#173b66"/>
              <stop offset="100%" stop-color="#2c6094"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#capSky)"/>
          <circle cx="222" cy="42" r="24" stroke="rgba(255,244,218,0.22)" stroke-width="1"/>
          <circle cx="222" cy="42" r="14" stroke="rgba(255,244,218,0.34)" stroke-width="1" stroke-dasharray="3 3"/>
          <path d="M222 14V70M194 42H250" stroke="rgba(255,244,218,0.2)" stroke-width="0.9"/>
          <path d="M24 106H256" stroke="rgba(255,244,218,0.45)" stroke-width="1.4"/>
          <path d="M46 106V76H70V106M82 106V68L98 52L114 68V106M126 106V62C126 42 154 42 154 62V106M140 34V44M168 106V72H192V106M204 106V82H228V106" stroke="#f7ebd2" stroke-width="1.5" fill="rgba(247,235,210,0.14)" stroke-linejoin="round"/>
          <circle cx="140" cy="31" r="3" fill="#f3b552"/>
          <circle cx="98" cy="52" r="2.2" fill="#f3b552"/>
        </svg>`,
        "is-card-plate"
      );

    case "dial":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="dialBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f7efe2"/>
              <stop offset="100%" stop-color="#e3d5be"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#dialBg)"/>
          <circle cx="140" cy="64" r="48" stroke="rgba(115,32,12,0.22)" stroke-width="1.2"/>
          <circle cx="140" cy="64" r="35" stroke="rgba(115,32,12,0.18)" stroke-width="1" stroke-dasharray="4 3"/>
          <text x="56" y="54" fill="#73200c" font-family="serif" font-size="28" font-weight="700">あ</text>
          <text x="128" y="48" fill="#173b66" font-family="serif" font-size="25" font-weight="700">Ω</text>
          <text x="198" y="54" fill="#73200c" font-family="serif" font-size="26" font-weight="700">É</text>
          <rect x="44" y="76" width="54" height="22" rx="11" fill="#ffffff" stroke="rgba(115,32,12,0.28)"/>
          <rect x="113" y="76" width="54" height="22" rx="11" fill="#73200c"/>
          <rect x="182" y="76" width="54" height="22" rx="11" fill="#ffffff" stroke="rgba(23,59,102,0.28)"/>
          <text x="71" y="91" text-anchor="middle" fill="#1b222d" font-family="monospace" font-size="11" font-weight="700">+81</text>
          <text x="140" y="91" text-anchor="middle" fill="#fffaf2" font-family="monospace" font-size="11" font-weight="700">+44</text>
          <text x="209" y="91" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="11" font-weight="700">+33</text>
        </svg>`,
        "is-card-plate"
      );

    case "tld":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="tldBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#0d2a4e"/>
              <stop offset="100%" stop-color="#194d7a"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#tldBg)"/>
          <circle cx="140" cy="64" r="46" stroke="rgba(166,220,255,0.28)" stroke-width="1.3"/>
          <ellipse cx="140" cy="64" rx="22" ry="46" stroke="rgba(166,220,255,0.25)" stroke-width="1"/>
          <ellipse cx="140" cy="64" rx="68" ry="18" transform="rotate(-14 140 64)" stroke="rgba(243,181,82,0.55)" stroke-width="1.2" stroke-dasharray="4 3"/>
          <rect x="34" y="24" width="44" height="22" rx="6" fill="rgba(255,255,255,0.92)"/>
          <rect x="200" y="26" width="46" height="22" rx="6" fill="rgba(255,255,255,0.92)"/>
          <rect x="46" y="84" width="44" height="22" rx="6" fill="#f3b552"/>
          <rect x="190" y="82" width="46" height="22" rx="6" fill="rgba(255,255,255,0.92)"/>
          <text x="56" y="39" text-anchor="middle" fill="#0d2a4e" font-family="monospace" font-size="11" font-weight="700">.jp</text>
          <text x="223" y="41" text-anchor="middle" fill="#0d2a4e" font-family="monospace" font-size="11" font-weight="700">.fr</text>
          <text x="68" y="99" text-anchor="middle" fill="#1a1207" font-family="monospace" font-size="11" font-weight="700">.br</text>
          <text x="213" y="97" text-anchor="middle" fill="#0d2a4e" font-family="monospace" font-size="11" font-weight="700">.de</text>
        </svg>`,
        "is-card-plate"
      );

    case "drive":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="drvBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#273240"/>
              <stop offset="100%" stop-color="#3c4c60"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#drvBg)"/>
          <path d="M98 18L42 114H238L182 18Z" fill="#1d2530" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>
          <path d="M140 22V110" stroke="#f3b552" stroke-width="2.5" stroke-dasharray="8 6"/>
          <circle cx="88" cy="70" r="19" fill="rgba(255,255,255,0.1)" stroke="#9ae6b4" stroke-width="2"/>
          <circle cx="88" cy="70" r="4" fill="#9ae6b4"/>
          <path d="M72 70H104M88 70V87" stroke="#9ae6b4" stroke-width="2"/>
          <circle cx="192" cy="70" r="19" fill="rgba(255,255,255,0.1)" stroke="#fbb6ce" stroke-width="2"/>
          <circle cx="192" cy="70" r="4" fill="#fbb6ce"/>
          <path d="M176 70H208M192 70V87" stroke="#fbb6ce" stroke-width="2"/>
          <text x="54" y="34" fill="#9ae6b4" font-family="monospace" font-size="11" font-weight="700">LEFT</text>
          <text x="192" y="34" fill="#fbb6ce" font-family="monospace" font-size="11" font-weight="700">RIGHT</text>
        </svg>`,
        "is-card-plate"
      );

    case "sub":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="subBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#e5f0ea"/>
              <stop offset="100%" stop-color="#c9e0da"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#subBg)"/>
          <path d="M18 96C68 74 114 94 166 72C206 55 242 64 268 50V128H18Z" fill="#2c6f63" fill-opacity="0.22"/>
          <path d="M12 108C74 88 122 104 178 86C220 72 250 82 276 72V128H12Z" fill="#1e4e5c" fill-opacity="0.28"/>
          <circle cx="140" cy="56" r="30" stroke="#1e4e5c" stroke-width="1.3"/>
          <path d="M140 20V92M104 56H176" stroke="rgba(30,78,92,0.35)" stroke-width="1"/>
          <polygon points="140,32 146,50 164,56 146,62 140,80 134,62 116,56 134,50" fill="#73200c" fill-opacity="0.86"/>
        </svg>`,
        "is-card-plate"
      );

    case "us":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="usBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#19345e"/>
              <stop offset="100%" stop-color="#2b4e84"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#usBg)"/>
          <g fill="rgba(255,250,242,0.28)">
            <rect x="0" y="92" width="280" height="8"/><rect x="0" y="108" width="280" height="8"/>
          </g>
          <path d="M36 42L66 34L108 38L164 34L216 24L244 36L236 62L218 82L188 86L158 98L128 84L98 90L62 84L40 68Z" fill="rgba(255,250,242,0.16)" stroke="#f7ebd2" stroke-width="1.5"/>
          <polygon points="140,36 144,47 156,47 146,54 150,65 140,58 130,65 134,54 124,47 136,47" fill="#f3b552"/>
          <circle cx="72" cy="56" r="3.2" fill="#f7ebd2"/>
          <circle cx="206" cy="48" r="3.2" fill="#f7ebd2"/>
          <circle cx="156" cy="76" r="3.2" fill="#f7ebd2"/>
        </svg>`,
        "is-card-plate"
      );

    case "ac":
      return makeVectorPlate(
        `<svg viewBox="0 0 280 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="acBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f2ece1"/>
              <stop offset="100%" stop-color="#dfdad0"/>
            </linearGradient>
          </defs>
          <rect width="280" height="128" fill="url(#acBg)"/>
          <g fill="#ffffff" stroke="rgba(27,34,45,0.2)" stroke-width="1.2">
            <rect x="36" y="20" width="60" height="36" rx="8"/>
            <rect x="110" y="20" width="60" height="36" rx="8"/>
            <rect x="184" y="20" width="60" height="36" rx="8"/>
            <rect x="36" y="68" width="60" height="36" rx="8"/>
            <rect x="110" y="68" width="60" height="36" rx="8" fill="#73200c" stroke="#73200c"/>
            <rect x="184" y="68" width="60" height="36" rx="8"/>
          </g>
          <text x="66" y="43" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="15" font-weight="700">212</text>
          <text x="140" y="43" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="15" font-weight="700">415</text>
          <text x="214" y="43" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="15" font-weight="700">312</text>
          <text x="66" y="91" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="15" font-weight="700">305</text>
          <text x="140" y="91" text-anchor="middle" fill="#fffaf2" font-family="monospace" font-size="15" font-weight="700">206</text>
          <text x="214" y="91" text-anchor="middle" fill="#173b66" font-family="monospace" font-size="15" font-weight="700">512</text>
        </svg>`,
        "is-card-plate"
      );

    case "profile": {
      const frame = document.createElement("div");
      frame.className = "visual-plate is-card-plate visual-plate-profile";
      frame.setAttribute("aria-hidden", "true");
      const portrait = renderCharacterPortrait(
        getEffectiveCharacter(getActiveProfileMeta()),
        { size: "md" }
      );
      frame.appendChild(portrait);
      return frame;
    }
  }
}

export function buildAnatomyPlateBanner(
  kind: AnatomyKind,
  lang: Lang,
  subtitleText: string,
  progressText?: string
): HTMLDivElement {
  const isBones = kind === "bones";
  const banner = document.createElement("div");
  banner.className = `course-plate-banner mb-4 ${isBones ? "is-bones" : "is-muscles"}`;

  const imgSrc = isBones ? GENERATED_IMAGES.bonesPlate : GENERATED_IMAGES.musclesPlate;
  const media = makePhotoPlate(
    imgSrc,
    isBones
      ? lang === "ja"
        ? "骨格解剖図プレート"
        : "Human skeletal engraving plate"
      : lang === "ja"
        ? "筋肉解剖図プレート"
        : "Human muscular écorché plate",
    "",
    "course-plate-thumb"
  );

  const info = document.createElement("div");
  info.className = "course-plate-info";

  const eyebrow = document.createElement("div");
  eyebrow.className = "course-plate-eyebrow";
  eyebrow.textContent = isBones
    ? lang === "ja"
      ? "解剖学シリーズ · 骨格システム"
      : "Anatomy Series · Skeletal System"
    : lang === "ja"
      ? "解剖学シリーズ · 筋肉システム"
      : "Anatomy Series · Muscular System";

  const desc = document.createElement("div");
  desc.className = "course-plate-sub";
  desc.textContent = subtitleText;

  info.append(eyebrow, desc);
  if (progressText) {
    const prog = document.createElement("div");
    prog.className = "course-plate-meta tabular-nums";
    prog.textContent = progressText;
    info.appendChild(prog);
  }

  banner.append(media, info);
  return banner;
}
