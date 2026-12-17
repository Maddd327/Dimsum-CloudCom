"use strict";

document.addEventListener("DOMContentLoaded", () => {
  if (!window.BUSIPIT_LAB) return;
  const api = window.BusipitVouchers.api;
  const navigation = document.querySelector(".v-admin-sidebar nav");
  const workspace = document.querySelector(".v-admin-workspace");
  const orderLabels = { received: "Diterima", processing: "Diproses",
    ready: "Siap diambil atau dikirim", completed: "Selesai", cancelled: "Dibatalkan" };
  const paymentLabels = { review: "Menunggu verifikasi", verified: "Pembayaran tercatat",
    rejected: "Bukti perlu diperiksa ulang", unpaid: "Belum dibayar" };
  const money = value => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR",
    maximumFractionDigits: 0 }).format(value);
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const button = (text, action) => {
    const element = node("button", text, "v-outline-button");
    element.type = "button";
    element.addEventListener("click", action);
    return element;
  };
  function panel(name, title, load) {
    const section = node("section", "", "v-stack");
    section.dataset.adminPanel = name;
    section.hidden = true;
    section.append(node("h1", title));
    workspace.append(section);
    const tab = button(title, load);
    tab.dataset.adminNav = name;
    navigation.append(tab);
    return section;
  }

  function setupOrders(name, title, payments) {
    const section = panel(name, title, () => load(true));
    const search = node("input");
    search.type = "search";
    search.setAttribute("aria-label", "Cari nomor pesanan, nama, atau telepon");
    search.placeholder = "Cari nomor pesanan, nama, atau telepon";
    const filter = node("form", "", "v-actions");
    const submit = node("button", "Cari", "button button--dark");
    submit.type = "submit";
    filter.append(search, submit);
    filter.addEventListener("submit", event => { event.preventDefault(); load(true); });
    const feedback = node("p");
    feedback.setAttribute("role", "status");
    const list = node("div", "", "v-stack");
    const more = button("Berikutnya", () => { offset += 30; load(false); });
    const back = button("Sebelumnya", () => { offset -= 30; load(false); });
    const pages = node("div", "", "v-actions");
    pages.append(back, more);
    section.append(filter, feedback, list, pages);
    let offset = 0;
    let sequence = 0;

    async function load(reset) {
      if (reset) offset = 0;
      const current = ++sequence;
      feedback.textContent = "Memuat pesanan…";
      back.hidden = more.hidden = true;
      try {
        const { orders, total } = await api("labOrders", { search: search.value, offset });
        if (current !== sequence) return;
        list.replaceChildren(...orders.map(renderOrder));
        feedback.textContent = total ? `${offset + 1}–${offset + orders.length} dari ${total} pesanan` : "Belum ada pesanan.";
        back.hidden = offset === 0;
        more.hidden = offset + orders.length >= total;
      } catch (error) {
        if (current === sequence) { list.replaceChildren(); feedback.textContent = error.message; }
      }
    }

    function renderOrder(order) {
      const card = node("article", "", "v-card");
      card.append(node("h2", order.reference), node("p",
        `${order.customer.customerName} · ${order.customer.customerPhone} · ${order.method} · ${money(order.pricing.total)}`),
      node("p", `${orderLabels[order.fulfillment]} · ${paymentLabels[order.paymentStatus]}`));
      if (!payments) {
        const items = node("ul");
        order.pricing.items.forEach(item => items.append(node("li", `${item.qty} pack ${item.name}`)));
        card.append(items);
        const { pickup, address, note } = order.customer;
        card.append(node("p", pickup === "delivery" ? "Delivery: " + address : "Ambil sendiri"));
        if (note !== "-") card.append(node("p", note));
      }
      if (payments && order.proofId) {
        const link = node("a", "Buka bukti", "v-outline-button");
        link.href = "/lab-proof/" + order.proofId;
        link.target = "_blank";
        link.rel = "noopener";
        card.append(link);
      }
      const actions = node("div", "", "v-actions");
      const add = (label, field, value) => {
        const control = button(label, async () => {
          control.disabled = true;
          try {
            await api("labOrderChange", { id: order.id, field, value, expected: order[field] });
            await load(false);
          } catch (error) { feedback.textContent = error.message; }
          finally { control.disabled = false; }
        });
        actions.append(control);
      };
      if (!["cancelled", "completed"].includes(order.fulfillment)) {
        if (payments && order.paymentStatus !== "verified") {
          add(order.method === "COD" ? "Catat pembayaran COD" : "Verifikasi pembayaran", "paymentStatus", "verified");
          if (order.paymentStatus === "review") add("Minta cek ulang", "paymentStatus", "rejected");
        }
        if (!payments) {
          const next = { received: "processing", processing: "ready", ready: "completed" }[order.fulfillment];
          if (next && (order.paymentStatus === "verified" || (order.method === "COD" && next !== "completed"))) {
            add(orderLabels[next], "fulfillment", next);
          }
        }
      }
      if (order.events.length) {
        const details = node("details");
        details.append(node("summary", "Riwayat perubahan"));
        for (const event of order.events) {
          const labels = event.field === "paymentStatus" ? paymentLabels : orderLabels;
          details.append(node("p", `${new Date(event.at).toLocaleString("id-ID")} · ${labels[event.from]} → ${labels[event.to]}`));
        }
        card.append(details);
      }
      card.append(actions);
      return card;
    }
  }
  setupOrders("lab-orders", "Pesanan", false);
  setupOrders("lab-payments", "Pembayaran", true);

  const productsPanel = panel("lab-products", "Produk", loadProducts);
  const productsFeedback = node("p");
  productsFeedback.setAttribute("role", "status");
  const productSelect = node("select");
  productSelect.setAttribute("aria-label", "Pilih produk");
  const form = node("form", "", "v-card v-form-grid");
  const price = node("input"); price.type = "number"; price.min = "1"; price.max = "100000000";
  const availability = node("input"); availability.type = "checkbox";
  const variants = node("textarea"); variants.rows = 4;
  const field = (label, control) => {
    const row = node("label", "", "form-field");
    row.append(node("span", label), control);
    return row;
  };
  const save = node("button", "Simpan produk", "button button--dark"); save.type = "submit";
  form.append(field("Harga per pack (rupiah)", price), field("Tersedia untuk dipesan", availability),
    field("Varian, satu per baris", variants), save);
  productsPanel.append(productsFeedback, productSelect, form);
  let products = [];
  function showProduct() {
    const product = products.find(p => p.id === productSelect.value);
    form.hidden = !product;
    if (!product) return;
    price.value = product.price ?? "";
    availability.checked = product.available !== false && product.price > 0;
    variants.value = (product.variants || []).join("\n");
  }
  async function loadProducts() {
    productsFeedback.textContent = "";
    try {
      const { products: updated } = await api("labCatalog");
      const selected = productSelect.value;
      products = updated;
      productSelect.replaceChildren(...products.map(product => {
        const option = node("option", product.name);
        option.value = product.id;
        return option;
      }));
      if (products.some(product => product.id === selected)) productSelect.value = selected;
      showProduct();
    } catch (error) { productsFeedback.textContent = error.message; }
  }
  productSelect.addEventListener("change", showProduct);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const product = products.find(p => p.id === productSelect.value);
    if (!product) return;
    save.disabled = true;
    try {
      const { product: updated } = await api("labProduct", { id: product.id, revision: product.revision || 0,
        price: price.value === "" ? null : price.valueAsNumber, available: availability.checked,
        variants: variants.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean) });
      products = products.map(p => p.id === updated.id ? updated : p);
      showProduct();
      productsFeedback.textContent = "Produk tersimpan. Pelanggan mendapat pembaruan saat memuat ulang katalog.";
    } catch (error) { productsFeedback.textContent = error.message; }
    finally { save.disabled = false; }
  });

  const reports = panel("lab-reports", "Laporan", refreshReports);
  const reportStatus = node("p");
  reportStatus.setAttribute("role", "status");
  const reportList = node("div", "", "v-stack");
  const requestReport = button("Buat laporan", async () => {
    requestReport.disabled = true;
    try {
      const result = await fetch("/api/lab/reports", { method: "POST" });
      if (!result.ok) throw Error("Laporan belum bisa dibuat.");
      await refreshReports();
    } catch (error) { reportStatus.textContent = error.message; }
    finally { requestReport.disabled = false; }
  });
  reports.append(requestReport, button("Perbarui status", refreshReports), reportStatus, reportList);
  async function refreshReports() {
    try {
      const result = await fetch("/api/lab/reports", { cache: "no-store" });
      if (!result.ok) throw Error("Masuk sebagai admin untuk membuka laporan.");
      const jobs = await result.json();
      const labels = { queued: "Menunggu worker", running: "Dikerjakan", done: "Selesai", failed: "Gagal" };
      reportList.replaceChildren(...jobs.map(job => {
        const card = node("article", "", "v-card");
        card.append(node("h2", labels[job.status]), node("p", new Date(job.created_at).toLocaleString("id-ID")));
        if (job.status === "done") {
          for (const result of job.result) card.append(node("p",
            `${result.method}: ${result.orders} pesanan · ${result.paid} pembayaran tercatat · ${money(result.paid_total || 0)}`));
          if (!job.result.length) card.append(node("p", "Belum ada pesanan."));
        }
        return card;
      }));
      reportStatus.textContent = jobs.length ? "" : "Belum ada laporan.";
    } catch (error) { reportStatus.textContent = error.message; }
  }
});
