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
import { t } from "../i18n";
import { getStoredLang } from "../storage";
import type { Lang } from "../types";

export function openAuthDialog(
  initialLang: Lang,
  initialTab: "signup" | "login" = "signup",
  onAuthChanged?: () => void
): void {
  document.getElementById("auth-dialog")?.remove();
  const dlg = document.createElement("dialog");
  dlg.id = "auth-dialog";
  dlg.className = "glass-dialog glass-dialog-sm";

  let authTab: "signup" | "login" = initialTab;
  let draftUser = "";
  let draftPass = "";
  let draftConfirm = "";
  let accountState = getAccountState();
  let unsub: (() => void) | null = null;
  let openedSinceSignIn = accountState.status === "signed_in";

  const closeAndCleanup = () => {
    unsub?.();
    unsub = null;
    if (dlg.open) dlg.close();
    dlg.remove();
  };

  dlg.addEventListener("close", () => {
    unsub?.();
    unsub = null;
    dlg.remove();
  });

  const renderBody = () => {
    const lang = getStoredLang() || initialLang;
    dlg.replaceChildren();

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-3 mb-4";
    const h = document.createElement("h1");
    h.className = "m-0 text-xl";
    h.textContent = t("authDialogTitle", lang);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn-secondary btn-sm";
    closeBtn.textContent = t("close", lang);
    closeBtn.addEventListener("click", closeAndCleanup);
    header.append(h, closeBtn);
    dlg.appendChild(header);

    if (accountState.status === "signed_in" && accountState.username) {
      const box = document.createElement("div");
      box.className = "glass-panel space-y-3";
      const who = document.createElement("div");
      who.className = "font-bold text-base";
      who.textContent = t("accSignedInAs", lang, { username: accountState.username });
      box.appendChild(who);

      if (accountState.lastSyncedAt) {
        const tm = document.createElement("div");
        tm.className = "text-xs text-[var(--muted)] tabular-nums";
        tm.textContent = t("accLastSynced", lang, {
          time: new Date(accountState.lastSyncedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
        box.appendChild(tm);
      }

      const row = document.createElement("div");
      row.className = "flex flex-wrap gap-2";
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
      outBtn.className = "btn-primary btn-sm";
      outBtn.textContent = t("accSignOutBtn", lang);
      outBtn.addEventListener("click", async () => {
        draftPass = "";
        draftConfirm = "";
        openedSinceSignIn = false;
        await signOutAccount();
        onAuthChanged?.();
      });

      row.append(syncBtn, outBtn);
      box.appendChild(row);
      dlg.appendChild(box);
      return;
    }

    // Card 1: Netlify Identity Modal
    const netlifyBox = document.createElement("div");
    netlifyBox.className = "glass-panel mb-4";
    const nTitle = document.createElement("div");
    nTitle.className = "font-bold text-sm mb-1";
    nTitle.textContent = t("accNetlifyTitle", lang);
    const nSub = document.createElement("p");
    nSub.className = "text-xs text-[var(--muted)] m-0 mb-3";
    nSub.textContent = t("accNetlifySubtitle", lang);

    const nRow = document.createElement("div");
    nRow.className = "flex flex-wrap gap-2";
    const nSignUp = document.createElement("button");
    nSignUp.type = "button";
    nSignUp.className = "btn-primary btn-sm";
    nSignUp.textContent = t("accNetlifySignUpBtn", lang);
    nSignUp.addEventListener("click", () => {
      openNetlifyAuthModal("signup");
    });

    const nLogIn = document.createElement("button");
    nLogIn.type = "button";
    nLogIn.className = "btn-secondary btn-sm";
    nLogIn.textContent = t("accNetlifyLogInBtn", lang);
    nLogIn.addEventListener("click", () => {
      openNetlifyAuthModal("login");
    });
    nRow.append(nSignUp, nLogIn);
    netlifyBox.append(nTitle, nSub, nRow);

    if (accountState.errorKey === "accNetlifyUnavailable") {
      const warn = document.createElement("div");
      warn.className =
        "text-xs font-semibold text-[#5e3b07] bg-[rgba(180,120,40,0.1)] border border-[rgba(180,120,40,0.28)] rounded-lg p-2.5 mt-3";
      warn.textContent = t("accNetlifyUnavailable", lang);
      netlifyBox.appendChild(warn);
    }
    dlg.appendChild(netlifyBox);

    // Card 2: Browser Account Sign Up / Log In
    const localBox = document.createElement("div");
    localBox.className = "glass-panel";
    const lTitle = document.createElement("div");
    lTitle.className = "font-bold text-sm mb-1";
    lTitle.textContent = t("accTitle", lang);
    const lSub = document.createElement("p");
    lSub.className = "text-xs text-[var(--muted)] m-0 mb-3";
    lSub.textContent = t("accSubtitle", lang);
    localBox.append(lTitle, lSub);

    const tabs = document.createElement("div");
    tabs.className = "chip-row mb-3";
    (["signup", "login"] as const).forEach((tab) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = authTab === tab ? "btn-primary btn-sm" : "btn-secondary btn-sm";
      b.textContent = tab === "signup" ? t("accTabSignUp", lang) : t("accTabSignIn", lang);
      b.addEventListener("click", () => {
        authTab = tab;
        clearAccountError();
        renderBody();
      });
      tabs.appendChild(b);
    });
    localBox.appendChild(tabs);

    const form = document.createElement("form");
    form.className = "space-y-2.5";

    const uLbl = document.createElement("label");
    uLbl.className = "block text-xs font-semibold text-[var(--muted)]";
    uLbl.textContent = `${t("accUsernameLabel", lang)} (${t("accUsernameHint", lang)})`;
    const uInp = document.createElement("input");
    uInp.type = "text";
    uInp.autocomplete = "username";
    uInp.maxLength = 32;
    uInp.className = "text-input mt-1";
    uInp.placeholder = t("accUsernamePh", lang);
    uInp.value = draftUser;
    uInp.addEventListener("input", () => {
      draftUser = uInp.value;
    });
    uLbl.appendChild(uInp);
    form.appendChild(uLbl);

    const pLbl = document.createElement("label");
    pLbl.className = "block text-xs font-semibold text-[var(--muted)]";
    pLbl.textContent = t("accPasswordLabel", lang);
    const pInp = document.createElement("input");
    pInp.type = "password";
    pInp.autocomplete = authTab === "signup" ? "new-password" : "current-password";
    pInp.maxLength = 64;
    pInp.className = "text-input mt-1";
    pInp.placeholder = t("accPasswordPh", lang);
    pInp.value = draftPass;
    pInp.addEventListener("input", () => {
      draftPass = pInp.value;
    });
    pLbl.appendChild(pInp);
    form.appendChild(pLbl);

    let confInp: HTMLInputElement | null = null;
    if (authTab === "signup") {
      const cLbl = document.createElement("label");
      cLbl.className = "block text-xs font-semibold text-[var(--muted)]";
      cLbl.textContent = t("accConfirmLabel", lang);
      confInp = document.createElement("input");
      confInp.type = "password";
      confInp.autocomplete = "new-password";
      confInp.maxLength = 64;
      confInp.className = "text-input mt-1";
      confInp.placeholder = t("accConfirmPh", lang);
      confInp.value = draftConfirm;
      confInp.addEventListener("input", () => {
        draftConfirm = confInp?.value || "";
      });
      cLbl.appendChild(confInp);
      form.appendChild(cLbl);
    }

    if (accountState.errorKey && accountState.errorKey !== "accNetlifyUnavailable") {
      const errBox = document.createElement("div");
      errBox.className =
        "text-xs font-semibold text-[#8f2419] bg-[rgba(166,52,38,0.08)] border border-[rgba(166,52,38,0.28)] rounded-lg p-2.5";
      errBox.textContent = t(accountState.errorKey, lang);
      form.appendChild(errBox);
    }

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn-primary w-full";
    submitBtn.disabled = accountState.syncing;
    submitBtn.textContent = accountState.syncing
      ? t("accSyncingBadge", lang)
      : authTab === "signup"
        ? t("accSignUpBtn", lang)
        : t("accSignInBtn", lang);
    form.appendChild(submitBtn);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (authTab === "signup") {
        const res = await signUpWithUsername(uInp.value, pInp.value, confInp?.value || "");
        if (res.ok) {
          onAuthChanged?.();
          closeAndCleanup();
        }
      } else {
        const res = await signInWithUsername(uInp.value, pInp.value);
        if (res.ok) {
          onAuthChanged?.();
          closeAndCleanup();
        }
      }
    });

    localBox.appendChild(form);
    dlg.appendChild(localBox);
    requestAnimationFrame(() => uInp.focus());
  };

  unsub = subscribeAccountState((s) => {
    accountState = s;
    if (!openedSinceSignIn && s.status === "signed_in") {
      onAuthChanged?.();
      closeAndCleanup();
      return;
    }
    if (dlg.isConnected) renderBody();
  });

  renderBody();
  document.body.appendChild(dlg);
  dlg.showModal();
}
