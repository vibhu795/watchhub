(() => {
  "use strict";

  const INDIAN_STATES_AND_UTS = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh",
    "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
    "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
    "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
    "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
  ];

  const store = window.WatchStore;
  const cfg = window.SITE_CONFIG || {};
  const watches = Array.isArray(window.WATCHES) ? window.WATCHES : [];
  const $ = (id) => document.getElementById(id);

  const ORDERS_KEY = "watch_store_orders";
  let pendingOrderDraft = null;
  let submitting = false;

  function populateStates() {
    const sel = $("state");
    if (!sel) return;
    INDIAN_STATES_AND_UTS.forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      sel.appendChild(opt);
    });
  }

  function selectedMethod() {
    const checked = document.querySelector('input[name="paymentMethod"]:checked');
    return checked ? checked.value : "upi";
  }

  function computeTotals() {
    const cart = store.getCart();
    let subtotal = 0;
    let hasOutOfStock = false;
    const items = [];
    cart.forEach((entry) => {
      const w = store.findWatch(entry.id);
      if (!w) return;
      if (w.inStock === false) hasOutOfStock = true;
      const price = Number(w.price || 0);
      const lineTotal = price * entry.qty;
      subtotal += lineTotal;
      items.push({ id: w.id, name: w.name, price, qty: entry.qty, lineTotal, inStock: w.inStock !== false, image: w.images?.[0]?.webp?.[0]?.src || w.images?.[0]?.fallback || "" });
    });
    const shippingFee = Number(cfg.SHIPPING_FEE) || 0;
    const method = selectedMethod();
    const codFee = method === "cod" && cfg.COD_ENABLED !== false ? Number(cfg.COD_FEE) || 0 : 0;
    return { items, subtotal, shippingFee, codFee, total: subtotal + shippingFee + codFee, method, hasOutOfStock };
  }

  function syncPaymentCards() {
    const codAllowed = cfg.COD_ENABLED !== false;
    const codOpt = $("opt-cod");
    if (codOpt) codOpt.hidden = !codAllowed;
    if (!codAllowed) {
      const upiRadio = document.querySelector('input[name="paymentMethod"][value="upi"]');
      if (upiRadio) upiRadio.checked = true;
    }
    const codFee = Number(cfg.COD_FEE) || 0;
    if ($("cod-sub")) {
      $("cod-sub").textContent = codFee > 0 ? `Pay on delivery (+${store.formatPrice(codFee)})` : "Pay when your watch arrives";
    }
    const method = selectedMethod();
    $("opt-upi")?.classList.toggle("is-selected", method === "upi");
    $("opt-cod")?.classList.toggle("is-selected", method === "cod");
    if ($("checkout-btn")) {
      $("checkout-btn").textContent = method === "cod" ? "Place COD order" : "Continue to payment";
    }
  }

  function renderSummary() {
    const { items, subtotal, shippingFee, codFee, total, hasOutOfStock } = computeTotals();
    const emptyEl = $("checkout-empty");
    const gridEl = $("checkout-grid");
    const itemsEl = $("summary-items");
    if (!itemsEl) return;

    if (!items.length) {
      emptyEl.hidden = false;
      gridEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    gridEl.hidden = false;
    itemsEl.innerHTML = "";

    items.forEach((it) => {
      const row = document.createElement("div");
      row.className = "drawer-row";
      const img = document.createElement("img");
      img.className = "drawer-row__thumb";
      img.src = it.image;
      img.alt = it.name;

      const main = document.createElement("div");
      main.className = "drawer-row__main";
      const name = document.createElement("p");
      name.className = "drawer-row__name";
      name.textContent = `${it.name} \u00d7 ${it.qty}`;
      const price = document.createElement("p");
      price.className = "drawer-row__price";
      price.textContent = it.inStock ? store.formatPrice(it.lineTotal) : `${store.formatPrice(it.lineTotal)} \u00b7 Out of stock (remove from bag)`;
      main.append(name, price);
      row.append(img, main);
      itemsEl.appendChild(row);
    });

    $("summary-subtotal").textContent = store.formatPrice(subtotal);
    $("summary-shipping").textContent = shippingFee === 0 ? "Free" : store.formatPrice(shippingFee);
    $("summary-cod-row").hidden = codFee <= 0;
    $("summary-cod-fee").textContent = store.formatPrice(codFee);
    $("summary-total").textContent = store.formatPrice(total);
    syncPaymentCards();
    if ($("checkout-btn")) $("checkout-btn").disabled = hasOutOfStock;
  }

  function setFieldError(name, msg) {
    const err = $(`err-${name}`);
    const input = $(name);
    if (err) {
      err.textContent = msg || "";
      err.hidden = !msg;
    }
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validateForm() {
    const fullName = $("fullName").value.trim();
    const email = $("email").value.trim();
    const mobile = $("mobile").value.replace(/\D/g, "");
    const address1 = $("address1").value.trim();
    const address2 = $("address2").value.trim();
    const city = $("city").value.trim();
    const state = $("state").value.trim();
    const pin = $("pin").value.trim();

    let ok = true;
    const check = (field, valid, msg) => {
      setFieldError(field, valid ? "" : msg);
      if (!valid) ok = false;
    };

    check("fullName", fullName.length >= 2, "Enter your full name.");
    check("email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Enter a valid email address.");
    check("mobile", /^[6-9]\d{9}$/.test(mobile), "Enter a 10-digit Indian mobile number starting with 6\u20139.");
    check("address1", address1.length >= 3, "Enter address line 1.");
    check("city", city.length >= 2, "Enter your city.");
    check("state", Boolean(state), "Select a state or union territory.");
    check("pin", /^\d{6}$/.test(pin), "Enter a 6-digit PIN code.");

    if (!ok) return null;
    return { fullName, email, mobile, address1, address2, city, state, pin };
  }

  function generateOrderId() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    const bytes = new Uint8Array(6);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length];
    } else {
      for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    }
    const prefix = String(cfg.ORDER_PREFIX || "ORD").trim() || "ORD";
    return `${prefix}-${code}`;
  }

  function saveAndConfirmOrder(order) {
    const record = { status: "Pending", ...order };
    try {
      const raw = localStorage.getItem(ORDERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list : [];
      arr.push(record);
      localStorage.setItem(ORDERS_KEY, JSON.stringify(arr));
    } catch {
      // Ignore storage failures
    }
    try {
      store?.trackEvent?.("order_placed", { orderId: record.orderId, total: record.total, method: record.method });
    } catch {}
    location.href = `order-confirmed.html?o=${encodeURIComponent(record.orderId)}`;
  }

  function renderQrCanvas(text) {
    const canvas = $("upi-qr-canvas");
    if (!canvas || typeof window.qrcode !== "function") return;
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();

    const count = qr.getModuleCount();
    const quiet = 4;
    const totalModules = count + quiet * 2;
    const targetPx = 240;
    const cell = Math.max(4, Math.floor(targetPx / totalModules));
    const size = totalModules * cell;

    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
        }
      }
    }
  }

  function buildUpiString(total, orderId) {
    const upiId = String(cfg.UPI_ID || "").trim();
    const payeeName = String(cfg.PAYEE_NAME || cfg.BRAND_NAME || "Watch Collection").trim();
    return (
      "upi://pay?pa=" + encodeURIComponent(upiId) +
      "&pn=" + encodeURIComponent(payeeName) +
      "&am=" + encodeURIComponent(Number(total).toFixed(2)) +
      "&cu=" + encodeURIComponent("INR") +
      "&tn=" + encodeURIComponent(orderId)
    );
  }

  function isUpiConfigured() {
    const upiId = String(cfg.UPI_ID || "").trim();
    return Boolean(upiId && !upiId.includes("[YOUR") && upiId.includes("@"));
  }

  function openUpiPaymentStep(customer, totals) {
    const orderId = generateOrderId();
    pendingOrderDraft = {
      orderId,
      items: totals.items,
      customer,
      method: "upi",
      subtotal: totals.subtotal,
      shippingFee: totals.shippingFee,
      codFee: 0,
      total: totals.total,
      createdAt: new Date().toISOString(),
    };

    const formattedTotal = store.formatPrice(totals.total);
    $("upi-exact-amount").textContent = formattedTotal;
    $("upi-step-amount").textContent = formattedTotal;
    $("upi-order-label").textContent = `Order reference: ${orderId}`;

    const upiOk = isUpiConfigured();
    const hasDemoPrices = watches.some((w) => w.demoPrice === true);
    const upiUri = buildUpiString(totals.total, orderId);

    $("upi-qr-wrap").hidden = !upiOk;
    $("upi-id-row").hidden = !upiOk;
    $("upi-missing-notice").hidden = upiOk;
    $("upi-demo-overlay").hidden = !hasDemoPrices;

    if (upiOk) {
      const qrImgSrc = String(cfg.UPI_QR_IMAGE || "").trim();
      const qrImg = $("upi-qr-img");
      const qrCanvas = $("upi-qr-canvas");
      if (qrImgSrc && qrImg) {
        qrImg.src = qrImgSrc;
        qrImg.alt = `Scan to pay via UPI (${String(cfg.UPI_ID).trim()})`;
        qrImg.hidden = false;
        if (qrCanvas) qrCanvas.hidden = true;
      } else {
        if (qrImg) qrImg.hidden = true;
        if (qrCanvas) qrCanvas.hidden = false;
        renderQrCanvas(upiUri);
      }
      $("upi-id-text").textContent = String(cfg.UPI_ID).trim();
      const appBtn = $("open-upi-app");
      if (hasDemoPrices) {
        appBtn.setAttribute("aria-disabled", "true");
        appBtn.classList.add("is-disabled");
        appBtn.removeAttribute("href");
      } else {
        appBtn.removeAttribute("aria-disabled");
        appBtn.classList.remove("is-disabled");
        appBtn.href = upiUri;
      }
    }

    $("checkout-form").hidden = true;
    $("checkout-btn").hidden = true;
    $("upi-step").hidden = false;
    const qrWrap = $("upi-qr-wrap");
    if (qrWrap) {
      qrWrap.classList.remove("is-revealing");
      void qrWrap.offsetWidth;
      qrWrap.classList.add("is-revealing");
    }
    $("utr-input").value = "";
    setFieldError("utr-input", "");
    $("err-utr").hidden = true;
    $("upi-step").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function copyText(text, btn) {
    const done = () => {
      const prev = btn.textContent;
      btn.textContent = "Copied \u2713";
      setTimeout(() => { btn.textContent = prev; }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch {}
      ta.remove();
    }
  }

  populateStates();
  renderSummary();
  window.addEventListener("store:cart-changed", renderSummary);

  document.querySelectorAll('input[name="paymentMethod"]').forEach((r) => {
    r.addEventListener("change", renderSummary);
  });

  $("copy-upi-btn")?.addEventListener("click", () => {
    const id = String(cfg.UPI_ID || "").trim();
    if (id) copyText(id, $("copy-upi-btn"));
  });

  $("back-to-details")?.addEventListener("click", () => {
    submitting = false;
    $("checkout-btn").disabled = false;
    $("upi-step").hidden = true;
    $("checkout-form").hidden = false;
    $("checkout-btn").hidden = false;
  });

  function validateUtr(utr, customer) {
    if (!/^\d{12}$/.test(utr)) {
      return "Enter the exact 12-digit numeric UPI transaction ID (UTR).";
    }
    if (new Set(utr).size < 4) {
      return "Invalid UTR: repeated or dummy digit patterns are not accepted.";
    }
    if (/(.)\1{4,}/.test(utr) || /^(\d)\1(\d)\2(\d)\3(\d)\4(\d)\5(\d)\6$/.test(utr)) {
      return "Invalid UTR: consecutive repeated digits are not accepted.";
    }
    if (/^(\d{1,6})\1+$/.test(utr) || utr === utr.split("").reverse().join("")) {
      return "Invalid UTR: repeating or mirrored sequences are not accepted.";
    }
    // Reject 5+ consecutive ascending or descending digits (including wrap-around like 89012 / 21098)
    let ascRun = 1;
    let descRun = 1;
    for (let i = 1; i < utr.length; i++) {
      const prev = Number(utr[i - 1]);
      const curr = Number(utr[i]);
      ascRun = (curr === (prev + 1) % 10) ? ascRun + 1 : 1;
      descRun = (curr === (prev + 9) % 10) ? descRun + 1 : 1;
      if (ascRun >= 5 || descRun >= 5) {
        return "Invalid UTR: sequential numbers like 123456... are not accepted. Enter your real 12-digit UTR from your UPI app.";
      }
    }
    if (customer?.mobile && utr.includes(customer.mobile)) {
      return "Invalid UTR: cannot be your mobile number.";
    }
    if (customer?.pin && utr === customer.pin + customer.pin) {
      return "Invalid UTR: cannot be your PIN code.";
    }
    try {
      const raw = localStorage.getItem(ORDERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list) && list.some((o) => o && o.utr === utr)) {
        return "This UTR has already been submitted for a previous order.";
      }
    } catch {}
    return "";
  }

  $("utr-input")?.addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 12);
    if (e.target.value.length === 12) {
      const err = validateUtr(e.target.value, pendingOrderDraft?.customer);
      $("err-utr").textContent = err;
      $("err-utr").hidden = !err;
      e.target.setAttribute("aria-invalid", err ? "true" : "false");
    } else {
      $("err-utr").hidden = true;
      e.target.setAttribute("aria-invalid", "false");
    }
  });

  $("checkout-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (submitting) return;
    const customer = validateForm();
    if (!customer) return;
    const totals = computeTotals();
    if (!totals.items.length) return renderSummary();

    if (totals.method === "cod") {
      submitting = true;
      $("checkout-btn").disabled = true;
      saveAndConfirmOrder({
        orderId: generateOrderId(),
        items: totals.items,
        customer,
        method: "cod",
        subtotal: totals.subtotal,
        shippingFee: totals.shippingFee,
        codFee: totals.codFee,
        total: totals.total,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    openUpiPaymentStep(customer, totals);
  });

  $("utr-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (submitting || !pendingOrderDraft) return;
    const utr = $("utr-input").value.trim();
    const utrErr = validateUtr(utr, pendingOrderDraft.customer);
    if (utrErr) {
      $("err-utr").textContent = utrErr;
      $("err-utr").hidden = false;
      $("utr-input").setAttribute("aria-invalid", "true");
      $("utr-input").focus();
      return;
    }
    $("err-utr").hidden = true;
    $("utr-input").setAttribute("aria-invalid", "false");

    submitting = true;
    $("utr-submit-btn").disabled = true;
    saveAndConfirmOrder({ ...pendingOrderDraft, utr });
  });
})();
