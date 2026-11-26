import {
  clearAccountError,
  getAccountState,
  openNetlifyAuthModal,
  signInWithUsername,
  signOutAccount,
  signUpWithUsername,
  subscribeAccountState,
  syncNowToCloud,
} from "../accountSync";
import { AC_CODE_TO_STATE, AC_LESSONS, AC_REGIONS, AC_STATE_BY_ID } from "../data/areaCodes";
import { COUNTRIES, COUNTRY_BY_CODE, getActiveCountries, getLessonsForRegion } from "../data/countries";
import { US_STATE_LESSONS, US_STATE_REGIONS } from "../data/usStates";
import { countryDisplayName, regionDisplayName, t } from "../i18n";
import {
  ALL_REGIONS,
  PROFILE_AVATARS,
  computeProfileProgressSummary,
  createProfile,
  deleteProfile,
  encodeProfileSyncCode,
  exportActiveProfileJson,
  getActiveProfileMeta,
  getAreaCodeLearn,
  getAreaCodeStats,
  getCapitalsLearn,
  getCapitalsStats,
  getCurrencyLearn,
  getCurrencyStats,
  getDialLangLearn,
  getDialLangStats,
  getFlagLearnProgress,
  getGeoFactsLearn,
  getGeoFactsStats,
  getHistory,
  getLearnProgress,
  getStoredLang,
  getStoredListMode,
  getUsStatesLearn,
  getUsStatesStats,
  importProfileSnapshot,
  listProfiles,
  parseProfileImport,
  switchProfile,
  updateActiveProfileMeta,
} from "../storage";
import type { Lang, ProfileMeta } from "../types";
import { renderFlagImgOrEmoji } from "./resultsAnalysis";

function renderProfileAvatar(meta: ProfileMeta, size: "sm" | "lg"): HTMLSpanElement {
  const wrap = document.createElement("span");
  wrap.className =
    size === "sm"
      ? "inline-flex items-center justify-center shrink-0"
      : "w-14 h-14 rounded-2xl bg-white/65 border border-white/85 inline-flex items-center justify-center text-3xl shrink-0 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),0_4px_12px_rgba(31,26,20,0.07)] overflow-hidden";
  if (meta.avatar.startsWith("flag:")) {
    const c = COUNTRY_BY_CODE[meta.avatar.slice(5)];
    if (c) {
      const flagEl = renderFlagImgOrEmoji(
        c.code,
        c.name,
        size === "sm" ? "flag-thumb" : "w-11 h-8 object-cover rounded"
      );
      wrap.appendChild(flagEl);
      return wrap;
    }
  }
  wrap.textContent = meta.avatar || "🌍";
  if (size === "sm") wrap.style.fontSize = "1rem";
  return wrap;
}

