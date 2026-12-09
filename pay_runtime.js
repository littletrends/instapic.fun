(function () {
  const core = window.InstapicCore;
  let payments = null;
  let card = null;
  let applePay = null;
  let googlePay = null;
  let selectedPackage = null;
  let walletRefreshSeq = 0;
  let walletQueue = Promise.resolve();
  let cardReady = false;
  let walletsReady = false;
  let paymentBusy = false;
  let paymentFinished = false;
  let initError = false;

  function syncControls() {
    const locked = paymentBusy || paymentFinished;
    document.querySelectorAll('.package-card[data-package-id]').forEach(n => n.disabled = locked);
    const cardBtn = qs('#card-pay-button');
    if (cardBtn) {
      cardBtn.disabled = locked || !cardReady || !selectedPackage;
      cardBtn.textContent = paymentFinished ? 'Payment received' : paymentBusy ? 'Processing…' : 'Pay now';
    }
    const appleBtn = qs('#apple-pay-button');
    if (appleBtn) appleBtn.disabled = locked || !walletsReady;
    const mount = qs('#google-pay-button');
    if (mount) {
      mount.inert = locked || !walletsReady;
      mount.setAttribute('aria-disabled', String(locked || !walletsReady));
      mount.querySelectorAll('button').forEach(n => n.disabled = locked || !walletsReady);
    }
    qs('#payment-panel')?.setAttribute('aria-busy', String(paymentBusy));
  }

  async function disposeWallet(wallet) {
    if (wallet && typeof wallet.destroy === 'function') {
      try { await wallet.destroy(); } catch (err) { console.warn('Wallet cleanup failed', err); }
    }
  }

  function qs(sel) {
    return document.querySelector(sel);
  }

  function setStatus(message) {
    const el = qs("#payment-status");
    if (el) el.textContent = message || "";
  }

  function describeError(err) {
    if (!err) return "Unknown error";
    if (typeof err === "string") return err;
    if (err.message) return err.message;
    if (err.error) return err.error;
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }

  function buildPaymentRequest(pkg) {
    return payments.paymentRequest({
      countryCode: "AU",
      currencyCode: "AUD",
      total: {
        amount: (Number(pkg.amount_cents) / 100).toFixed(2),
        label: "Instapic"
      }
    });
  }

  function updateWalletChrome(keepStatus = false) {
    if (paymentBusy || paymentFinished) return;
    const wrap = qs("#google-pay-wrap");
    const divider = qs("#payment-or-divider");
    const appleBtn = qs("#apple-pay-button");
    const appleVisible = !!(appleBtn && !appleBtn.hidden && appleBtn.style.display !== "none");
    const googleVisible = !!(wrap && !wrap.hidden);

    if (divider) {
      divider.hidden = !(appleVisible || googleVisible);
    }
    if (keepStatus) return;

    const parts = [];
    if (appleVisible) parts.push("Apple Pay");
    if (googleVisible) parts.push("Google Pay");
    if (parts.length) {
      setStatus(parts.join(" and ") + " available on this device.");
    } else if (selectedPackage) {
      setStatus("Pay securely by card below.");
    }
  }

  function ensureApplePayButton() {
    function styleApplePayButton(btn) {
      btn.type = "button";
      btn.hidden = true;
      btn.style.display = "none";
      btn.classList.add("apple-pay-button");
      btn.setAttribute("lang", "en");
      btn.setAttribute("aria-label", "Pay with Apple Pay");

      // Official Safari / WebKit Apple Pay button:
      // type "pay" renders "Pay with Pay" (not plain text "Apple Pay")
      btn.style.setProperty("-webkit-appearance", "-apple-pay-button");
      btn.style.setProperty("-apple-pay-button-type", "pay");
      // White button reads well on our dark pay page
      btn.style.setProperty("-apple-pay-button-style", "white");

      btn.style.width = "100%";
      btn.style.maxWidth = "320px";
      btn.style.height = "48px";
      btn.style.minHeight = "48px";
      btn.style.border = "0";
      btn.style.borderRadius = "12px";
      btn.style.margin = "0";
      btn.style.padding = "0";
      btn.style.cursor = "pointer";
      btn.style.overflow = "hidden";

      // System button draws its own logo/label — clear any leftover plain text
      btn.textContent = "";

      // Fallback if the browser ignores -apple-pay-button appearance
      // (real Apple Pay still only works on Apple devices / Safari)
      if (!CSS.supports || !CSS.supports("-webkit-appearance", "-apple-pay-button")) {
        btn.classList.add("apple-pay-button-fallback");
        btn.innerHTML =
          '<span class="apple-pay-fallback-label">' +
          '<svg class="apple-pay-mark" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
          '<path fill="currentColor" d="M16.365 12.23c-.03-2.22 1.81-3.29 1.89-3.34-1.03-1.51-2.64-1.72-3.21-1.74-1.37-.14-2.67.8-3.36.8-.7 0-1.77-.78-2.91-.76-1.5.02-2.88.87-3.65 2.21-1.56 2.7-.4 6.7 1.12 8.89.74 1.07 1.62 2.27 2.78 2.23 1.12-.05 1.54-.72 2.89-.72 1.34 0 1.72.72 2.9.7 1.2-.02 1.96-1.09 2.69-2.17.85-1.24 1.2-2.44 1.22-2.5-.03-.01-2.33-.89-2.36-3.6zm-2.2-6.5c.62-.75 1.04-1.79.92-2.83-.89.04-1.97.59-2.61 1.34-.57.66-1.07 1.72-.94 2.73 1 .08 2.02-.51 2.63-1.24z"/>' +
          "</svg>" +
          "Pay with&nbsp;<strong>Apple&nbsp;Pay</strong></span>";
      }

      return btn;
    }

    let btn = qs("#apple-pay-button");
    if (btn) return styleApplePayButton(btn);

    const wrap = qs(".apple-pay-wrap");
    const cardContainer = qs("#card-container");
    btn = document.createElement("button");
    btn.id = "apple-pay-button";
    if (wrap) {
      wrap.appendChild(btn);
    } else if (cardContainer && cardContainer.parentNode) {
      cardContainer.parentNode.insertBefore(btn, cardContainer);
    } else {
      return null;
    }
    return styleApplePayButton(btn);
  }

  async function attachTicketIfGuestVerified(ticketCode) {
    try {
      const guest = window.InstapicGuestIdentity?.read?.() || {};
      const email = String(guest.email || "").trim();
      const verified = !!guest.verified;

      if (!email || !verified || !ticketCode) return;

      const apiBase = window.InstapicGuestIdentity.API_BASE;
      const res = await fetch(`${apiBase}/api/guest/attach-ticket`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, ticket_code: ticketCode })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        console.warn("attach-ticket failed", { status: res.status, data });
        return;
      }

      window.InstapicGuestIdentity.write({
        ...guest,
        email: data.email || email,
        verified: true,
        guest_profile: data.guest_profile || guest.guest_profile || {}
      });
    } catch (err) {
      console.warn("attach ticket failed", err);
    }
  }

  async function showTicketAndRedirect(data) {
    const code = data.ticket_code || data.code;
    const ticketResult = qs("#ticket-result");
    const ticketCode = qs("#ticket-code");

    if (!code) {
      throw new Error("Missing booth code from payment response");
    }

    paymentFinished = true;
    syncControls();
    if (ticketResult) ticketResult.hidden = false;
    if (ticketCode) ticketCode.textContent = code;

    await attachTicketIfGuestVerified(code);
    window.location.href = `ticket.html?code=${encodeURIComponent(code)}`;
  }

  async function initSquare() {
    const panel = qs("#payment-panel");
    if (!panel) return;

    const appId = panel.dataset.squareApplicationId;
    const locationId = panel.dataset.squareLocationId;

    if (!window.Square || !appId || !locationId) {
      throw new Error('Payment form unavailable. Refresh this page to try again.');
    }

    payments = window.Square.payments(appId, locationId);
    card = await payments.card();
    await card.attach("#card-container");
    cardReady = true;
  }

  function refreshDigitalWallets(keepStatus = false) {
    const seq = ++walletRefreshSeq;
    const pkg = selectedPackage && { ...selectedPackage };
    walletsReady = false;
    const appleBtn = qs('#apple-pay-button');
    if (appleBtn) { appleBtn.hidden = true; appleBtn.style.display = 'none'; }
    if (qs('#google-pay-wrap')) qs('#google-pay-wrap').hidden = true;
    if (qs('#payment-or-divider')) qs('#payment-or-divider').hidden = true;
    syncControls();
    if (!payments || !cardReady || !pkg) return;
    if (!keepStatus && !paymentBusy && !paymentFinished) setStatus('Checking wallet options…');
    // Only this queue owns wallet attachment/removal; stale work finishes cleanup first.
    const current = () => seq === walletRefreshSeq && !paymentBusy && !paymentFinished;
    walletQueue = walletQueue.then(async () => {
      if (!current()) return;
      const oldApple = applePay, oldGoogle = googlePay;
      applePay = googlePay = null;
      await disposeWallet(oldApple);
      await disposeWallet(oldGoogle);
      const mount = qs('#google-pay-button');
      if (mount) mount.replaceChildren();
      if (!current()) return;
      let candidateApple = null, candidateGoogle = null;
      try { candidateApple = await payments.applePay(buildPaymentRequest(pkg)); }
      catch (err) { console.warn('Apple Pay unavailable', err); }
      if (!current()) { await disposeWallet(candidateApple); return; }
      try {
        candidateGoogle = await payments.googlePay(buildPaymentRequest(pkg));
        if (!current()) { await disposeWallet(candidateApple); await disposeWallet(candidateGoogle); return; }
        await candidateGoogle.attach('#google-pay-button', {
          buttonColor: 'white', buttonType: 'long', buttonSizeMode: 'fill'
        });
      } catch (err) {
        await disposeWallet(candidateGoogle); candidateGoogle = null;
        if (mount) mount.replaceChildren();
        console.warn('Google Pay unavailable', err);
      }
      if (!current()) {
        await disposeWallet(candidateApple); await disposeWallet(candidateGoogle);
        if (mount) mount.replaceChildren();
        return;
      }
      applePay = candidateApple; googlePay = candidateGoogle; walletsReady = true;
      if (applePay && appleBtn) {
        appleBtn.hidden = false;
        appleBtn.style.display = appleBtn.classList.contains('apple-pay-button-fallback') ? 'flex' : 'block';
      }
      if (qs('#google-pay-wrap')) qs('#google-pay-wrap').hidden = !googlePay;
      syncControls(); updateWalletChrome(keepStatus);
    }).catch(err => {
      console.warn('Wallet setup failed', err);
      if (current()) { walletsReady = false; syncControls(); if (!keepStatus) setStatus('Pay securely by card below.'); }
    });
  }

  function selectPackage(pkg) {
    if (paymentBusy || paymentFinished) return;
    selectedPackage = { ...pkg };
    const panel = qs("#payment-panel");
    const label = qs("#selected-package-label");
    if (panel) panel.hidden = false;
    if (label) {
      label.textContent = `${pkg.name} — $${(Number(pkg.amount_cents || 0) / 100).toFixed(2)}`;
    }
    if (!cardReady) setStatus(initError ? 'Payment form could not load. Refresh this page to try again.' : 'Loading secure payment form…');
    refreshDigitalWallets();

    if (panel) {
      setTimeout(() => {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    }
  }

  async function pay(method) {
    if (paymentBusy || paymentFinished || !cardReady || !selectedPackage) return;
    if (method !== 'card' && !walletsReady) return;
    const source = method === 'card' ? card : method === 'apple' ? applePay : googlePay;
    if (!source) return;
    const pkg = { ...selectedPackage };
    const label = method === 'card' ? 'Card' : method === 'apple' ? 'Apple Pay' : 'Google Pay';
    paymentBusy = true;
    syncControls();
    setStatus('Processing ' + label + ' payment…');
    let submitted = false;
    try {
      // Keep tokenization in the original click's user activation.
      const tokenResult = await source.tokenize();
      if (tokenResult.status !== 'OK') {
        throw new Error(tokenResult.errors?.map(e => e.message).filter(Boolean).join('; ') ||
          (tokenResult.status === 'Cancel' || tokenResult.status === 'CANCEL' ? 'Payment cancelled.' : 'Please check your payment details.'));
      }
      submitted = true;
      const result = await core.payAndCreateTicket({
        package_id: pkg.package_id, amount_cents: pkg.amount_cents,
        source_id: tokenResult.token, verification_token: tokenResult.verificationToken || null
      });
      if (!result?.ok) throw new Error('Payment result unavailable');
      await showTicketAndRedirect(result);
    } catch (err) {
      console.warn('Payment did not finish', err);
      if (paymentFinished) {
        setStatus('Payment received. Save the code shown below.');
      } else if (submitted && err.paymentOutcomeUnknown !== false) {
        setStatus('We could not confirm the payment result. Please ask staff before paying again.');
        // Leave payment locked when a response may have been lost after charging.
      } else {
        paymentBusy = false;
        setStatus(label + ' payment failed: ' + describeError(err));
      }
    } finally {
      syncControls();
      if (!paymentBusy && !paymentFinished && !walletsReady) refreshDigitalWallets(true);
    }
  }

  async function initPayPage() {
    const page = document.body?.dataset?.page || "";
    if (page !== "pay") return;

    ensureApplePayButton();
    syncControls();

    const pkgButtons = Array.from(document.querySelectorAll(".package-card[data-package-id]"));
    pkgButtons.forEach((btn) => {
      btn.addEventListener("click", function () {
        selectPackage({
          package_id: btn.dataset.packageId,
          amount_cents: Number(btn.dataset.amountCents || 0),
          name: btn.querySelector(".pkg-name")?.textContent?.trim() || "Instapic Package"
        });
      });
    });

    qs('#card-pay-button')?.addEventListener('click', () => pay('card'));
    qs('#apple-pay-button')?.addEventListener('click', () => pay('apple'));
    qs('#google-pay-button')?.addEventListener('click', ev => {
      ev.preventDefault();
      pay('google');
    });
    try {
      await initSquare();
      syncControls();
      if (selectedPackage) refreshDigitalWallets();
    } catch (err) {
      initError = true;
      cardReady = false;
      syncControls();
      setStatus('Payment form could not load. Refresh this page to try again.');
      console.warn('Payment form unavailable', err);
    }
  }

  document.addEventListener("DOMContentLoaded", initPayPage);
})();
