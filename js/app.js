"use strict";

(function () {
  const DATA = window.DIMSUM_DATA;
  if (!DATA) {
    console.error("Data Dimsum Busipit tidak ditemukan.");
    return;
  }

  const CART_KEY = "dimsumBusipitCartV1";
  const PENDING_ORDER_KEY = "dimsumBusipitPendingOrderV1";
  const icon = window.dimsumIcon;
  const productMap = new Map(DATA.products.map((product) => [product.id, product]));
  const canOrder = (product) => Boolean(product) && product.available !== false && Number.isFinite(product.price) && product.price > 0 && (!Array.isArray(product.variants) || product.variants.length > 0);
  const cartKey = (item) => item.variant ? `${item.id}:${encodeURIComponent(item.variant)}` : item.id;
  const itemName = (item) => `${productMap.get(item.id).name}${item.variant ? ` — ${item.variant}` : ""}`;

  const rupiah = (value) => Number.isFinite(value) ? new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(value) : "--";

  const unitPrice = (product, discountPerPack = 0) => Number.isFinite(product.price)
    ? Math.max(0, product.price - discountPerPack) : null;

  const productTotal = (product, quantity, discountPerPack = 0) => Number.isFinite(product.price)
    ? unitPrice(product, discountPerPack) * quantity : null;

  const escapeHtml = (value) => String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isValidPhone = (value) => /^\+?\d{8,15}$/.test(value.replace(/[ ()-]/g, ""));

  // Keep product frames usable when a photo fails, using the existing illustration.
  document.addEventListener("error", event => {
    const image = event.target;
    const fallback = "assets/optimized/produk-placeholder.svg";
    if (!(image instanceof HTMLImageElement)
        || !image.closest(".product-card,.cart-item,.mini-cart-item,.menu-item__product")
        || image.getAttribute("src") === fallback) return;
    image.removeAttribute("srcset");
    image.removeAttribute("sizes");
    image.alt = "Ilustrasi umum Dimsum Busipit, foto produk belum tersedia";
    image.src = fallback;
  }, true);

  function readCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      const entries = new Map();
      for (const item of parsed) {
        const product = productMap.get(item?.id);
        const quantity = Number(item?.qty);
        if (!canOrder(product) || !Number.isFinite(quantity) || quantity < 1) continue;
        if (Array.isArray(product.variants) && !product.variants.includes(item.variant)) continue;
        const entry = { id: item.id, qty: Math.min(99, Math.floor(quantity)) };
        if (Array.isArray(product.variants)) entry.variant = item.variant;
        const key = cartKey(entry);
        if (entries.has(key)) entries.get(key).qty = Math.min(99, entries.get(key).qty + entry.qty);
        else entries.set(key, entry);
      }
      const cart = [...entries.values()];
      if (JSON.stringify(cart) !== JSON.stringify(parsed)) {
        try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
      }
      return cart;
    } catch (error) {
      console.warn("Keranjang tidak dapat dibaca dan telah direset.", error);
      return [];
    }
  }

  function saveCart(cart) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      showToast("Keranjang belum bisa disimpan. Izinkan penyimpanan di browser lalu coba lagi.");
      return false;
    }
    updateCartBadges(cart);
    document.dispatchEvent(new CustomEvent("dimsum:cart-updated", { detail: cart }));
    return true;
  }

  function cartCount(cart = readCart()) {
    return cart.reduce((total, item) => total + item.qty, 0);
  }

  function resellerDiscountPerPack(product, packCount) {
    return packCount >= DATA.reseller.minimumPacks
      ? DATA.reseller.discountOverrides[product.id] ?? DATA.reseller.discountPerPack : 0;
  }

  function discountBreakdown(items, discountFor) {
    const groups = new Map();
    for (const item of items) {
      const perPack = discountFor(item);
      if (perPack > 0) groups.set(perPack, (groups.get(perPack) || 0) + item.qty);
    }
    return [...groups].sort(([a], [b]) => b - a)
      .map(([discountPerPack, packCount]) => ({ discountPerPack, packCount, discount: discountPerPack * packCount }));
  }

  function cartPricing(cart = readCart()) {
    const packCount = cartCount(cart);
    if (cart.some((item) => !Number.isFinite(productMap.get(item.id)?.price))) {
      return { packCount, subtotal: null, discount: 0, total: null, breakdown: [] };
    }
    const subtotal = cart.reduce((sum, item) => sum + productMap.get(item.id).price * item.qty, 0);
    const discountFor = item => {
      const product = productMap.get(item.id);
      return product.price - unitPrice(product, resellerDiscountPerPack(product, packCount));
    };
    const breakdown = discountBreakdown(cart, discountFor);
    const discount = breakdown.reduce((sum, group) => sum + group.discount, 0);
    return { packCount, subtotal, discount, total: subtotal - discount, breakdown };
  }

  function cartTotal(cart = readCart()) {
    return cartPricing(cart).total;
  }

  function renderResellerSummary(element, pricing) {
    if (!element) return;
    element.hidden = pricing.discount <= 0;
    element.innerHTML = pricing.discount > 0
      ? `<div class="reseller-summary__subtotal"><span>Subtotal harga normal</span><strong>${rupiah(pricing.subtotal)}</strong></div>
        <div class="reseller-discount">
          <div class="reseller-discount__heading"><span class="reseller-discount__badge">${icon("tag")}Diskon reseller</span><strong class="reseller-discount__amount">−${rupiah(pricing.discount)}</strong></div>
          <div class="reseller-discount__calculation">${pricing.breakdown.map(group => `<p><span><strong>${group.packCount} pack</strong> × ${rupiah(group.discountPerPack)}</span><strong>−${rupiah(group.discount)}</strong></p>`).join("")}</div>
          <p class="reseller-discount__note">Otomatis untuk pembelian minimal ${DATA.reseller.minimumPacks} pack, boleh campur. Potongan per pack mengikuti jenis produk.</p>
        </div>` : "";
  }

  function updateCartBadges(cart = readCart()) {
    const count = cartCount(cart);
    document.querySelectorAll("[data-cart-count]").forEach((badge) => {
      badge.textContent = String(count);
      badge.hidden = count === 0;
      badge.setAttribute("aria-label", `${count} item dalam keranjang`);
    });
    updateProductSelection(cart);
  }

  function updateProductSelection(cart = readCart()) {
    const quantities = new Map();
    cart.forEach((item) => quantities.set(item.id, (quantities.get(item.id) || 0) + item.qty));
    document.querySelectorAll("[data-product-selection]").forEach((status) => {
      const quantity = quantities.get(status.dataset.productSelection) || 0;
      status.innerHTML = quantity ? `${icon("check")}<span>${quantity} di keranjang</span>` : "";
    });
  }

  function addToCart(productId, amount = 1, variant) {
    const product = productMap.get(productId);
    if (!canOrder(product)) return;
    if (Array.isArray(product.variants) && !product.variants.includes(variant)) {
      openVariantPicker(product);
      return;
    }
    const entry = { id: productId, qty: Math.min(99, Math.max(1, amount)) };
    if (Array.isArray(product.variants)) entry.variant = variant;
    const cart = readCart();
    const existing = cart.find((item) => cartKey(item) === cartKey(entry));
    if (existing) {
      existing.qty = Math.min(99, existing.qty + amount);
    } else {
      cart.push(entry);
    }
    if (saveCart(cart)) showToast(`${itemName(entry)} ditambahkan ke keranjang.`);
  }

  function changeQuantity(productId, delta) {
    const cart = readCart();
    const item = cart.find((entry) => cartKey(entry) === productId);
    if (!item) return;
    item.qty = Math.min(99, item.qty + delta);
    const nextCart = item.qty <= 0 ? cart.filter((entry) => cartKey(entry) !== productId) : cart;
    saveCart(nextCart);
  }

  function removeFromCart(productId) {
    const cart = readCart().filter((item) => cartKey(item) !== productId);
    if (saveCart(cart)) showToast("Produk dihapus dari keranjang.");
  }

  function openVariantPicker(product) {
    let dialog = document.querySelector("[data-variant-dialog]");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "variant-dialog";
      dialog.dataset.variantDialog = "";
      dialog.setAttribute("aria-labelledby", "variant-title");
      document.body.appendChild(dialog);
      dialog.addEventListener("click", (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
      });
    }
    dialog.innerHTML = `
      <div class="variant-dialog__heading"><div><p>Pilih rasa</p><h2 id="variant-title">${escapeHtml(product.name)}</h2></div><button class="icon-button" type="button" data-variant-close aria-label="Tutup pilihan rasa">${icon("close")}</button></div>
      <p class="variant-dialog__price">${rupiah(product.price)} / pack · Semua rasa harga sama</p>
      <form data-variant-form>
        <fieldset><legend>Rasa yang kamu inginkan</legend><div class="variant-dialog__options">${product.variants.map((variant, index) => `<label class="variant-option"><input type="radio" name="variant" value="${escapeHtml(variant)}" required ${index === 0 ? "autofocus" : ""}><span>${escapeHtml(variant)}</span>${icon("check")}</label>`).join("")}</div></fieldset>
        <button class="button button--primary button--full" type="submit">${icon("plus")}Tambah ke keranjang</button>
      </form>`;
    dialog.querySelector("[data-variant-close]").addEventListener("click", () => dialog.close());
    dialog.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const variant = new FormData(event.currentTarget).get("variant");
      if (!product.variants.includes(variant)) return;
      dialog.close();
      addToCart(product.id, 1, variant);
    });
    dialog.showModal();
  }

  function showToast(message) {
    let toast = document.querySelector("[data-toast]");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "site-toast";
      toast.dataset.toast = "";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
  }

  function productCard(product) {
    const available = canOrder(product);
    return `
      <article class="product-card reveal-item${available ? "" : " product-card--unavailable"}" data-product-name="${escapeHtml(product.name.toLowerCase())}" data-product-search="${escapeHtml(`${product.name} ${product.composition || product.description || ""}`.toLowerCase())}">
        <div class="product-card__media">
          ${product.pinned ? '<span class="product-badge">Best Seller</span>' : ""}
          ${product.quantity ? `<span class="product-quantity-badge" title="1 pack ${escapeHtml(product.quantity)}"><span class="product-quantity-badge__label">Isi</span> <strong class="product-quantity-badge__value">${escapeHtml(product.quantity.replace(/^isi\s+/i, ""))}</strong></span>` : ""}
          <img src="${escapeHtml(product.image)}" ${product.imageSrcset ? `srcset="${escapeHtml(product.imageSrcset)}" sizes="(min-width: 1200px) 224px, (min-width: 992px) 24vw, (min-width: 768px) 23vw, (min-width: 576px) 30vw, 46vw"` : ""} alt="${escapeHtml(product.image.endsWith(".svg") ? "Ilustrasi umum Dimsum Busipit, foto produk belum tersedia" : `${product.name} Dimsum Busipit`)}" width="720" height="720" loading="lazy" decoding="async">
        </div>
        <div class="product-card__body">
          <div class="product-card__topline">
            <h3>${escapeHtml(product.name)}</h3>
            <strong>${rupiah(Number.isFinite(product.price) && product.price > 0 ? product.price : null)}</strong>
          </div>
          <div class="product-card__meta">
            ${Array.isArray(product.variants) ? `<p class="product-card__quantity">${product.variants.length ? `${product.variants.length} pilihan rasa` : "Pilihan rasa segera tersedia"}</p>` : ""}
            ${product.composition ? `<p class="product-card__composition">Bahan: ${escapeHtml(product.composition)}</p>` : product.description ? `<p class="product-card__composition">${escapeHtml(product.description)}</p>` : ""}
          </div>
          <button class="button button--primary button--full" type="button" data-add-product="${escapeHtml(product.id)}" ${available ? "" : "disabled"} aria-label="${available ? `${Array.isArray(product.variants) ? "Pilih rasa" : "Tambah"} ${escapeHtml(product.name)}${Array.isArray(product.variants) ? "" : " ke keranjang"}` : `${escapeHtml(product.name)} belum tersedia`}">
            ${available ? `${icon("plus")} ${Array.isArray(product.variants) ? "Pilih rasa" : "Tambah"}` : "Belum tersedia"}
          </button>
          <p class="product-card__selection" data-product-selection="${escapeHtml(product.id)}"></p>
        </div>
      </article>`;
  }

  function initNavigation() {
    const toggle = document.querySelector("[data-nav-toggle]");
    const menu = document.querySelector("[data-nav-menu]");
    if (!toggle || !menu) return;

    const closeMenu = (restoreFocus = false) => {
      menu.classList.remove("is-open");
      toggle.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      document.body.classList.remove("nav-open");
      menu.inert = window.innerWidth < 992;
      if (restoreFocus) toggle.focus();
    };

    toggle.addEventListener("click", () => {
      const open = !menu.classList.contains("is-open");
      menu.classList.toggle("is-open", open);
      toggle.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("nav-open", open);
      menu.inert = !open && window.innerWidth < 992;
    });

    menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => closeMenu()));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.classList.contains("is-open")) closeMenu(true);
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth >= 992) closeMenu();
      else menu.inert = !menu.classList.contains("is-open");
    });
    closeMenu();
  }

  function initFeaturedProducts() {
    const grid = document.querySelector("[data-featured-products]");
    if (!grid) return;
    const pinned = DATA.products.filter((product) => product.pinned);
    const others = DATA.products.filter((product) => !product.pinned);
    for (let index = others.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [others[index], others[randomIndex]] = [others[randomIndex], others[index]];
    }
    const ordered = [...pinned, ...others];
    const render = () => {
      const columns = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
      // Round up to complete rows, keeping room for choices beyond Best Seller.
      const minimum = Math.max(9, pinned.length + 3);
      const count = Math.min(ordered.length, Math.ceil(minimum / columns) * columns);
      const previousCount = grid.children.length;
      if (count === previousCount) return;
      while (grid.children.length > count) grid.lastElementChild.remove();
      if (count > previousCount) {
        grid.insertAdjacentHTML("beforeend", ordered.slice(previousCount, count).map(productCard).join(""));
      }
      updateProductSelection();
      initReveal();
    };
    render();
    let resizeFrame = 0;
    const scheduleRender = () => {
      if (resizeFrame) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        render();
      });
    };
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(scheduleRender);
      observer.observe(grid);
    } else {
      window.addEventListener("resize", scheduleRender);
    }
  }

  function initMenuPreview() {
    const preview = document.querySelector("[data-menu-preview]");
    if (!preview) return;
    document.querySelectorAll("[data-product-total]").forEach((element) => {
      element.textContent = `${DATA.products.length} pilihan dimsum`;
    });
    const startingPrice = document.querySelector("[data-starting-price]");
    const knownPrices = DATA.products.filter(canOrder).map((product) => product.price);
    if (startingPrice) startingPrice.textContent = knownPrices.length
      ? `Mulai ${rupiah(Math.min(...knownPrices))}`
      : "Menu sedang diperbarui";
    preview.innerHTML = `
      <div class="menu-preview__header"><div><span class="menu-preview__icon">${icon("grid")}</span><h3>Semua menu</h3></div><span>${DATA.products.length} produk</span></div>
      <div class="menu-search">${icon("search")}<input type="search" aria-label="Cari produk di daftar menu" placeholder="Cari menu favoritmu..." data-menu-search></div>
      <div class="menu-preview__scroll" tabindex="0" role="region" aria-label="Daftar menu dan harga"><ul data-menu-list></ul></div>
      <p class="menu-preview__total">${icon("cart")}Harga per pack · Tambah langsung ke keranjang</p>`;
    const list = preview.querySelector("[data-menu-list]");
    const search = preview.querySelector("[data-menu-search]");
    const render = () => {
      const query = search.value.trim().toLowerCase();
      const products = DATA.products.filter((product) => `${product.name} ${product.composition || product.description || ""}`.toLowerCase().includes(query));
      list.innerHTML = products.length ? products.map((product) => {
        const available = canOrder(product);
        return `<li${available ? "" : ' class="menu-item--unavailable"'}><span class="menu-item__product"><img src="${escapeHtml(product.imageSmall || product.image)}" alt="" width="40" height="40" loading="lazy" decoding="async"><span><span class="menu-item__name">${escapeHtml(product.name)}</span>${product.quantity ? `<small>1 pack ${escapeHtml(product.quantity)}</small>` : ""}</span></span><strong>${Number.isFinite(product.price) && product.price > 0 ? rupiah(product.price) : "Belum tersedia"}</strong><button class="menu-add" type="button" data-add-product="${escapeHtml(product.id)}" ${available ? "" : "disabled"} aria-label="${available ? `${Array.isArray(product.variants) ? "Pilih rasa" : "Tambah"} ${escapeHtml(product.name)}${Array.isArray(product.variants) ? "" : " ke keranjang"}` : `${escapeHtml(product.name)} belum tersedia`}">${icon(available ? "plus" : "minus")}</button></li>`;
      }).join("")
        : '<li class="menu-preview__empty">Produk tidak ditemukan.</li>';
    };
    search.addEventListener("input", render);
    render();
  }

  function initCatalog() {
    const grid = document.querySelector("[data-product-grid]");
    if (!grid) return;

    const render = (products) => {
      const ordered = [...products].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
      grid.innerHTML = ordered.map((product) => productCard(product)).join("");
      grid.removeAttribute("aria-busy");
      updateProductSelection();
      const count = document.querySelector("[data-result-count]");
      if (count) count.textContent = `${products.length} produk ditemukan`;
      const empty = document.querySelector("[data-empty-products]");
      if (empty) empty.hidden = products.length !== 0;
      initReveal();
    };

    render(DATA.products);

    const search = document.querySelector("[data-product-search]");
    const clear = document.querySelector("[data-clear-search]");
    if (search) {
      const applyFilter = () => {
        const query = search.value.trim().toLowerCase();
        const filtered = DATA.products.filter((product) =>
          `${product.name} ${product.composition || product.description || ""}`.toLowerCase().includes(query)
        );
        render(filtered);
        if (clear) clear.hidden = query.length === 0;
      };
      search.addEventListener("input", applyFilter);
      if (clear) {
        clear.addEventListener("click", () => {
          search.value = "";
          applyFilter();
          search.focus();
        });
      }
    }
  }

  function initCartActions() {
    document.addEventListener("click", (event) => {
      const addButton = event.target.closest("[data-add-product]");
      if (addButton) {
        addToCart(addButton.dataset.addProduct);
        return;
      }

      const quantityButton = event.target.closest("[data-quantity-action]");
      if (quantityButton) {
        const delta = quantityButton.dataset.quantityAction === "increase" ? 1 : -1;
        changeQuantity(quantityButton.dataset.productId, delta);
        return;
      }

      const removeButton = event.target.closest("[data-remove-product]");
      if (removeButton) removeFromCart(removeButton.dataset.removeProduct);
    });
  }

  function initMiniCart() {
    if (document.querySelector("[data-checkout-form], [data-payment-form]")) return;
    const widget = document.createElement("aside");
    widget.className = "mini-cart";
    widget.hidden = true;
    widget.setAttribute("aria-label", "Ringkasan keranjang");
    widget.innerHTML = `
      <section class="mini-cart__panel" id="mini-cart-panel" aria-labelledby="mini-cart-title" hidden>
        <div class="mini-cart__heading"><div><h2 id="mini-cart-title">Keranjangmu</h2><p data-mini-count></p></div><button class="icon-button" type="button" data-mini-close aria-label="Tutup ringkasan keranjang">${icon("close")}</button></div>
        <div class="mini-cart__list" data-mini-list></div>
        <div class="mini-cart__footer"><p class="mini-cart__reseller" data-mini-reseller hidden></p><div><span>Total produk</span><strong data-mini-total></strong></div><a class="button button--primary button--full" href="cart.html">Lanjut ke checkout${icon("arrow-right")}</a></div>
      </section>
      <button class="mini-cart__toggle" type="button" aria-controls="mini-cart-panel" aria-expanded="false" data-mini-toggle>
        <span class="mini-cart__symbol">${icon("cart")}<span data-mini-badge></span></span>
        <span class="mini-cart__label"><strong>Keranjangmu</strong><span data-mini-count></span></span>
        <strong data-mini-total></strong>${icon("chevron-up")}
      </button>`;
    document.body.appendChild(widget);
    const panel = widget.querySelector(".mini-cart__panel");
    const toggle = widget.querySelector("[data-mini-toggle]");
    let previousCount = 0;
    const setOpen = (open, restoreFocus = false) => {
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      widget.classList.toggle("is-open", open);
      if (!open && restoreFocus && !widget.hidden) toggle.focus();
    };
    const render = () => {
      const cart = readCart();
      const count = cartCount(cart);
      const pricing = cartPricing(cart);
      const activeElement = document.activeElement;
      const hadPanelFocus = panel.contains(activeElement);
      const focusSelector = activeElement && widget.contains(activeElement) && activeElement.dataset.productId
        ? `[data-quantity-action="${activeElement.dataset.quantityAction}"][data-product-id="${activeElement.dataset.productId}"]`
        : null;
      widget.hidden = count === 0;
      document.body.classList.toggle("has-mini-cart", count > 0);
      widget.querySelectorAll("[data-mini-count]").forEach((element) => { element.textContent = `${cart.length} jenis · ${count} pack`; });
      widget.querySelectorAll("[data-mini-total]").forEach((element) => { element.textContent = rupiah(cartTotal(cart)); });
      const resellerNote = widget.querySelector("[data-mini-reseller]");
      resellerNote.hidden = pricing.discount <= 0;
      resellerNote.textContent = pricing.discount > 0 ? `Diskon reseller aktif · Hemat ${rupiah(pricing.discount)}` : "";
      widget.querySelector("[data-mini-badge]").textContent = String(count);
      toggle.setAttribute("aria-label", `Lihat keranjang: ${cart.length} jenis, ${count} pack, ${rupiah(cartTotal(cart))}`);
      widget.querySelector("[data-mini-list]").innerHTML = cart.map((item) => {
        const product = productMap.get(item.id);
        return `<article class="mini-cart-item"><img src="${escapeHtml(product.imageSmall || product.image)}" alt="" width="48" height="48"><div class="mini-cart-item__content"><div class="mini-cart-item__heading"><h3>${escapeHtml(itemName(item))}</h3><button class="icon-button" type="button" data-remove-product="${escapeHtml(cartKey(item))}" aria-label="Hapus ${escapeHtml(itemName(item))}">${icon("trash")}</button></div><div class="mini-cart-item__actions"><div class="quantity-control" aria-label="Jumlah ${escapeHtml(itemName(item))}"><button type="button" data-quantity-action="decrease" data-product-id="${escapeHtml(cartKey(item))}" aria-label="Kurangi ${escapeHtml(itemName(item))}">${icon("minus")}</button><span>${item.qty}</span><button type="button" data-quantity-action="increase" data-product-id="${escapeHtml(cartKey(item))}" aria-label="Tambah ${escapeHtml(itemName(item))}">${icon("plus")}</button></div><strong>${rupiah(productTotal(product, item.qty))}</strong></div></div></article>`;
      }).join("");
      if (count === 0) setOpen(false);
      else if (count > previousCount) setOpen(true);
      if (focusSelector && count > 0) {
        (widget.querySelector(focusSelector) || widget.querySelector("[data-mini-close]")).focus({ preventScroll: true });
      } else if (hadPanelFocus && !activeElement.isConnected && count > 0) {
        widget.querySelector("[data-mini-close]").focus({ preventScroll: true });
      } else if (hadPanelFocus && count === 0) {
        document.querySelector(".cart-link")?.focus({ preventScroll: true });
      }
      previousCount = count;
    };
    toggle.addEventListener("click", () => setOpen(panel.hidden));
    widget.querySelector("[data-mini-close]").addEventListener("click", () => setOpen(false, true));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !panel.hidden) setOpen(false, widget.contains(document.activeElement));
    });
    document.addEventListener("click", (event) => {
      if (!panel.hidden && !event.composedPath().includes(widget) && !event.target.closest("[data-add-product]")) setOpen(false);
    });
    document.addEventListener("dimsum:cart-updated", render);
    render();
    setOpen(false);
  }

  function initCartPage() {
    const list = document.querySelector("[data-cart-list]");
    if (!list) return;

    const form = document.querySelector("[data-checkout-form]");
    const emptyState = document.querySelector("[data-cart-empty]");
    const summary = document.querySelector("[data-cart-summary]");
    const checkoutButton = document.querySelector("[data-checkout-button]");
    const totalElement = document.querySelector("[data-cart-total]");
    const itemCountElement = document.querySelector("[data-cart-item-count]");
    let isSubmitting = false;

    const render = () => {
      const cart = readCart();
      const pricing = cartPricing(cart);
      const hasItems = cart.length > 0;
      const activeElement = document.activeElement;
      const hadListFocus = list.contains(activeElement);
      const focusSelector = activeElement?.dataset.quantityAction
        ? `[data-quantity-action="${activeElement.dataset.quantityAction}"][data-product-id="${activeElement.dataset.productId}"]`
        : activeElement?.dataset.removeProduct
          ? `[data-remove-product="${activeElement.dataset.removeProduct}"]`
          : null;
      emptyState.hidden = hasItems;
      summary.hidden = !hasItems;
      if (form) form.hidden = !hasItems;
      if (checkoutButton) checkoutButton.disabled = isSubmitting || !hasItems;

      list.innerHTML = cart.map((item) => {
        const product = productMap.get(item.id);
        if (!product) return "";
        return `
          <article class="cart-item">
            <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.image.endsWith(".svg") ? "Ilustrasi umum Dimsum Busipit, foto produk belum tersedia" : product.name)}" width="140" height="140" loading="lazy" decoding="async">
            <div class="cart-item__content">
              <div class="cart-item__heading">
                <div>
                  <h3>${escapeHtml(itemName(item))}</h3>
                  <p>${product.quantity ? `1 pack ${escapeHtml(product.quantity)} · ` : ""}${rupiah(unitPrice(product))} / pack</p>
                </div>
                <button class="icon-text-button" type="button" data-remove-product="${escapeHtml(cartKey(item))}" aria-label="Hapus ${escapeHtml(itemName(item))} dari keranjang">${icon("trash")}<span>Hapus</span></button>
              </div>
              <div class="cart-item__footer">
                <div class="quantity-control" aria-label="Jumlah ${escapeHtml(itemName(item))}">
                  <button type="button" data-quantity-action="decrease" data-product-id="${escapeHtml(cartKey(item))}" aria-label="Kurangi jumlah ${escapeHtml(itemName(item))}">${icon("minus")}</button>
                  <span aria-live="polite">${item.qty}</span>
                  <button type="button" data-quantity-action="increase" data-product-id="${escapeHtml(cartKey(item))}" aria-label="Tambah jumlah ${escapeHtml(itemName(item))}">${icon("plus")}</button>
                </div>
                <strong>${rupiah(productTotal(product, item.qty))}</strong>
              </div>
            </div>
          </article>`;
      }).join("");

      if (totalElement) totalElement.textContent = rupiah(cartTotal(cart));
      renderResellerSummary(document.querySelector("[data-cart-reseller-summary]"), pricing);
      if (itemCountElement) itemCountElement.textContent = `${pricing.packCount} pack`;
      if ((hadListFocus && !activeElement.isConnected) || (!hasItems && summary.contains(activeElement))) {
        const nextFocus = (focusSelector && list.querySelector(focusSelector))
          || list.querySelector("[data-quantity-action]")
          || emptyState.querySelector("a");
        nextFocus?.focus({ preventScroll: true });
      }
    };

    document.addEventListener("dimsum:cart-updated", render);
    render();

    const clearButton = document.querySelector("[data-clear-cart]");
    if (clearButton) {
      clearButton.addEventListener("click", () => {
        if (window.confirm("Kosongkan seluruh isi keranjang?")) {
          if (saveCart([])) showToast("Keranjang telah dikosongkan.");
        }
      });
    }

    if (!form) return;

    const pickupInputs = Array.from(form.querySelectorAll('input[name="pickup"]'));
    const address = form.elements.address;
    const payment = form.elements.payment;
    const pickupNotice = document.querySelector("[data-pickup-notice]");
    const paymentNotice = document.querySelector("[data-payment-notice]");
    const phone = form.elements.customerPhone;
    const validatePhone = () => phone.setCustomValidity(phone.value.trim() && !isValidPhone(phone.value.trim())
      ? "Masukkan nomor HP 8–15 digit yang valid. Boleh diawali + dan memakai spasi atau tanda hubung." : "");
    phone.addEventListener("input", validatePhone);
    const updatePickup = () => {
      const selected = form.querySelector('input[name="pickup"]:checked')?.value || "delivery";
      const delivery = selected === "delivery";
      address.required = delivery;
      address.disabled = !delivery;
      address.placeholder = delivery ? "Tulis alamat pengiriman lengkap" : "Alamat tidak diperlukan untuk ambil sendiri";
      if (!delivery) address.value = "";
      if (pickupNotice) {
        pickupNotice.textContent = delivery
          ? "Delivery tersedia untuk seluruh area Gresik. Ongkir dikonfirmasi oleh penjual melalui WhatsApp."
          : `Ambil sendiri di ${DATA.address}.`;
      }
    };


    const updatePayment = () => {
      const isCod = payment.value === "COD";
      payment.closest("[data-payment-method]")?.classList.toggle("payment-method--qris", !isCod);
      paymentNotice.textContent = isCod
        ? "Langsung kirim pesanan ke WhatsApp. Bayar saat menerima pesanan sesuai total yang dikonfirmasi penjual."
        : "Lanjut ke halaman QRIS untuk membayar total produk. Ongkir delivery dikonfirmasi terpisah melalui WhatsApp.";
      checkoutButton.innerHTML = isCod
        ? `${icon("whatsapp")}Pesan COD via WhatsApp`
        : `Bayar dengan QRIS${icon("arrow-right")}`;
    };

    const draft = readPendingOrder();
    if (draft) {
      form.elements.customerName.value = draft.customerName;
      form.elements.customerPhone.value = draft.customerPhone;
      address.value = draft.address === "-" ? "" : draft.address;
      form.elements.note.value = draft.note === "-" ? "" : draft.note;
      const pickup = form.querySelector(`[name="pickup"][value="${draft.pickup}"]`);
      if (pickup) pickup.checked = true;
    }
    pickupInputs.forEach((input) => input.addEventListener("change", updatePickup));
    payment.addEventListener("change", updatePayment);
    updatePickup();
    updatePayment();
    // A browser back navigation can restore the disabled state from before redirect.
    window.addEventListener("pageshow", () => { isSubmitting = false; render(); updatePayment(); });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isSubmitting || checkoutButton.disabled) return;
      const cart = readCart();
      if (!cart.length) { showToast("Keranjang masih kosong."); return; }
      updatePickup();
      [form.elements.customerName, form.elements.customerPhone, address].forEach(field => { field.value = field.value.trim(); });
      validatePhone();
      if (!form.reportValidity() || !["QRIS", "COD"].includes(payment.value)) return;
      const pickup = form.querySelector('input[name="pickup"]:checked')?.value || "delivery";
      const pricing = cartPricing(cart);
      const order = {
        createdAt: Date.now(),
        customerName: form.elements.customerName.value,
        customerPhone: form.elements.customerPhone.value,
        pickup,
        address: pickup === "delivery" ? address.value : "-",
        note: form.elements.note.value.trim() || "-",
        payment: payment.value,
        items: cart.map(item => {
          const product = productMap.get(item.id);
          return { ...item, basePrice: product.price, price: unitPrice(product, resellerDiscountPerPack(product, pricing.packCount)) };
        })
      };
      isSubmitting = true; checkoutButton.disabled = true;
      try {
        await window.BusipitVouchers.createOrder(order);
      } catch (error) {
        isSubmitting = false; checkoutButton.disabled = false;
        showToast(error.message); window.BusipitVouchers.notify(error.message); return;
      }
      if (payment.value === "COD") {
        try {
          const confirmed = await window.BusipitVouchers.confirm(order);
          try { sessionStorage.removeItem(PENDING_ORDER_KEY); localStorage.removeItem("busipitPendingOrder"); } catch {}
          window.BusipitVouchers.whatsApp(confirmed);
        }
        catch(error) { showToast(error.message); }
        finally { isSubmitting = false; checkoutButton.disabled = false; }
        return;
      }
      try { localStorage.setItem("busipitPendingOrder", JSON.stringify(order)); } catch {}
      try {
        sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(order));
      } catch {
        showToast("Data pesanan belum bisa disimpan. Aktifkan penyimpanan browser lalu coba lagi.");
        return;
      }
      isSubmitting = true;
      checkoutButton.disabled = true;
      window.location.href = "pembayaran.html";
    });
  }

  function readPendingOrder() {
    try {
      const order = JSON.parse(sessionStorage.getItem(PENDING_ORDER_KEY) || localStorage.getItem("busipitPendingOrder"));
      if (!order || order.payment !== "QRIS" || !Number.isFinite(order.createdAt)
          || order.createdAt > Date.now() + 60000 || Date.now() - order.createdAt > 24 * 60 * 60 * 1000
          || !["delivery", "pickup"].includes(order.pickup)
          || !Array.isArray(order.items) || !order.items.length || order.items.length > 100) return null;
      for (const [key, limit] of [["customerName",80],["customerPhone",24],["address",400],["note",400]]) {
        if (typeof order[key] !== "string" || !order[key].trim() || order[key].length > limit) return null;
      }
      if (!isValidPhone(order.customerPhone.trim())) return null;
      if (window.BUSIPIT_LAB && /^[a-f0-9-]{36}$/.test(order.serverOrderId || "")) return order;
      const keys = new Set();
      for (const item of order.items) {
        const product = productMap.get(item?.id);
        if (!canOrder(product) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99) return null;
        if (item.basePrice !== undefined && item.basePrice !== product.price) return null;
        if (Array.isArray(product.variants) ? !product.variants.includes(item.variant) : item.variant !== undefined) return null;
        const key = cartKey(item);
        if (keys.has(key)) return null;
        keys.add(key);
      }
      const pricing = cartPricing(order.items);
      if (order.items.some(item => {
        const product = productMap.get(item.id);
        return item.price !== unitPrice(product, resellerDiscountPerPack(product, pricing.packCount));
      })) return null;
      return order;
    } catch { return null; }
  }

  function orderTotal(order) {
    if (order.serverPricing) return order.serverPricing.total;
    return order.items.reduce((sum, item) => sum + item.price * item.qty, 0);
  }

  function orderBasePrice(item) {
    return item.basePrice ?? productMap.get(item.id).price;
  }

  function orderPricing(order) {
    if (order.serverPricing) return order.serverPricing;
    const subtotal = order.items.reduce((sum, item) => sum + orderBasePrice(item) * item.qty, 0);
    const total = orderTotal(order);
    const breakdown = discountBreakdown(order.items, item => orderBasePrice(item) - item.price);
    return { packCount: cartCount(order.items), subtotal, discount: subtotal - total, total, breakdown };
  }

  async function initPaymentPage() {
    const form = document.querySelector("[data-payment-form]");
    if (!form) return;
    const order = readPendingOrder();
    const content = document.querySelector("[data-payment-content]");
    const empty = document.querySelector("[data-payment-empty]");
    if (!order) {
      empty.hidden = false;
      content.hidden = true;
      return;
    }
    let serverOrder;
    try { serverOrder = await window.BusipitVouchers.loadOrder(order); }
    catch(error) { empty.hidden = false; content.hidden = true; empty.querySelector("p").textContent = error.message; return; }
    if (window.BUSIPIT_LAB) {
      Object.assign(order, serverOrder.customer);
      order.items = serverOrder.pricing.items;
    }
    content.hidden = false;
    const hold = document.createElement("div"); hold.className = "v-real-countdown"; hold.setAttribute("role", "status");
    content.prepend(hold);
    const updateHold = () => {
      const left = serverOrder.expiresAt - window.BusipitVouchers.now();
      if (serverOrder.status === "confirmed") { hold.textContent = `Pesanan ${serverOrder.reference} sudah dikonfirmasi. Tombol membuka pesan yang sama.`; return; }
      const seconds = Math.max(0, Math.floor(left / 1000));
      hold.textContent = seconds > 0 && serverOrder.status === "reserved" ? `Nominal dilindungi ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} · ${serverOrder.reference}` : "Waktu pembayaran habis. Kembali ke keranjang untuk memeriksa nominal; pembayaran yang telanjur dilakukan perlu dikonfirmasi ke admin.";
      if (!seconds || serverOrder.status !== "reserved") document.querySelector("[data-checkout-button]").disabled = true;
    };
    updateHold(); setInterval(updateHold, 1000);
    const changeLink = content.querySelector('a[href="cart.html"]');
    changeLink?.addEventListener("click", async event => { event.preventDefault(); try { await window.BusipitVouchers.api("cancel", { id: order.serverOrderId }); localStorage.removeItem("busipitVoucherCheckout"); location.href = "cart.html"; } catch(error) { showToast(error.message); } });
    const total = orderTotal(order);
    if (order.serverPricing.voucherDiscount || order.serverPricing.shipping) window.BusipitVouchers.renderPricing(document.querySelector("[data-payment-reseller-summary]"), orderPricing(order));
    else renderResellerSummary(document.querySelector("[data-payment-reseller-summary]"), orderPricing(order));
    document.querySelectorAll("[data-payment-total]").forEach(el => { el.textContent = rupiah(total); });
    document.querySelector("[data-payment-items]").innerHTML = order.items.map(item =>
      `<li><span><strong>${escapeHtml(item.name || itemName(item))}</strong><small>${item.qty} pack × ${rupiah(orderBasePrice(item))}${productMap.get(item.id).quantity ? ` · 1 pack ${escapeHtml(productMap.get(item.id).quantity)}` : ""}</small></span><strong>${rupiah(item.qty * orderBasePrice(item))}</strong></li>`
    ).join("");
    document.querySelector("[data-payment-customer]").textContent = `${order.customerName} · ${order.pickup === "delivery" ? "Delivery" : "Ambil sendiri"}`;
    document.querySelector("[data-payment-shipping]").textContent = order.pickup === "delivery"
      ? "Nominal ini hanya total produk. Ongkir delivery menyusul dan dikonfirmasi terpisah melalui WhatsApp."
      : "Ambil sendiri di lokasi Dimsum Busipit. Tidak ada biaya pengiriman.";
    const checkoutButton = document.querySelector("[data-checkout-button]");
    const proofInput = form.elements.paymentProof;
    const proofStatus = document.querySelector("[data-payment-proof-status]");
    const defaultButtonContent = checkoutButton.innerHTML;
    let isSubmitting = false;
    let successfulSelection = null;
    let successfulProofUrl = "";
    let lastConfirmationAt = 0;
    const isLocalPreview = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    const isLiveServerPreview = isLocalPreview && window.location.port === "5500";
    const localUploadOrigin = isLiveServerPreview
      ? `${window.location.protocol}//${window.location.hostname}:5501`
      : window.location.origin;
    const maxProofBytes = 4 * 1024 * 1024;
    const maxSelectedProofBytes = 10 * 1024 * 1024;
    let selectedProof = null;

    const clearSelectedProof = () => {
      const previous = selectedProof;
      selectedProof = null;
      previous?.cancel();
    };

    const readProof = (file) => {
      const reader = new FileReader();
      let tooLarge = false;
      const sizeMessage = "Pilih foto JPG, PNG, atau WebP maksimal 10 MB. Bukti juga bisa dikirim lewat WhatsApp.";
      const readMessage = "Foto tidak bisa dibaca dari galeri. Pilih ulang melalui menu File/Jelajahi, atau kirim bukti di WhatsApp.";
      const promise = new Promise((resolve, reject) => {
        reader.onprogress = (event) => {
          if (event.loaded > maxSelectedProofBytes || (event.lengthComputable && event.total > maxSelectedProofBytes)) {
            tooLarge = true;
            reader.abort();
          }
        };
        reader.onerror = () => reject(new Error(readMessage));
        reader.onabort = () => reject(new Error(tooLarge ? sizeMessage : "Pembacaan foto dibatalkan."));
        reader.onload = () => {
          const buffer = reader.result;
          if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0 || buffer.byteLength > maxSelectedProofBytes) {
            reject(new Error(sizeMessage));
            return;
          }
          const bytes = new Uint8Array(buffer);
          let type;
          if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
            type = "image/jpeg";
          } else if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) {
            type = "image/png";
          } else if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
            type = "image/webp";
          }
          if (!type) {
            reject(new Error("Format foto tidak terbaca. Pilih JPG, PNG, atau WebP, atau kirim bukti di WhatsApp."));
            return;
          }
          resolve(new Blob([buffer], { type }));
        };
        // Read immediately, before File.size/lastModified: Android photo providers can
        // invalidate the original File after its metadata is read or checkout is delayed.
        try {
          reader.readAsArrayBuffer(file);
        } catch {
          reject(new Error(readMessage));
        }
      });
      return {
        promise,
        cancel: () => {
          if (reader.readyState === FileReader.LOADING) reader.abort();
        }
      };
    };

    if (proofInput) {
      proofInput.addEventListener("change", () => {
        clearSelectedProof();
        const file = proofInput.files?.[0];
        if (!file) {
          proofStatus.textContent = "";
          return;
        }
        const selection = readProof(file);
        selectedProof = selection;
        proofStatus.textContent = "Menyiapkan foto...";
        selection.promise.then(() => {
          if (selectedProof === selection && !checkoutButton.disabled) {
            proofStatus.textContent = "Foto siap diunggah saat menekan Sudah Bayar.";
          }
        }).catch((error) => {
          if (selectedProof !== selection) return;
          selectedProof = null;
          proofInput.value = "";
          if (!checkoutButton.disabled) proofStatus.textContent = error.message;
        });
      });
    }

    const prepareProof = async (file) => {
      if (file.size <= 1024 * 1024) return file;
      let bitmap;
      let imageUrl;
      try {
        if (typeof window.createImageBitmap === "function") {
          try {
            bitmap = await window.createImageBitmap(file);
          } catch {
            // Fall back to the image element when the bitmap decoder is unavailable.
          }
        }
        if (!bitmap) {
          imageUrl = URL.createObjectURL(file);
          bitmap = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("Foto tidak dapat dibaca."));
            image.src = imageUrl;
          });
        }
        const encode = async (maxEdge, quality) => {
          const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext("2d");
          if (!context) return null;
          context.fillStyle = "#fff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        };
        let best = file;
        for (const [maxEdge, quality] of [[2200, 0.86], [1600, 0.78], [1600, 0.65]]) {
          const compressed = await encode(maxEdge, quality);
          if (compressed?.type === "image/jpeg" && compressed.size > 0 && compressed.size < best.size) {
            best = compressed;
          }
          if (best.size <= 1024 * 1024) break;
        }
        return best;
      } catch {
        return file;
      } finally {
        bitmap?.close?.();
        if (imageUrl) URL.revokeObjectURL(imageUrl);
      }
    };

    const uploadProof = async (file) => {
      proofStatus.textContent = "Menyiapkan foto...";
      const photo = await prepareProof(file);
      if (photo.size > maxProofBytes) {
        throw new Error("Foto masih terlalu besar setelah diperkecil. Pilih foto lain yang lebih kecil.");
      }
      const sendByXHR = (origin, uploadPath = "/api/payment-proofs") => new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${origin}${uploadPath}`);
        xhr.setRequestHeader("Content-Type", photo.type);
        xhr.timeout = 90000;
        xhr.onload = () => resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          json: async () => JSON.parse(xhr.responseText)
        });
        xhr.onerror = () => reject(new TypeError("Koneksi upload terputus."));
        xhr.ontimeout = () => reject(new TypeError("Koneksi upload terlalu lama."));
        xhr.onabort = () => reject(new TypeError("Upload dibatalkan."));
        xhr.send(photo);
      });
      const send = async (origin) => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 60000);
          try {
            proofStatus.textContent = attempt === 0
              ? "Mengunggah bukti pembayaran..."
              : "Sambungan terputus, mencoba upload sekali lagi...";
            const response = await fetch(`${origin}/api/payment-proofs`, {
              method: "POST",
              headers: { "Content-Type": photo.type },
              body: photo,
              signal: controller.signal
            });
            if (attempt === 0 && [502, 503, 504].includes(response.status)) continue;
            return response;
          } catch (error) {
            if (!(error instanceof TypeError || error.name === "AbortError")) throw error;
            if (attempt === 1) {
              proofStatus.textContent = "Mengunggah ulang bukti pembayaran...";
              return sendByXHR(origin);
            }
          } finally {
            window.clearTimeout(timeout);
          }
        }
      };
      let uploadOrigin = window.location.origin;
      let response;
      try {
        response = await send(uploadOrigin);
      } catch (error) {
        if (isLocalPreview || !(error instanceof TypeError || error.name === "AbortError")) throw error;
        proofStatus.textContent = "Mengunggah ulang bukti pembayaran...";
        response = await sendByXHR(uploadOrigin, "/upload-photo");
      }
      if (isLiveServerPreview && [404, 405].includes(response.status)) {
        uploadOrigin = localUploadOrigin;
        response = await send(uploadOrigin);
      }
      if (!response.ok) {
        if (response.status === 413) throw new Error("Foto terlalu besar. Pilih foto yang lebih kecil.");
        if (response.status === 415) throw new Error("Foto tidak dapat dibaca. Pilih foto JPG, PNG, atau WebP lain.");
        throw new Error("Bukti belum berhasil diunggah.");
      }
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("Bukti belum berhasil diunggah.");
      }
      if (typeof result.url !== "string" || !/^\/proof\/[a-f0-9]{48}$/.test(result.url)) {
        throw new Error("Bukti belum berhasil diunggah.");
      }
      return new URL(result.url, uploadOrigin).href;
    };


    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isSubmitting || checkoutButton.disabled || Date.now() - lastConfirmationAt < 1200) return;
      lastConfirmationAt = Date.now();
      // Keep the payment amount and WhatsApp order tied to this checkout snapshot.
      const selection = selectedProof;
      let proofLine = "Bukti pembayaran: Belum dilampirkan; bisa dikirim langsung di chat ini.";
      let proofAlert = "";
      isSubmitting = true;
      checkoutButton.disabled = true;
      checkoutButton.setAttribute("aria-busy", "true");
      proofInput.disabled = true;
      try {
        if (selection) {
          checkoutButton.textContent = "Mengunggah bukti...";
          try {
            const proofUrl = successfulSelection === selection && successfulProofUrl
              ? successfulProofUrl : await uploadProof(await selection.promise);
            successfulSelection = selection;
            successfulProofUrl = proofUrl;
            if (isLocalPreview) {
              proofLine = `Bukti pembayaran (hanya bisa dibuka di perangkat ini): ${proofUrl}\nUntuk penerima WhatsApp, foto juga bisa dilampirkan langsung di chat.`;
              proofStatus.textContent = "Bukti berhasil diunggah. Tautan hanya bisa dibuka di perangkat ini; kirim fotonya melalui WhatsApp.";
            } else {
              proofLine = `Bukti pembayaran: ${proofUrl}`;
              proofStatus.textContent = "Bukti berhasil diunggah. Tautannya akan ikut dalam pesan WhatsApp.";
            }
          } catch (error) {
            const reason = error.name === "AbortError" ? "Upload gagal setelah beberapa percobaan."
              : error instanceof TypeError ? "Koneksi terputus. Bukti belum berhasil diunggah."
              : error.message || "Upload bukti gagal.";
            proofLine = "Bukti pembayaran: Mohon lampirkan foto langsung di chat ini.";
            proofStatus.textContent = `${reason} Foto bisa dikirim langsung di chat WhatsApp.`;
            proofAlert = `${reason} Pesanan tetap dilanjutkan. Bukti bisa dikirim langsung melalui WhatsApp.`;
          }
        }
        if (proofAlert) window.alert(proofAlert);
        const confirmed = await window.BusipitVouchers.confirm(order, proofLine);
        serverOrder = confirmed;
        updateHold();
        window.BusipitVouchers.whatsApp(confirmed);
      } catch(error) {
        lastConfirmationAt = 0;
        showToast(error.message); window.BusipitVouchers.notify(error.message);
      } finally {
        isSubmitting = false;
        checkoutButton.disabled = false;
        proofInput.disabled = false;
        checkoutButton.removeAttribute("aria-busy");
        checkoutButton.innerHTML = defaultButtonContent;
      }
    });
  }

  function initReveal() {
    const elements = document.querySelectorAll(".reveal-item:not(.is-revealed)");
    if (!elements.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      elements.forEach((element) => element.classList.add("is-revealed"));
      return;
    }
    const observer = new IntersectionObserver((entries, instance) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          instance.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -40px", threshold: 0.08 });
    elements.forEach((element) => observer.observe(element));
  }

  function initFaq() {
    document.querySelectorAll(".faq-item").forEach((details) => {
      details.addEventListener("toggle", () => {
        if (!details.open) return;
        document.querySelectorAll(".faq-item[open]").forEach((other) => {
          if (other !== details) other.removeAttribute("open");
        });
      });
    });
  }

  window.BusipitApp = { readCart, renderResellerSummary };

  document.addEventListener("DOMContentLoaded", () => {
    const exceptionGroups = new Map();
    for (const [id, amount] of Object.entries(DATA.reseller.discountOverrides)) {
      const product = productMap.get(id);
      if (!product) continue;
      const names = exceptionGroups.get(amount) || [];
      names.push(product.name);
      exceptionGroups.set(amount, names);
    }
    const exceptionText = [...exceptionGroups].map(([amount, names]) => `Potongan ${rupiah(amount)} per pack untuk ${names.join(", ")}.`).join(" ");
    document.querySelectorAll("[data-reseller-offer]").forEach(element => {
      element.textContent = `Beli minimal ${DATA.reseller.minimumPacks} pack (boleh campur), potongan ${rupiah(DATA.reseller.discountPerPack)} per pack. Beberapa produk mendapat potongan khusus sesuai ketentuan di bawah.`;
    });
    document.querySelectorAll("[data-reseller-exceptions]").forEach(element => { element.textContent = exceptionText; });
    document.querySelectorAll("[data-reseller-faq]").forEach(element => {
      element.textContent = `Pembelian minimal ${DATA.reseller.minimumPacks} pack, boleh campur produk atau rasa, mendapat potongan ${rupiah(DATA.reseller.discountPerPack)} per pack. ${exceptionText} Harga reseller otomatis dihitung di keranjang dan berlaku untuk QRIS maupun COD.`;
    });
    initNavigation();
    updateCartBadges();
    initFeaturedProducts();
    initMenuPreview();
    initCatalog();
    initCartActions();
    initMiniCart();
    initCartPage();
    initPaymentPage().catch(error => showToast(error.message));
    updateProductSelection();
    window.addEventListener("storage", (event) => {
      if (event.key === CART_KEY || event.key === null) {
        updateCartBadges();
        document.dispatchEvent(new CustomEvent("dimsum:cart-updated"));
      }
    });
    initFaq();
    initReveal();
  });
})();
