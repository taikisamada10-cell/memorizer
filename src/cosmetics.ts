import {
  DEFAULT_CHARACTER_AVATAR,
  RARE_COSMETICS,
  RARE_COSMETIC_BY_ID,
  cosmeticCourseLabel,
  cosmeticDesc,
  cosmeticName,
  decodeCharacterCode,
  encodeCharacterCode,
  renderCharacterPortrait,
  sanitizeCharacterConfig,
} from "./avatarCharacter";
import { AC_REGIONS } from "./data/areaCodes";
import { BONE_REGIONS } from "./data/bones";
import { MUSCLE_REGIONS } from "./data/muscles";
import { US_STATE_REGIONS } from "./data/usStates";
import { t } from "./i18n";
import {
  ALL_REGIONS,
  getActiveProfileMeta,
  getAreaCodeLearn,
  getBonesLearn,
  getCapitalsLearn,
  getCurrencyLearn,
  getDialLangLearn,
  getFlagLearnProgress,
  getGeoFactsLearn,
  getLearnProgress,
  getMusclesLearn,
  getUsStatesLearn,
  updateActiveProfileMeta,
} from "./storage";
import type { CharacterAvatarConfig, Lang, ProfileMeta, RareCosmeticId } from "./types";

export type CourseCosmeticId = Exclude<RareCosmeticId, "none">;

export function getUnlockedCosmeticsSet(): Set<CourseCosmeticId> {
  const unlocked = new Set<CourseCosmeticId>();

  const mapLearn = getLearnProgress();
  if (ALL_REGIONS.every((r) => mapLearn.regions[r]?.ok)) unlocked.add("map");

  const flagLearn = getFlagLearnProgress();
  if (ALL_REGIONS.every((r) => flagLearn.regions[r]?.ok)) unlocked.add("flag");

  const capLearn = getCapitalsLearn();
  if (ALL_REGIONS.every((r) => capLearn.regions[r]?.passed)) unlocked.add("cap");

  const currLearn = getCurrencyLearn();
  if (ALL_REGIONS.every((r) => currLearn.regions[r]?.passed)) unlocked.add("curr");

  const dlLearn = getDialLangLearn();
  if (ALL_REGIONS.every((r) => dlLearn.regions[`dial:${r}`]?.passed)) unlocked.add("dial");
  if (ALL_REGIONS.every((r) => dlLearn.regions[`lang:${r}`]?.passed)) unlocked.add("lang");

  const geoLearn = getGeoFactsLearn();
  if (ALL_REGIONS.every((r) => geoLearn.regions[`tld:${r}`]?.passed)) unlocked.add("tld");
  if (ALL_REGIONS.every((r) => geoLearn.regions[`drive:${r}`]?.passed)) unlocked.add("drive");
  if (ALL_REGIONS.every((r) => geoLearn.regions[`sub:${r}`]?.passed)) unlocked.add("sub");

  const usLearn = getUsStatesLearn();
  if (US_STATE_REGIONS.every((r) => usLearn.regions[r.id]?.passed)) unlocked.add("us");

  const acLearn = getAreaCodeLearn();
  if (AC_REGIONS.every((r) => acLearn.regions[r.id]?.passed)) unlocked.add("ac");

  const bonesLearn = getBonesLearn();
  if (BONE_REGIONS.every((r) => bonesLearn.regions[r.id]?.passed)) unlocked.add("bones");

  const musclesLearn = getMusclesLearn();
  if (MUSCLE_REGIONS.every((r) => musclesLearn.regions[r.id]?.passed)) unlocked.add("muscles");

  return unlocked;
}

export function getUnlockedCosmeticsList(): CourseCosmeticId[] {
  const set = getUnlockedCosmeticsSet();
  return RARE_COSMETICS.map((c) => c.id).filter((id) => set.has(id));
}

export function isCosmeticUnlocked(id: RareCosmeticId): boolean {
  if (id === "none") return true;
  return getUnlockedCosmeticsSet().has(id);
}