export function openProfileDialog(initialLang: Lang, onProfileChanged?: () => void): void {
  document.getElementById("profile-dialog")?.remove();
  const dlg = document.createElement("dialog");
  dlg.id = "profile-dialog";
  dlg.className = "glass-dialog";

  let editing = false;
  let creating = false;
  let authTab: "signup" | "signin" = "signup";
  let draftAuthUser = "";
  let draftAuthPass = "";
  let draftAuthConfirm = "";
  let statusBanner: { ok: boolean; msg: string } | null = null;
  let accountState = getAccountState();
  let unsubAccount: (() => void) | null = null;
  let accountCardEl: HTMLDivElement | null = null;

  const cleanup = () => {
    unsubAccount?.();
    unsubAccount = null;
    if (dlg.open) dlg.close();
    dlg.remove();
  };

  dlg.addEventListener("close", () => {
    unsubAccount?.();
    unsubAccount = null;
    dlg.remove();
  });

  const renderAccountCard = (lang: Lang) => {
    const accCard = accountCardEl;
    if (!accCard) return;
    accCard.replaceChildren();

    const headRow = document.createElement("div");
    headRow.className = "flex flex-wrap items-center justify-between gap-2 mb-2.5";
    const titleWrap = document.createElement("div");
    const titleEl = document.createElement("div");
    titleEl.className = "font-bold text-base";
    titleEl.textContent = t("accNetlifyTitle", lang);
    const subEl = document.createElement("div");
    subEl.className = "text-xs text-[#6f5f49]";
    subEl.textContent = t("accNetlifySubtitle", lang);
    titleWrap.append(titleEl, subEl);
    headRow.appendChild(titleWrap);

    if (accountState.status === "signed_in") {
      const badge = document.createElement("span");
      badge.className = "code-chip text-xs font-semibold";
      const providerPrefix =
        accountState.providerId === "netlify" ? `${t("accNetlifyBadge", lang)} · ` : "";
      badge.textContent = accountState.syncing
        ? t("accSyncingBadge", lang)
        : `✓ ${providerPrefix}${t("accSyncedBadge", lang)}`;
      headRow.appendChild(badge);
    }
    accCard.appendChild(headRow);

    if (accountState.status === "signed_in" && accountState.username) {
      const signedRow = document.createElement("div");
      signedRow.className = "flex flex-wrap items-center justify-between gap-2";
      const infoCol = document.createElement("div");
      infoCol.className = "text-sm";
      const who = document.createElement("div");
      who.className = "font-semibold text-[#3f3528]";
      who.textContent = t("accSignedInAs", lang, { username: accountState.username });
      infoCol.appendChild(who);
      if (accountState.lastSyncedAt) {
        const tm = document.createElement("div");
        tm.className = "text-xs text-[#6f5f49] tabular-nums";
        tm.textContent = t("accLastSynced", lang, {
          time: new Date(accountState.lastSyncedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
        infoCol.appendChild(tm);
      }

      const btnRow = document.createElement("div");
      btnRow.className = "flex flex-wrap gap-2";
      const syncBtn = document.createElement("button");
      syncBtn.type = "button";
      syncBtn.className = "btn-secondary btn-sm";
      syncBtn.disabled = accountState.syncing;
      syncBtn.textContent = accountState.syncing
        ? t("accSyncingBadge", lang)
        : t("accSyncNowBtn", lang);
      syncBtn.addEventListener("click", () => {
        syncNowToCloud().catch(() => {});
      });

      const outBtn = document.createElement("button");
      outBtn.type = "button";
      outBtn.className = "btn-secondary btn-sm";
      outBtn.textContent = t("accSignOutBtn", lang);
      outBtn.addEventListener("click", async () => {
        draftAuthPass = "";
        draftAuthConfirm = "";
        statusBanner = null;
        await signOutAccount();
        onProfileChanged?.();
      });

      btnRow.append(syncBtn, outBtn);
      signedRow.append(infoCol, btnRow);
      accCard.appendChild(signedRow);

      if (accountState.errorKey) {
        const errEl = document.createElement("div");
        errEl.className = "text-xs font-semibold text-[#a63426] mt-2";
        errEl.textContent = t(accountState.errorKey, lang);
        accCard.appendChild(errEl);
      }
      return;
    }

    // Primary Netlify Identity modal triggers (registers & authenticates directly via Netlify Dashboard)
    const netlifyRow = document.createElement("div");
    netlifyRow.className = "flex flex-wrap items-center gap-2 mb-3";

    const netlifySignUpBtn = document.createElement("button");
    netlifySignUpBtn.type = "button";
    netlifySignUpBtn.className = "btn-primary btn-sm";
    netlifySignUpBtn.textContent = t("accNetlifySignUpBtn", lang);
    netlifySignUpBtn.addEventListener("click", () => {
      openNetlifyAuthModal("signup");
    });

    const netlifyLogInBtn = document.createElement("button");
    netlifyLogInBtn.type = "button";
    netlifyLogInBtn.className = "btn-secondary btn-sm";
    netlifyLogInBtn.textContent = t("accNetlifyLogInBtn", lang);
    netlifyLogInBtn.addEventListener("click", () => {
      openNetlifyAuthModal("login");
    });

    netlifyRow.append(netlifySignUpBtn, netlifyLogInBtn);
    accCard.appendChild(netlifyRow);

    if (accountState.errorKey === "accNetlifyUnavailable") {
      const warnBox = document.createElement("div");
      warnBox.className =
        "text-xs font-semibold text-[#8a4f17] bg-[rgba(180,120,40,0.1)] border border-[#b47828]/25 rounded-lg p-2.5 mb-3";
      warnBox.textContent = t("accNetlifyUnavailable", lang);
      accCard.appendChild(warnBox);
    }

    // Collapsible offline browser account fallback so non-Netlify previews stay usable
    const localFallbackDet = document.createElement("details");
    localFallbackDet.className = "pt-2 border-t border-[var(--line)]";
    if (accountState.errorKey && accountState.errorKey !== "accNetlifyUnavailable") {
      localFallbackDet.open = true;
    }
    const localSummary = document.createElement("summary");
    localSummary.className = "text-xs font-semibold text-[#6f5f49] cursor-pointer mb-2";
    localSummary.textContent = t("accNetlifyLocalToggle", lang);
    localFallbackDet.appendChild(localSummary);

    const tabRow = document.createElement("div");
    tabRow.className = "chip-row mb-3";
    (["signup", "signin"] as const).forEach((tab) => {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = authTab === tab ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      tb.textContent = tab === "signup" ? t("accTabSignUp", lang) : t("accTabSignIn", lang);
      tb.addEventListener("click", () => {
        authTab = tab;
        clearAccountError();
        renderAccountCard(lang);
      });
      tabRow.appendChild(tb);
    });
    localFallbackDet.appendChild(tabRow);

    const form = document.createElement("form");
    form.className = "space-y-2.5";

    const userLbl = document.createElement("label");
    userLbl.className = "block text-xs font-semibold text-[#665b4c]";
    userLbl.textContent = `${t("accUsernameLabel", lang)} (${t("accUsernameHint", lang)})`;
    const userInp = document.createElement("input");
    userInp.type = "text";
    userInp.autocomplete = "username";
    userInp.maxLength = 32;
    userInp.className = "text-input mt-1";
    userInp.placeholder = t("accUsernamePh", lang);
    userInp.value = draftAuthUser;
    userInp.addEventListener("input", () => {
      draftAuthUser = userInp.value;
    });
    userLbl.appendChild(userInp);
    form.appendChild(userLbl);

    const passLbl = document.createElement("label");
    passLbl.className = "block text-xs font-semibold text-[#665b4c]";
    passLbl.textContent = t("accPasswordLabel", lang);
    const passInp = document.createElement("input");
    passInp.type = "password";
    passInp.autocomplete = authTab === "signup" ? "new-password" : "current-password";
    passInp.maxLength = 64;
    passInp.className = "text-input mt-1";
    passInp.placeholder = t("accPasswordPh", lang);
    passInp.value = draftAuthPass;
    passInp.addEventListener("input", () => {
      draftAuthPass = passInp.value;
    });
    passLbl.appendChild(passInp);
    form.appendChild(passLbl);

    let confirmInp: HTMLInputElement | null = null;
    if (authTab === "signup") {
      const confLbl = document.createElement("label");
      confLbl.className = "block text-xs font-semibold text-[#665b4c]";
      confLbl.textContent = t("accConfirmLabel", lang);
      confirmInp = document.createElement("input");
      confirmInp.type = "password";
      confirmInp.autocomplete = "new-password";
      confirmInp.maxLength = 64;
      confirmInp.className = "text-input mt-1";
      confirmInp.placeholder = t("accConfirmPh", lang);
      confirmInp.value = draftAuthConfirm;
      confirmInp.addEventListener("input", () => {
        draftAuthConfirm = confirmInp?.value || "";
      });
      confLbl.appendChild(confirmInp);
      form.appendChild(confLbl);
    }

    if (accountState.errorKey && accountState.errorKey !== "accNetlifyUnavailable") {
      const errBox = document.createElement("div");
      errBox.className =
        "text-xs font-semibold text-[#a63426] bg-[rgba(166,52,38,0.08)] border border-[#a63426]/25 rounded-lg p-2.5";
      errBox.textContent = t(accountState.errorKey, lang);
      form.appendChild(errBox);
    }

    const actions = document.createElement("div");
    actions.className = "flex flex-wrap items-center gap-2 pt-0.5";
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn-secondary btn-sm";
    submitBtn.disabled = accountState.syncing;
    submitBtn.textContent = accountState.syncing
      ? t("accSyncingBadge", lang)
      : authTab === "signup"
        ? t("accSignUpBtn", lang)
        : t("accSignInBtn", lang);
    actions.appendChild(submitBtn);
    form.appendChild(actions);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (authTab === "signup") {
        const res = await signUpWithUsername(
          userInp.value,
          passInp.value,
          confirmInp?.value || ""
        );
        if (res.ok) {
          draftAuthPass = "";
          draftAuthConfirm = "";
          statusBanner = { ok: true, msg: t("accCreatedToast", lang) };
          onProfileChanged?.();
        }
      } else {
        const res = await signInWithUsername(userInp.value, passInp.value);
        if (res.ok) {
          draftAuthPass = "";
          statusBanner = { ok: true, msg: t("accSignedInToast", lang) };
          onProfileChanged?.();
        }
      }
    });

    localFallbackDet.appendChild(form);
    accCard.appendChild(localFallbackDet);
  };

  const renderBody = () => {
    const lang = getStoredLang() || initialLang;
    dlg.replaceChildren();

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-3 mb-4";
    const h = document.createElement("h1");
    h.className = "m-0 text-2xl";
    h.textContent = t("profileTitle", lang);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn-secondary btn-sm";
    closeBtn.textContent = t("close", lang);
    closeBtn.addEventListener("click", cleanup);
    header.append(h, closeBtn);
    dlg.appendChild(header);

    const meta = getActiveProfileMeta();
    const rank = computeProfileProgressSummary();

    if (statusBanner) {
      const sb = document.createElement("div");
      sb.className = `glass-panel mb-3 text-sm font-semibold ${statusBanner.ok ? "text-[#2f6633] border-[#2f6633]/40" : "text-[#a63426] border-[#a63426]/40"}`;
      sb.textContent = statusBanner.msg;
      dlg.appendChild(sb);
    }

    accountCardEl = document.createElement("div");
    accountCardEl.className = "glass-panel mb-3";
    renderAccountCard(lang);
    dlg.appendChild(accountCardEl);

    const idCard = document.createElement("div");
    idCard.className = "glass-panel mb-3";
    if (!editing) {
      const top = document.createElement("div");
      top.className = "flex flex-wrap items-center justify-between gap-3 mb-3";
      const left = document.createElement("div");
      left.className = "flex items-center gap-3 min-w-0";
      left.appendChild(renderProfileAvatar(meta, "lg"));
      const textCol = document.createElement("div");
      textCol.className = "min-w-0";
      const nameRow = document.createElement("div");
      nameRow.className = "flex flex-wrap items-center gap-2";
      const nameEl = document.createElement("strong");
      nameEl.className = "text-lg truncate";
      nameEl.style.fontFamily = "var(--font-disp)";
      nameEl.textContent = meta.name || t("profDefaultName", lang);
      nameRow.appendChild(nameEl);

      const rankPill = document.createElement("span");
      rankPill.className = "code-chip text-xs";
      rankPill.textContent = `${t("profRankLv", lang, { lv: rank.level })} · ${t(rank.rankKey, lang)}`;
      nameRow.appendChild(rankPill);

      if (meta.homeCode && COUNTRY_BY_CODE[meta.homeCode]) {
        const hc = COUNTRY_BY_CODE[meta.homeCode];
        const homeChip = document.createElement("span");
        homeChip.className = "inline-flex items-center gap-1 text-xs text-[#6f5f49]";
        homeChip.appendChild(renderFlagImgOrEmoji(hc.code, hc.name, "flag-thumb"));
        const hTxt = document.createElement("span");
        hTxt.textContent = countryDisplayName(hc, lang);
        homeChip.appendChild(hTxt);
        nameRow.appendChild(homeChip);
      }
      textCol.appendChild(nameRow);

      if (meta.bio) {
        const bioEl = document.createElement("div");
        bioEl.className = "text-sm text-[#665b4c] mt-0.5 break-words";
        bioEl.textContent = meta.bio;
        textCol.appendChild(bioEl);
      }
      left.appendChild(textCol);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn-secondary btn-sm shrink-0";
      editBtn.textContent = t("profEditBtn", lang);
      editBtn.addEventListener("click", () => {
        editing = true;
        statusBanner = null;
        renderBody();
      });
      top.append(left, editBtn);
      idCard.appendChild(top);

      const xpMeta = document.createElement("div");
      xpMeta.className = "flex justify-between text-xs text-[#6f5f49] mb-1 tabular-nums";
      const xpLeft = document.createElement("span");
      xpLeft.className = "font-semibold";
      xpLeft.textContent = t("profXpVal", lang, { xp: rank.xp });
      const xpRight = document.createElement("span");
      xpRight.textContent = rank.nextRankKey
        ? t("profNextRank", lang, { left: rank.xpToNext, next: t(rank.nextRankKey, lang) })
        : t("profMaxRank", lang);
      xpMeta.append(xpLeft, xpRight);

      const xpBar = document.createElement("div");
      xpBar.className = "progress-track";
      const xpPct = rank.nextRankKey
        ? Math.min(100, Math.round((rank.xpIntoLevel / Math.max(1, rank.xpSpan)) * 100))
        : 100;
      const xpFill = document.createElement("div");
      xpFill.className = `progress-fill ${rank.nextRankKey ? "" : "gold"}`;
      xpFill.style.width = `${xpPct}%`;
      xpBar.appendChild(xpFill);
      idCard.append(xpMeta, xpBar);
    } else {
      let draftAvatar = meta.avatar;
      let draftHome = meta.homeCode;
      const form = document.createElement("div");
      form.className = "space-y-3";

      const nameLbl = document.createElement("label");
      nameLbl.className = "block text-xs font-semibold text-[#665b4c]";
      nameLbl.textContent = t("profNameLabel", lang);
      const nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.maxLength = 32;
      nameInput.className = "text-input mt-1";
      nameInput.value = meta.name;
      nameInput.placeholder = t("profNamePh", lang);
      form.append(nameLbl, nameInput);

      const homeLbl = document.createElement("label");
      homeLbl.className = "block text-xs font-semibold text-[#665b4c]";
      homeLbl.textContent = t("profHomeLabel", lang);
      const homeSel = document.createElement("select");
      homeSel.className = "select-input mt-1";
      const optNone = document.createElement("option");
      optNone.value = "";
      optNone.textContent = t("profHomeNone", lang);
      homeSel.appendChild(optNone);
      const sortedCountries = [...COUNTRIES].sort((a, b) =>
        countryDisplayName(a, lang).localeCompare(countryDisplayName(b, lang))
      );
      for (const c of sortedCountries) {
        const o = document.createElement("option");
        o.value = c.code;
        o.textContent = `${c.emoji} ${countryDisplayName(c, lang)}`;
        homeSel.appendChild(o);
      }
      homeSel.value = draftHome;
      form.append(homeLbl, homeSel);

      const avLbl = document.createElement("div");
      avLbl.className = "text-xs font-semibold text-[#665b4c]";
      avLbl.textContent = t("profAvatarLabel", lang);
      const avRow = document.createElement("div");
      avRow.className = "flex flex-wrap gap-1.5 mt-1";
      const syncAvatarChips = () => {
        avRow.replaceChildren();
        for (const em of PROFILE_AVATARS) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = draftAvatar === em ? "btn-primary btn-sm" : "btn-secondary btn-sm";
          b.textContent = em;
          b.addEventListener("click", () => {
            draftAvatar = em;
            syncAvatarChips();
          });
          avRow.appendChild(b);
        }
        if (draftHome && COUNTRY_BY_CODE[draftHome]) {
          const bFlag = document.createElement("button");
          bFlag.type = "button";
          const flagKey = `flag:${draftHome}`;
          bFlag.className =
            draftAvatar === flagKey
              ? "btn-primary btn-sm inline-flex items-center gap-1.5"
              : "btn-secondary btn-sm inline-flex items-center gap-1.5";
          const hc = COUNTRY_BY_CODE[draftHome];
          bFlag.appendChild(renderFlagImgOrEmoji(hc.code, hc.name, "flag-thumb"));
          const sp = document.createElement("span");
          sp.textContent = t("profUseHomeFlag", lang);
          bFlag.appendChild(sp);
          bFlag.addEventListener("click", () => {
            draftAvatar = flagKey;
            syncAvatarChips();
          });
          avRow.appendChild(bFlag);
        }
      };
      homeSel.addEventListener("change", () => {
        draftHome = homeSel.value;
        if (draftAvatar.startsWith("flag:")) {
          draftAvatar = draftHome ? `flag:${draftHome}` : "🌍";
        }
        syncAvatarChips();
      });
      syncAvatarChips();
      form.append(avLbl, avRow);

      const bioLbl = document.createElement("label");
      bioLbl.className = "block text-xs font-semibold text-[#665b4c]";
      bioLbl.textContent = t("profBioLabel", lang);
      const bioInput = document.createElement("input");
      bioInput.type = "text";
      bioInput.maxLength = 120;
      bioInput.className = "text-input mt-1";
      bioInput.value = meta.bio;
      bioInput.placeholder = t("profBioPh", lang);
      form.append(bioLbl, bioInput);

      const actRow = document.createElement("div");
      actRow.className = "flex flex-wrap gap-2 pt-1";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn-primary btn-sm";
      saveBtn.textContent = t("profSaveBtn", lang);
      saveBtn.addEventListener("click", () => {
        updateActiveProfileMeta({
          name: nameInput.value.trim() || t("profDefaultName", lang),
          avatar: draftAvatar,
          homeCode: draftHome,
          bio: bioInput.value.trim(),
        });
        editing = false;
        onProfileChanged?.();
        renderBody();
      });
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn-secondary btn-sm";
      cancelBtn.textContent = t("profCancelBtn", lang);
      cancelBtn.addEventListener("click", () => {
        editing = false;
        renderBody();
      });
      actRow.append(saveBtn, cancelBtn);
      form.appendChild(actRow);
      idCard.appendChild(form);
    }
    dlg.appendChild(idCard);

    const detSync = document.createElement("details");
    detSync.className = "glass-panel mb-3";
    const syncSummary = document.createElement("summary");
    syncSummary.className = "font-bold cursor-pointer mb-2";
    syncSummary.textContent = t("profSwitchTitle", lang);
    detSync.appendChild(syncSummary);

    const syncHint = document.createElement("p");
    syncHint.className = "text-xs text-[#665b4c] mt-0 mb-3";
    syncHint.textContent = t("profSyncHint", lang);
    detSync.appendChild(syncHint);

    const { activeId, items } = listProfiles();
    const profList = document.createElement("div");
    profList.className = "flex flex-wrap gap-2 mb-3";
    for (const snap of items) {
      const isCur = snap.meta.id === activeId;
      const chipWrap = document.createElement("div");
      chipWrap.className = "inline-flex items-center gap-1";
      const swBtn = document.createElement("button");
      swBtn.type = "button";
      swBtn.className = `${isCur ? "btn-primary" : "btn-secondary"} btn-sm inline-flex items-center gap-1.5`;
      swBtn.appendChild(renderProfileAvatar(snap.meta, "sm"));
      const nmSpan = document.createElement("span");
      nmSpan.textContent = snap.meta.name;
      swBtn.appendChild(nmSpan);
      if (isCur) {
        const tag = document.createElement("span");
        tag.className = "text-[0.68rem] opacity-85";
        tag.textContent = `· ${t("profActiveTag", lang)}`;
        swBtn.appendChild(tag);
      } else {
        swBtn.addEventListener("click", () => {
          if (switchProfile(snap.meta.id)) {
            statusBanner = null;
            onProfileChanged?.();
            renderBody();
          }
        });
      }
      chipWrap.appendChild(swBtn);

      if (items.length > 1) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-secondary btn-sm";
        delBtn.title = t("profDeleteBtn", lang);
        delBtn.textContent = "×";
        let armed = false;
        delBtn.addEventListener("click", () => {
          if (!armed) {
            armed = true;
            delBtn.textContent = t("profDeleteBtn", lang);
            window.setTimeout(() => {
              armed = false;
              if (delBtn.isConnected) delBtn.textContent = "×";
            }, 2500);
          } else if (deleteProfile(snap.meta.id)) {
            onProfileChanged?.();
            renderBody();
          }
        });
        chipWrap.appendChild(delBtn);
      }
      profList.appendChild(chipWrap);
    }

    if (!creating) {
      const newBtn = document.createElement("button");
      newBtn.type = "button";
      newBtn.className = "btn-secondary btn-sm";
      newBtn.textContent = t("profNewBtn", lang);
      newBtn.addEventListener("click", () => {
        creating = true;
        renderBody();
      });
      profList.appendChild(newBtn);
    }
    detSync.appendChild(profList);

    if (creating) {
      const newRow = document.createElement("div");
      newRow.className = "flex flex-wrap gap-2 mb-3";
      const newInp = document.createElement("input");
      newInp.type = "text";
      newInp.maxLength = 32;
      newInp.className = "text-input flex-1 min-w-[180px]";
      newInp.placeholder = t("profNewPh", lang);
      const createBtn = document.createElement("button");
      createBtn.type = "button";
      createBtn.className = "btn-primary btn-sm";
      createBtn.textContent = t("profCreateBtn", lang);
      createBtn.addEventListener("click", () => {
        const nm = newInp.value.trim();
        if (!nm) return;
        createProfile({ name: nm });
        creating = false;
        statusBanner = null;
        onProfileChanged?.();
        renderBody();
      });
      const cancelNew = document.createElement("button");
      cancelNew.type = "button";
      cancelNew.className = "btn-secondary btn-sm";
      cancelNew.textContent = t("profCancelBtn", lang);
      cancelNew.addEventListener("click", () => {
        creating = false;
        renderBody();
      });
      newRow.append(newInp, createBtn, cancelNew);
      detSync.appendChild(newRow);
    }

    const portRow = document.createElement("div");
    portRow.className = "flex flex-wrap gap-2 mb-2.5";
    const expBtn = document.createElement("button");
    expBtn.type = "button";
    expBtn.className = "btn-secondary btn-sm";
    expBtn.textContent = t("profExportJson", lang);
    expBtn.addEventListener("click", () => {
      const json = exportActiveProfileJson();
      const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const slug = (meta.name || "profile").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const a = document.createElement("a");
      a.href = url;
      a.download = `world-geo-${slug || "profile"}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    const impInput = document.createElement("input");
    impInput.type = "file";
    impInput.accept = ".json,application/json";
    impInput.style.display = "none";
    impInput.addEventListener("change", async () => {
      const file = impInput.files?.[0];
      if (!file) return;
      try {
        const parsed = parseProfileImport(await file.text());
        if (!parsed) {
          statusBanner = { ok: false, msg: t("profImportError", lang) };
        } else {
          importProfileSnapshot(parsed);
          statusBanner = { ok: true, msg: t("profImportSuccess", lang) };
          onProfileChanged?.();
        }
      } catch {
        statusBanner = { ok: false, msg: t("profImportError", lang) };
      }
      renderBody();
    });

    const impBtn = document.createElement("button");
    impBtn.type = "button";
    impBtn.className = "btn-secondary btn-sm";
    impBtn.textContent = t("profImportJson", lang);
    impBtn.addEventListener("click", () => impInput.click());

    const copyCodeBtn = document.createElement("button");
    copyCodeBtn.type = "button";
    copyCodeBtn.className = "btn-secondary btn-sm";
    copyCodeBtn.textContent = t("profCopySync", lang);
    copyCodeBtn.addEventListener("click", async () => {
      try {
        const code = encodeProfileSyncCode();
        await navigator.clipboard.writeText(code);
        copyCodeBtn.textContent = t("profCopiedSync", lang);
        window.setTimeout(() => {
          if (copyCodeBtn.isConnected) copyCodeBtn.textContent = t("profCopySync", lang);
        }, 1800);
      } catch {
        // clipboard permission denied
      }
    });
    portRow.append(expBtn, impBtn, impInput, copyCodeBtn);
    detSync.appendChild(portRow);

    const pasteRow = document.createElement("div");
    pasteRow.className = "flex flex-wrap gap-2";
    const pasteInp = document.createElement("input");
    pasteInp.type = "text";
    pasteInp.className = "text-input flex-1 min-w-[200px]";
    pasteInp.placeholder = t("profPastePh", lang);
    const loadCodeBtn = document.createElement("button");
    loadCodeBtn.type = "button";
    loadCodeBtn.className = "btn-primary btn-sm";
    loadCodeBtn.textContent = t("profLoadSync", lang);
    loadCodeBtn.addEventListener("click", () => {
      const parsed = parseProfileImport(pasteInp.value);
      if (!parsed) {
        statusBanner = { ok: false, msg: t("profImportError", lang) };
      } else {
        importProfileSnapshot(parsed);
        statusBanner = { ok: true, msg: t("profImportSuccess", lang) };
        onProfileChanged?.();
      }
      renderBody();
    });
    pasteRow.append(pasteInp, loadCodeBtn);
    detSync.appendChild(pasteRow);
    dlg.appendChild(detSync);

    const hist = getHistory();
    const learn = getLearnProgress();
    const flagLearn = getFlagLearnProgress();
    const capLearn = getCapitalsLearn();
    const capStats = getCapitalsStats();
    const acLearn = getAreaCodeLearn();
    const acStats = getAreaCodeStats();
    const listMode = getStoredListMode();
    const activeCountries = getActiveCountries(listMode);

    const detOverview = document.createElement("details");
    detOverview.open = true;
    detOverview.className = "glass-panel mb-3";
    const ovSum = document.createElement("summary");
    ovSum.className = "font-bold cursor-pointer mb-2";
    ovSum.textContent = t("profOverview", lang);
    detOverview.appendChild(ovSum);

    const totalGames = hist.games.length;
    const avgPct = totalGames
      ? Math.round(hist.games.reduce((s, g) => s + g.pct, 0) / totalGames)
      : 0;
    const bestPct = totalGames ? Math.max(...hist.games.map((g) => g.pct)) : 0;
    const countryEntries = Object.entries(hist.countries);
    const totalQ = countryEntries.reduce((s, [, v]) => s + v.a, 0);
    const totalC = countryEntries.reduce((s, [, v]) => s + v.c, 0);
    const accPct = totalQ ? Math.round((totalC / totalQ) * 100) : 0;
    const seenCount = countryEntries.filter(
      ([code, v]) => v.a > 0 && activeCountries.some((c) => c.code === code)
    ).length;
    const minsPlayed = Math.round(hist.games.reduce((s, g) => s + (g.ms || 0), 0) / 60000);

    const tiles = document.createElement("div");
    tiles.className = "grid grid-cols-2 sm:grid-cols-4 gap-2";
    const ovItems: [string, string][] = [
      [t("profGames", lang), String(totalGames)],
      [t("profAvg", lang), `${avgPct}%`],
      [t("profBest", lang), `${bestPct}%`],
      [t("profAnswered", lang), String(totalQ)],
      [t("profAccuracy", lang), `${accPct}%`],
      [t("profSeen", lang), `${seenCount}/${activeCountries.length}`],
      [t("profMinutes", lang), String(minsPlayed)],
    ];
    for (const [lbl, val] of ovItems) {
      const tile = document.createElement("div");
      tile.className = "stat-tile";
      const valDiv = document.createElement("div");
      valDiv.className = "stat-tile-val";
      valDiv.textContent = val;
      const lblDiv = document.createElement("div");
      lblDiv.className = "stat-tile-lbl";
      lblDiv.textContent = lbl;
      tile.append(valDiv, lblDiv);
      tiles.appendChild(tile);
    }
    detOverview.appendChild(tiles);
    dlg.appendChild(detOverview);

    const detReg = document.createElement("details");
    detReg.open = true;
    detReg.className = "glass-panel mb-3";
    const regSum = document.createElement("summary");
    regSum.className = "font-bold cursor-pointer mb-2";
    regSum.textContent = t("profByRegion", lang);
    detReg.appendChild(regSum);

    for (const reg of ALL_REGIONS) {
      let a = 0;
      let c = 0;
      for (const [code, st] of countryEntries) {
        if (COUNTRY_BY_CODE[code]?.region === reg) {
          a += st.a;
          c += st.c;
        }
      }
      const pct = a ? Math.round((c / a) * 100) : 0;
      const row = document.createElement("div");
      row.className = "bar-row";
      const dName = document.createElement("div");
      dName.textContent = regionDisplayName(reg, lang);
      const dTrack = document.createElement("div");
      dTrack.className = "bar-track";
      const dFill = document.createElement("div");
      dFill.className = "bar-fill";
      dFill.style.width = `${pct}%`;
      dTrack.appendChild(dFill);
      const dStat = document.createElement("div");
      dStat.className = "text-right tabular-nums";
      dStat.textContent = a ? `${c}/${a} (${pct}%)` : "—";
      row.append(dName, dTrack, dStat);
      detReg.appendChild(row);
    }
    dlg.appendChild(detReg);

    const detLearn = document.createElement("details");
    detLearn.className = "glass-panel mb-3";
    const lrSum = document.createElement("summary");
    lrSum.className = "font-bold cursor-pointer mb-2";
    lrSum.textContent = t("profLearn", lang);
    detLearn.appendChild(lrSum);
    for (const reg of ALL_REGIONS) {
      const lessons = getLessonsForRegion(reg, listMode);
      const doneCount = lessons.filter((l) => learn.lessons[l.id]?.ok).length;
      const regProg = learn.regions[reg];
      const pct = lessons.length ? Math.round((doneCount / lessons.length) * 100) : 0;
      const mastered = Boolean(regProg?.ok);
      const row = document.createElement("div");
      row.className = "mb-2.5";
      const topLine = document.createElement("div");
      topLine.className = "flex justify-between text-sm mb-1";
      const spLeft = document.createElement("span");
      spLeft.textContent = `${mastered ? "✓ " : ""}${regionDisplayName(reg, lang)}`;
      const spRight = document.createElement("span");
      spRight.className = "tabular-nums text-[#665b4c]";
      spRight.textContent = `${doneCount}/${lessons.length} · ${regProg ? `${regProg.best}%` : "—"}`;
      topLine.append(spLeft, spRight);
      const trk = document.createElement("div");
      trk.className = "progress-track";
      const fl = document.createElement("div");
      fl.className = `progress-fill ${mastered ? "gold" : ""}`;
      fl.style.width = `${mastered ? 100 : pct}%`;
      trk.appendChild(fl);
      row.append(topLine, trk);
      detLearn.appendChild(row);
    }
    dlg.appendChild(detLearn);

    const detFlagLearn = document.createElement("details");
    detFlagLearn.className = "glass-panel mb-3";
    const flSum = document.createElement("summary");
    flSum.className = "font-bold cursor-pointer mb-2";
    flSum.textContent = t("profFlagLearn", lang);
    detFlagLearn.appendChild(flSum);
    for (const reg of ALL_REGIONS) {
      const lessons = getLessonsForRegion(reg, listMode);
      const doneCount = lessons.filter((l) => flagLearn.lessons[l.id]?.ok).length;
      const regProg = flagLearn.regions[reg];
      const pct = lessons.length ? Math.round((doneCount / lessons.length) * 100) : 0;
      const mastered = Boolean(regProg?.ok);
      const row = document.createElement("div");
      row.className = "mb-2.5";
      const topLine = document.createElement("div");
      topLine.className = "flex justify-between text-sm mb-1";
      const spLeft = document.createElement("span");
      spLeft.textContent = `${mastered ? "✓ " : ""}${regionDisplayName(reg, lang)}`;
      const spRight = document.createElement("span");
      spRight.className = "tabular-nums text-[#665b4c]";
      spRight.textContent = `${doneCount}/${lessons.length} · ${regProg ? `${regProg.best}%` : "—"}`;
      topLine.append(spLeft, spRight);
      const trk = document.createElement("div");
      trk.className = "progress-track";
      const fl = document.createElement("div");
      fl.className = `progress-fill ${mastered ? "gold" : ""}`;
      fl.style.width = `${mastered ? 100 : pct}%`;
      trk.appendChild(fl);
      row.append(topLine, trk);
      detFlagLearn.appendChild(row);
    }
    dlg.appendChild(detFlagLearn);

    const trouble = countryEntries
      .filter(([, st]) => st.a >= 2 && st.c < st.a)
      .map(([code, st]) => ({ code, c: st.c, a: st.a, acc: Math.round((st.c / st.a) * 100) }))
      .sort((a, b) => a.acc - b.acc || b.a - a.a)
      .slice(0, 8);

    const detTrouble = document.createElement("details");
    detTrouble.className = "glass-panel mb-3";
    const trSum = document.createElement("summary");
    trSum.className = "font-bold cursor-pointer mb-2";
    trSum.textContent = t("profTrouble", lang);
    detTrouble.appendChild(trSum);
    if (trouble.length === 0) {
      const p = document.createElement("p");
      p.className = "text-sm text-[#6f5f49] m-0";
      p.textContent = t("profNoData", lang);
      detTrouble.appendChild(p);
    } else {
      const wrap = document.createElement("div");
      wrap.className = "flex flex-wrap gap-2";
      for (const item of trouble) {
        const c = COUNTRY_BY_CODE[item.code];
        if (!c) continue;
        const chip = document.createElement("span");
        chip.className = "code-chip inline-flex items-center gap-1.5";
        chip.appendChild(renderFlagImgOrEmoji(c.code, c.name, "flag-thumb"));
        const txt = document.createElement("span");
        txt.textContent = `${countryDisplayName(c, lang)} · ${item.c}/${item.a}`;
        chip.appendChild(txt);
        wrap.appendChild(chip);
      }
      detTrouble.appendChild(wrap);
    }
    dlg.appendChild(detTrouble);

    const detRecent = document.createElement("details");
    detRecent.className = "glass-panel mb-3";
    const recSum = document.createElement("summary");
    recSum.className = "font-bold cursor-pointer mb-2";
    recSum.textContent = t("profRecent", lang);
    detRecent.appendChild(recSum);
    if (hist.games.length === 0) {
      const p = document.createElement("p");
      p.className = "text-sm text-[#6f5f49] m-0";
      p.textContent = t("profNoData", lang);
      detRecent.appendChild(p);
    } else {
      const tbl = document.createElement("table");
      tbl.className = "data-table";
      const tb = document.createElement("tbody");
      for (const g of hist.games.slice(-8).reverse()) {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.textContent = new Date(g.t).toLocaleDateString();
        const td2 = document.createElement("td");
        td2.textContent = g.game;
        const td3 = document.createElement("td");
        td3.className = "text-right tabular-nums";
        td3.textContent = `${g.score}/${g.total} (${g.pct}%)`;
        tr.append(td1, td2, td3);
        tb.appendChild(tr);
      }
      tbl.appendChild(tb);
      detRecent.appendChild(tbl);
    }
    dlg.appendChild(detRecent);

    const detCapAc = document.createElement("details");
    detCapAc.className = "glass-panel";
    const caSum = document.createElement("summary");
    caSum.className = "font-bold cursor-pointer mb-2";
    caSum.textContent = t("profCapAc", lang);
    detCapAc.appendChild(caSum);

    const capPassedLessons = Object.values(capLearn.lessons).filter((l) => l.passed).length;
    const capPassedRegs = Object.values(capLearn.regions).filter((r) => r.passed).length;
    const capStatArr = Object.entries(capStats);
    const capA = capStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const capC = capStatArr.reduce((s, [, [r]]) => s + r, 0);
    const capWorst = capStatArr
      .filter(([, [, w]]) => w > 0)
      .sort((a, b) => b[1][1] - a[1][1])
      .slice(0, 5)
      .map(([code]) => {
        const c = COUNTRY_BY_CODE[code];
        return c ? countryDisplayName(c, lang) : code;
      });

    const currLearn = getCurrencyLearn();
    const currStats = getCurrencyStats();
    const currPassedLessons = Object.values(currLearn.lessons).filter((l) => l.passed).length;
    const currPassedRegs = Object.values(currLearn.regions).filter((r) => r.passed).length;
    const currStatArr = Object.entries(currStats);
    const currA = currStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const currC = currStatArr.reduce((s, [, [r]]) => s + r, 0);

    const dlLearn = getDialLangLearn();
    const dlStats = getDialLangStats();
    const dlPassedLessons = Object.values(dlLearn.lessons).filter((l) => l.passed).length;
    const dlPassedRegs = Object.values(dlLearn.regions).filter((r) => r.passed).length;
    const dlStatArr = Object.entries(dlStats);
    const dlA = dlStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const dlC = dlStatArr.reduce((s, [, [r]]) => s + r, 0);

    const geoLearn = getGeoFactsLearn();
    const geoStats = getGeoFactsStats();
    const geoPassedLessons = Object.values(geoLearn.lessons).filter((l) => l.passed).length;
    const geoPassedRegs = Object.values(geoLearn.regions).filter((r) => r.passed).length;
    const geoStatArr = Object.entries(geoStats);
    const geoA = geoStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const geoC = geoStatArr.reduce((s, [, [r]]) => s + r, 0);

    const usLearn = getUsStatesLearn();
    const usStats = getUsStatesStats();
    const usPassedLessons = Object.values(usLearn.lessons).filter((l) => l.passed).length;
    const usPassedRegs = Object.values(usLearn.regions).filter((r) => r.passed).length;
    const usStatArr = Object.entries(usStats);
    const usA = usStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const usC = usStatArr.reduce((s, [, [r]]) => s + r, 0);

    const acPassedLessons = Object.values(acLearn.lessons).filter((l) => l.passed).length;
    const acPassedRegs = Object.values(acLearn.regions).filter((r) => r.passed).length;
    const acStatArr = Object.entries(acStats);
    const acA = acStatArr.reduce((s, [, [r, w]]) => s + r + w, 0);
    const acC = acStatArr.reduce((s, [, [r]]) => s + r, 0);
    const acWorst = acStatArr
      .filter(([, [, w]]) => w > 0)
      .sort((a, b) => b[1][1] - a[1][1])
      .slice(0, 5)
      .map(([code]) => {
        const st = AC_CODE_TO_STATE[code] || AC_STATE_BY_ID[code];
        return st ? `${code} (${st.id})` : code;
      });

    const infoDiv = document.createElement("div");
    infoDiv.className = "text-sm space-y-2";
    const infoRows: [string, string][] = [
      [
        `${t("navCapitals", lang)}:`,
        `${capPassedLessons} lessons, ${capPassedRegs}/${ALL_REGIONS.length} regions · ${capA ? `${capC}/${capA} (${Math.round((capC / capA) * 100)}%)` : "—"}${capWorst.length ? ` · ${capWorst.join(", ")}` : ""}`,
      ],
      [
        `${t("navCurrencies", lang)}:`,
        `${currPassedLessons} lessons, ${currPassedRegs}/${ALL_REGIONS.length} regions · ${currA ? `${currC}/${currA} (${Math.round((currC / currA) * 100)}%)` : "—"}`,
      ],
      [
        `${t("navDialLang", lang)}:`,
        `${dlPassedLessons} lessons, ${dlPassedRegs}/${ALL_REGIONS.length * 2} tracks · ${dlA ? `${dlC}/${dlA} (${Math.round((dlC / dlA) * 100)}%)` : "—"}`,
      ],
      [
        `${t("navDomains", lang)} / ${t("navDriving", lang)} / ${t("navSubregions", lang)}:`,
        `${geoPassedLessons} lessons, ${geoPassedRegs}/${ALL_REGIONS.length * 3} tracks · ${geoA ? `${geoC}/${geoA} (${Math.round((geoC / geoA) * 100)}%)` : "—"}`,
      ],
      [
        `${t("navUsStates", lang)}:`,
        `${usPassedLessons}/${US_STATE_LESSONS.length} lessons, ${usPassedRegs}/${US_STATE_REGIONS.length} regions · ${usA ? `${usC}/${usA} (${Math.round((usC / usA) * 100)}%)` : "—"}`,
      ],
      [
        `${t("navAreaCodes", lang)}:`,
        `${acPassedLessons}/${AC_LESSONS.length} lessons, ${acPassedRegs}/${AC_REGIONS.length} regions · ${acA ? `${acC}/${acA} (${Math.round((acC / acA) * 100)}%)` : "—"}${acWorst.length ? ` · ${acWorst.join(", ")}` : ""}`,
      ],
    ];
    for (const [label, body] of infoRows) {
      const row = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = label;
      row.append(strong, document.createTextNode(` ${body}`));
      infoDiv.appendChild(row);
    }
    detCapAc.appendChild(infoDiv);
    dlg.appendChild(detCapAc);
  };

  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) cleanup();
  });

  renderBody();
  document.body.appendChild(dlg);
  dlg.showModal();

  let prevStatus = accountState.status;
  unsubAccount = subscribeAccountState((next) => {
    const statusChanged = next.status !== prevStatus;
    accountState = next;
    prevStatus = next.status;
    if (statusChanged) {
      renderBody();
      onProfileChanged?.();
    } else {
      renderAccountCard(getStoredLang() || initialLang);
    }
  });
}
