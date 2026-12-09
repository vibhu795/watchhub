(() => {
  "use strict";

  const cfg = window.SITE_CONFIG || {};
  const CART_KEY = "watch_store_cart";
  const WISH_KEY = "watch_store_wishlist";
  const ANALYTICS_KEY = "watch_hub_analytics";
  const SESSION_KEY = "watch_hub_session_counted";
  const CATALOG_SYNC_KEY = "watch_hub_catalog_sync";
  const GALLERY_SYNC_KEY = "watch_hub_gallery_sync";

  function dedupeWatches(rawList) {
    const seen = new Set();
    return (Array.isArray(rawList) ? rawList : []).filter((w) => {
      if (!w || typeof w.id !== "string" || seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    });
  }

  let watches = (() => {
    try {
      const syncRaw = localStorage.getItem(CATALOG_SYNC_KEY);
      if (syncRaw) {
        const sync = JSON.parse(syncRaw);
        if (sync && !sync.savedToDisk && Array.isArray(sync.list)) {
          return dedupeWatches(sync.list);
        }
      }
    } catch {}
    return dedupeWatches(window.WATCHES);
  })();

  const brand = (cfg.BRAND_NAME || "").trim() || "Watch Collection";
  const wa = (cfg.WHATSAPP_NUMBER || "").replace(/[^\d]/g, "");
  const mail = (cfg.EMAIL || "").trim();
  const hasContact = Boolean(wa || mail);
  const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

  let activeWatch = null;
  let slideIdx = 0;
  let opener = null;
  let carouselIdx = 0;
  let toastTimer = null;
  let searchTrackTimer = null;

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function readStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota/private mode errors
    }
  }

  function defaultAnalytics() {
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
    };
  }

  function trackEvent(type, payload = {}) {
    try {
      const stats = { ...defaultAnalytics(), ...readStorage(ANALYTICS_KEY, {}) };
      const today = new Date().toISOString().slice(0, 10);
      if (type === "page_view") {
        const page = String(payload.page || "home");
        stats.pageViews += 1;
        stats.pages[page] = (stats.pages[page] || 0) + 1;
        stats.dailyViews[today] = (stats.dailyViews[today] || 0) + 1;
        if (!sessionStorage.getItem(SESSION_KEY)) {
          sessionStorage.setItem(SESSION_KEY, "1");
          stats.sessions += 1;
        }
      } else if (type === "watch_view" && payload.id) {
        stats.watchViews[payload.id] = (stats.watchViews[payload.id] || 0) + 1;
      } else if (type === "add_to_bag" && payload.id) {
        stats.bagAdds += 1;
        stats.watchBagAdds[payload.id] = (stats.watchBagAdds[payload.id] || 0) + 1;
      } else if (type === "wishlist_add") {
        stats.wishlistAdds += 1;
      } else if (type === "filter_click" && payload.filter) {
        stats.filterClicks[payload.filter] = (stats.filterClicks[payload.filter] || 0) + 1;
      } else if (type === "search" && payload.query) {
        const q = String(payload.query).trim();
        if (q) {
          stats.searchCount += 1;
          stats.recentSearches = [{ query: q, at: new Date().toISOString() }, ...(stats.recentSearches || []).filter((s) => s.query !== q)].slice(0, 20);
        }
      } else if (type === "gallery_view") {
        stats.galleryViews += 1;
      } else if (type === "whatsapp_click") {
        stats.whatsappClicks += 1;
      } else if (type === "order_placed") {
        stats.ordersCompleted += 1;
      }
      stats.lastUpdated = new Date().toISOString();
      writeStorage(ANALYTICS_KEY, stats);
    } catch {
      // Ignore analytics storage errors
    }
  }

  function trackSearchDebounced(q) {
    clearTimeout(searchTrackTimer);
    const trimmed = String(q || "").trim();
    if (!trimmed) return;
    searchTrackTimer = setTimeout(() => trackEvent("search", { query: trimmed }), 700);
  }

  function getCart() {
    const raw = readStorage(CART_KEY, []);
    return Array.isArray(raw) ? raw.filter((i) => i && typeof i.id === "string" && Number(i.qty) > 0) : [];
  }

  function setCart(items) {
    writeStorage(CART_KEY, items);
    updateBadges(true, false);
    window.dispatchEvent(new CustomEvent("store:cart-changed"));
  }

  function getWishlist() {
    const raw = readStorage(WISH_KEY, []);
    return Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : [];
  }

  function setWishlist(ids) {
    writeStorage(WISH_KEY, ids);
    updateBadges(false, true);
    syncHeartButtons();
  }

  function formatPrice(val) {
    if (typeof val === "number" && Number.isFinite(val)) return inrFmt.format(val);
    if (typeof val === "string" && val.trim()) return val.trim();
    return "Price on request";
  }

  function getCompareAtPrice(w) {
    const price = Number(w?.price || 0);
    if (typeof w?.mrp === "number" && Number.isFinite(w.mrp) && w.mrp > price) return w.mrp;
    if (price > 0) return Math.round(price * 1.5);
    return null;
  }

  function createPriceBlock(watch, className = "watch-info__price") {
    const wrap = el("div", className);
    const actual = Number(watch?.price || 0);
    const mrp = getCompareAtPrice(watch);
    if (actual > 0 && mrp) {
      wrap.appendChild(el("span", "watch-sale-pill", "Sale 50% Off"));
      const vals = el("div", "watch-price-values");
      const oldEl = el("s", "watch-price__mrp", formatPrice(mrp));
      oldEl.setAttribute("aria-label", `Original price ${formatPrice(mrp)}`);
      const nowEl = el("strong", "watch-price__now", formatPrice(actual));
      vals.append(oldEl, nowEl);
      wrap.appendChild(vals);
      return wrap;
    }
    wrap.appendChild(el("strong", "watch-price__now", formatPrice(watch?.price)));
    return wrap;
  }

  function findWatch(id) {
    return watches.find((w) => w.id === id) || null;
  }

  function isInStock(w) {
    return Boolean(w) && w.inStock !== false;
  }

  function bumpBadge(badge) {
    if (!badge) return;
    badge.classList.remove("is-bumping");
    void badge.offsetWidth;
    badge.classList.add("is-bumping");
    setTimeout(() => badge.classList.remove("is-bumping"), 220);
  }

  function updateBadges(bumpBag, bumpWish) {
    const cartCount = getCart().reduce((sum, i) => sum + Number(i.qty || 0), 0);
    const wishCount = getWishlist().length;
    const bagBadge = $("bag-badge");
    const wishBadge = $("wishlist-badge");
    if (bagBadge) {
      bagBadge.textContent = String(cartCount);
      bagBadge.hidden = cartCount === 0;
      if (bumpBag && cartCount > 0) bumpBadge(bagBadge);
    }
    if (wishBadge) {
      wishBadge.textContent = String(wishCount);
      wishBadge.hidden = wishCount === 0;
      if (bumpWish && wishCount > 0) bumpBadge(wishBadge);
    }
  }

  function showToast(text, actionLabel, onAction) {
    let toast = $("store-toast");
    if (!toast) {
      toast = el("div", "toast");
      toast.id = "store-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.hidden = true;
      document.body.appendChild(toast);
    }
    toast.innerHTML = "";
    toast.appendChild(el("span", "", text));
    if (actionLabel && typeof onAction === "function") {
      const act = el("button", "toast__action", actionLabel);
      act.type = "button";
      act.addEventListener("click", () => {
        toast.hidden = true;
        onAction();
      });
      toast.appendChild(act);
    }
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
  }

  function addToBag(id, triggerBtn) {
    const watch = findWatch(id);
    if (!isInStock(watch)) {
      showToast("This watch is currently out of stock");
      return;
    }
    const cart = getCart();
    const existing = cart.find((i) => i.id === id);
    if (existing) existing.qty += 1;
    else cart.push({ id, qty: 1 });
    setCart(cart);
    trackEvent("add_to_bag", { id });

    if (triggerBtn) {
      const prev = triggerBtn.textContent;
      triggerBtn.textContent = "Added \u2713";
      clearTimeout(triggerBtn._timer);
      triggerBtn._timer = setTimeout(() => { triggerBtn.textContent = prev; }, 1500);
    }
    showToast("Added to bag", "View bag", () => openDrawer("bag", triggerBtn));
  }

  function toggleWishlist(id, triggerBtn) {
    const list = getWishlist();
    const idx = list.indexOf(id);
    const saved = idx === -1;
    if (saved) {
      list.push(id);
      trackEvent("wishlist_add", { id });
    } else list.splice(idx, 1);
    setWishlist(list);

    if (triggerBtn) {
      triggerBtn.classList.remove("is-popping");
      void triggerBtn.offsetWidth;
      triggerBtn.classList.add("is-popping");
      setTimeout(() => triggerBtn.classList.remove("is-popping"), 220);
    }
    showToast(saved ? "Saved to wishlist" : "Removed from wishlist", saved ? "View" : "", () => openDrawer("wishlist", triggerBtn));
  }

  function syncHeartButtons() {
    const list = getWishlist();
    document.querySelectorAll("[data-heart-id]").forEach((btn) => {
      const active = list.includes(btn.getAttribute("data-heart-id"));
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      const path = btn.querySelector("path");
      if (path) path.setAttribute("fill", active ? "currentColor" : "none");
      if (btn.id === "sheet-heart") {
        btn.textContent = active ? "Saved in wishlist" : "Save to wishlist";
      }
    });
  }

  function makePicture(img, alt, sizes, eager, objectPos) {
    const pic = el("picture");
    if (Array.isArray(img.webp) && img.webp.length) {
      const src = el("source");
      src.type = "image/webp";
      src.srcset = img.webp.map((v) => `${v.src} ${v.width}w`).join(", ");
      src.sizes = sizes;
      pic.appendChild(src);
    }
    const image = el("img");
    image.src = img.fallback;
    image.alt = alt;
    image.width = img.width;
    image.height = img.height;
    image.decoding = "async";
    image.loading = eager ? "eager" : "lazy";
    image.fetchPriority = eager ? "high" : "low";
    if (objectPos) image.style.objectPosition = objectPos;
    pic.appendChild(image);
    return pic;
  }

  function createWatchCard(watch, sizes, eager) {
    const inStock = isInStock(watch);
    const card = el("article", inStock ? "watch-card" : "watch-card is-out-of-stock");
    const box = el("div", "watch-box");

    const mediaBtn = el("button", "watch-box__media");
    mediaBtn.type = "button";
    mediaBtn.setAttribute("aria-label", `View ${watch.name}`);
    if (watch.images?.[0]) {
      mediaBtn.appendChild(makePicture(watch.images[0], watch.name, sizes, eager, watch.objectPosition));
    }
    mediaBtn.addEventListener("click", () => {
      if (card._suppressClick) { card._suppressClick = false; return; }
      openSheet(watch, mediaBtn);
    });

    const heartBtn = el("button", "watch-box__heart");
    heartBtn.type = "button";
    heartBtn.setAttribute("data-heart-id", watch.id);
    heartBtn.setAttribute("aria-label", `Save ${watch.name} to wishlist`);
    heartBtn.setAttribute("aria-pressed", "false");
    heartBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.3c-.3 0-.6-.1-.8-.3C6.2 15.6 3.5 12.6 3.5 8.9 3.5 6.1 5.6 4 8.3 4c1.5 0 2.9.7 3.7 1.9C12.8 4.7 14.2 4 15.7 4c2.7 0 4.8 2.1 4.8 4.9 0 3.7-2.7 6.7-7.7 11.1-.2.2-.5.3-.8.3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    heartBtn.addEventListener("click", () => toggleWishlist(watch.id, heartBtn));

    box.append(mediaBtn, heartBtn);
    if (!inStock) {
      box.appendChild(el("span", "watch-box__status", "Out of stock"));
    } else if (watch.hot) {
      box.appendChild(el("span", "watch-box__hot", "🔥 Hot"));
    }

    const info = el("div", "watch-info");
    info.appendChild(el("h3", "watch-info__name", watch.name));
    info.appendChild(createPriceBlock(watch, "watch-info__price"));
    const addBtn = el("button", "btn-pill btn-pill--sm watch-info__add", inStock ? "Add to bag" : "Out of stock");
    addBtn.type = "button";
    addBtn.disabled = !inStock;
    if (inStock) addBtn.addEventListener("click", () => addToBag(watch.id, addBtn));
    info.appendChild(addBtn);

    card.append(box, info);
    return card;
  }

  function formatWhatsappDisplay(num) {
    if (/^91\d{10}$/.test(num)) return `+91 ${num.slice(2, 7)} ${num.slice(7)}`;
    return num ? `+${num}` : "";
  }

  function enquireHref(name) {
    const msg = name ? `Hi, I'm interested in ${name}` : "Hi, I'm interested in your watch collection";
    if (wa) return `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
    if (mail) return `mailto:${mail}?subject=${encodeURIComponent(name ? `Enquiry: ${name}` : "Watch Enquiry")}&body=${encodeURIComponent(msg)}`;
    return "";
  }

  function initHeaderAndFooter() {
    if (!document.title.includes("—") && !document.title.includes("-")) document.title = brand;
    const navBrand = $("nav-brand");
    if (navBrand) {
      const logoImg = navBrand.querySelector("img");
      if (logoImg) {
        logoImg.alt = brand;
        navBrand.setAttribute("aria-label", `${brand} home`);
      } else {
        navBrand.textContent = brand;
      }
    }
    if ($("footer-brand")) $("footer-brand").textContent = brand;

    const href = enquireHref("");
    document.querySelectorAll("[data-enquire]").forEach((node) => {
      node.hidden = !hasContact;
      if (!hasContact) return;
      node.href = href;
      if (wa) { node.target = "_blank"; node.rel = "noopener noreferrer"; }
    });

    const waDisplay = formatWhatsappDisplay(wa);
    document.querySelectorAll("[data-whatsapp-display]").forEach((node) => {
      if (!wa) { node.hidden = true; return; }
      node.hidden = false;
      node.textContent = waDisplay;
      if (node.tagName === "A") {
        node.href = href;
        node.target = "_blank";
        node.rel = "noopener noreferrer";
      }
    });

    const footerLinks = $("footer-links");
    if (footerLinks && hasContact) {
      footerLinks.hidden = false;
      if (wa) {
        const a = el("a", "footer__link", `WhatsApp ${waDisplay}`);
        a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
        footerLinks.appendChild(a);
      }
      if (mail) {
        const a = el("a", "footer__link", `For any query: ${mail}`);
        a.href = `mailto:${mail}?subject=${encodeURIComponent("Watch Hub Query")}`;
        footerLinks.appendChild(a);
      }
    }

    const toggle = $("menu-toggle");
    const menu = $("mobile-menu");
    const actions = document.querySelector(".nav__actions");
    const navWrap = document.querySelector(".nav");
    const isHome = Boolean($("watch-grid"));
    const base = isHome ? "" : "index.html";

    // Mount Three-Dots menu button & dropdown across all pages
    let moreBtn = $("more-menu-toggle");
    let moreMenu = $("more-menu");
    if (actions && navWrap && !moreBtn) {
      moreBtn = el("button", "nav__icon-btn");
      moreBtn.type = "button";
      moreBtn.id = "more-menu-toggle";
      moreBtn.setAttribute("aria-expanded", "false");
      moreBtn.setAttribute("aria-controls", "more-menu");
      moreBtn.setAttribute("aria-label", "More sections");
      moreBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="5.5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="18.5" r="1.7" fill="currentColor"/></svg>';
      if (toggle && toggle.parentNode === actions) actions.insertBefore(moreBtn, toggle);
      else actions.appendChild(moreBtn);

      moreMenu = el("div", "more-menu");
      moreMenu.id = "more-menu";
      moreMenu.hidden = true;
      moreMenu.innerHTML =
        `<nav class="mobile-menu__nav" aria-label="More sections">` +
        `  <a href="${base}#collection-filters" class="mobile-menu__link">Filter Watches</a>` +
        `  <a href="${base}#why-choose-us" class="mobile-menu__link">Why Choose Us</a>` +
        `  <a href="${base}#reviews" class="mobile-menu__link">Reviews</a>` +
        `  <a href="${base}#photo-gallery" class="mobile-menu__link">Photo Gallery</a>` +
        `  <a href="${base}#faqs" class="mobile-menu__link">FAQs</a>` +
        `  <a href="admin.html" class="mobile-menu__link">Admin Panel</a>` +
        `</nav>`;
      navWrap.appendChild(moreMenu);
    }

    const searchBtn = $("open-search");
    const searchPanel = $("nav-search-panel");
    const searchInput = $("nav-search-input");
    const searchClear = $("nav-search-clear");
    const searchResults = $("nav-search-results");

    const setMobileOpen = (open) => {
      if (!toggle || !menu) return;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      menu.hidden = !open;
      if (open && moreMenu) setMoreOpen(false);
      if (open && searchPanel) setSearchOpen(false);
    };

    const setMoreOpen = (open) => {
      if (!moreBtn || !moreMenu) return;
      moreBtn.setAttribute("aria-expanded", String(open));
      moreMenu.hidden = !open;
      if (open && menu) setMobileOpen(false);
      if (open && searchPanel) setSearchOpen(false);
    };

    const renderNavSearchResults = (query) => {
      if (!searchResults) return;
      const q = String(query || "").trim();
      if (searchClear) searchClear.hidden = !q;
      const matches = searchWatchesAlphabetically(watches, q);
      searchResults.innerHTML = "";
      if (!matches.length) {
        searchResults.appendChild(el("p", "nav-search__empty", `No watches found for "${q}".`));
        return;
      }
      const listWrap = el("div", "nav-search__list");
      matches.slice(0, 8).forEach((w) => {
        const btn = el("button", "nav-search__item");
        btn.type = "button";
        const thumb = el("img", "nav-search__thumb");
        thumb.src = w.images?.[0]?.webp?.[0]?.src || w.images?.[0]?.fallback || "";
        thumb.alt = w.name;
        const info = el("div", "nav-search__info");
        info.appendChild(el("span", "nav-search__name", w.name));
        const mrp = getCompareAtPrice(w);
        if (mrp && Number(w.price) > 0) {
          const p = el("span", "nav-search__price");
          const badge = el("span", "watch-sale-inline", "Sale 50% Off");
          const oldEl = el("s", "watch-price__mrp", formatPrice(mrp));
          const nowEl = el("strong", "watch-price__now", formatPrice(w.price));
          p.append(badge, oldEl, nowEl);
          info.appendChild(p);
        } else {
          info.appendChild(el("span", "nav-search__price", formatPrice(w.price)));
        }
        btn.append(thumb, info);
        btn.addEventListener("click", () => {
          setSearchOpen(false);
          openSheet(w, searchBtn);
        });
        listWrap.appendChild(btn);
      });
      searchResults.appendChild(listWrap);
      if (matches.length > 8) {
        const more = el("button", "nav-search__more", `View all ${matches.length} results in Collection`);
        more.type = "button";
        more.addEventListener("click", () => {
          setSearchOpen(false);
          $("collection")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        searchResults.appendChild(more);
      }
    };

    const setSearchOpen = (open) => {
      if (!searchBtn || !searchPanel) return;
      searchBtn.setAttribute("aria-expanded", String(open));
      searchPanel.hidden = !open;
      if (open) {
        if (menu) setMobileOpen(false);
        if (moreMenu) setMoreOpen(false);
        renderNavSearchResults(searchInput?.value || "");
        searchInput?.focus();
      }
    };

    if (searchBtn && searchPanel) {
      searchBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setSearchOpen(searchPanel.hidden);
      });
      searchInput?.addEventListener("input", () => {
        const val = searchInput.value || "";
        renderNavSearchResults(val);
        trackSearchDebounced(val);
        window.dispatchEvent(new CustomEvent("store:search-changed", { detail: { query: val, source: "nav" } }));
      });
      searchInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const matches = searchWatchesAlphabetically(watches, searchInput.value || "");
          if (matches.length) {
            e.preventDefault();
            setSearchOpen(false);
            openSheet(matches[0], searchBtn);
          }
        }
      });
      searchClear?.addEventListener("click", () => {
        if (!searchInput) return;
        searchInput.value = "";
        renderNavSearchResults("");
        window.dispatchEvent(new CustomEvent("store:search-changed", { detail: { query: "", source: "nav" } }));
        searchInput.focus();
      });
      document.addEventListener("click", (e) => {
        if (!searchPanel.hidden && !navWrap.contains(e.target)) setSearchOpen(false);
      });
    }

    if (toggle && menu) {
      toggle.addEventListener("click", () => setMobileOpen(menu.hidden));
      menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMobileOpen(false)));
    }

    if (moreBtn && moreMenu) {
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setMoreOpen(moreMenu.hidden);
      });
      moreMenu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMoreOpen(false)));
      document.addEventListener("click", (e) => {
        if (!moreMenu.hidden && !navWrap.contains(e.target)) setMoreOpen(false);
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (searchPanel && !searchPanel.hidden) { setSearchOpen(false); searchBtn?.focus(); }
      if (menu && !menu.hidden) { setMobileOpen(false); toggle.focus(); }
      if (moreMenu && !moreMenu.hidden) { setMoreOpen(false); moreBtn.focus(); }
    });

    $("open-bag")?.addEventListener("click", () => openDrawer("bag", $("open-bag")));
    $("open-wishlist")?.addEventListener("click", () => openDrawer("wishlist", $("open-wishlist")));
    updateBadges(false, false);
  }

  function initHeroCarousel() {
    const track = $("carousel-track");
    const dotsWrap = $("carousel-dots");
    if (!track || !dotsWrap) return;

    function buildCarouselSlides() {
      track.innerHTML = "";
      dotsWrap.innerHTML = "";
      const featured = watches.filter((w) => w.featured);
      const items = (featured.length >= 4 ? featured : watches).slice(0, 4);
      if (!items.length) return items;
      if (carouselIdx >= items.length) carouselIdx = 0;

      items.forEach((watch, idx) => {
        const slide = el("div", "carousel__slide");
        const card = createWatchCard(watch, "(max-width: 639px) 72vw, 340px", idx === 0);
        const mediaBtn = card.querySelector(".watch-box__media");
        if (mediaBtn) {
          mediaBtn.addEventListener("click", (e) => {
            if (idx !== carouselIdx) {
              e.stopImmediatePropagation();
              goToCarousel(idx);
            }
          }, true);
        }
        slide.appendChild(card);
        track.appendChild(slide);

        const dot = el("button", "carousel__dot");
        dot.type = "button";
        dot.setAttribute("aria-label", `Show ${watch.name}`);
        dot.addEventListener("click", () => goToCarousel(idx));
        dotsWrap.appendChild(dot);
      });
      return items;
    }

    let items = buildCarouselSlides();
    if (!items.length) return;

    function renderDeck() {
      const count = items.length;
      if (!count) return;
      Array.from(track.children).forEach((slide, i) => {
        const depth = (i - carouselIdx + count) % count;
        slide.setAttribute("data-depth", String(depth));
        slide.classList.toggle("is-active", depth === 0);
        slide.style.transition = "";
        slide.style.transform = "";
      });
      Array.from(dotsWrap.children).forEach((d, i) => d.classList.toggle("is-active", i === carouselIdx));
    }

    function goToCarousel(idx) {
      const count = items.length;
      if (!count) return;
      carouselIdx = ((idx % count) + count) % count;
      renderDeck();
    }

    window.addEventListener("store:catalog-changed", () => {
      items = buildCarouselSlides();
      renderDeck();
    });

    $("carousel-prev")?.addEventListener("click", () => goToCarousel(carouselIdx - 1));
    $("carousel-next")?.addEventListener("click", () => goToCarousel(carouselIdx + 1));

    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); goToCarousel(carouselIdx - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); goToCarousel(carouselIdx + 1); }
    });

    // Touch & mouse swipe on front card without blocking button clicks
    let down = false, startX = 0, lastDx = 0, moved = false;
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.target.closest(".watch-box__heart, .watch-info__add")) return;
      down = true; moved = false; startX = e.clientX; lastDx = 0;
    });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      lastDx = dx;
      if (Math.abs(dx) > 6) {
        moved = true;
        track.classList.add("is-dragging");
        const activeSlide = track.children[carouselIdx];
        if (activeSlide) {
          activeSlide.style.transition = "none";
          activeSlide.style.transform = `translate3d(${dx}px, ${Math.abs(dx) * 0.04}px, 0) rotate(${dx * 0.055}deg)`;
        }
      }
    });
    const endDrag = () => {
      if (!down) return;
      down = false;
      track.classList.remove("is-dragging");
      if (moved) {
        Array.from(track.querySelectorAll(".watch-card")).forEach((c) => { c._suppressClick = true; });
        setTimeout(() => {
          Array.from(track.querySelectorAll(".watch-card")).forEach((c) => { c._suppressClick = false; });
        }, 80);
        if (lastDx < -48) goToCarousel(carouselIdx + 1);
        else if (lastDx > 48) goToCarousel(carouselIdx - 1);
        else renderDeck();
      }
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    renderDeck();
  }

  function searchWatchesAlphabetically(list, query) {
    const q = String(query || "").trim().toLowerCase();
    const score = (name) => {
      const lower = String(name || "").toLowerCase();
      if (!q) return 0;
      if (lower.startsWith(q)) return 0;
      if (lower.split(/\s+/).some((word) => word.startsWith(q))) return 1;
      return 2;
    };
    const matched = q
      ? list.filter((w) => `${w.name || ""} ${w.note || ""}`.toLowerCase().includes(q))
      : list.slice();
    return matched.slice().sort((a, b) => {
      const diff = score(a.name) - score(b.name);
      if (diff !== 0) return diff;
      return String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" });
    });
  }

  function matchesFilter(watch, filter) {
    const genders = (Array.isArray(watch.gender) ? watch.gender : [watch.gender])
      .map((g) => String(g || "").toLowerCase());
    if (filter === "hot") return Boolean(watch.hot);
    if (filter === "for-him") return genders.includes("him");
    if (filter === "for-her") return genders.includes("her");
    if (filter === "in-stock") return isInStock(watch);
    return true;
  }

  function initGrid() {
    const grid = $("watch-grid");
    if (!grid) return;

    let activeFilter = "all";
    let activeSort = "default";
    let searchQuery = "";
    const collectionSearch = $("collection-search");

    function renderFilteredGrid() {
      let list = watches.filter((w) => matchesFilter(w, activeFilter));
      if (searchQuery.trim()) {
        list = searchWatchesAlphabetically(list, searchQuery);
      }
      if (activeSort === "name-asc") {
        list = list.slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
      } else if (activeSort === "price-asc") {
        list = list.slice().sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
      } else if (activeSort === "price-desc") {
        list = list.slice().sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
      }

      if ($("collection-count")) {
        $("collection-count").textContent = `${list.length} ${list.length === 1 ? "timepiece" : "timepieces"}`;
      }
      grid.innerHTML = "";
      if (!list.length) {
        grid.appendChild(el("p", "drawer__empty", searchQuery.trim() ? `No watches match "${searchQuery.trim()}".` : "No watches match this filter."));
        return;
      }
      list.forEach((watch) => {
        grid.appendChild(createWatchCard(watch, "(max-width: 639px) 46vw, (max-width: 1023px) 44vw, 340px", false));
      });
      syncHeartButtons();
    }

    document.querySelectorAll("#filter-pills .filter-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        activeFilter = pill.getAttribute("data-filter") || "all";
        document.querySelectorAll("#filter-pills .filter-pill").forEach((p) => p.classList.toggle("is-active", p === pill));
        trackEvent("filter_click", { filter: activeFilter });
        renderFilteredGrid();
      });
    });

    collectionSearch?.addEventListener("input", () => {
      searchQuery = collectionSearch.value || "";
      const navInput = $("nav-search-input");
      if (navInput && navInput.value !== searchQuery) navInput.value = searchQuery;
      trackSearchDebounced(searchQuery);
      renderFilteredGrid();
    });

    window.addEventListener("store:search-changed", (e) => {
      searchQuery = e.detail?.query || "";
      if (collectionSearch && collectionSearch.value !== searchQuery) collectionSearch.value = searchQuery;
      renderFilteredGrid();
    });

    $("collection-sort")?.addEventListener("change", (e) => {
      activeSort = e.target.value || "default";
      renderFilteredGrid();
    });

    window.addEventListener("store:catalog-changed", renderFilteredGrid);

    renderFilteredGrid();
  }

  function initReviews() {
    const listEl = $("reviews-list");
    const emptyEl = $("reviews-community");
    const reviews = Array.isArray(cfg.REVIEWS) ? cfg.REVIEWS : [];
    if (!listEl || !emptyEl || !reviews.length) return;
    emptyEl.hidden = true;
    listEl.hidden = false;
    reviews.forEach((r) => {
      const card = el("article", "feature-card review-card");
      const head = el("div", "review-card__head");
      head.appendChild(el("h3", "feature-card__title", r.name || "Verified Buyer"));
      if (typeof r.rating === "number" && Number.isFinite(r.rating)) {
        const ratingStr = r.rating.toFixed(1);
        const badge = el("span", "review-card__rating");
        badge.setAttribute("aria-label", `Rated ${ratingStr} out of 5`);
        badge.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.2l2.06 4.18 4.61.67-3.34 3.25.79 4.59L8 11.72l-4.12 2.17.79-4.59L1.33 6.05l4.61-.67L8 1.2z" fill="currentColor"/></svg>`;
        badge.appendChild(el("span", "review-card__score", ratingStr));
        head.appendChild(badge);
      }
      card.appendChild(head);
      card.appendChild(el("p", "feature-card__text", r.text || ""));
      listEl.appendChild(card);
    });
  }

  let switchReviewsTab = null;

  function openGalleryLightbox(item, trigger) {
    let bd = $("gallery-lightbox-backdrop");
    if (!bd) {
      bd = el("div", "sheet-backdrop gallery-lightbox-backdrop");
      bd.id = "gallery-lightbox-backdrop";
      bd.hidden = true;
      bd.innerHTML =
        '<div class="gallery-lightbox" role="dialog" aria-modal="true" aria-labelledby="gallery-lightbox-title" tabindex="-1">' +
        '  <button type="button" class="sheet__close" id="gallery-lightbox-close" aria-label="Close photo">' +
        '    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        "  </button>" +
        '  <img class="gallery-lightbox__img" id="gallery-lightbox-img" alt="">' +
        '  <div class="gallery-lightbox__caption">' +
        '    <h3 class="feature-card__title" id="gallery-lightbox-title"></h3>' +
        '    <p class="feature-card__text" id="gallery-lightbox-text"></p>' +
        "  </div>" +
        "</div>";
      document.body.appendChild(bd);

      const closeBox = () => {
        bd.hidden = true;
        document.body.classList.remove("modal-open");
        bd._opener?.focus?.();
      };
      $("gallery-lightbox-close").addEventListener("click", closeBox);
      bd.addEventListener("click", (e) => { if (e.target === bd) closeBox(); });
      document.addEventListener("keydown", (e) => {
        if (!bd.hidden && e.key === "Escape") { e.preventDefault(); closeBox(); }
      });
    }
    bd._opener = trigger || document.activeElement;
    const img = $("gallery-lightbox-img");
    img.src = item.src;
    img.alt = item.alt || item.title || "Watch Hub Photo";
    $("gallery-lightbox-title").textContent = item.title || "Watch Hub";
    $("gallery-lightbox-text").textContent = item.caption || "";
    bd.hidden = false;
    document.body.classList.add("modal-open");
    $("gallery-lightbox-close").focus();
  }

  function initPhotoGallery() {
    const tabReviews = $("tab-reviews");
    const tabGallery = $("tab-gallery");
    const reviewsPanel = $("reviews-panel");
    const galleryPanel = $("photo-gallery");
    const grid = $("photo-gallery-grid");
    const subtitle = $("reviews-subtitle");
    if (!tabReviews || !tabGallery || !reviewsPanel || !galleryPanel || !grid) return;

    function getGalleryItems() {
      try {
        const raw = localStorage.getItem(GALLERY_SYNC_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && !parsed.savedToDisk && Array.isArray(parsed.list)) return parsed.list;
        }
      } catch {}
      return Array.isArray(cfg.PHOTO_GALLERY) ? cfg.PHOTO_GALLERY : [];
    }

    let galleryBuilt = false;
    function buildGallery(force = false) {
      if (galleryBuilt && !force) return;
      galleryBuilt = true;
      grid.innerHTML = "";
      const items = getGalleryItems();
      items.forEach((item) => {
        const card = el("article", "gallery-card");
        const media = el("div", item.type === "video" ? "gallery-card__media gallery-card__media--video" : "gallery-card__media");

        if (item.type === "video") {
          const video = el("video", "gallery-card__video");
          video.src = item.src;
          if (item.poster) video.poster = item.poster;
          video.controls = true;
          video.playsInline = true;
          video.preload = "none";
          video.setAttribute("aria-label", item.title || "Watch Hub Video");
          media.appendChild(video);
        } else {
          const btn = el("button", "gallery-card__btn");
          btn.type = "button";
          btn.setAttribute("aria-label", `View ${item.title || "photo"}`);
          const img = el("img", "gallery-card__img");
          img.src = item.src;
          img.alt = item.alt || item.title || "Watch Hub photo";
          img.loading = "lazy";
          img.decoding = "async";
          btn.appendChild(img);
          btn.addEventListener("click", () => openGalleryLightbox(item, btn));
          media.appendChild(btn);
        }

        const meta = el("div", "gallery-card__meta");
        if (item.title) meta.appendChild(el("h3", "feature-card__title", item.title));
        if (item.caption) meta.appendChild(el("p", "feature-card__text", item.caption));
        card.append(media, meta);
        grid.appendChild(card);
      });
    }

    window.addEventListener("store:gallery-changed", () => buildGallery(true));

    switchReviewsTab = (mode, shouldScroll) => {
      const showGallery = mode === "gallery";
      if (showGallery) buildGallery(false);
      tabReviews.classList.toggle("is-active", !showGallery);
      tabReviews.setAttribute("aria-selected", String(!showGallery));
      tabGallery.classList.toggle("is-active", showGallery);
      tabGallery.setAttribute("aria-selected", String(showGallery));
      reviewsPanel.hidden = showGallery;
      galleryPanel.hidden = !showGallery;
      if (subtitle) {
        subtitle.textContent = showGallery
          ? "Original Watch Hub dispatches, packaging & real buyer moments."
          : "Real feedback from Watch Hub buyers and verified dispatches.";
      }
      if (!showGallery) {
        galleryPanel.querySelectorAll("video").forEach((v) => { if (!v.paused) v.pause(); });
      } else {
        trackEvent("gallery_view");
      }
      if (shouldScroll) {
        $("reviews")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };

    tabReviews.addEventListener("click", () => switchReviewsTab("reviews", false));
    tabGallery.addEventListener("click", () => switchReviewsTab("gallery", false));
    document.querySelectorAll('a[href$="#photo-gallery"]').forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        switchReviewsTab("gallery", true);
        history.replaceState(null, "", "#photo-gallery");
      });
    });
  }

  /* Watch Detail Sheet */
  function syncGalleryControls() {
    const count = activeWatch?.images?.length || 0;
    const multi = count > 1;
    if ($("gallery-prev")) $("gallery-prev").hidden = !multi;
    if ($("gallery-next")) $("gallery-next").hidden = !multi;
    const dots = $("gallery-dots");
    if (dots) {
      dots.hidden = !multi;
      Array.from(dots.children).forEach((d, i) => d.setAttribute("aria-current", i === slideIdx ? "true" : "false"));
    }
  }

  function goToSlide(idx) {
    const track = $("gallery-track");
    const count = activeWatch?.images?.length || 0;
    if (!track || !count) return;
    slideIdx = ((idx % count) + count) % count;
    track.scrollTo({ left: track.clientWidth * slideIdx, behavior: "smooth" });
    syncGalleryControls();
  }

  function openSheet(watch, trigger, skipHash) {
    const backdrop = $("sheet-backdrop");
    const track = $("gallery-track");
    if (!backdrop || !track) return;

    activeWatch = watch;
    slideIdx = 0;
    opener = trigger || document.activeElement;
    trackEvent("watch_view", { id: watch.id });

    $("sheet-title").textContent = watch.name;
    let hotBadge = $("sheet-hot-badge");
    if (!hotBadge && $("sheet-title")?.parentNode) {
      hotBadge = el("span", "sheet__hot-badge", "🔥 Hot & Trending");
      hotBadge.id = "sheet-hot-badge";
      $("sheet-title").parentNode.insertBefore(hotBadge, $("sheet-title"));
    }
    if (hotBadge) hotBadge.hidden = !(watch.hot && isInStock(watch));
    const sheetPriceEl = $("sheet-price");
    if (sheetPriceEl) {
      sheetPriceEl.innerHTML = "";
      sheetPriceEl.appendChild(createPriceBlock(watch, "sheet-price-box"));
    }
    const note = watch.note?.trim() || "";
    $("sheet-note").textContent = note;
    $("sheet-note").hidden = !note;

    const addBtn = $("sheet-add");
    if (addBtn) {
      const inStock = isInStock(watch);
      addBtn.disabled = !inStock;
      addBtn.textContent = inStock ? "Add to bag" : "Out of stock";
      addBtn.onclick = inStock ? () => addToBag(watch.id, addBtn) : null;
    }

    const heartBtn = $("sheet-heart");
    if (heartBtn) {
      heartBtn.setAttribute("data-heart-id", watch.id);
      heartBtn.onclick = () => toggleWishlist(watch.id, heartBtn);
      syncHeartButtons();
    }

    const enquireEl = $("sheet-enquire");
    if (enquireEl) {
      enquireEl.hidden = !hasContact;
      if (hasContact) {
        enquireEl.href = enquireHref(watch.name);
        if (wa) { enquireEl.target = "_blank"; enquireEl.rel = "noopener noreferrer"; }
      }
    }

    track.innerHTML = "";
    $("gallery-dots").innerHTML = "";
    (watch.images || []).forEach((img, idx) => {
      const slide = el("div", "gallery__slide");
      const alt = watch.images.length > 1 ? `${watch.name} — photo ${idx + 1}` : watch.name;
      slide.appendChild(makePicture(img, alt, "(max-width: 1023px) 92vw, 600px", idx === 0, watch.objectPosition));
      track.appendChild(slide);

      const dot = el("button", "gallery__dot");
      dot.type = "button";
      dot.setAttribute("aria-label", `Photo ${idx + 1}`);
      dot.addEventListener("click", () => goToSlide(idx));
      $("gallery-dots").appendChild(dot);
    });

    track.scrollLeft = 0;
    syncGalleryControls();
    backdrop.hidden = false;
    document.body.classList.add("modal-open");
    if (!skipHash && location.hash !== `#${watch.id}`) history.replaceState(null, "", `#${watch.id}`);
    $("sheet-close").focus();
  }

  function closeSheet(skipHash) {
    const backdrop = $("sheet-backdrop");
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    document.body.classList.remove("modal-open");
    activeWatch = null;
    if (!skipHash && location.hash) history.replaceState(null, "", location.pathname + location.search);
    opener?.focus?.();
  }

  function initSheet() {
    const backdrop = $("sheet-backdrop");
    const sheet = $("watch-sheet");
    const track = $("gallery-track");
    if (!backdrop || !sheet || !track) return;

    $("sheet-close").addEventListener("click", () => closeSheet(false));
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeSheet(false); });
    $("gallery-prev")?.addEventListener("click", () => goToSlide(slideIdx - 1));
    $("gallery-next")?.addEventListener("click", () => goToSlide(slideIdx + 1));

    let timer;
    track.addEventListener("scroll", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!track.clientWidth) return;
        slideIdx = Math.round(track.scrollLeft / track.clientWidth);
        syncGalleryControls();
      }, 60);
    }, { passive: true });

    document.addEventListener("keydown", (e) => {
      if (backdrop.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeSheet(false); }
      else if (e.key === "ArrowLeft") goToSlide(slideIdx - 1);
      else if (e.key === "ArrowRight") goToSlide(slideIdx + 1);
      else if (e.key === "Tab") trapFocus(e, sheet);
    });
  }

  function trapFocus(e, container) {
    const items = Array.from(container.querySelectorAll('a[href]:not([hidden]), button:not([hidden]):not([disabled])')).filter((n) => n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  /* Shared Bag & Wishlist Drawers */
  let drawerMode = null;
  let drawerOpener = null;

  function ensureDrawerDom() {
    if ($("drawer-backdrop")) return;
    const bd = el("div", "drawer-backdrop");
    bd.id = "drawer-backdrop";
    bd.hidden = true;
    bd.innerHTML =
      '<div class="drawer" id="store-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabindex="-1">' +
      '  <div class="drawer__header">' +
      '    <h2 class="drawer__title" id="drawer-title"></h2>' +
      '    <button type="button" class="drawer__close" id="drawer-close" aria-label="Close drawer">' +
      '      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      "    </button>" +
      "  </div>" +
      '  <div class="drawer__body" id="drawer-body"></div>' +
      '  <div class="drawer__footer" id="drawer-footer"></div>' +
      "</div>";
    document.body.appendChild(bd);

    $("drawer-close").addEventListener("click", closeDrawer);
    bd.addEventListener("click", (e) => { if (e.target === bd) closeDrawer(); });
    document.addEventListener("keydown", (e) => {
      if (bd.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeDrawer(); }
      else if (e.key === "Tab") trapFocus(e, $("store-drawer"));
    });
  }

  function renderDrawerContent() {
    const title = $("drawer-title");
    const body = $("drawer-body");
    const footer = $("drawer-footer");
    if (!body || !footer) return;
    body.innerHTML = "";
    footer.innerHTML = "";

    if (drawerMode === "bag") {
      title.textContent = "Your Bag";
      const cart = getCart();
      if (!cart.length) {
        body.appendChild(el("p", "drawer__empty", "Your bag is empty."));
        const cont = el("button", "btn-pill btn-pill--ghost", "Continue shopping");
        cont.type = "button";
        cont.addEventListener("click", closeDrawer);
        footer.appendChild(cont);
        return;
      }

      let subtotal = 0;
      cart.forEach((item) => {
        const w = findWatch(item.id);
        if (!w) return;
        const unit = Number(w.price || 0);
        subtotal += unit * item.qty;

        const row = el("div", "drawer-row");
        const thumb = el("img", "drawer-row__thumb");
        thumb.src = w.images?.[0]?.webp?.[0]?.src || w.images?.[0]?.fallback || "";
        thumb.alt = w.name;

        const main = el("div", "drawer-row__main");
        main.appendChild(el("p", "drawer-row__name", w.name));
        main.appendChild(el("p", "drawer-row__price", formatPrice(unit)));

        const ctrls = el("div", "drawer-row__controls");
        const stepper = el("div", "stepper");
        const dec = el("button", "stepper__btn", "\u2212");
        dec.type = "button";
        dec.setAttribute("aria-label", `Decrease quantity of ${w.name}`);
        dec.addEventListener("click", () => {
          const next = getCart().map((c) => c.id === w.id ? { id: c.id, qty: c.qty - 1 } : c).filter((c) => c.qty > 0);
          setCart(next);
          renderDrawerContent();
        });
        const val = el("span", "stepper__val", String(item.qty));
        const inc = el("button", "stepper__btn", "+");
        inc.type = "button";
        inc.setAttribute("aria-label", `Increase quantity of ${w.name}`);
        inc.addEventListener("click", () => {
          const next = getCart().map((c) => c.id === w.id ? { id: c.id, qty: c.qty + 1 } : c);
          setCart(next);
          renderDrawerContent();
        });
        stepper.append(dec, val, inc);

        const rem = el("button", "text-link", "Remove");
        rem.type = "button";
        rem.addEventListener("click", () => {
          setCart(getCart().filter((c) => c.id !== w.id));
          renderDrawerContent();
        });

        ctrls.append(stepper, rem);
        main.appendChild(ctrls);
        row.append(thumb, main);
        body.appendChild(row);
      });

      const sub = el("div", "drawer__subtotal");
      sub.append(el("span", "", "Subtotal"), el("span", "", formatPrice(subtotal)));
      const checkout = el("a", "btn-pill", "Checkout");
      checkout.href = "checkout.html";
      const cont = el("button", "text-link", "Continue shopping");
      cont.type = "button";
      cont.addEventListener("click", closeDrawer);
      footer.append(sub, checkout, cont);
      return;
    }

    title.textContent = "Wishlist";
    const list = getWishlist();
    if (!list.length) {
      body.appendChild(el("p", "drawer__empty", "No saved timepieces yet."));
      const cont = el("button", "btn-pill btn-pill--ghost", "Continue shopping");
      cont.type = "button";
      cont.addEventListener("click", closeDrawer);
      footer.appendChild(cont);
      return;
    }

    list.forEach((id) => {
      const w = findWatch(id);
      if (!w) return;
      const row = el("div", "drawer-row");
      const thumb = el("img", "drawer-row__thumb");
      thumb.src = w.images?.[0]?.webp?.[0]?.src || w.images?.[0]?.fallback || "";
      thumb.alt = w.name;

      const main = el("div", "drawer-row__main");
      main.appendChild(el("p", "drawer-row__name", w.name));
      main.appendChild(el("p", "drawer-row__price", isInStock(w) ? formatPrice(w.price) : `${formatPrice(w.price)} \u00b7 Out of stock`));

      const ctrls = el("div", "drawer-row__controls");
      const move = el("button", "btn-pill btn-pill--sm", isInStock(w) ? "Move to bag" : "Out of stock");
      move.type = "button";
      move.disabled = !isInStock(w);
      if (isInStock(w)) {
        move.addEventListener("click", () => {
          const cart = getCart();
          const found = cart.find((c) => c.id === w.id);
          if (found) found.qty += 1;
          else cart.push({ id: w.id, qty: 1 });
          setCart(cart);
          setWishlist(getWishlist().filter((x) => x !== w.id));
          renderDrawerContent();
          showToast("Moved to bag", "View bag", () => openDrawer("bag"));
        });
      }
      const rem = el("button", "text-link", "Remove");
      rem.type = "button";
      rem.addEventListener("click", () => {
        setWishlist(getWishlist().filter((x) => x !== w.id));
        renderDrawerContent();
      });
      ctrls.append(move, rem);
      main.appendChild(ctrls);
      row.append(thumb, main);
      body.appendChild(row);
    });
  }

  function openDrawer(mode, trigger) {
    ensureDrawerDom();
    drawerMode = mode;
    drawerOpener = trigger || document.activeElement;
    renderDrawerContent();
    $("drawer-backdrop").hidden = false;
    document.body.classList.add("modal-open");
    $("drawer-close").focus();
  }

  function closeDrawer() {
    const bd = $("drawer-backdrop");
    if (!bd || bd.hidden) return;
    bd.hidden = true;
    document.body.classList.remove("modal-open");
    drawerMode = null;
    drawerOpener?.focus?.();
  }

  function handleHash() {
    if (!$("watch-sheet")) return;
    const id = location.hash.slice(1);
    if (id === "photo-gallery") {
      closeSheet(true);
      switchReviewsTab?.("gallery", true);
      return;
    }
    if (!id) return closeSheet(true);
    const match = findWatch(id);
    if (match) openSheet(match, null, true);
  }

  function initReveal() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("reveal-visible");
        entry.target.classList.remove("reveal-pending");
        io.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" });

    document.querySelectorAll(".watch-card, .about__band, .section-header").forEach((node) => {
      if (node.getBoundingClientRect().top > innerHeight * 0.95) {
        node.classList.add("reveal-pending", "reveal-ready");
        io.observe(node);
      }
    });
  }

  function initSnowfall() {
    if (!$("carousel-track") || $("snow-layer")) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const layer = el("div", "snow-layer");
    layer.id = "snow-layer";
    layer.setAttribute("aria-hidden", "true");
    const count = window.innerWidth < 640 ? 14 : 24;
    const glyphs = ["❄", "✦", "❅", "•", "✧", "❆", "•"];
    for (let i = 0; i < count; i++) {
      const glyph = glyphs[i % glyphs.length];
      const cls = glyph === "✦" || glyph === "✧"
        ? "snowflake snowflake--gold"
        : glyph === "•"
          ? "snowflake snowflake--dot"
          : "snowflake";
      const flake = el("span", cls, glyph);
      const left = ((i * 100) / count + ((i * 19) % 7)).toFixed(2);
      const dur = (9.5 + (i % 6) * 1.4).toFixed(2);
      const delay = (-((i * 1.7) % 12)).toFixed(2);
      const sway = (((i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 8))).toFixed(0);
      const size = i % 3 === 1 ? 6 + (i % 3) * 2 : 11 + (i % 4) * 3;
      const alpha = (0.34 + (i % 5) * 0.1).toFixed(2);
      flake.style.cssText = `left:${left}%;font-size:${size}px;opacity:${alpha};--snow-dur:${dur}s;--snow-delay:${delay}s;--snow-sway:${sway}px`;
      layer.appendChild(flake);
    }
    document.body.appendChild(layer);
  }

  window.WatchStore = { getCart, setCart, getWishlist, setWishlist, formatPrice, findWatch, openDrawer, trackEvent };

  const pageName = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/i, "") || "home";
  trackEvent("page_view", { page: pageName === "index" ? "home" : pageName });
  document.addEventListener("click", (e) => {
    if (e.target.closest('a[href*="wa.me/"]')) trackEvent("whatsapp_click");
  });

  initSnowfall();
  initHeaderAndFooter();
  initHeroCarousel();
  initGrid();
  initReviews();
  initPhotoGallery();
  syncHeartButtons();
  initSheet();
  initReveal();
  handleHash();
  window.addEventListener("hashchange", handleHash);
  window.addEventListener("storage", (e) => {
    if (e.key === GALLERY_SYNC_KEY) {
      window.dispatchEvent(new CustomEvent("store:gallery-changed"));
      return;
    }
    if (e.key !== CATALOG_SYNC_KEY || !e.newValue) return;
    try {
      const sync = JSON.parse(e.newValue);
      if (sync && Array.isArray(sync.list)) {
        watches = dedupeWatches(sync.list);
        window.dispatchEvent(new CustomEvent("store:catalog-changed"));
        window.dispatchEvent(new CustomEvent("store:cart-changed"));
        if (activeWatch) {
          const updated = findWatch(activeWatch.id);
          if (updated) openSheet(updated, opener, true);
          else closeSheet(true);
        }
      }
    } catch {}
  });
})();
