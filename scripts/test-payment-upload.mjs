import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));
const maxSelectedBytes = 10 * 1024 * 1024;
const maxUploadedBytes = 4 * 1024 * 1024;
const liveArgument = process.argv.find((argument) => argument.startsWith("--live="));
const liveOrigin = liveArgument ? new URL(liveArgument.slice(7)).origin : null;
const filterArgument = process.argv.find((argument) => argument.startsWith("--filter="));
const testFilter = filterArgument?.slice(9);
const artifacts = path.join(root, ".data", "upload-test-results");
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), "dimsum-upload-test-"));
const results = [];
const children = [];
let cdp;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, description, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error(`Timeout: ${description}`);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

class CDP {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result);
      } else {
        this.listeners.get(message.sessionId)?.(message);
      }
    });
  }
  call(method, params = {}, sessionId) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 60000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  async evaluate(sessionId, expression) {
    const result = await this.call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function pngChunk(type, data) {
  const kind = Buffer.from(type);
  let crc = 0xffffffff;
  for (const byte of kind) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, kind, data, checksum]);
}
function largePng() {
  const width = 1900;
  const height = 1600;
  const stride = width * 3 + 1;
  const pixels = Buffer.alloc(stride * height);
  let seed = 123456789;
  for (let row = 0; row < height; row += 1) {
    for (let column = 1; column < stride; column += 1) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      pixels[row * stride + column] = seed & 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels, { level: 1 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}
function pngAtSize(png, size) {
  const data = Buffer.alloc(size - png.length - 12, 120);
  Buffer.from("upload-test\0").copy(data);
  return Buffer.concat([png.subarray(0, -12), pngChunk("tEXt", data), png.subarray(-12)]);
}

const profiles = [
  { name: "desktop", width: 1440, height: 1000, mobile: false },
  { name: "mobile", width: 390, height: 844, mobile: true }
];
let localOrigin;
let localFetchOrigin;
let appSource;

function instrumentation(scenario) {
  return `(() => {
    window.__uploadTest = { wa: [], alerts: [], uploads: [], originalMetadataReads: 0, fileReads: 0 };
    if (!sessionStorage.getItem('uploadTestSeeded')) {
      localStorage.setItem('dimsumBusipitCartV1', JSON.stringify([{id:'rasa-crab',qty:1},{id:'siomay-nory',qty:1}]));
      sessionStorage.setItem('uploadTestSeeded','1');
    }
    window.alert = value => window.__uploadTest.alerts.push(value);
    window.confirm = () => true;
    window.open = value => { window.__uploadTest.wa.push(value); return {opener:null}; };
    const record = (transport, body) => {
      const isFile = body instanceof File;
      window.__uploadTest.uploads.push({transport,isFile,size:isFile ? null : body?.size,type:body?.type});
      if (isFile) throw new TypeError('Simulated Android file-provider upload failure');
    };
    const originalFetch = window.fetch.bind(window);
    window.fetch = (url, options) => {
      if (options?.method === 'POST' && /\\/(api\\/payment-proofs|upload-photo)$/.test(String(url))) record('fetch', options.body);
      return originalFetch(url, options);
    };
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method,url,...args) {
      this.__uploadUrl = method === 'POST' && /\\/(api\\/payment-proofs|upload-photo)$/.test(String(url));
      return originalOpen.call(this,method,url,...args);
    };
    const originalSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function(body) {
      if (this.__uploadUrl) record('xhr', body);
      return originalSend.call(this,body);
    };
    const originalRead = FileReader.prototype.readAsArrayBuffer;
    FileReader.prototype.readAsArrayBuffer = function(file) {
      window.__uploadTest.fileReads += 1;
      ${scenario.readFailure ? "throw new DOMException('Simulated unreadable gallery file', 'NotReadableError');" : "return originalRead.call(this,file);"}
    };
    ${scenario.poisonMetadata ? "for (const name of ['size','lastModified']) Object.defineProperty(File.prototype,name,{get(){window.__uploadTest.originalMetadataReads+=1;throw new Error('Original file snapshot metadata unavailable');}});" : ""}
    ${scenario.bitmapFailure ? "window.createImageBitmap = () => Promise.reject(new Error('Simulated bitmap decoder failure'));" : ""}
  })()`;
}

async function page(profile, scenario = {}, origin = localOrigin, overrideLiveScript = false) {
  const { browserContextId } = await cdp.call("Target.createBrowserContext");
  const { targetId } = await cdp.call("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await cdp.call("Target.attachToTarget", { targetId, flatten: true });
  const errors = [];
  const requests = [];
  let primaryCount = 0;
  cdp.listeners.set(sessionId, (event) => {
    if (event.method === "Runtime.exceptionThrown") errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text);
    if (event.method !== "Fetch.requestPaused") return;
    const { requestId, request } = event.params;
    const pathname = new URL(request.url).pathname;
    let action;
    if (overrideLiveScript && pathname === "/js/app.js") {
      action = cdp.call("Fetch.fulfillRequest", {
        requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/javascript; charset=utf-8" }, { name: "Cache-Control", value: "no-store" }],
        body: appSource.toString("base64")
      }, sessionId);
    } else if (request.method === "POST" && ["/api/payment-proofs", "/upload-photo"].includes(pathname)) {
      requests.push(pathname);
      if (pathname === "/api/payment-proofs") primaryCount += 1;
      if (scenario.fault === "all" || (scenario.fault === "primary" && pathname === "/api/payment-proofs") || (scenario.fault === "fetch" && primaryCount <= 2)) {
        action = cdp.call("Fetch.failRequest", { requestId, errorReason: "ConnectionFailed" }, sessionId);
      } else if (scenario.fault === "invalid-url" || scenario.fault === "invalid-json" || scenario.fault === "server" || (scenario.fault === "retry" && primaryCount === 1)) {
        const body = scenario.fault === "invalid-url" ? JSON.stringify({ url: "https://unexpected.example/proof" }) : "not-json";
        const status = scenario.fault === "server" ? 500 : scenario.fault === "retry" ? 503 : 201;
        action = cdp.call("Fetch.fulfillRequest", { requestId, responseCode: status, body: Buffer.from(body).toString("base64") }, sessionId);
      } else {
        action = cdp.call("Fetch.continueRequest", { requestId }, sessionId);
      }
    } else {
      action = cdp.call("Fetch.continueRequest", { requestId }, sessionId);
    }
    action.catch((error) => errors.push(error.message));
  });
  await cdp.call("Runtime.enable", {}, sessionId);
  await cdp.call("Page.enable", {}, sessionId);
  await cdp.call("Network.enable", {}, sessionId);
  await cdp.call("Emulation.setDeviceMetricsOverride", { width: profile.width, height: profile.height, deviceScaleFactor: profile.mobile ? 2 : 1, mobile: profile.mobile }, sessionId);
  await cdp.call("Emulation.setTouchEmulationEnabled", { enabled: profile.mobile }, sessionId);
  if (profile.mobile) await cdp.call("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36", platform: "Android" }, sessionId);
  await cdp.call("Page.addScriptToEvaluateOnNewDocument", { source: instrumentation(scenario) }, sessionId);
  await cdp.call("Fetch.enable", { patterns: [
    { urlPattern: "*/api/payment-proofs", requestStage: "Request" },
    { urlPattern: "*/upload-photo", requestStage: "Request" },
    ...(overrideLiveScript ? [{ urlPattern: "*/js/app.js", requestStage: "Request" }] : [])
  ] }, sessionId);
  await cdp.call("Page.navigate", { url: `${origin}/cart.html` }, sessionId);
  await until(() => cdp.evaluate(sessionId, "document.readyState === 'complete' && document.querySelector('[data-cart-list]')?.children.length === 2"), "checkout ready");
  return {
    sessionId, requests, errors, origin,
    evaluate: (expression) => cdp.evaluate(sessionId, expression),
    close: async () => { await cdp.call("Target.disposeBrowserContext", { browserContextId }); cdp.listeners.delete(sessionId); }
  };
}

async function selectFile(testPage, file) {
  const { root: document } = await cdp.call("DOM.getDocument", {}, testPage.sessionId);
  const { nodeId } = await cdp.call("DOM.querySelector", { nodeId: document.nodeId, selector: "#payment-proof" }, testPage.sessionId);
  await cdp.call("DOM.setFileInputFiles", { nodeId, files: [file] }, testPage.sessionId);
}

async function checkoutCase(profile, scenario, origin = localOrigin, overrideLiveScript = false) {
  const started = Date.now();
  const testPage = await page(profile, scenario, origin, overrideLiveScript);
  try {
    await testPage.evaluate(`(() => {
      const form = document.querySelector('[data-checkout-form]');
      form.elements.customerName.value = 'Uji otomatis';
      form.elements.customerPhone.value = '08000000000';
      form.elements.address.value = 'Alamat uji';
      form.elements.note.value = 'Tes upload; pesan WhatsApp tidak dikirim';
      form.elements.payment.value = ${JSON.stringify(scenario.cod ? "COD" : "QRIS")};
      form.elements.payment.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    assert.deepEqual(await testPage.evaluate("Array.from(document.querySelector('#payment').options).map(o=>o.value)"), ['QRIS','COD']);
    assert.equal(await testPage.evaluate("!!document.querySelector('#payment-proof')"), false, 'upload belongs to payment page');
    if (!scenario.cod) {
      await testPage.evaluate("document.querySelector('[data-checkout-form]').requestSubmit()");
      await until(() => testPage.evaluate("location.pathname.endsWith('/pembayaran.html') && document.readyState==='complete' && document.querySelector('[data-payment-content]')?.hidden===false"), "QRIS payment page ready");
      assert.equal(await testPage.evaluate("window.__uploadTest.wa.length"), 0, 'QRIS does not open WhatsApp before confirmation');
      assert.equal(await testPage.evaluate("!!document.querySelector('.mini-cart')"), false);
      assert.match((await testPage.evaluate("document.querySelector('[data-payment-total]').textContent")).replace(/\s/g,''), /74\.000/);
      assert.match(await testPage.evaluate("document.querySelector('[data-payment-shipping]').textContent"), /hanya total produk/);
      const qr=await testPage.evaluate("(async()=>{const img=document.querySelector('.payment-qris__image img');await img.decode();return {src:img.getAttribute('src'),width:img.naturalWidth,height:img.naturalHeight,fit:getComputedStyle(img).objectFit};})()");
      assert.equal(qr.src, 'assets/Pembayaran/QRIS.jpeg');assert.ok(qr.width>0&&qr.height>0);assert.equal(qr.fit,'contain');
      if (scenario.name === 'QRIS JPG') {
        const screenshot=await cdp.call('Page.captureScreenshot',{format:'png'},testPage.sessionId);
        await fs.writeFile(path.join(artifacts,`${profile.name}-payment.png`),Buffer.from(screenshot.data,'base64'));
      }
    }
    if (scenario.file && !scenario.cod) {
      await selectFile(testPage, path.join(temporary, scenario.file));
      if (scenario.replace) await selectFile(testPage, path.join(temporary, scenario.replace));
      if (!scenario.immediate) {
        await until(() => testPage.evaluate("/Foto siap|maksimal 10 MB|Format foto tidak|Foto tidak bisa/.test(document.querySelector('[data-payment-proof-status]').textContent)"), "photo read");
      }
    }
    let rejectedStatus;
    if (scenario.rejected) {
      rejectedStatus = await testPage.evaluate("document.querySelector('[data-payment-proof-status]').textContent");
      assert.match(rejectedStatus, scenario.readFailure ? /tidak bisa dibaca/ : scenario.file === "invalid.txt" ? /Format foto tidak/ : /maksimal 10 MB/);
      assert.equal(await testPage.evaluate("document.querySelector('#payment-proof').files.length"), 0);
    }
    if (scenario.cod) await testPage.evaluate("document.querySelector('#payment').value='COD';document.querySelector('#payment').dispatchEvent(new Event('change',{bubbles:true}))");
    await testPage.evaluate("document.querySelector('[data-payment-form], [data-checkout-form]').requestSubmit()");
    if (scenario.cartRefresh) {
      await testPage.evaluate("dispatchEvent(new StorageEvent('storage',{key:'dimsumBusipitCartV1'}))");
      assert.equal(await testPage.evaluate("document.querySelector('[data-checkout-button]').disabled"), true, "cart refresh must not unlock checkout during upload");
    }
    if (scenario.duplicate) await testPage.evaluate("document.querySelector('[data-payment-form]').requestSubmit()");
    await until(() => testPage.evaluate("window.__uploadTest.wa.length > 0"), "WhatsApp checkout", 45000);
    const state = await testPage.evaluate(`({
      ...window.__uploadTest,
      status:document.querySelector('[data-payment-proof-status]')?.textContent || '',
      disabled:document.querySelector('[data-checkout-button]').disabled,
      button:document.querySelector('[data-checkout-button]').textContent,
      proofHidden:!document.querySelector('[data-payment-proof-field]') || document.querySelector('[data-payment-proof-field]').hidden,
      overflow:document.documentElement.scrollWidth > window.innerWidth + 1
    })`);
    assert.equal(state.wa.length, 1, "checkout should open WhatsApp once");
    assert.equal(state.disabled, false, "checkout button must recover");
    assert.equal(state.overflow, false, "viewport must not overflow horizontally");
    assert.equal(state.originalMetadataReads, 0, "must not read the original Android file metadata");
    assert.deepEqual(testPage.errors, [], "no uncaught JavaScript errors");
    const message = new URL(state.wa[0]).searchParams.get("text");
    assert.match(message, /Siomay Crab/);
    assert.match(message, /Siomay Nori/);
    assert.match(message.replace(/\s/g, ""), /TotalProduk:Rp74\.000/);
    assert.match(message, /DAFTAR PESANAN/);
    assert.equal(message.includes("�"), false, "WhatsApp encoding must stay intact");
    const proofUrl = message.match(/Bukti pembayaran: (https?:\/\/\S+)/)?.[1];
    let proofSize;
    let proofType;
    if (scenario.success) {
      assert.ok(proofUrl, "proof URL must be included in WhatsApp");
      assert.equal(new URL(proofUrl).origin, origin);
      assert.match(new URL(proofUrl).pathname, /^\/proof\/[a-f0-9]{48}$/);
      assert.ok(state.uploads.length >= 1);
      for (const upload of state.uploads) {
        assert.equal(upload.isFile, false, "send the memory snapshot, not the gallery File");
        assert.ok(upload.size > 0 && upload.size <= maxUploadedBytes);
      }
      const fetchUrl = liveOrigin && origin === liveOrigin ? proofUrl : new URL(new URL(proofUrl).pathname, localFetchOrigin).href;
      const response = await fetch(fetchUrl);
      assert.equal(response.status, 200, "proof link must be accessible");
      proofType = response.headers.get("content-type");
      const stored = Buffer.from(await response.arrayBuffer());
      proofSize = stored.length;
      if (!scenario.large) assert.deepEqual(stored, await fs.readFile(path.join(temporary, scenario.replace || scenario.file)), "small photo must remain intact");
      else {
        assert.ok(proofSize < maxSelectedBytes && proofSize <= maxUploadedBytes);
        assert.match(proofType, /image\/jpeg/);
      }
      const dimensions = await testPage.evaluate(`(async () => {
        const image = new Image();
        image.src = ${JSON.stringify(proofUrl)};
        await new Promise((resolve,reject) => {image.onload=resolve;image.onerror=reject});
        return {width:image.naturalWidth,height:image.naturalHeight};
      })()`);
      assert.ok(dimensions.width > 0 && dimensions.height > 0, "stored proof must decode as an image");
      if (scenario.large) assert.ok(Math.max(dimensions.width, dimensions.height) <= 2200);
      if (scenario.fault === "primary") assert.ok(testPage.requests.includes("/upload-photo"), "backup address must be used");
      if (scenario.fault === "fetch") assert.ok(state.uploads.some((upload) => upload.transport === "xhr"), "XHR backup must be used");
      if (scenario.duplicate) assert.equal(testPage.requests.length, 1, "repeat submit must not duplicate upload");
      if (scenario.large && !overrideLiveScript) {
        await testPage.evaluate("document.querySelector('[data-payment-proof-field]').scrollIntoView({block:'center',behavior:'instant'});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const screenshot = await cdp.call("Page.captureScreenshot", { format: "png" }, testPage.sessionId);
        await fs.writeFile(path.join(artifacts, `${profile.name}-10mb.png`), Buffer.from(screenshot.data, "base64"));
      }
    } else {
      assert.equal(proofUrl, undefined);
      if (scenario.manual) assert.match(message, /Mohon lampirkan foto langsung/);
      else assert.equal(testPage.requests.length, 0, "optional/invalid/COD proof must not upload");
    }
    if (scenario.cod) assert.equal(state.proofHidden, true);
    return { name: `${overrideLiveScript ? "live API + new frontend / " : ""}${profile.name} / ${scenario.name}`, passed: true, sourceBytes: scenario.file ? (await fs.stat(path.join(temporary, scenario.file))).size : 0, uploadedBytes: proofSize, proofType, attempts: testPage.requests.length, durationMs: Date.now() - started, rejectedStatus };
  } finally {
    await testPage.close();
  }
}

async function regression(profile) {
  const testPage = await page(profile);
  try {
    await testPage.evaluate("localStorage.setItem('dimsumBusipitCartV1','[]')");
    await cdp.call("Page.navigate", { url: `${localOrigin}/katalog.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("document.readyState === 'complete' && !!document.querySelector('[data-add-product]')"), "catalog ready");
    await testPage.evaluate(`(() => {
      const search=document.querySelector('[data-product-search]');
      search.value='keju lumer';search.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    assert.equal(await testPage.evaluate("document.querySelectorAll('[data-add-product]').length"), 1);
    await testPage.evaluate("document.querySelector('[data-add-product=\"keju-lumer\"]').click();document.querySelector('[data-clear-search]').click();document.querySelector('[data-add-product=\"pangsit-udang\"]').click()");
    await cdp.call("Page.navigate", { url: `${localOrigin}/cart.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("document.readyState === 'complete' && !!document.querySelector('[data-quantity-action]')"), "cart ready");
    assert.match((await testPage.evaluate("document.querySelector('[data-cart-total]').textContent")).replace(/\s/g, ""), /79\.000/);
    await testPage.evaluate("const increase=document.querySelector('[data-quantity-action=\"increase\"][data-product-id=\"keju-lumer\"]');increase.focus();increase.click()");
    assert.equal(await testPage.evaluate("document.activeElement.dataset.productId"), "keju-lumer", "quantity focus survives cart update");
    assert.equal(await testPage.evaluate("document.activeElement.dataset.quantityAction"), "increase");
    assert.match((await testPage.evaluate("document.querySelector('[data-cart-total]').textContent")).replace(/\s/g, ""), /129\.000/);
    await testPage.evaluate("const remove=document.querySelector('[data-remove-product=\"pangsit-udang\"]');remove.focus();remove.click()");
    assert.equal(await testPage.evaluate("document.activeElement.dataset.productId"), "keju-lumer", "removed product moves focus to remaining cart controls");
    assert.match((await testPage.evaluate("document.querySelector('[data-cart-total]').textContent")).replace(/\s/g, ""), /100\.000/);
    await testPage.evaluate("document.querySelector('[data-clear-cart]').focus();document.querySelector('[data-clear-cart]').click()");
    assert.equal(await testPage.evaluate("document.querySelector('[data-cart-empty]').hidden"), false);
    assert.equal(await testPage.evaluate("document.querySelector('[data-checkout-button]').disabled"), true);
    assert.equal(await testPage.evaluate("document.activeElement.closest('[data-cart-empty]')!==null"), true, "empty cart returns focus to shopping link");
    await cdp.call("Page.navigate", { url: `${localOrigin}/katalog.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("document.querySelectorAll('[data-product-grid] .product-card').length===39"), "updated catalog ready");
    const newProducts = ["bola-ikan", "bola-rambutan", "mozzarella", "siomay-udang", "sosis-solo", "triangelkocoi"];
    for (const id of newProducts) {
      await testPage.evaluate(`(() => {
        const product=DIMSUM_DATA.products.find(p=>p.id===${JSON.stringify(id)});
        const search=document.querySelector('[data-product-search]');
        search.value=product.name;search.dispatchEvent(new Event('input',{bubbles:true}));
        document.querySelector('[data-add-product="${id}"]').click();
      })()`);
      assert.ok((await testPage.evaluate("Array.from(document.querySelectorAll('[data-product-grid] [data-add-product]')).map(button=>button.dataset.addProduct)")).includes(id), 'search returns the selected product');
      if (id === 'mozzarella') assert.deepEqual(await testPage.evaluate("Array.from(document.querySelectorAll('[data-product-grid] [data-add-product]')).map(button=>button.dataset.addProduct)"), ['keju-lumer','mozzarella'], 'ingredient search also finds Keju Lumer');
      if (id === 'bola-ikan') {
        assert.equal(await testPage.evaluate('document.querySelector(\'[data-add-product="bola-ikan"]\').disabled'),true);
        await testPage.evaluate('document.querySelector(\'[data-add-product="bola-ikan"]\').dispatchEvent(new MouseEvent("click",{bubbles:true}))');
        assert.equal(await testPage.evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).some(i=>i.id==='bola-ikan')"),false);
      } else assert.match(await testPage.evaluate(`document.querySelector('[data-product-selection="${id}"]').textContent`), /1 di keranjang/);
    }
    await testPage.evaluate("document.querySelector('[data-clear-search]').click();document.querySelector('[data-add-product=\"pangsit-udang\"]').click()");
    for (const flavor of ['Ragout Creamy','Ayam Spicy Lava']) {
      await testPage.evaluate('document.querySelector(\'[data-add-product="risoles"]\').click()');
      await testPage.evaluate(`document.querySelector('[name="variant"][value="${flavor}"]').click();document.querySelector('[data-variant-form]').requestSubmit()`);
    }
    await cdp.call("Page.navigate", { url: `${localOrigin}/cart.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("document.querySelectorAll('[data-cart-list] .cart-item').length===8"), "available products in checkout");
    assert.match((await testPage.evaluate("document.querySelector('[data-cart-total]').textContent")).replace(/\s/g,""), /219\.000/);
    assert.match((await testPage.evaluate("document.querySelector('[data-cart-reseller-summary]').textContent")).replace(/\s/g,""), /242\.000.*23\.000/);
    assert.equal(await testPage.evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).length"), 8);
    assert.equal(await testPage.evaluate("JSON.parse(localStorage.getItem('dimsumBusipitCartV1')).filter(item=>item.id==='risoles').length"), 2);
    await testPage.evaluate(`(() => {
      const form=document.querySelector('[data-checkout-form]');
      form.elements.customerName.value='Uji katalog baru';
      form.elements.customerPhone.value='08000000000';
      form.elements.address.value='Alamat uji';form.elements.payment.value='COD';form.requestSubmit();
    })()`);
    await until(() => testPage.evaluate("window.__uploadTest.wa.length > 0"), "COD server confirmation");
    const wa=await testPage.evaluate("window.__uploadTest.wa");assert.equal(wa.length,1);
    const message=new URL(wa[0]).searchParams.get('text');
    for(const name of ['Bola Rambutan','Mozzarella','Siomay Udang','Pangsit Udang','Sosis Solo','Triangelkocoi','Risoles — Ragout Creamy','Risoles — Ayam Spicy Lava'])assert.ok(message.includes(name));
    assert.match(message.replace(/\s/g,''), /TotalProduk:Rp219\.000/);
    assert.match(message.replace(/\s/g,''), /Diskonreseller\(8pack\):-Rp23\.000/);
    assert.doesNotMatch(message, /Bola Ikan|NaN|Total Produk: --/);
    await testPage.evaluate("localStorage.setItem('dimsumBusipitCartV1',JSON.stringify([{id:'bola-ikan',qty:2},{id:'risoles',qty:1},{id:'risoles',variant:'Rasa tidak terdaftar',qty:1},{id:'produk-hilang',qty:1}]))");
    await cdp.call("Page.navigate", { url: `${localOrigin}/katalog.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("document.querySelectorAll('[data-product-grid] .product-card').length===39"), "invalid flavor cart migration in catalog");
    assert.equal(await testPage.evaluate("document.querySelector('.mini-cart').hidden"), true);
    assert.equal(await testPage.evaluate("localStorage.getItem('dimsumBusipitCartV1')"), '[]');
    await cdp.call("Page.navigate", { url: `${localOrigin}/cart.html` }, testPage.sessionId);
    await until(() => testPage.evaluate("!!document.querySelector('[data-cart-empty]') && document.querySelector('[data-cart-empty]').hidden===false"), "invalid-only cart stays empty");
    assert.equal(await testPage.evaluate("document.querySelector('[data-checkout-button]').disabled"), true);
    assert.equal(testPage.requests.length,0,'checkout without optional proof stays valid');
    assert.deepEqual(testPage.errors, []);
    return { name: `${profile.name} / catalog, cart totals, focus/remove, updated prices, Risoles flavors and distinct Siomay/Pangsit checkout`, passed: true };
  } finally {
    await testPage.close();
  }
}

async function checkoutValidation(profile) {
  const testPage = await page(profile);
  try {
    for (const blankField of ["customerName", "customerPhone", "address"]) {
      await testPage.evaluate(`(() => {
        const form=document.querySelector('[data-checkout-form]');
        form.elements.customerName.value='  Uji pelanggan  ';
        form.elements.customerPhone.value='  08000000000  ';
        form.elements.address.value='  Alamat uji  ';
        form.elements[${JSON.stringify(blankField)}].value='   ';
        form.requestSubmit();
      })()`);
      assert.equal(await testPage.evaluate("window.__uploadTest.wa.length"), 0, "whitespace-only " + blankField + " must block checkout");
      assert.equal(await testPage.evaluate(`document.querySelector('[data-checkout-form]').elements[${JSON.stringify(blankField)}].validity.valueMissing`), true);
    }
    await testPage.evaluate(`(() => {
      const form=document.querySelector('[data-checkout-form]');
      form.elements.customerName.value='  Uji pelanggan  ';
      form.elements.customerPhone.value='  08000000000  ';
      form.elements.payment.value='COD';
      const pickup=form.querySelector('[name="pickup"][value="pickup"]');
      pickup.checked=true;pickup.dispatchEvent(new Event('change',{bubbles:true}));
      form.requestSubmit();
    })()`);
    await until(() => testPage.evaluate("window.__uploadTest.wa.length > 0"), "COD server confirmation");
    const wa = await testPage.evaluate("window.__uploadTest.wa");
    assert.equal(wa.length, 1, "pickup without address and optional proof remains valid");
    const message = new URL(wa[0]).searchParams.get("text");
    assert.match(message, /Nama: Uji pelanggan\nNomor HP: 08000000000\nPengambilan: Ambil sendiri\nAlamat: -/);
    assert.equal(testPage.requests.length, 0);
    assert.deepEqual(testPage.errors, []);
    return {name: `${profile.name} / required fields reject spaces, trimmed customer data, pickup without address`, passed: true};
  } finally {
    await testPage.close();
  }
}

async function record(test) {
  try {
    const result = await test();
    results.push(result);
    console.log(`PASS ${result.name}${result.uploadedBytes ? ` (${result.sourceBytes} -> ${result.uploadedBytes} bytes)` : ""}`);
  } catch (error) {
    results.push({ name: test.testName || "test", passed: false, error: error.stack });
    console.log(`FAIL ${test.testName || "test"}: ${error.message}`);
  }
}

try {
  await fs.mkdir(artifacts, { recursive: true });
  execFileSync(process.execPath, [path.join(root, "build.js")], { cwd: root, stdio: "inherit" });
  const site = path.join(temporary, "site");
  await fs.cp(path.join(root, "dist"), site, { recursive: true });
  await fs.copyFile(path.join(root, "server.js"), path.join(site, "server.js"));
  await fs.cp(path.join(root, "backend"), path.join(site, "backend"), { recursive: true });
  await fs.cp(path.join(root, "migrations"), path.join(site, "migrations"), { recursive: true });
  await fs.symlink(path.join(root, "node_modules"), path.join(site, "node_modules"));
  appSource = await fs.readFile(path.join(site, "js", "app.js"));
  const serverPort = await freePort();
  localOrigin = `http://dimsum.test:${serverPort}`;
  localFetchOrigin = `http://127.0.0.1:${serverPort}`;
  const server = spawn(process.execPath, [path.join(site, "server.js")], { env: { ...process.env, DATABASE_URL: "", VOUCHER_LOCAL_DB: path.join(temporary, "test-vouchers"), VOUCHER_SESSION_SECRET: "isolated-upload-test-key-at-least-32-characters", PORT: String(serverPort), HOST: "127.0.0.1", PROOF_STORAGE_DIR: path.join(temporary, "proofs") }, stdio: "ignore" });
  children.push(server);
  await until(async () => { try { return (await fetch(`${localFetchOrigin}/cart.html`)).ok; } catch { return false; } }, "local server startup");
  let browser = process.env.UPLOAD_TEST_BROWSER;
  if (!browser) for (const name of ["chromium", "chromium-browser", "google-chrome", "brave"]) {
    try { browser = execFileSync("which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); break; } catch { /* Try the next installed Chromium browser. */ }
  }
  assert.ok(browser, "Chromium/Chrome/Brave is required; set UPLOAD_TEST_BROWSER to its executable path");
  const browserPort = await freePort();
  children.push(spawn(browser, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--no-proxy-server", "--host-resolver-rules=MAP dimsum.test 127.0.0.1", `--remote-debugging-port=${browserPort}`, `--user-data-dir=${path.join(temporary, "browser")}`, "about:blank"], { stdio: "ignore" }));
  const info = await until(async () => { try { return await (await fetch(`http://127.0.0.1:${browserPort}/json/version`)).json(); } catch { return false; } }, "browser startup");
  const socket = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  cdp = new CDP(socket);

  const fixturePage = await page(profiles[0]);
  const receiptImages = await fixturePage.evaluate(`(() => {
    const canvas=document.createElement('canvas');canvas.width=600;canvas.height=900;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,600,900);
    ctx.fillStyle='#123';ctx.font='bold 32px sans-serif';ctx.fillText('CONTOH BUKTI UJI',45,85);
    ctx.font='26px sans-serif';['Bukan pembayaran nyata','Status: berhasil','Nominal: Rp 74.000','Kode: TEST-10MB'].forEach((line,i)=>ctx.fillText(line,45,170+i*70));
    return Object.fromEntries(['png','jpeg','webp'].map(type=>[type,canvas.toDataURL('image/'+type)]));
  })()`);
  await fixturePage.close();
  for (const [type, url] of Object.entries(receiptImages)) await fs.writeFile(path.join(temporary, `receipt.${type === "jpeg" ? "jpg" : type}`), Buffer.from(url.split(",")[1], "base64"));
  const png = largePng();
  await fs.writeFile(path.join(temporary, "exact-10mb.png"), pngAtSize(png, maxSelectedBytes));
  await fs.writeFile(path.join(temporary, "over-10mb.png"), pngAtSize(png, maxSelectedBytes + 1));
  await fs.writeFile(path.join(temporary, "invalid.txt"), "This is not a payment proof image.");

  const common = [
    { name: "QRIS JPG", file: "receipt.jpg", success: true },
    { name: "QRIS PNG", file: "receipt.png", payment: "QRIS", success: true },
    { name: "QRIS WebP", file: "receipt.webp", payment: "QRIS", success: true },
    { name: "exact 10 MB, immediate checkout, duplicate click", file: "exact-10mb.png", large: true, immediate: true, duplicate: true, success: true },
    { name: "cart refresh during upload keeps duplicate checkout locked", file: "exact-10mb.png", large: true, immediate: true, duplicate: true, cartRefresh: true, success: true },
    { name: "QRIS without optional proof" },
    { name: "QRIS without optional proof, duplicate click", duplicate: true },
    { name: "COD direct WhatsApp without payment page", cod: true },
    { name: "over 10 MB rejected, order continues", file: "over-10mb.png", rejected: true },
    { name: "invalid file rejected, order continues", file: "invalid.txt", rejected: true },
    { name: "gallery metadata unavailable", file: "receipt.jpg", poisonMetadata: true, success: true },
    { name: "10 MB bitmap decoder fallback", file: "exact-10mb.png", bitmapFailure: true, large: true, success: true },
    { name: "reselected photo replaces previous file", file: "receipt.png", replace: "receipt.webp", success: true },
    { name: "unreadable gallery file, order continues", file: "receipt.jpg", readFailure: true, rejected: true },
    { name: "fetch fails, XHR succeeds", file: "receipt.png", fault: "fetch", success: true },
    { name: "primary URL fails, backup URL succeeds", file: "receipt.png", fault: "primary", success: true },
    { name: "503 response retries successfully", file: "receipt.png", fault: "retry", success: true },
    { name: "all upload paths fail, manual WA proof", file: "receipt.png", fault: "all", manual: true },
    { name: "server failure, manual WA proof", file: "receipt.png", fault: "server", manual: true },
    { name: "invalid server URL, manual WA proof", file: "receipt.png", fault: "invalid-url", manual: true },
    { name: "invalid server JSON, manual WA proof", file: "receipt.png", fault: "invalid-json", manual: true }
  ];
  for (const profile of profiles) {
    for (const scenario of common) {
      if (testFilter && !scenario.name.includes(testFilter)) continue;
      const test = () => checkoutCase(profile, scenario);
      test.testName = `${profile.name} / ${scenario.name}`;
      await record(test);
    }
    if (!testFilter) {
      const test = () => regression(profile);
      test.testName = `${profile.name} / cart regression`;
      await record(test);
      const validation = () => checkoutValidation(profile);
      validation.testName = `${profile.name} / checkout validation`;
      await record(validation);
    }
  }

  if (!testFilter) await record(async () => {
    const { default: upload, config } = await import(path.join(root, "netlify/functions/upload-proof.mjs"));
    assert.deepEqual(config.path, ["/api/payment-proofs", "/upload-photo"]);
    assert.equal((await upload(new Request("https://example.test/api/payment-proofs"))).status, 405);
    assert.equal((await upload(new Request("https://example.test/api/payment-proofs", { method: "POST", body: "not-an-image" }))).status, 415);
    assert.equal((await upload(new Request("https://example.test/api/payment-proofs", { method: "POST", body: new Uint8Array(maxUploadedBytes + 1) }))).status, 413);
    assert.equal((await fetch(`${localFetchOrigin}/api/payment-proofs`, { method: "POST", body: await fs.readFile(path.join(temporary, "exact-10mb.png")) })).status, 413);
    assert.equal((await fetch(`${localFetchOrigin}/proof/${"0".repeat(48)}`)).status, 404);
    return { name: "backend formats, payload limits, alternate route, missing proof", passed: true };
  });

  if (liveOrigin) for (const profile of profiles) for (const scenario of common.filter(scenario => ["QRIS JPG", "exact 10 MB, immediate checkout, duplicate click", "gallery metadata unavailable"].includes(scenario.name))) {
    if (testFilter && !scenario.name.includes(testFilter)) continue;
    const test = () => checkoutCase(profile, scenario, liveOrigin, true);
    test.testName = `live API + new frontend / ${profile.name} / ${scenario.name}`;
    await record(test);
  }
} catch (error) {
  results.push({ name: "test runner", passed: false, error: error.stack });
  console.error(error.message);
} finally {
  cdp?.socket.close();
  await Promise.all(children.map(async (child) => {
    if (child.exitCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), delay(2000)]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }));
  await fs.rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  const report = {
    testedAt: new Date().toISOString(),
    mobileMode: "Chromium Android UA, touch, 390x844 viewport; not a physical Android device",
    liveMode: liveOrigin ? "Current local frontend injected into live page; synthetic proofs sent to the existing live Netlify API, WhatsApp messages intercepted" : null,
    passed: results.filter((result) => result.passed).length,
    failed: results.filter((result) => !result.passed).length,
    results
  };
  await fs.mkdir(artifacts, { recursive: true });
  const reportFile = path.join(artifacts, testFilter ? "report-filtered.json" : "report.json");
  await fs.writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
  console.log(`${report.passed} passed, ${report.failed} failed. Report: ${reportFile}`);
  if (report.failed) process.exitCode = 1;
}
