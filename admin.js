(() => {
  "use strict";

  const cfg = window.SITE_CONFIG || {};
  const ADMIN_KEY = "watch_hub_admin_cfg";
  const SESSION_AUTH_KEY = "watch_hub_admin_session";
  const CATALOG_SYNC_KEY = "watch_hub_catalog_sync";
  const GALLERY_SYNC_KEY = "watch_hub_gallery_sync";
  const ANALYTICS_KEY = "watch_hub_analytics";
  const ORDERS_KEY = "watch_store_orders";
  const CART_KEY = "watch_store_cart";
  const WISH_KEY = "watch_store_wishlist";

  // SHA-256 digests for Admin ID ("vaibhavjain9") and Password ("vibhu7890@")
  const ADMIN_ID_HASH = "32d7e43e27fb5eef2022c652f363190e761ecb429b26a2de8f7fc7c2b961311e";
  const ADMIN_PW_HASH = "74c87fb56a651c73b2b10667b39885b8a0ebef05e1d2bf0093b63fe9e0886fdd";
  const SESSION_TOKEN = "wh_adm_74c87fb5";

  const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  const $ = (id) => document.getElementById(id);

  let gh = { repo: String(cfg.ADMIN_REPO || "").trim(), branch: String(cfg.ADMIN_BRANCH || "main").trim() || "main", token: "" };
  let catalog = [];
  let galleryItems = [];
  let filterMode = "all";
  let searchQuery = "";
  let orderFilter = "all";
  let orderSearch = "";
  let editingId = null;
  let busy = false;
  let isPreview = true;
  let activeAdminTab = "overview";

  // Pure-JS SHA-256 fallback so login works even on file:// without crypto.subtle
  function sha256Fallback(str) {
    const bytes = new TextEncoder().encode(str);
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const bitLen = bytes.length * 8;
    const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
    const padded = new Uint8Array(padLen);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    const W = new Int32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getInt32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }

  async function sha256Hex(str) {
    if (window.crypto?.subtle) {
      const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return sha256Fallback(str);
  }

  function isAuthenticated() {
    try { return sessionStorage.getItem(SESSION_AUTH_KEY) === SESSION_TOKEN; } catch { return false; }
  }

  function setAuthenticated(ok) {
    try {
      if (ok) sessionStorage.setItem(SESSION_AUTH_KEY, SESSION_TOKEN);
      else sessionStorage.removeItem(SESSION_AUTH_KEY);
    } catch {}
  }

  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }

  function writeJsonStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function loadCreds() {
    const saved = readJsonStorage(ADMIN_KEY, null);
    if (saved && typeof saved === "object") {
      if (saved.repo) gh.repo = saved.repo;
      if (saved.branch) gh.branch = saved.branch;
      if (saved.token) gh.token = saved.token;
    }
  }

  function saveCreds() {
    writeJsonStorage(ADMIN_KEY, gh);
  }

  function clearCreds() {
    gh.token = "";
    try { localStorage.removeItem(ADMIN_KEY); } catch {}
  }

  function b64EncodeBytes(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }

  function b64EncodeUtf8(str) {
    return b64EncodeBytes(new TextEncoder().encode(str));
  }

  function b64DecodeUtf8(b64) {
    const bin = atob(b64.replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function showError(msg) {
    $("admin-error-text").textContent = msg;
    $("admin-error").hidden = false;
  }

  function clearError() {
    $("admin-error").hidden = true;
  }

  function showStatus(msg) {
    const el = $("admin-status");
    el.textContent = msg;
    el.hidden = false;
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- Website Analytics & Orders Tracking ---------- */
  function getAnalytics() {
    return {
      pageViews: 0,
      sessions: 0,
      pages: {},
      dailyViews: {},
      watchViews: {},
      bagAdds: 0,
      watchBagAdds: {},
      wishlistAdds: 0,
      filterClicks: {},
      searchCount: 0,
      recentSearches: [],
      galleryViews: 0,
      whatsappClicks: 0,
      ordersCompleted: 0,
      lastUpdated: null,
      ...readJsonStorage(ANALYTICS_KEY, {}),
    };
  }

  function getOrders() {
    const list = readJsonStorage(ORDERS_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveOrders(list) {
    writeJsonStorage(ORDERS_KEY, list);
  }

  function getWatchById(id) {
    return catalog.find((w) => w.id === id) || (Array.isArray(window.WATCHES) ? window.WATCHES.find((w) => w.id === id) : null);
  }

  function renderOverview() {
    const stats = getAnalytics();
    const orders = getOrders();
    const cart = readJsonStorage(CART_KEY, []);
    const wishlist = readJsonStorage(WISH_KEY, []);
    const activeCatalog = catalog.length ? catalog : (Array.isArray(window.WATCHES) ? window.WATCHES : []);

    const revenue = orders.filter((o) => o.status !== "Cancelled").reduce((sum, o) => sum + Number(o.total || 0), 0);
    const totalWatchViews = Object.values(stats.watchViews || {}).reduce((s, n) => s + Number(n || 0), 0);
    const inStockCount = activeCatalog.filter((w) => w.inStock !== false).length;
    const forHimCount = activeCatalog.filter((w) => (Array.isArray(w.gender) ? w.gender : [w.gender]).includes("him")).length;
    const forHerCount = activeCatalog.filter((w) => (Array.isArray(w.gender) ? w.gender : [w.gender]).includes("her")).length;

    const kpis = [
      { label: "Total Orders", value: String(orders.length), sub: `${orders.filter((o) => (o.status || "Pending") === "Pending").length} pending` },
      { label: "Order Revenue", value: inr.format(revenue), sub: `${orders.filter((o) => o.method === "upi").length} UPI · ${orders.filter((o) => o.method !== "upi").length} COD` },
      { label: "Page Views", value: String(stats.pageViews || 0), sub: `${stats.sessions || 0} sessions` },
      { label: "Watch Opens", value: String(totalWatchViews), sub: `${Object.keys(stats.watchViews || {}).length} unique watches` },
      { label: "Add to Bag Events", value: String(stats.bagAdds || 0), sub: `${Array.isArray(cart) ? cart.reduce((s, i) => s + Number(i.qty || 0), 0) : 0} currently in bag` },
      { label: "Wishlist Saves", value: String(stats.wishlistAdds || 0), sub: `${Array.isArray(wishlist) ? wishlist.length : 0} active saved` },
      { label: "Catalog Watches", value: String(activeCatalog.length), sub: `${inStockCount} in stock · ${forHimCount} Him / ${forHerCount} Her` },
      { label: "WhatsApp & Gallery", value: String((stats.whatsappClicks || 0) + (stats.galleryViews || 0)), sub: `${stats.whatsappClicks || 0} WhatsApp · ${stats.galleryViews || 0} Gallery` },
    ];

    const kpiWrap = $("overview-kpis");
    kpiWrap.innerHTML = "";
    kpis.forEach((k) => {
      const box = el("div", "admin-stat");
      box.appendChild(el("span", "", k.label));
      box.appendChild(el("strong", "", k.value));
      box.appendChild(el("small", "admin-stat__sub", k.sub));
      kpiWrap.appendChild(box);
    });

    // Last 7 days bar chart
    const chartEl = $("admin-daily-chart");
    chartEl.innerHTML = "";
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      days.push({
        iso,
        label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        count: Number((stats.dailyViews || {})[iso] || 0),
      });
    }
    const maxDay = Math.max(1, ...days.map((d) => d.count));
    const weekTotal = days.reduce((s, d) => s + d.count, 0);
    $("traffic-total-label").textContent = `${weekTotal} views (7d)`;
    days.forEach((d) => {
      const col = el("div", "admin-chart__col");
      const barWrap = el("div", "admin-chart__track");
      const bar = el("div", "admin-chart__bar");
      bar.style.height = `${Math.max(4, Math.round((d.count / maxDay) * 100))}%`;
      bar.title = `${d.label}: ${d.count} views`;
      barWrap.appendChild(bar);
      col.append(el("span", "admin-chart__val", String(d.count)), barWrap, el("span", "admin-chart__day", d.label));
      chartEl.appendChild(col);
    });

    // Most Popular Watches
    const topEl = $("admin-top-watches");
    topEl.innerHTML = "";
    const watchScores = activeCatalog.map((w) => ({
      watch: w,
      views: Number((stats.watchViews || {})[w.id] || 0),
      bags: Number((stats.watchBagAdds || {})[w.id] || 0),
    })).filter((x) => x.views > 0 || x.bags > 0).sort((a, b) => (b.views + b.bags * 3) - (a.views + a.bags * 3)).slice(0, 6);

    if (!watchScores.length) {
      topEl.appendChild(el("p", "drawer__empty", "No watch clicks recorded yet. Browse the storefront to see live insights."));
    } else {
      watchScores.forEach((entry) => {
        const row = el("div", "admin-mini-row");
        const img = el("img", "admin-mini-row__thumb");
        img.src = entry.watch.images?.[0]?.webp?.[0]?.src || entry.watch.images?.[0]?.fallback || "";
        img.alt = entry.watch.name;
        const main = el("div", "admin-mini-row__main");
        main.append(el("strong", "", entry.watch.name), el("span", "", `${inr.format(entry.watch.price || 0)}`));
        const metric = el("span", "admin-mini-row__metric", `${entry.views} views · ${entry.bags} bag`);
        row.append(img, main, metric);
        topEl.appendChild(row);
      });
    }

    // Pages & Filters
    const pfEl = $("admin-pages-filters");
    pfEl.innerHTML = "";
    const pageEntries = Object.entries(stats.pages || {}).sort((a, b) => b[1] - a[1]);
    const filterEntries = Object.entries(stats.filterClicks || {}).sort((a, b) => b[1] - a[1]);
    if (!pageEntries.length && !filterEntries.length) {
      pfEl.appendChild(el("p", "drawer__empty", "No page or filter activity recorded yet."));
    } else {
      if (pageEntries.length) {
        pfEl.appendChild(el("p", "admin-mini-heading", "Page Views"));
        pageEntries.forEach(([page, cnt]) => {
          const row = el("div", "admin-mini-row");
          row.append(el("span", "admin-mini-row__main", page.toUpperCase()), el("span", "admin-mini-row__metric", `${cnt} views`));
          pfEl.appendChild(row);
        });
      }
      if (filterEntries.length) {
        pfEl.appendChild(el("p", "admin-mini-heading", "Filter Clicks"));
        filterEntries.forEach(([flt, cnt]) => {
          const row = el("div", "admin-mini-row");
          row.append(el("span", "admin-mini-row__main", flt), el("span", "admin-mini-row__metric", `${cnt} clicks`));
          pfEl.appendChild(row);
        });
      }
    }

    // Searches, Bag & Wishlist
    const intentEl = $("admin-intent-panel");
    intentEl.innerHTML = "";
    const searches = Array.isArray(stats.recentSearches) ? stats.recentSearches : [];
    intentEl.appendChild(el("p", "admin-mini-heading", `Recent Searches (${stats.searchCount || 0} total)`));
    if (!searches.length) {
      intentEl.appendChild(el("p", "admin-mini-empty", "No searches yet."));
    } else {
      const chips = el("div", "admin-chips");
      searches.slice(0, 12).forEach((s) => chips.appendChild(el("span", "admin-chip", s.query)));
      intentEl.appendChild(chips);
    }

    intentEl.appendChild(el("p", "admin-mini-heading", "Current Bag & Wishlist"));
    const bagItems = Array.isArray(cart) ? cart : [];
    const wishItems = Array.isArray(wishlist) ? wishlist : [];
    if (!bagItems.length && !wishItems.length) {
      intentEl.appendChild(el("p", "admin-mini-empty", "Bag and wishlist are currently empty."));
    } else {
      bagItems.forEach((item) => {
        const w = getWatchById(item.id);
        const row = el("div", "admin-mini-row");
        row.append(el("span", "admin-mini-row__main", `Bag: ${w ? w.name : item.id}`), el("span", "admin-mini-row__metric", `Qty ${item.qty}`));
        intentEl.appendChild(row);
      });
      wishItems.forEach((id) => {
        const w = getWatchById(id);
        const row = el("div", "admin-mini-row");
        row.append(el("span", "admin-mini-row__main", `Saved: ${w ? w.name : id}`), el("span", "admin-mini-row__metric", "Wishlist"));
        intentEl.appendChild(row);
      });
    }

    $("analytics-note").textContent = stats.lastUpdated
      ? `Last updated: ${new Date(stats.lastUpdated).toLocaleString("en-IN")} (stored in browser localStorage).`
      : "Tracks visitor & order activity stored in this browser.";
  }

  function renderOrders() {
    const allOrders = getOrders().slice().reverse();
    const tabCount = $("admin-orders-tab-count");
    if (tabCount) tabCount.textContent = allOrders.length ? `(${allOrders.length})` : "";

    const totalRev = allOrders.filter((o) => o.status !== "Cancelled").reduce((s, o) => s + Number(o.total || 0), 0);
    const pendingCount = allOrders.filter((o) => (o.status || "Pending") === "Pending").length;
    const completedCount = allOrders.filter((o) => ["Dispatched", "Delivered"].includes(o.status)).length;

    const statsEl = $("orders-stats");
    statsEl.innerHTML =
      `<div class="admin-stat"><span>Total Orders</span><strong>${allOrders.length}</strong></div>` +
      `<div class="admin-stat"><span>Pending / Action Needed</span><strong>${pendingCount}</strong></div>` +
      `<div class="admin-stat"><span>Dispatched / Delivered</span><strong>${completedCount} (${inr.format(totalRev)} rev)</strong></div>`;

    const q = orderSearch.trim().toLowerCase();
    const filtered = allOrders.filter((o) => {
      const st = o.status || "Pending";
      if (orderFilter !== "all" && st !== orderFilter) return false;
      if (q) {
        const hay = `${o.orderId || ""} ${o.customer?.fullName || ""} ${o.customer?.mobile || ""} ${o.utr || ""} ${(o.items || []).map((i) => i.name).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const listEl = $("orders-list");
    listEl.innerHTML = "";
    if (!filtered.length) {
      listEl.appendChild(el("p", "drawer__empty", allOrders.length ? "No orders match your filter." : "No orders placed yet. Orders placed via Checkout will appear here automatically."));
      return;
    }

    const STATUSES = ["Pending", "Video Verified", "Dispatched", "Delivered", "Cancelled"];
    filtered.forEach((order) => {
      const card = el("article", "admin-order-card");
      const top = el("div", "admin-order-card__top");
      const titleWrap = el("div");
      const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";
      titleWrap.append(
        el("h3", "admin-row__name", `${order.orderId || "ORD"} · ${inr.format(Number(order.total || 0))}`),
        el("p", "admin-row__meta", `${dateStr} · ${order.method === "upi" ? `UPI (UTR: ${order.utr || "N/A"})` : "Cash on Delivery"}`)
      );

      const ctrlWrap = el("div", "admin-row__actions");
      const sel = el("select", "filter-sort");
      sel.setAttribute("aria-label", `Order status for ${order.orderId}`);
      STATUSES.forEach((st) => {
        const opt = el("option", "", st);
        opt.value = st;
        if ((order.status || "Pending") === st) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener("change", () => {
        const next = getOrders().map((o) => (o.orderId === order.orderId ? { ...o, status: sel.value } : o));
        saveOrders(next);
        renderOrders();
        renderOverview();
        showStatus(`Order ${order.orderId} marked as ${sel.value}.`);
      });
      ctrlWrap.appendChild(sel);

      if (order.customer?.mobile) {
        const waBtn = el("a", "btn-pill btn-pill--sm btn-pill--ghost", "WhatsApp");
        waBtn.href = `https://wa.me/91${order.customer.mobile}?text=${encodeURIComponent(`Hi ${order.customer.fullName || ""}, update regarding your Watch Hub order ${order.orderId}:`)}`;
        waBtn.target = "_blank";
        waBtn.rel = "noopener noreferrer";
        ctrlWrap.appendChild(waBtn);
      }

      top.append(titleWrap, ctrlWrap);

      const details = el("div", "admin-order-card__details");
      const cust = order.customer || {};
      const addr = [cust.address1, cust.address2, cust.city, cust.state, cust.pin].filter(Boolean).join(", ");
      details.append(
        el("p", "admin-order-card__line", `Customer: ${cust.fullName || "N/A"} · +91 ${cust.mobile || "N/A"}${cust.email ? ` · ${cust.email}` : ""}`),
        el("p", "admin-order-card__line", `Address: ${addr || "N/A"}`),
        el("p", "admin-order-card__line", `Watches: ${(order.items || []).map((i) => `${i.name} × ${i.qty} (${inr.format(i.lineTotal || 0)})`).join(", ") || "N/A"}`)
      );

      card.append(top, details);
      listEl.appendChild(card);
    });
  }

  /* ---------- Inventory CRM (GitHub + Local) ---------- */
  async function ghFetch(endpoint, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${gh.repo}${endpoint}`, {
      cache: "no-store",
      ...opts,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${gh.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(opts.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `GitHub API error (${res.status})`);
    return data;
  }

  function parseWatchesJs(src) {
    const match = src.match(/window\.WATCHES\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
    if (!match) throw new Error("Could not parse watches.js array.");
    const parsed = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) throw new Error("Invalid watches.js format.");
    return parsed;
  }

  function serializeWatchesJs(list) {
    return (
      "// Edit watch names, prices, notes, inStock, and objectPosition freely.\n" +
      "// Replace demoPrice: true with demoPrice: false once you enter your real prices.\n" +
      `window.WATCHES = ${JSON.stringify(list, null, 2)};\n`
    );
  }

  async function fetchRemoteWatches() {
    const file = await ghFetch(`/contents/watches.js?ref=${encodeURIComponent(gh.branch)}`);
    const text = b64DecodeUtf8(file.content);
    return { list: parseWatchesJs(text), sha: file.sha };
  }

  async function persistLocalCatalog(nextList, extra = {}) {
    let savedToDisk = false;
    try {
      const res = await fetch("/api/watches", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Token": SESSION_TOKEN },
        body: JSON.stringify({ source: serializeWatchesJs(nextList), ...extra }),
      });
      savedToDisk = res.ok;
    } catch {}
    writeJsonStorage(CATALOG_SYNC_KEY, { ts: Date.now(), savedToDisk, list: nextList });
    return savedToDisk;
  }

  async function commitWatchesJs(nextList, message) {
    if (isPreview) {
      catalog = nextList;
      const savedToDisk = await persistLocalCatalog(nextList);
      renderInventory();
      renderOverview();
      showStatus(savedToDisk
        ? "Saved! Stock & changes are now live on the main website."
        : "Updated in browser storage — main website on this browser is now synced.");
      return;
    }
    if (busy) return;
    busy = true;
    clearError();
    showStatus("Saving to GitHub…");
    try {
      const latest = await fetchRemoteWatches();
      const content = b64EncodeUtf8(serializeWatchesJs(nextList));
      await ghFetch("/contents/watches.js", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, content, sha: latest.sha, branch: gh.branch }),
      });
      catalog = nextList;
      renderInventory();
      renderOverview();
      showStatus("Saved to GitHub. Live storefront updates in ~30 seconds.");
    } catch (err) {
      $("admin-status").hidden = true;
      showError(err.message || "Failed to save changes.");
    } finally {
      busy = false;
    }
  }

  function slugify(str) {
    return String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `watch-${Date.now()}`;
  }

  function genderFromSelect(val) {
    if (val === "both") return ["him", "her"];
    return val === "her" ? "her" : "him";
  }

  function selectFromGender(g) {
    if (Array.isArray(g) && g.includes("him") && g.includes("her")) return "both";
    if (String(g || "").toLowerCase() === "her") return "her";
    return "him";
  }

  function resizeImageToBlob(file, maxWidth, mime, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, maxWidth / img.naturalWidth);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("Image encoding failed."));
          resolve({ blob, width: w, height: h });
        }, mime, quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read selected image."));
      };
      img.src = url;
    });
  }

  async function publishNewWatch({ file, name, price, note, featured, hot, gender }) {
    if (isPreview) {
      let id = slugify(name);
      if (catalog.some((w) => w.id === id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;
      $("add-submit-btn").disabled = true;
      try {
        const jpg = await resizeImageToBlob(file, 1200, "image/jpeg", 0.88);
        const bytes = new Uint8Array(await jpg.blob.arrayBuffer());
        const b64 = b64EncodeBytes(bytes);
        const imgPath = `images/${id}.jpg`;
        const dataUrl = `data:image/jpeg;base64,${b64}`;
        const diskList = [{
          id,
          name,
          gender: genderFromSelect(gender),
          source: file.name || `${id}.jpg`,
          inStock: true,
          ...(featured ? { featured: true } : {}),
          ...(hot ? { hot: true } : {}),
          images: [{ fallback: imgPath, webp: [], width: jpg.width, height: jpg.height }],
          price,
          mrp: Math.round(price * 1.5),
          demoPrice: false,
          objectPosition: "50% 50%",
          note,
        }, ...catalog];
        let savedToDisk = false;
        try {
          const res = await fetch("/api/watches", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Admin-Token": SESSION_TOKEN },
            body: JSON.stringify({ source: serializeWatchesJs(diskList), imagePath: imgPath, imageBase64: b64 }),
          });
          savedToDisk = res.ok;
        } catch {}
        if (!savedToDisk) {
          diskList[0] = { ...diskList[0], images: [{ fallback: dataUrl, webp: [], width: jpg.width, height: jpg.height }] };
        }
        catalog = diskList;
        writeJsonStorage(CATALOG_SYNC_KEY, { ts: Date.now(), savedToDisk, list: catalog });
        $("add-backdrop").hidden = true;
        document.body.classList.remove("modal-open");
        $("add-form").reset();
        renderInventory();
        renderOverview();
        showStatus(savedToDisk
          ? `Added "${name}" and synced to storefront.`
          : `Added "${name}" in browser storage and synced to storefront.`);
      } catch (err) {
        showError(err.message || "Could not process watch photo.");
      } finally {
        $("add-submit-btn").disabled = false;
      }
      return;
    }
    if (busy) return;
    busy = true;
    clearError();
    showStatus("Optimizing photo and uploading to GitHub…");
    $("add-submit-btn").disabled = true;

    try {
      let id = slugify(name);
      if (catalog.some((w) => w.id === id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;

      const jpg = await resizeImageToBlob(file, 1200, "image/jpeg", 0.88);
      const variants = [];
      const blobsToUpload = [{ path: `images/${id}.jpg`, bytes: new Uint8Array(await jpg.blob.arrayBuffer()) }];

      for (const targetW of [480, 960]) {
        if (jpg.width < targetW && targetW === 960) continue;
        try {
          const webp = await resizeImageToBlob(file, targetW, "image/webp", 0.84);
          if (webp.blob.type === "image/webp") {
            const p = `images/${id}-${targetW}w.webp`;
            blobsToUpload.push({ path: p, bytes: new Uint8Array(await webp.blob.arrayBuffer()) });
            variants.push({ src: p, width: webp.width, height: webp.height });
          }
        } catch {}
      }

      const latest = await fetchRemoteWatches();
      const newEntry = {
        id,
        name,
        gender: genderFromSelect(gender),
        source: file.name || `${id}.jpg`,
        inStock: true,
        ...(featured ? { featured: true } : {}),
        ...(hot ? { hot: true } : {}),
        images: [{ fallback: `images/${id}.jpg`, webp: variants, width: jpg.width, height: jpg.height }],
        price,
        mrp: Math.round(price * 1.5),
        demoPrice: false,
        objectPosition: "50% 50%",
        note,
      };
      const nextList = [newEntry, ...latest.list];

      const refData = await ghFetch(`/git/ref/heads/${encodeURIComponent(gh.branch)}`);
      const headCommitSha = refData.object.sha;
      const commitData = await ghFetch(`/git/commits/${headCommitSha}`);
      const baseTreeSha = commitData.tree.sha;

      const treeItems = [];
      for (const item of blobsToUpload) {
        const blobRes = await ghFetch("/git/blobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: b64EncodeBytes(item.bytes), encoding: "base64" }),
        });
        treeItems.push({ path: item.path, mode: "100644", type: "blob", sha: blobRes.sha });
      }

      const watchesBlob = await ghFetch("/git/blobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: b64EncodeUtf8(serializeWatchesJs(nextList)), encoding: "base64" }),
      });
      treeItems.push({ path: "watches.js", mode: "100644", type: "blob", sha: watchesBlob.sha });

      const treeRes = await ghFetch("/git/trees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems }),
      });

      const newCommit = await ghFetch("/git/commits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `Add watch: ${name}`, tree: treeRes.sha, parents: [headCommitSha] }),
      });

      await ghFetch(`/git/refs/heads/${encodeURIComponent(gh.branch)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sha: newCommit.sha }),
      });

      catalog = nextList;
      $("add-backdrop").hidden = true;
      document.body.classList.remove("modal-open");
      $("add-form").reset();
      renderInventory();
      renderOverview();
      showStatus(`Added "${name}". Live storefront updates in ~30 seconds.`);
    } catch (err) {
      $("admin-status").hidden = true;
      showError(err.message || "Could not upload watch.");
    } finally {
      busy = false;
      $("add-submit-btn").disabled = false;
    }
  }

  function renderInventory() {
    const total = catalog.length;
    const outCount = catalog.filter((w) => w.inStock === false).length;
    const inCount = total - outCount;

    $("admin-stats").innerHTML =
      `<div class="admin-stat"><span>Total</span><strong>${total}</strong></div>` +
      `<div class="admin-stat"><span>In Stock</span><strong>${inCount}</strong></div>` +
      `<div class="admin-stat"><span>Out of Stock</span><strong>${outCount}</strong></div>`;

    const listEl = $("admin-list");
    listEl.innerHTML = "";
    const q = searchQuery.trim().toLowerCase();
    const filtered = catalog.filter((w) => {
      const inStock = w.inStock !== false;
      if (filterMode === "hot" && !w.hot) return false;
      if (filterMode === "in" && !inStock) return false;
      if (filterMode === "out" && inStock) return false;
      if (q && !String(w.name || "").toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      listEl.appendChild(el("p", "drawer__empty", "No watches match your filter."));
      return;
    }

    const stats = getAnalytics();
    filtered.forEach((w) => {
      const inStock = w.inStock !== false;
      const row = el("article", "admin-row");

      const img = el("img", "drawer-row__thumb");
      img.src = w.images?.[0]?.webp?.[0]?.src || w.images?.[0]?.fallback || "";
      img.alt = w.name;

      const info = el("div", "admin-row__info");
      const title = el("h3", "admin-row__name", w.name);
      const priceStr = typeof w.price === "number" ? inr.format(w.price) : String(w.price || "No price");
      const gLabel = selectFromGender(w.gender) === "both" ? "For Him & Her" : selectFromGender(w.gender) === "her" ? "For Her" : "For Him";
      const views = Number((stats.watchViews || {})[w.id] || 0);
      const meta = el("p", "admin-row__meta", `${w.demoPrice ? `${priceStr} · Demo` : priceStr} · ${gLabel} · ${views} views`);
      info.append(title, meta);

      const ctrls = el("div", "admin-row__actions");
      const hotBtn = el("button", `hot-pill ${w.hot ? "is-hot" : ""}`, w.hot ? "🔥 Hot" : "Set Hot");
      hotBtn.type = "button";
      hotBtn.addEventListener("click", () => {
        if (busy) return;
        const nextList = catalog.map((item) => {
          if (item.id !== w.id) return item;
          const next = { ...item };
          if (w.hot) delete next.hot;
          else next.hot = true;
          return next;
        });
        commitWatchesJs(nextList, `${w.name}: ${w.hot ? "remove hot" : "mark hot"}`);
      });

      const stockBtn = el("button", `stock-pill ${inStock ? "is-in" : "is-out"}`, inStock ? "In Stock" : "Out of Stock");
      stockBtn.type = "button";
      stockBtn.addEventListener("click", () => {
        if (busy) return;
        const nextList = catalog.map((item) => (item.id === w.id ? { ...item, inStock: !inStock } : item));
        commitWatchesJs(nextList, `${w.name}: mark ${!inStock ? "in stock" : "out of stock"}`);
      });

      const editBtn = el("button", "btn-pill btn-pill--sm btn-pill--ghost", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", () => openEditSheet(w));

      ctrls.append(hotBtn, stockBtn, editBtn);
      row.append(img, info, ctrls);
      listEl.appendChild(row);
    });
  }

  function openEditSheet(watch) {
    editingId = watch.id;
    $("edit-name").value = watch.name || "";
    $("edit-price").value = typeof watch.price === "number" ? String(watch.price) : "";
    $("edit-stock").value = watch.inStock === false ? "out" : "in";
    $("edit-gender").value = selectFromGender(watch.gender);
    $("edit-note").value = watch.note || "";
    $("edit-demo").checked = Boolean(watch.demoPrice);
    $("edit-featured").checked = Boolean(watch.featured);
    $("edit-hot").checked = Boolean(watch.hot);
    $("edit-backdrop").hidden = false;
    document.body.classList.add("modal-open");
    $("edit-name").focus();
  }

  async function connectAndLoad() {
    clearError();
    isPreview = false;
    $("connect-btn").disabled = true;
    showStatus("Connecting to GitHub…");
    try {
      const { list } = await fetchRemoteWatches();
      catalog = list;
      saveCreds();
      $("admin-conn-badge").textContent = gh.repo;
      $("admin-conn-badge").classList.add("is-connected");
      $("admin-setup").hidden = true;
      $("disconnect-btn").hidden = false;
      showStatus("Connected to GitHub. Tap In Stock / Out of Stock anytime to update live.");
      renderInventory();
      renderOverview();
    } catch (err) {
      showError(err.message || "Could not connect. Check repository name and token permissions.");
      $("admin-status").hidden = true;
    } finally {
      $("connect-btn").disabled = false;
    }
  }

  function loadGalleryItems() {
    const sync = readJsonStorage(GALLERY_SYNC_KEY, null);
    if (sync && !sync.savedToDisk && Array.isArray(sync.list)) return sync.list.map((x) => ({ ...x }));
    return Array.isArray(cfg.PHOTO_GALLERY) ? cfg.PHOTO_GALLERY.map((x) => ({ ...x })) : [];
  }

  function renderAdminGallery() {
    const listEl = $("admin-gallery-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!galleryItems.length) {
      listEl.appendChild(el("p", "drawer__empty", "No photos in the gallery yet. Click + Add Gallery Photo."));
      return;
    }
    galleryItems.forEach((item, idx) => {
      const card = el("article", "gallery-card");
      const media = el("div", item.type === "video" ? "gallery-card__media gallery-card__media--video" : "gallery-card__media");
      if (item.type === "video") {
        const video = el("video", "gallery-card__video");
        video.src = item.src;
        if (item.poster) video.poster = item.poster;
        video.controls = true;
        video.preload = "none";
        media.appendChild(video);
      } else {
        const img = el("img", "gallery-card__img");
        img.src = item.src;
        img.alt = item.alt || item.title || "Gallery photo";
        img.loading = "lazy";
        media.appendChild(img);
      }
      const meta = el("div", "gallery-card__meta");
      meta.appendChild(el("h3", "feature-card__title", item.title || "Watch Hub Photo"));
      if (item.caption) meta.appendChild(el("p", "feature-card__text", item.caption));
      const rem = el("button", "btn-pill btn-pill--sm btn-pill--ghost", "Remove");
      rem.type = "button";
      rem.style.marginTop = "6px";
      rem.style.color = "var(--danger)";
      rem.addEventListener("click", () => {
        if (!confirm(`Remove "${item.title || "this item"}" from Photo Gallery?`)) return;
        saveGalleryList(galleryItems.filter((_, i) => i !== idx), `Remove gallery item: ${item.title || idx}`);
      });
      meta.appendChild(rem);
      card.append(media, meta);
      listEl.appendChild(card);
    });
  }

  async function saveGalleryList(nextList, message, uploadItem = null) {
    let savedToDisk = false;
    try {
      const res = await fetch("/api/gallery", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Token": SESSION_TOKEN },
        body: JSON.stringify({ items: nextList, ...(uploadItem || {}) }),
      });
      savedToDisk = res.ok;
    } catch {}
    if (!isPreview && gh.token) {
      try {
        const file = await ghFetch(`/contents/site-config.js?ref=${encodeURIComponent(gh.branch)}`);
        const text = b64DecodeUtf8(file.content);
        const nextBlock = `  PHOTO_GALLERY: ${JSON.stringify(nextList, null, 4).replace(/^/gm, "  ").trimStart()}`;
        const updatedText = text.replace(/  PHOTO_GALLERY:\s*\[[\s\S]*?\n  \]/, nextBlock);
        const refData = await ghFetch(`/git/ref/heads/${encodeURIComponent(gh.branch)}`);
        const headSha = refData.object.sha;
        const commitData = await ghFetch(`/git/commits/${headSha}`);
        const treeItems = [];
        if (uploadItem?.imagePath && uploadItem?.imageBase64) {
          const imgBlob = await ghFetch("/git/blobs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: uploadItem.imageBase64, encoding: "base64" }),
          });
          treeItems.push({ path: uploadItem.imagePath, mode: "100644", type: "blob", sha: imgBlob.sha });
        }
        const cfgBlob = await ghFetch("/git/blobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: b64EncodeUtf8(updatedText), encoding: "base64" }),
        });
        treeItems.push({ path: "site-config.js", mode: "100644", type: "blob", sha: cfgBlob.sha });
        const treeRes = await ghFetch("/git/trees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ base_tree: commitData.tree.sha, tree: treeItems }),
        });
        const newCommit = await ghFetch("/git/commits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, tree: treeRes.sha, parents: [headSha] }),
        });
        await ghFetch(`/git/refs/heads/${encodeURIComponent(gh.branch)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sha: newCommit.sha }),
        });
        savedToDisk = true;
      } catch (err) {
        showError(err.message || "Could not update site-config.js on GitHub.");
      }
    }
    galleryItems = nextList;
    writeJsonStorage(GALLERY_SYNC_KEY, { ts: Date.now(), savedToDisk, list: galleryItems });
    renderAdminGallery();
    showStatus(savedToDisk
      ? "Photo Gallery updated and synced to storefront."
      : "Photo Gallery updated in browser storage and synced to storefront.");
  }

  function startLocalCatalog() {
    isPreview = true;
    catalog = Array.isArray(window.WATCHES) ? window.WATCHES.map((w) => ({ ...w })) : [];
    galleryItems = loadGalleryItems();
    $("admin-conn-badge").textContent = "Admin Verified";
    $("admin-conn-badge").classList.add("is-connected");
    $("admin-setup").hidden = true;
    $("disconnect-btn").hidden = true;
    renderInventory();
    renderAdminGallery();
  }

  function switchAdminTab(tab) {
    activeAdminTab = tab;
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      const active = btn.getAttribute("data-admin-tab") === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    $("admin-view-overview").hidden = tab !== "overview";
    $("admin-view-orders").hidden = tab !== "orders";
    $("admin-view-inventory").hidden = tab !== "inventory";
    $("admin-view-gallery").hidden = tab !== "gallery";
  }

  function unlockAdminPanel() {
    $("admin-login-gate").hidden = true;
    $("admin-workspace").hidden = false;
    $("admin-conn-badge").hidden = false;
    $("open-add-watch").hidden = false;
    $("admin-logout-btn").hidden = false;
    $("toggle-setup-btn").hidden = false;

    loadCreds();
    $("gh-repo").value = gh.repo;
    $("gh-branch").value = gh.branch;
    $("gh-token").value = gh.token;

    startLocalCatalog();
    if (gh.repo && gh.token) connectAndLoad();
    renderOverview();
    renderOrders();
    switchAdminTab(activeAdminTab);
  }

  function lockAdminPanel() {
    setAuthenticated(false);
    $("admin-workspace").hidden = true;
    $("admin-conn-badge").hidden = true;
    $("open-add-watch").hidden = true;
    $("admin-logout-btn").hidden = true;
    $("toggle-setup-btn").hidden = true;
    $("admin-login-gate").hidden = false;
    $("admin-login-form").reset();
    $("admin-login-error").hidden = true;
    $("admin-login-id").focus();
  }

  /* ---------- Event Wiring ---------- */
  $("toggle-pass-vis")?.addEventListener("click", () => {
    const inp = $("admin-login-pass");
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    $("toggle-pass-vis").textContent = show ? "Hide" : "Show";
  });

  $("admin-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const idVal = $("admin-login-id").value.trim();
    const pwVal = $("admin-login-pass").value;
    $("admin-login-btn").disabled = true;
    try {
      const [idHash, pwHash] = await Promise.all([sha256Hex(idVal), sha256Hex(pwVal)]);
      if (idHash === ADMIN_ID_HASH && pwHash === ADMIN_PW_HASH) {
        $("admin-login-error").hidden = true;
        setAuthenticated(true);
        unlockAdminPanel();
      } else {
        $("admin-login-error-text").textContent = "Invalid Admin ID or Password.";
        $("admin-login-error").hidden = false;
        $("admin-login-pass").value = "";
        $("admin-login-pass").focus();
      }
    } finally {
      $("admin-login-btn").disabled = false;
    }
  });

  $("admin-logout-btn")?.addEventListener("click", lockAdminPanel);

  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchAdminTab(btn.getAttribute("data-admin-tab")));
  });

  $("admin-refresh-btn")?.addEventListener("click", () => {
    renderOverview();
    renderOrders();
    renderInventory();
    showStatus("Dashboard data refreshed.");
  });

  $("export-analytics-btn")?.addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      analytics: getAnalytics(),
      orders: getOrders(),
      cart: readJsonStorage(CART_KEY, []),
      wishlist: readJsonStorage(WISH_KEY, []),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `watch-hub-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("reset-analytics-btn")?.addEventListener("click", () => {
    if (!confirm("Reset website traffic & click analytics? (Customer orders will NOT be deleted.)")) return;
    try { localStorage.removeItem(ANALYTICS_KEY); } catch {}
    renderOverview();
    renderInventory();
    showStatus("Website analytics counters reset.");
  });

  document.querySelectorAll("#orders-filters .filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      orderFilter = pill.getAttribute("data-order-filter") || "all";
      document.querySelectorAll("#orders-filters .filter-pill").forEach((p) => p.classList.toggle("is-active", p === pill));
      renderOrders();
    });
  });

  $("orders-search")?.addEventListener("input", (e) => {
    orderSearch = e.target.value || "";
    renderOrders();
  });

  $("export-orders-btn")?.addEventListener("click", () => {
    const orders = getOrders();
    if (!orders.length) return showError("No orders to export yet.");
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Order ID", "Date", "Status", "Customer", "Phone", "Email", "Address", "Payment", "UTR", "Items", "Total INR"].map(esc).join(",")];
    orders.forEach((o) => {
      const c = o.customer || {};
      const addr = [c.address1, c.address2, c.city, c.state, c.pin].filter(Boolean).join(", ");
      const items = (o.items || []).map((i) => `${i.name} x${i.qty}`).join("; ");
      rows.push([o.orderId, o.createdAt, o.status || "Pending", c.fullName, c.mobile, c.email, addr, o.method, o.utr || "", items, o.total].map(esc).join(","));
    });
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `watch-hub-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("setup-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    gh.repo = $("gh-repo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
    gh.branch = $("gh-branch").value.trim() || "main";
    gh.token = $("gh-token").value.trim();
    if (!/^[^/]+\/[^/]+$/.test(gh.repo) || !gh.token) {
      showError("Enter repository as owner/repo and a valid GitHub token.");
      return;
    }
    connectAndLoad();
  });

  $("preview-btn")?.addEventListener("click", () => {
    clearError();
    startLocalCatalog();
    showStatus("Using Local Catalog preview.");
  });

  $("toggle-setup-btn")?.addEventListener("click", () => {
    switchAdminTab("inventory");
    $("admin-setup").hidden = !$("admin-setup").hidden;
  });

  $("disconnect-btn")?.addEventListener("click", () => {
    clearCreds();
    $("gh-token").value = "";
    startLocalCatalog();
    showStatus("Disconnected from GitHub.");
  });

  document.querySelectorAll("#admin-filters .filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      filterMode = pill.getAttribute("data-filter") || "all";
      document.querySelectorAll("#admin-filters .filter-pill").forEach((p) => p.classList.toggle("is-active", p === pill));
      renderInventory();
    });
  });

  $("admin-search")?.addEventListener("input", (e) => {
    searchQuery = e.target.value || "";
    renderInventory();
  });

  $("open-add-watch")?.addEventListener("click", () => {
    $("add-backdrop").hidden = false;
    document.body.classList.add("modal-open");
    $("new-name").focus();
  });

  const closeModals = () => {
    $("add-backdrop").hidden = true;
    $("edit-backdrop").hidden = true;
    if ($("gallery-add-backdrop")) $("gallery-add-backdrop").hidden = true;
    document.body.classList.remove("modal-open");
  };
  $("add-close")?.addEventListener("click", closeModals);
  $("edit-close")?.addEventListener("click", closeModals);
  $("gallery-add-close")?.addEventListener("click", closeModals);
  $("add-backdrop")?.addEventListener("click", (e) => { if (e.target === $("add-backdrop")) closeModals(); });
  $("edit-backdrop")?.addEventListener("click", (e) => { if (e.target === $("edit-backdrop")) closeModals(); });
  $("gallery-add-backdrop")?.addEventListener("click", (e) => { if (e.target === $("gallery-add-backdrop")) closeModals(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModals(); });

  $("open-add-gallery")?.addEventListener("click", () => {
    $("gallery-add-backdrop").hidden = false;
    document.body.classList.add("modal-open");
    $("gal-title")?.focus();
  });

  $("gallery-add-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = $("gal-photo")?.files?.[0];
    const title = $("gal-title")?.value.trim();
    const caption = $("gal-caption")?.value.trim() || "";
    if (!file || !title) {
      showError("Select a gallery photo and enter a title.");
      return;
    }
    $("gal-submit-btn").disabled = true;
    try {
      const jpg = await resizeImageToBlob(file, 1080, "image/jpeg", 0.86);
      const b64 = b64EncodeBytes(new Uint8Array(await jpg.blob.arrayBuffer()));
      const slug = `${slugify(title)}-${Date.now().toString(36).slice(-4)}`;
      const imgPath = `images/gallery-${slug}.jpg`;
      const dataUrl = `data:image/jpeg;base64,${b64}`;
      const diskItem = { type: "image", src: imgPath, alt: title, title, caption };
      const diskList = [...galleryItems, diskItem];
      await saveGalleryList(diskList, `Add gallery photo: ${title}`, { imagePath: imgPath, imageBase64: b64 });
      if (!readJsonStorage(GALLERY_SYNC_KEY, {})?.savedToDisk) {
        galleryItems[galleryItems.length - 1] = { ...diskItem, src: dataUrl };
        writeJsonStorage(GALLERY_SYNC_KEY, { ts: Date.now(), savedToDisk: false, list: galleryItems });
        renderAdminGallery();
      }
      $("gallery-add-form").reset();
      closeModals();
    } catch (err) {
      showError(err.message || "Could not add gallery photo.");
    } finally {
      $("gal-submit-btn").disabled = false;
    }
  });

  $("add-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const file = $("new-photo").files?.[0];
    const name = $("new-name").value.trim();
    const price = Number($("new-price").value);
    const note = $("new-note").value.trim();
    const featured = $("new-featured").checked;
    const hot = $("new-hot").checked;
    const gender = $("new-gender").value;
    if (!file || !name || !Number.isFinite(price) || price <= 0) {
      showError("Select a watch photo, enter a name, and set a valid INR price.");
      return;
    }
    publishNewWatch({ file, name, price: Math.round(price), note, featured, hot, gender });
  });

  $("edit-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editingId || busy) return;
    const name = $("edit-name").value.trim();
    const price = Number($("edit-price").value);
    const inStock = $("edit-stock").value === "in";
    const gender = genderFromSelect($("edit-gender").value);
    const note = $("edit-note").value.trim();
    const demoPrice = $("edit-demo").checked;
    const featured = $("edit-featured").checked;
    const hot = $("edit-hot").checked;
    if (!name || !Number.isFinite(price) || price <= 0) {
      showError("Enter a valid watch name and INR price.");
      return;
    }
    const nextList = catalog.map((item) => {
      if (item.id !== editingId) return item;
      const roundedPrice = Math.round(price);
      const updated = { ...item, name, gender, price: roundedPrice, mrp: Math.round(roundedPrice * 1.5), inStock, note, demoPrice };
      if (featured) updated.featured = true;
      else delete updated.featured;
      if (hot) updated.hot = true;
      else delete updated.hot;
      return updated;
    });
    closeModals();
    await commitWatchesJs(nextList, `Update watch: ${name}`);
  });

  $("edit-delete-btn")?.addEventListener("click", async () => {
    if (!editingId || busy) return;
    const target = catalog.find((w) => w.id === editingId);
    if (!target || !confirm(`Remove "${target.name}" from the storefront?`)) return;
    const nextList = catalog.filter((w) => w.id !== editingId);
    closeModals();
    await commitWatchesJs(nextList, `Remove watch: ${target.name}`);
  });

  // Live refresh across tabs when storefront/checkout updates localStorage
  window.addEventListener("storage", (e) => {
    if (!isAuthenticated()) return;
    if (e.key === ANALYTICS_KEY || e.key === ORDERS_KEY || e.key === CART_KEY || e.key === WISH_KEY) {
      renderOverview();
      renderOrders();
      renderInventory();
    }
  });

  if (isAuthenticated()) unlockAdminPanel();
  else $("admin-login-id")?.focus();
})();