export function getEffectiveCharacter(meta: ProfileMeta): CharacterAvatarConfig {
  if (meta.character) {
    return sanitizeCharacterConfig(meta.character);
  }
  if (meta.avatar && meta.avatar.startsWith("ch:")) {
    const decoded = decodeCharacterCode(meta.avatar);
    if (decoded) return decoded;
  }
  return { ...DEFAULT_CHARACTER_AVATAR };
}

export function renderCourseUnlockBanner(
  cosmeticId: CourseCosmeticId,
  lang: Lang,
  onEquipped?: () => void,
  onOpenProfile?: () => void
): HTMLDivElement {
  const def = RARE_COSMETIC_BY_ID[cosmeticId];
  const banner = document.createElement("div");
  banner.className = "glass-panel mb-5 rare-unlock-banner flex flex-wrap items-center justify-between gap-4";

  const left = document.createElement("div");
  left.className = "flex items-center gap-3.5 min-w-0";

  const curMeta = getActiveProfileMeta();
  const baseChar = getEffectiveCharacter(curMeta);
  const previewChar: CharacterAvatarConfig = { ...baseChar, cosmetic: cosmeticId };
  left.appendChild(renderCharacterPortrait(previewChar, { size: "lg", showRareGlow: true }));

  const textCol = document.createElement("div");
  textCol.className = "min-w-0";

  const tagRow = document.createElement("div");
  tagRow.className = "flex flex-wrap items-center gap-2 mb-1";
  const rarePill = document.createElement("span");
  rarePill.className = "rare-badge";
  rarePill.textContent = t("cosmeticRareTag", lang);
  const unlockLbl = document.createElement("span");
  unlockLbl.className = "text-xs font-bold text-[#5e3b07]";
  unlockLbl.textContent = t("cosmeticUnlockedTitle", lang);
  tagRow.append(rarePill, unlockLbl);

  const nameEl = document.createElement("div");
  nameEl.className = "font-bold text-base text-[var(--ink)]";
  nameEl.style.fontFamily = "var(--font-disp)";
  nameEl.textContent = cosmeticName(cosmeticId, lang);

  const descEl = document.createElement("div");
  descEl.className = "text-xs text-[var(--muted)] mt-0.5";
  descEl.textContent = `${cosmeticDesc(cosmeticId, lang)} · ${cosmeticCourseLabel(cosmeticId, lang)}`;

  textCol.append(tagRow, nameEl, descEl);
  left.appendChild(textCol);

  const actions = document.createElement("div");
  actions.className = "flex flex-wrap items-center gap-2 shrink-0";

  const alreadyEquipped = baseChar.cosmetic === cosmeticId;
  const equipBtn = document.createElement("button");
  equipBtn.type = "button";
  equipBtn.className = alreadyEquipped ? "btn-secondary btn-sm" : "btn-primary btn-sm";
  equipBtn.disabled = alreadyEquipped;
  equipBtn.textContent = alreadyEquipped
    ? t("cosmeticEquippedBtn", lang)
    : t("cosmeticEquipNowBtn", lang);
  equipBtn.addEventListener("click", () => {
    const latest = getActiveProfileMeta();
    const updatedChar: CharacterAvatarConfig = {
      ...getEffectiveCharacter(latest),
      cosmetic: cosmeticId,
    };
    updateActiveProfileMeta({
      character: updatedChar,
      avatar: encodeCharacterCode(updatedChar),
    });
    equipBtn.disabled = true;
    equipBtn.className = "btn-secondary btn-sm";
    equipBtn.textContent = t("cosmeticEquippedBtn", lang);
    onEquipped?.();
  });
  actions.appendChild(equipBtn);

  if (onOpenProfile) {
    const profBtn = document.createElement("button");
    profBtn.type = "button";
    profBtn.className = "btn-secondary btn-sm";
    profBtn.textContent = t("cosmeticOpenProfileBtn", lang);
    profBtn.addEventListener("click", onOpenProfile);
    actions.appendChild(profBtn);
  }

  if (def) {
    banner.style.setProperty("--rare-accent", def.accentHex);
  }
  banner.append(left, actions);
  return banner;
}
