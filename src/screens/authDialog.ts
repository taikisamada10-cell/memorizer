import {
  clearAccountError,
  getAccountState,
  signInWithGoogle,
  signInWithUsername,
  signOutAccount,
  signUpWithUsername,
  subscribeAccountState,
  syncNowToCloud,
} from "../accountSync";
import { t } from "../i18n";
import { getStoredLang } from "../storage";
import type { Lang } from "../types";

export function buildGoogleSignInButton(
  label: string,
  disabled: boolean,
  onClick: () => void
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-google-signin";
  btn.disabled = disabled;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  const paths: [string, string][] = [
    ["#4285F4", "M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89z"],
    ["#34A853", "M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.12A12 12 0 0 0 12 24z"],
    ["#FBBC05", "M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.6H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4-3.12z"],
    ["#EA4335", "M12 4.77c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.12C6.23 6.88 8.88 4.77 12 4.77z"],
  ];
  for (const [fill, d] of paths) {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("fill", fill);
    p.setAttribute("d", d);
    svg.appendChild(p);
  }

  const sp = document.createElement("span");
  sp.textContent = label;
  btn.append(svg, sp);
  btn.addEventListener("click", onClick);
  return btn;
}

export function openAuthDialog(
  initialLang: Lang,
  initialTab: "signup" | "login" = "signup",
  onAuthChanged?: () => void
): void {
  clearAccountError();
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
    clearAccountError();
    unsub?.();
    unsub = null;
    if (dlg.open) dlg.close();
    dlg.remove();
  };

  dlg.addEventListener("close", () => {
    clearAccountError();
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
      who.textContent =
        accountState.providerId === "google"
          ? t("accSignedInGoogleAs", lang, { username: accountState.username })
          : t("accSignedInAs", lang, { username: accountState.username });
      box.appendChild(who);

      if (accountState.email) {
        const em = document.createElement("div");
        em.className = "text-xs text-[var(--muted)]";
        em.textContent = accountState.email;
        box.appendChild(em);
      }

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
      outBtn.className = "btn-danger-soft btn-sm";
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

    const card = document.createElement("div");
    card.className = "glass-panel";
    const lTitle = document.createElement("div");
    lTitle.className = "font-bold text-sm mb-1";
    lTitle.textContent = t("accTitle", lang);
    const lSub = document.createElement("p");
    lSub.className = "text-xs text-[var(--muted)] m-0 mb-3";
    lSub.textContent = t("accSubtitle", lang);
    card.append(lTitle, lSub);

    const gBtn = buildGoogleSignInButton(t("accGoogleBtn", lang), accountState.syncing, async () => {
      const res = await signInWithGoogle();
      if (res.ok) {
        onAuthChanged?.();
        closeAndCleanup();
      }
    });
    card.appendChild(gBtn);

    const divider = document.createElement("div");
    divider.className = "auth-divider";
    const divSpan = document.createElement("span");
    divSpan.textContent = t("accOrDivider", lang);
    divider.appendChild(divSpan);
    card.appendChild(divider);

    const tabs = document.createElement("div");
    tabs.className = "seg-bar seg-pill seg-full mb-3";
    (["signup", "login"] as const).forEach((tab) => {
      const isAct = authTab === tab;
      const b = document.createElement("button");
      b.type = "button";
      b.className = `seg-btn${isAct ? " is-active" : ""}`;
      b.setAttribute("aria-pressed", String(isAct));
      b.textContent = tab === "signup" ? t("accTabSignUp", lang) : t("accTabSignIn", lang);
      b.addEventListener("click", () => {
        authTab = tab;
        clearAccountError();
        renderBody();
      });
      tabs.appendChild(b);
    });
    card.appendChild(tabs);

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

    if (accountState.errorKey) {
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

    card.appendChild(form);
    dlg.appendChild(card);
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
