"use strict";

// DESIGN PREVIEW ONLY. No authentication, voucher API, real claim, pricing, or order writes.
// All transient interactions reset on reload. Existing app.js/localStorage is not used.
document.addEventListener("DOMContentLoaded", () => {
  const root = document.querySelector("[data-voucher-preview]");
  if (!root) return;
  const customerPreview = root.dataset.voucherPreview === "customer";
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => window.dimsumIcon(name);
  const money = (value) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
  const products = window.DIMSUM_DATA.products;
  let toastTimeout;
  function toast(message) {
    const node = $(".v-toast");
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { node.hidden = true; }, 4200);
  }
  const samples = [
    { id: "ayam", code: "AYAMHEMAT", name: "Ayam favorit, lebih hemat", benefit: "Potongan Rp4.000 / pack", description: "Siomay Ayam · Maksimal 2 pack per pesanan", type: "product", quota: 5, claimed: 2, used: 1, status: "active", duration: "2 jam setelah klaim", time: "01:59:42", terms: "Berlaku untuk Siomay Ayam, maksimal 2 pack dalam satu pesanan. Pada pack yang ditanggung, voucher menggantikan potongan reseller jika nilainya lebih besar." },
    { id: "sby", code: "ONGKIRSBY", name: "Gratis ongkir Surabaya", benefit: "Gratis ongkir", description: "Min. 10 pack · Delivery ke Surabaya", type: "shipping", quota: 5, claimed: 3, used: 2, status: "active", duration: "1 hari setelah klaim", time: "23:48:15", terms: "Delivery ke Surabaya, minimal 10 pack. Ongkir dikonfirmasi penjual melalui WhatsApp. Kuota contoh 5 browser; satu klaim per penerbitan kode." },
    { id: "lamongan", code: "ONGKIRLMG", name: "Gratis ongkir Lamongan", benefit: "Gratis ongkir", description: "Min. 10 pack · Delivery ke Lamongan", type: "shipping", quota: 5, claimed: 1, used: 0, status: "active", duration: "2 hari setelah klaim", time: "1 hari 23 jam", terms: "Delivery ke Lamongan, minimal 10 pack. Aktif selama 2 hari sejak klaim. Ongkir dikonfirmasi oleh penjual melalui WhatsApp." },
    { id: "siomay", code: "SIOMAY3", name: "Hemat seri Siomay", benefit: "Potongan Rp3.000 / pack", description: "Semua Siomay · Maksimal 1 pack", type: "product", quota: 5, claimed: 5, used: 3, status: "exhausted", duration: "2 jam setelah klaim", time: "00:00:00", terms: "Contoh kode dengan kuota klaim habis. Maksimal 1 pack dari seluruh produk Siomay yang memenuhi syarat." },
    { id: "samosa", code: "SAMOSASERU", name: "Promo Samosa", benefit: "Diskon 20%", description: "Lumpia Samosa · Maksimal 1 pack", type: "product", quota: 5, claimed: 2, used: 1, status: "paused", duration: "1 hari setelah klaim", time: "04:00:00", terms: "Klaim baru dihentikan. Pelanggan yang sudah memiliki voucher tetap dapat memakainya sebelum kedaluwarsa." },
    { id: "bola", code: "BOLAHEMAT", name: "Bola Keju lebih hemat", benefit: "Potongan Rp4.000 / pack", description: "Bola Keju · Maksimal 1 pack", type: "product", quota: 5, claimed: 0, used: 0, status: "active", duration: "2 jam setelah klaim", time: "01:59:42", terms: "Contoh voucher yang belum diklaim. Berlaku untuk 1 pack Bola Keju dalam satu pesanan." }
  ];
  let owned = ["ayam", "sby", "lamongan"];
  let walletTab = "active";
  let customerView = "home";
  let walletContext = "home";
  let lastDialogTrigger;
  let pausedId;
  const drafts = [];
  let editingDraft = null;
  const history = [
    { title: "AYAMHEMAT dipakai", detail: "2 pack Siomay Ayam · Potongan Rp8.000", meta: "Pesanan CONTOH-1012-01 · Hari ini, 10.25", kind: "check", status: "Terpakai" },
    { title: "ONGKIRSBY diklaim", detail: "Aktif 1 hari sejak klaim · Jatah tersisa 2 dari 5", meta: "Browser contoh B-02 · Hari ini, 09.40", kind: "ticket", status: "Diklaim" },
    { title: "SIOMAY3 kedaluwarsa", detail: "Tidak dipakai · Jatah klaim tidak dikembalikan", meta: "Browser contoh B-03 · Kemarin, 18.00", kind: "clock", status: "Kedaluwarsa" },
    { title: "SAMOSASERU: klaim baru dihentikan", detail: "Voucher milik pelanggan tetap berlaku sampai kedaluwarsa", meta: "Admin contoh · Kemarin, 15.10", kind: "lock", status: "Dihentikan" }
  ];
  function ticket(voucher, { action = "detail", status = "active" } = {}) {
    const historyState = status !== "active";
    const label = status === "used" ? "Terpakai" : status === "expired" ? "Kedaluwarsa" : "Siap dipakai";
    const button = action === "claim"
      ? `<button class="button button--dark" type="button" data-demo-claim="${esc(voucher.id)}">Klaim contoh${icon("plus")}</button>`
      : action === "use"
        ? `<button class="button button--primary" type="button" data-demo-use="${esc(voucher.id)}">Pakai${icon("arrow-right")}</button>`
        : "";
    if (customerPreview) {
      const actionButton = historyState
        ? `<button class="v-text-button" type="button" data-history-detail="${status}">Detail${icon("chevron")}</button>`
        : action === "claim"
          ? `<button class="button button--dark" type="button" data-demo-claim="${esc(voucher.id)}">Klaim</button>`
          : action === "use"
            ? `<button class="button button--primary" type="button" data-demo-use="${esc(voucher.id)}">Pakai</button>`
            : "";
      const benefit = voucher.benefit.replace(/^Potongan /, "");
      const description = voucher.description.replace("Maksimal", "Maks.").replace(" per pesanan", "").replace("Delivery ke ", "");
      const time = action === "claim" ? voucher.duration.replace(" setelah klaim", " sejak klaim") : voucher.time;
      return `<article class="v-ticket ${voucher.type === "product" ? "v-ticket--product" : ""}"><div class="v-ticket__body"><button class="v-ticket-info" type="button" data-ticket-detail="${esc(voucher.id)}" aria-haspopup="dialog" aria-label="Lihat syarat ${esc(voucher.code)}"><span class="v-ticket-info__title">${esc(benefit)}${icon("chevron")}</span><span class="v-ticket-info__condition">${esc(description)}</span><span class="v-mini-ticket__meta"><span class="v-ticket__code">${esc(voucher.code)}</span>${historyState ? `<span class="v-ticket-info__state">${label}</span>` : `<span class="v-expiry">${icon("clock")}${esc(time)}</span>`}</span></button>${actionButton ? `<div class="v-mini-ticket__actions">${actionButton}</div>` : ""}</div></article>`;
    }
    return `<article class="v-ticket ${voucher.type === "product" ? "v-ticket--product" : ""}"><div class="v-ticket__stub">${icon(voucher.type === "shipping" ? "truck" : "ticket")}<strong>${voucher.type === "shipping" ? "ONGKIR" : "HEMAT"}</strong></div><div class="v-ticket__body"><span class="v-pill ${historyState ? "v-pill--grey" : "v-pill--green"}">${historyState ? label : action === "claim" ? "Promo contoh" : label}</span><h3>${esc(voucher.benefit)}</h3><p>${esc(voucher.description)}</p><span class="v-ticket__code">${esc(voucher.code)}</span><div class="v-ticket__foot">${historyState ? `<small>${status === "used" ? "Pesanan CONTOH-1012-01" : "Masa aktif telah berakhir"}</small>` : `<span class="v-expiry">${icon("clock")}${action === "claim" ? esc(voucher.duration) : esc(voucher.time)}</span>`}${historyState ? `<button class="v-text-button" type="button" data-history-detail="${status}">Detail${icon("chevron")}</button>` : button}</div><details data-ticket-terms="${esc(voucher.id)}"><summary>Syarat voucher</summary><p>${esc(voucher.terms)}</p>${historyState ? "" : '<p>Waktu pada preview adalah contoh tampilan timer.</p>'}</details></div></article>`;
  }
  function dialogMarkup(id, title, subtitle, content, symbol = "ticket") {
    return `<dialog class="v-dialog" id="${id}" aria-labelledby="${id}-title" aria-describedby="${id}-description"><div class="v-dialog__head"><span class="v-icon-box">${icon(symbol)}</span><div><h2 id="${id}-title">${title}</h2><p id="${id}-description">${subtitle}</p></div><button class="v-close" type="button" data-close-dialog aria-label="Tutup popup">${icon("close")}</button></div><div class="v-dialog__body">${content}</div></dialog>`;
  }
  const giftContent = customerPreview
    ? `<div class="v-gift-body"><div class="v-gift-orbit">${icon("gift")}</div><h3>Ada hadiah buatmu.</h3><p>Voucher masuk ke Voucher Saya.</p><div class="v-gift-benefit"><strong>Rp4.000 / pack</strong><span>Siomay Ayam · Maks. 2 pack</span><small>AYAMHEMAT · Aktif 2 jam sejak klaim</small></div><button class="button button--primary button--full" type="button" data-open-wallet>Lihat Voucher Saya${icon("arrow-right")}</button><p class="v-fineprint">Contoh hadiah, belum ada undian aktif.</p></div>`
    : `<div class="v-gift-body"><div class="v-gift-orbit">${icon("gift")}</div><span class="v-pill v-pill--pink">Satu kejutan kecil</span><h3>Hari ini, kamu beruntung.</h3><p>Voucher sudah masuk ke Voucher Saya.<br>Masa aktif dimulai saat hadiah diterima.</p>${ticket(samples[0])}<button class="button button--primary button--full" type="button" data-open-wallet>Lihat Voucher Saya${icon("arrow-right")}</button><p class="v-fineprint">Ini contoh animasi dan tampilan hadiah, bukan undian aktif.</p></div>`;
  $("[data-preview-dialogs]").innerHTML =
    dialogMarkup("v-wallet", "Voucher Saya", "Voucher contoh · Belum ada klaim sungguhan", `<div class="v-wallet-tabs" role="group" aria-label="Jenis voucher"><button type="button" data-wallet-tab="active" aria-pressed="true">Aktif <span data-wallet-count>3</span></button><button type="button" data-wallet-tab="history" aria-pressed="false">Riwayat</button></div><form class="v-code-form" data-code-form><label for="v-code">Punya kode voucher?</label><input id="v-code" type="text" placeholder="Masukkan kode voucher" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="button button--dark" type="submit">Cek kode</button></form><div class="v-wallet-list" data-wallet-list></div><p class="v-wallet-help">Maksimal 2 voucher produk dan 1 voucher ongkir per pesanan. Syarat dan pembagian potongan akan diperiksa saat checkout.</p><button class="v-text-button" type="button" data-wallet-empty-demo>Lihat contoh keadaan kosong</button>`) +
    dialogMarkup("v-gift", "Kejutan untukmu!", "Contoh popup hadiah acak", giftContent, "gift") +
    dialogMarkup("v-detail", "Detail voucher", "Contoh informasi voucher dan pesanan", '<div data-detail-content></div>', "tag") +
    dialogMarkup("v-pause", "Hentikan klaim baru?", "Tindakan contoh pada preview", '<p>Voucher yang sudah dimiliki pelanggan tetap dapat dipakai sampai kedaluwarsa. Hanya klaim baru yang dihentikan.</p><div class="v-actions"><button class="v-outline-button" type="button" data-close-dialog>Batal</button><button class="button button--dark" type="button" data-confirm-pause>Hentikan klaim contoh</button></div>', "lock");
  if (customerPreview) {
    $('#v-wallet-description').textContent = "Preview voucher";
    $('#v-code').placeholder = "Kode voucher";
    $('.v-wallet-help').textContent = "Maks. 2 voucher produk + 1 ongkir per pesanan.";
  }
  function closeDialogs() { $$(".v-dialog[open]").forEach((node) => node.close()); }
  function openDialog(id, trigger) {
    const nextTrigger = trigger || document.activeElement;
    if (!nextTrigger?.closest('dialog') || !lastDialogTrigger) lastDialogTrigger = nextTrigger;
    closeDialogs();
    $("#" + id).showModal();
  }
  $$(".v-dialog").forEach((node) => {
    node.addEventListener("click", (event) => {
      if (event.target !== node) return;
      const box = node.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) node.close();
    });
    node.addEventListener("close", () => {
      if (!$('.v-dialog[open]') && lastDialogTrigger?.isConnected && lastDialogTrigger.getClientRects().length) lastDialogTrigger.focus();
    });
  });
  function renderWallet(empty = false) {
    $$('[data-wallet-count]').forEach((node) => { node.textContent = String(owned.length); });
    $$('[data-wallet-tab]').forEach((node) => node.setAttribute("aria-pressed", String(node.dataset.walletTab === walletTab)));
    $('[data-code-form]').hidden = walletTab === "history";
    $('[data-wallet-list]').innerHTML = empty
      ? `<div class="v-empty"><span class="v-icon-box">${icon("ticket")}</span><h3>Belum ada voucher</h3><p>Masukkan kode yang kamu punya atau lihat promo ongkir di beranda.</p><button class="v-outline-button" type="button" data-wallet-tab="active">Kembali ke contoh voucher</button></div>`
      : walletTab === "history"
        ? ticket(samples[0], { status: "used" }) + ticket(samples[3], { status: "expired" })
        : owned.map((id) => ticket(samples.find((voucher) => voucher.id === id), { action: walletContext === "checkout" ? "use" : "detail" })).join("");
  }
  function switchCustomer(view) {
    customerView = view;
    $$('[data-customer-panel]').forEach((node) => { node.hidden = node.dataset.customerPanel !== view; });
    $$('[data-customer-view]').forEach((node) => { if (node.closest('.v-view-switch')) node.setAttribute("aria-pressed", String(node.dataset.customerView === view)); });
  }
  function switchAdmin(panel) {
    $$('[data-admin-panel]').forEach((node) => { node.hidden = node.dataset.adminPanel !== panel; });
    $$('[data-admin-nav]').forEach((node) => {
      if (node.closest('nav')) {
        if (node.dataset.adminNav === panel) node.setAttribute("aria-current", "page");
        else node.removeAttribute("aria-current");
      }
    });
  }
  if (root.dataset.voucherPreview === "customer") {
    $('[data-home-offers]').innerHTML = samples.filter((voucher) => voucher.type === "shipping").map((voucher) => ticket(voucher, { action: "claim" })).join("");
    const ayam = products.find((product) => product.id === "rasa-ayam");
    $('[data-demo-order]').innerHTML = `<div class="v-demo-order"><img src="${esc(ayam.imageSmall || ayam.image)}" alt="Siomay Ayam" width="88" height="88"><div><strong>Siomay Ayam</strong><small>1 pack isi 20 · ${money(ayam.price)} / pack</small><small>Jumlah: 5 pack</small></div></div>`;
  }
  function statusBadge(voucher) {
    const statuses = { active: ["v-pill--green", "Klaim dibuka"], paused: ["v-pill--grey", "Klaim dihentikan"], exhausted: ["v-pill--pink", "Kuota habis"] };
    const [style, label] = statuses[voucher.status];
    return `<span class="v-pill ${style}">${label}</span>`;
  }
  function renderAdminVouchers() {
    const query = $('[data-voucher-search]').value.trim().toLocaleLowerCase("id-ID");
    const filter = $('[data-voucher-filter]').value;
    const filtered = samples.filter((voucher) => (filter === "all" || voucher.status === filter) && (voucher.code + " " + voucher.name).toLocaleLowerCase("id-ID").includes(query));
    $('[data-admin-voucher-list]').innerHTML = filtered.map((voucher) => `<article class="v-admin-voucher">${statusBadge(voucher)}<h2>${esc(voucher.name)}</h2><code>${esc(voucher.code)}</code><p>${esc(voucher.description)}<br>${esc(voucher.duration)}</p><div class="v-quota"><span>${voucher.claimed} / ${voucher.quota} sudah klaim</span><strong>${voucher.quota - voucher.claimed} jatah tersisa</strong></div><div class="v-quota-bar" aria-hidden="true"><span style="width:${100 * voucher.claimed / voucher.quota}%"></span></div><div class="v-quota"><span>${voucher.used} terpakai</span><span>${esc(voucher.benefit)}</span></div><div class="v-admin-voucher__foot"><button class="v-text-button" type="button" data-admin-detail="${esc(voucher.id)}">Detail${icon("chevron")}</button>${voucher.status === "active" ? `<button class="v-text-button" type="button" data-pause-voucher="${esc(voucher.id)}">Hentikan klaim</button>` : '<small>Tidak menerima klaim baru</small>'}</div></article>`).join("") || `<div class="v-card v-empty"><span class="v-icon-box">${icon("search")}</span><h3>Voucher tidak ditemukan</h3><p>Coba kode lain atau ubah filter status.</p></div>`;
    $('[data-admin-featured]').innerHTML = samples.slice(0, 3).map((voucher) => `<div class="v-admin-mini"><span class="v-icon-box">${icon(voucher.type === "shipping" ? "truck" : "ticket")}</span><div><strong>${esc(voucher.code)}</strong><small>${esc(voucher.benefit)} · ${voucher.claimed}/${voucher.quota} klaim</small></div>${statusBadge(voucher)}</div>`).join("");
  }
  function renderHistory() {
    $('[data-admin-history]').innerHTML = history.map((item) => `<article class="v-history-item"><span class="v-icon-box">${icon(item.kind)}</span><div><strong>${esc(item.title)}</strong><p>${esc(item.detail)}</p><small>${esc(item.meta)}</small></div><span class="v-pill">${esc(item.status)}</span></article>`).join("");
  }
  function field(id, label, input, help = "") { return `<div class="form-field"><label for="${id}">${label}</label>${input}${help ? `<small>${help}</small>` : ""}</div>`; }
  function numberField(id, label, value, min = 0, max = 10000000, required = true) {
    return field(id, label, `<input id="${id}" name="${id}" type="number" inputmode="numeric" value="${value}" min="${min}" max="${max}" step="1" ${required ? "required" : ""}>`);
  }
  function initDesignForm() {
    const form = $('[data-voucher-design-form]');
    form.innerHTML = `<h2 class="v-field-heading"><span class="v-step">1</span>Identitas & manfaat</h2>` +
      field("voucher-name", "Nama voucher", '<input id="voucher-name" name="voucher-name" value="Ayam favorit, lebih hemat" maxlength="100" required>') +
      field("voucher-type", "Jenis manfaat", '<select id="voucher-type" name="voucher-type"><option value="pack">Potongan rupiah / pack</option><option value="subtotal">Potongan rupiah dari belanja</option><option value="percent">Diskon persentase</option><option value="shipping">Gratis ongkir</option><option value="shipping-cap">Subsidi ongkir</option></select>') +
      `<div class="v-field-pair" data-amount-fields>${numberField("voucher-amount", "Potongan (Rp)", 4000, 1)}${numberField("voucher-max-discount", "Batas potongan (Rp)", "", 1, 10000000, false)}</div>` +
      field("voucher-description", "Penjelasan singkat", '<textarea id="voucher-description" name="voucher-description" maxlength="300" placeholder="Contoh: Nikmati potongan untuk Siomay Ayam.">Nikmati potongan untuk Siomay Ayam.</textarea>') +
      `<h2 class="v-field-heading"><span class="v-step">2</span>Produk & syarat belanja</h2>` +
      field("voucher-scope", "Produk yang berlaku", '<select id="voucher-scope" name="voucher-scope"><option value="selected">Pilih produk tertentu</option><option value="siomay">Semua seri Siomay</option><option value="all">Semua produk</option></select>') +
      `<fieldset class="form-field" data-product-options><legend class="form-legend">Pilih produk</legend><div class="v-product-options">${products.filter((product) => product.available !== false).map((product) => `<label><input type="checkbox" name="product" value="${esc(product.id)}" ${product.id === "rasa-ayam" ? "checked" : ""}><span>${esc(product.name)}</span></label>`).join("")}</div></fieldset>` +
      `<div class="v-field-pair">${numberField("voucher-min-pack", "Min. pack pesanan", 1, 1, 1000)}${numberField("voucher-max-order", "Maks. pack pesanan", "", 1, 1000, false)}</div>` +
      `<div class="v-field-pair">${numberField("voucher-max-pack", "Pack yang didiskon", 2, 1, 1000)}${numberField("voucher-min-order", "Min. belanja (Rp)", "", 0, 10000000, false)}</div>` +
      `<div class="v-hint">${icon("tag")}<p>Batas pack yang didiskon berlaku untuk seluruh voucher dalam satu pesanan. Setiap produk memakai satu voucher terbaik; potongan reseller tidak digandakan.</p></div>` +
      `<div data-shipping-fields hidden>${field("voucher-region", "Wilayah pengiriman", '<input id="voucher-region" name="voucher-region" placeholder="Contoh: Surabaya, Lamongan" maxlength="200">', "Pisahkan wilayah dengan koma. Berlaku untuk delivery.")}</div>` +
      `<h2 class="v-field-heading"><span class="v-step">3</span>Kode, kuota & masa aktif</h2>` +
      field("voucher-code-mode", "Cara membuat kode", '<select id="voucher-code-mode" name="voucher-code-mode"><option value="auto">Kode acak berbeda untuk setiap kode</option><option value="manual">Tulis satu kode sendiri</option></select>') +
      `<div data-manual-code hidden>${field("voucher-code", "Kode voucher", '<input id="voucher-code" name="voucher-code" placeholder="Contoh: AYAMHEMAT" maxlength="30" pattern="[A-Za-z0-9_-]+" autocomplete="off">')}</div>` +
      `<div class="v-field-pair">${numberField("voucher-code-count", "Jumlah kode", 1, 1, 100)}${numberField("voucher-quota", "Kuota browser / kode", 5, 1, 1000)}</div>` +
      `<div class="v-field-pair">${numberField("voucher-duration", "Durasi setelah klaim", 2, 1, 365)}${field("voucher-duration-unit", "Satuan waktu", '<select id="voucher-duration-unit" name="voucher-duration-unit"><option>jam</option><option>hari</option></select>')}</div>` +
      field("voucher-deadline", "Terakhir menerima klaim", '<input id="voucher-deadline" name="voucher-deadline" type="datetime-local" value="2026-10-19T23:59" required>') +
      `<div class="v-hint">${icon("clock")}<p>Klaim mengurangi kuota dan memulai masa aktif. Jatah tidak kembali bila voucher kedaluwarsa tanpa dipakai. Klaim sekali per browser untuk setiap penerbitan kode.</p></div>` +
      `<button class="button button--primary button--full" type="submit" data-add-draft>${icon("plus")}Tambahkan ke rancangan</button><button class="v-text-button" type="button" data-reset-draft hidden>Batalkan edit</button>`;
    form.addEventListener("input", updateSimulation);
    form.addEventListener("change", () => { updateFormFields(); updateSimulation(); });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      if (data.get("voucher-scope") === "selected" && !data.getAll("product").length) { toast("Pilih minimal satu produk pada rancangan contoh."); return; }
      if (Number(data.get("voucher-max-order")) > 0 && Number(data.get("voucher-max-order")) < Number(data.get("voucher-min-pack"))) { toast("Maksimal pack pesanan harus sama atau lebih besar dari minimal pack."); return; }
      const draft = Object.fromEntries(data);
      draft.product = data.getAll("product");
      if (editingDraft !== null) drafts[editingDraft] = draft;
      else drafts.push(draft);
      resetDraftEdit();
      renderDrafts();
      toast("Rancangan contoh tersimpan di preview. Belum ada kode aktif.");
    });
    updateFormFields(); updateSimulation(); renderDrafts();
  }
  function updateFormFields() {
    const type = $('#voucher-type').value;
    const shipping = type.startsWith("shipping");
    $('[data-amount-fields]').hidden = type === "shipping";
    $('#voucher-amount').disabled = type === "shipping";
    $('#voucher-max-discount').disabled = type === "shipping";
    $('label[for="voucher-amount"]').textContent = type === "percent" ? "Potongan (%)" : "Potongan (Rp)";
    $('#voucher-amount').max = type === "percent" ? "100" : "10000000";
    if (type === "percent" && Number($('#voucher-amount').value) > 100) $('#voucher-amount').value = "20";
    $('[data-shipping-fields]').hidden = !shipping;
    $('#voucher-region').required = shipping;
    $('#voucher-region').disabled = !shipping;
    $('[data-product-options]').hidden = $('#voucher-scope').value !== "selected" || shipping;
    $('#voucher-scope').disabled = shipping;
    $('#voucher-max-pack').disabled = shipping;
    const manual = $('#voucher-code-mode').value === "manual";
    $('[data-manual-code]').hidden = !manual;
    $('#voucher-code').required = manual;
    $('#voucher-code').disabled = !manual;
    if (manual) $('#voucher-code-count').value = "1";
    $('#voucher-code-count').readOnly = manual;
  }
  function benefitFor(draft) {
    const amount = Number(draft["voucher-amount"]);
    return { pack: `${money(amount)} / pack`, subtotal: `${money(amount)} dari belanja`, percent: `Diskon ${amount}%`, shipping: "Gratis ongkir", "shipping-cap": `Subsidi ongkir ${money(amount)}` }[draft["voucher-type"]];
  }
  function updateSimulation() {
    const data = Object.fromEntries(new FormData($('[data-voucher-design-form]')));
    const type = data["voucher-type"];
    const shipping = type.startsWith("shipping");
    const amount = Math.max(0, Number(data["voucher-amount"]) || 0);
    const pack = Math.max(1, Number(data["voucher-max-pack"]) || 1);
    const quota = Math.max(1, Number(data["voucher-quota"]) || 1);
    const codes = Math.max(1, Number(data["voucher-code-count"]) || 1);
    // Deliberately a display sample, NOT the future voucher/reseller calculation engine.
    const price = 37000;
    const subtotal = price * pack;
    const raw = type === "pack" ? amount * pack : type === "percent" ? subtotal * Math.min(amount, 100) / 100 : amount;
    const cap = Number(data["voucher-max-discount"]);
    const discount = Math.round(Math.min(subtotal, cap > 0 ? Math.min(raw, cap) : raw));
    $('[data-admin-simulation]').innerHTML = `<span class="v-pill v-pill--yellow">Simulasi desain</span><h2 style="margin-top:16px">Begini tampilannya.</h2><p>Contoh harga Rp37.000 / pack. Simulasi ini belum menghitung aturan pesanan sungguhan.</p><div class="v-simulation-price">${shipping ? "Ongkir" : money(subtotal - discount)} <small>${shipping ? "ditanggung promo" : `/ ${pack} pack`}</small></div>${shipping ? "" : `<del>${money(subtotal)}</del>`}<dl><div><dt>Manfaat</dt><dd>${esc(benefitFor(data))}</dd></div><div><dt>${shipping ? "Wilayah" : "Pack yang ditanggung"}</dt><dd>${shipping ? esc(data["voucher-region"] || "Belum diisi") : `${pack} pack total`}</dd></div><div><dt>Masa aktif</dt><dd>${esc(data["voucher-duration"])} ${esc(data["voucher-duration-unit"])} sejak klaim</dd></div><div><dt>Total jatah</dt><dd>${codes} kode × ${quota} browser</dd></div><div><dt>Biaya promo contoh</dt><dd>${shipping ? type === "shipping" ? "Mengikuti ongkir aktual" : money(amount * codes * quota) : money(discount * quota * codes)}</dd></div></dl><p class="v-fineprint">${shipping && type === "shipping" ? "Tanpa batas nominal ongkir. Biaya promo aktual bergantung pada pengiriman." : "Nilai berdasarkan contoh di atas; belum menjadi perhitungan anggaran promo final."}</p>`;
  }
  function resetDraftEdit() {
    editingDraft = null;
    $('[data-add-draft]').innerHTML = `${icon("plus")}Tambahkan ke rancangan`;
    $('[data-reset-draft]').hidden = true;
  }
  function renderDrafts() {
    $$('[data-draft-count]').forEach((node) => { node.textContent = String(drafts.length); });
    $('[data-generate-demo]').disabled = !drafts.length;
    $('[data-draft-list]').innerHTML = drafts.length
      ? drafts.map((draft, index) => `<article class="v-draft"><strong>${esc(draft["voucher-name"])}</strong><p>${esc(benefitFor(draft))}<br>${esc(draft["voucher-code-count"])} kode · ${esc(draft["voucher-quota"])} browser / kode · ${esc(draft["voucher-duration"])} ${esc(draft["voucher-duration-unit"])}</p><div class="v-draft-actions"><button class="v-text-button" type="button" data-edit-draft="${index}">Edit${icon("tag")}</button><button class="v-text-button" type="button" data-delete-draft="${index}">Hapus${icon("trash")}</button></div></article>`).join("")
      : `<div class="v-empty"><span class="v-icon-box">${icon("bag")}</span><h3>Rancangan masih kosong</h3><p>Tambahkan voucher. Kamu bisa mengumpulkan beberapa rancangan sebelum membuat kode.</p></div>`;
  }
  async function copyText(value) {
    try { await navigator.clipboard.writeText(value); toast("Laporan contoh disalin. Data tidak terhubung ke server."); }
    catch {
      $('[data-detail-content]').innerHTML = `<p>Salin laporan contoh dari kolom berikut.</p><label for="v-copy-text">Laporan voucher contoh</label><textarea id="v-copy-text" rows="8" readonly>${esc(value)}</textarea>`;
      openDialog("v-detail");
      $('#v-copy-text').select();
    }
  }
  if (root.dataset.voucherPreview === "admin") {
    initDesignForm(); renderAdminVouchers(); renderHistory();
    $('[data-voucher-search]').addEventListener("input", renderAdminVouchers);
    $('[data-voucher-filter]').addEventListener("change", renderAdminVouchers);
    $('[data-login-design]').addEventListener("submit", (event) => event.preventDefault());
    $('[data-random-design-form]').addEventListener("submit", (event) => {
      event.preventDefault();
      if (!event.currentTarget.reportValidity()) return;
      if ($('#campaign-end').value < $('#campaign-start').value) { toast("Tanggal akhir harus sama atau setelah tanggal mulai."); return; }
      const campaign = $('.v-random-preview');
      campaign.querySelector('h2').textContent = $('#campaign-name').value;
      campaign.querySelector('p').textContent = `${$('#campaign-quota').value} hadiah · ${$('#campaign-period').value}. Satu kesempatan per browser; tidak selalu menang.`;
      toast("Tampilan kampanye contoh diperbarui. Belum ada undian aktif.");
    });
  }
  $('[data-code-form]').addEventListener("submit", (event) => {
    event.preventDefault();
    const code = $('#v-code').value.trim().toUpperCase();
    const voucher = samples.find((item) => item.code === code);
    if (!voucher) { toast("Kode contoh tidak tersedia. Coba AYAMHEMAT atau ONGKIRSBY."); return; }
    if (voucher.status !== "active") { toast("Voucher contoh tidak tersedia untuk klaim baru."); return; }
    if (owned.includes(voucher.id)) { toast("Voucher contoh ini sudah kamu klaim."); return; }
    $('[data-detail-content]').innerHTML = ticket(voucher, { action: "claim" }) + '<p class="v-fineprint">Cek kode belum mengklaim voucher. Tombol klaim di atas hanya mencoba tampilan.</p>';
    openDialog("v-detail", event.submitter);
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button, [data-open-wallet]");
    if (!button || button.disabled) return;
    if (button.hasAttribute('data-close-dialog')) button.closest('dialog').close();
    if (button.hasAttribute('data-open-wallet')) { walletContext = customerView === "checkout" ? "checkout" : "home"; walletTab = "active"; renderWallet(); openDialog("v-wallet", button); }
    if (button.hasAttribute('data-open-gift')) openDialog("v-gift", button);
    if (button.dataset.walletTab) { walletTab = button.dataset.walletTab; renderWallet(); }
    if (button.hasAttribute('data-wallet-empty-demo')) renderWallet(true);
    if (button.dataset.customerView) switchCustomer(button.dataset.customerView);
    if (button.hasAttribute('data-preview-pay')) {
      if ($('#demo-method').value === "COD") toast("Contoh COD: voucher dipakai pada konfirmasi pesanan. Preview ini tidak mengirim pesan.");
      else switchCustomer("payment");
    }
    if (button.hasAttribute('data-demo-upload')) toast("Preview tombol upload. File belum diunggah ke mana pun.");
    if (button.hasAttribute('data-demo-confirm')) {
      $('[data-detail-content]').innerHTML = `<span class="v-pill v-pill--green">Contoh konfirmasi</span><h3 style="margin-top:18px">Pesanan CONTOH-1012-01</h3><p>5 pack Siomay Ayam · Subtotal Rp185.000</p><p><strong>AYAMHEMAT</strong><br>2 pack × Rp4.000 = Rp8.000<br>Reseller: 3 pack × Rp3.000 = Rp9.000</p><p><strong>Total produk: Rp168.000</strong><br>Ongkir dikonfirmasi melalui WhatsApp.</p><p class="v-fineprint">Belum ada pemakaian voucher atau pesan WhatsApp sungguhan.</p>`;
      openDialog("v-detail", button);
    }
    if (button.dataset.demoClaim) {
      const id = button.dataset.demoClaim;
      if (owned.includes(id)) { toast("Voucher contoh ini sudah kamu klaim. Lihat Voucher Saya."); return; }
      owned.push(id); renderWallet();
      if (button.closest('dialog')) { closeDialogs(); openDialog("v-wallet"); }
      toast("Voucher ditambahkan untuk preview saja.");
    }
    if (button.dataset.demoUse) {
      const voucher = samples.find((item) => item.id === button.dataset.demoUse);
      toast(`${voucher.code}: contoh memilih voucher. Total pesanan preview tetap memakai skenario AYAMHEMAT.`);
    }
    if (button.dataset.ticketDetail) {
      if (customerPreview) {
        const voucher = samples.find((item) => item.id === button.dataset.ticketDetail);
        $('[data-detail-content]').innerHTML = `<div class="v-voucher-terms"><h3>${esc(voucher.benefit)}</h3><span class="v-ticket__code">${esc(voucher.code)}</span><p>${esc(voucher.terms)}</p><p class="v-fineprint">Data dan waktu pada preview adalah contoh.</p><button class="v-outline-button" type="button" data-open-wallet>${icon("chevron-left")}Kembali ke voucher</button></div>`;
        openDialog("v-detail", button);
      } else {
        const details = button.closest('.v-ticket').querySelector('details'); details.open = !details.open;
        button.setAttribute('aria-expanded', String(details.open));
      }
    }
    if (button.dataset.historyDetail) {
      const used = button.dataset.historyDetail === "used";
      $('[data-detail-content]').innerHTML = `<span class="v-pill">${used ? "Terpakai" : "Kedaluwarsa"}</span><h3 style="margin-top:18px">${used ? "AYAMHEMAT" : "SIOMAY3"}</h3><p>${used ? "Potongan Rp8.000 untuk 2 pack Siomay Ayam. Pesanan CONTOH-1012-01 · Contoh waktu: 12 Oktober, 10.25." : "Voucher tidak dipakai sampai masa aktifnya berakhir. Jatah klaim tidak kembali."}</p>${used ? `<button class="v-outline-button" type="button" data-demo-reopen>${icon("whatsapp")}Buka ulang pesan WhatsApp</button>` : ""}<p class="v-fineprint">Riwayat ini adalah data contoh.</p>`;
      openDialog("v-detail", button);
    }
    if (button.hasAttribute('data-demo-reopen')) toast("Contoh membuka ulang pesanan yang sama. Tidak mengirim pesan atau memakai voucher lagi.");
    if (button.hasAttribute('data-enter-admin')) { $('[data-admin-login]').hidden = true; $('[data-admin-shell]').hidden = false; switchAdmin("overview"); }
    if (button.hasAttribute('data-leave-admin')) { $('[data-admin-shell]').hidden = true; $('[data-admin-login]').hidden = false; $('[data-enter-admin]').focus(); }
    if (button.dataset.adminNav) switchAdmin(button.dataset.adminNav);
    if (button.hasAttribute('data-reset-draft')) resetDraftEdit();
    if (button.dataset.editDraft !== undefined) {
      const index = Number(button.dataset.editDraft), draft = drafts[index];
      editingDraft = index;
      Object.entries(draft).forEach(([name, value]) => { const node = document.getElementById(name); if (node) node.value = value; });
      $$('[name="product"]').forEach((node) => { node.checked = draft.product.includes(node.value); });
      updateFormFields(); updateSimulation();
      $('[data-add-draft]').textContent = "Simpan perubahan rancangan";
      $('[data-reset-draft]').hidden = false;
      $('#voucher-name').focus();
    }
    if (button.dataset.deleteDraft !== undefined) { drafts.splice(Number(button.dataset.deleteDraft), 1); resetDraftEdit(); renderDrafts(); }
    if (button.hasAttribute('data-generate-demo')) {
      drafts.forEach((draft) => {
        const count = Number(draft['voucher-code-count']);
        for (let i = 0; i < count; i++) {
          const serial = samples.length + 1;
          const code = draft['voucher-code-mode'] === "manual" ? draft['voucher-code'].toUpperCase() : `DEMO-${String(serial).padStart(3, "0")}`;
          samples.push({ id: `draft-${serial}`, code, name: draft['voucher-name'], benefit: benefitFor(draft), description: draft['voucher-type'].startsWith('shipping') ? `Wilayah ${draft['voucher-region']}` : `Maksimal ${draft['voucher-max-pack']} pack · Data rancangan contoh`, type: draft['voucher-type'].startsWith('shipping') ? "shipping" : "product", quota: Number(draft['voucher-quota']), claimed: 0, used: 0, status: "active", duration: `${draft['voucher-duration']} ${draft['voucher-duration-unit']} setelah klaim`, time: "Contoh timer", terms: draft['voucher-description'] || "Voucher rancangan contoh. Tidak berlaku di checkout sebenarnya." });
        }
      });
      drafts.length = 0; resetDraftEdit(); renderDrafts(); renderAdminVouchers(); switchAdmin("vouchers");
      toast("Kode contoh dibuat di preview saja. Refresh akan menghapusnya.");
    }
    if (button.dataset.adminDetail) {
      const voucher = samples.find((item) => item.id === button.dataset.adminDetail);
      $('[data-detail-content]').innerHTML = `<h3>${esc(voucher.name)}</h3><span class="v-ticket__code">${esc(voucher.code)} · Penerbitan contoh ${esc(voucher.id)}</span><p style="margin-top:16px">${esc(voucher.benefit)}<br>${esc(voucher.description)}<br>${esc(voucher.duration)}</p><p>${esc(voucher.terms)}</p><div class="v-totals"><div><span>Sudah klaim</span><strong>${voucher.claimed} / ${voucher.quota}</strong></div><div><span>Terpakai</span><strong>${voucher.used}</strong></div></div><p class="v-fineprint">Setiap penerbitan kode punya riwayat sendiri. Data ini adalah contoh.</p>`;
      openDialog("v-detail", button);
    }
    if (button.dataset.pauseVoucher) { pausedId = button.dataset.pauseVoucher; openDialog("v-pause", button); }
    if (button.hasAttribute('data-confirm-pause')) {
      const voucher = samples.find((item) => item.id === pausedId);
      if (voucher) { voucher.status = "paused"; renderAdminVouchers(); }
      closeDialogs(); toast("Klaim baru pada voucher contoh dihentikan. Hak pemilik sebelumnya tetap berlaku.");
    }
    if (button.hasAttribute('data-copy-report')) copyText("LAPORAN VOUCHER CONTOH — BUKAN KODE AKTIF\n" + samples.map((voucher) => `${voucher.code} | ${voucher.benefit} | ${voucher.description} | ${voucher.duration} | Klaim ${voucher.claimed}/${voucher.quota} | ${voucher.status}`).join("\n"));
    if (button.hasAttribute('data-export-report')) {
      const csvCell = (value) => '"' + String(value).replaceAll('"', '""') + '"';
      const csv = [["DATA CONTOH", "Nama", "Manfaat", "Syarat", "Masa aktif", "Kuota", "Diklaim", "Terpakai", "Status"], ...samples.map((voucher) => [voucher.code, voucher.name, voucher.benefit, voucher.description, voucher.duration, voucher.quota, voucher.claimed, voucher.used, voucher.status])].map((row) => row.map(csvCell).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement('a'); link.href = url; link.download = "contoh-voucher-busipit.csv"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("CSV contoh diunduh. Tidak berisi voucher sungguhan.");
    }
  });
});
