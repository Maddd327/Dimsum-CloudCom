"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { isIP } = require("node:net");

const root = __dirname;
const storage = path.resolve(process.env.PROOF_STORAGE_DIR || path.join(root, ".data/payment-proofs"));
const port = Number(process.env.PORT || 5500);
const labInstance = process.env.BUSIPIT_LAB_INSTANCE;
let labJobs;
if (labInstance && (!process.env.DATABASE_URL || !process.env.PROOF_STORAGE_DIR ||
    (process.env.VOUCHER_SESSION_SECRET || "").length < 32)) {
  throw Error("Lab memerlukan PostgreSQL, penyimpanan bukti, dan kunci sesi bersama.");
}
if (labInstance && !new URL(process.env.DATABASE_URL).pathname.startsWith("/voucher_qa_")) {
  throw Error("Aplikasi lab hanya dapat memakai database voucher_qa_.");
}
const maxProofBytes = 4 * 1024 * 1024;
const proofLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const liveServerOrigins = new Set(["http://127.0.0.1:5500", "http://localhost:5500"]);

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2"
};

function respond(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

function imageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: ".jpg", mime: "image/jpeg" };
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { extension: ".png", mime: "image/png" };
  }
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { extension: ".webp", mime: "image/webp" };
  }
  return null;
}

async function uploadProof(req, res) {
  if (Number(req.headers["content-length"]) > maxProofBytes) {
    respond(res, 413, "Foto maksimal 4 MB.");
    return;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= maxProofBytes) chunks.push(chunk);
  }
  if (size === 0 || size > maxProofBytes) {
    respond(res, 413, "Foto maksimal 4 MB.");
    return;
  }

  const photo = Buffer.concat(chunks);
  const type = imageType(photo);
  if (!type) {
    respond(res, 415, "Gunakan foto JPG, PNG, atau WebP.");
    return;
  }

  await fs.mkdir(storage, { recursive: true, mode: 0o700 });
  const id = randomBytes(24).toString("hex");
  await fs.writeFile(path.join(storage, id + type.extension), photo, { flag: "wx", mode: 0o600 });
  respond(res, 201, JSON.stringify({ url: `/proof/${id}` }), "application/json; charset=utf-8");
}

async function serveProof(id, res) {
  for (const [extension, mime] of [[".jpg", "image/jpeg"], [".png", "image/png"], [".webp", "image/webp"]]) {
    const file = path.join(storage, id + extension);
    let stat;
    try {
      stat = await fs.stat(file);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (Date.now() - stat.mtimeMs > proofLifetimeMs) {
      await fs.unlink(file).catch(error => {
        if (error.code !== "ENOENT") throw error;
      });
      break;
    }
    const photo = await fs.readFile(file);
    respond(res, 200, photo, mime);
    return;
  }
  respond(res, 404, "Bukti pembayaran tidak ditemukan.");
}

async function serveStatic(urlPath, res) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    respond(res, 400, "Alamat tidak valid.");
    return;
  }
  const pathname = decoded === "/" ? "/index.html" : decoded;
  const allowed = /^\/(?:index|katalog|cart|pembayaran|contact|riwayat-voucher|voucher-preview|admin-voucher|admin-voucher-preview)\.html$/.test(pathname)
    || /^\/(?:css|js|assets|fotprod|sertifikat halal)\//.test(pathname);
  if (!allowed || pathname.includes("\\") || pathname.includes("\0")
      || pathname.split("/").some((segment) => segment.startsWith("."))) {
    respond(res, 404, "Halaman tidak ditemukan.");
    return;
  }
  const file = path.resolve(root, "." + pathname);
  if (!file.startsWith(root + path.sep)) {
    respond(res, 404, "Halaman tidak ditemukan.");
    return;
  }
  let contents;
  try {
    contents = await fs.readFile(file);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      respond(res, 404, "Halaman tidak ditemukan.");
      return;
    }
    throw error;
  }
  respond(res, 200, contents, contentTypes[path.extname(file).toLowerCase()] || "application/octet-stream");
}

const voucherApi = (async () => {
  if (!process.env.NETLIFY && !process.env.DATABASE_URL && !process.env.VOUCHER_LOCAL_DB) process.env.VOUCHER_LOCAL_DB = path.join(root, ".data/vouchers");
  if (!process.env.NETLIFY && !process.env.VOUCHER_SESSION_SECRET) {
    const secretFile = path.join(root, ".data/voucher-session-secret");
    await fs.mkdir(path.dirname(secretFile), { recursive: true, mode: 0o700 });
    try { await fs.writeFile(secretFile, randomBytes(48).toString("hex"), { flag: "wx", mode: 0o600 }); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
    process.env.VOUCHER_SESSION_SECRET = (await fs.readFile(secretFile, "utf8")).trim();
  }
  return (await import("./backend/voucher-api.mjs")).voucherApi;
})();
voucherApi.catch(() => {});

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (labInstance) {
      res.setHeader("X-Instance-ID", labInstance);
      if (req.method === "GET" && url.pathname === "/js/data.js") {
        const { getDatabase } = await import("./backend/voucher-db.mjs");
        const [source, products] = await Promise.all([
          fs.readFile(path.join(root, "js/data.js"), "utf8"),
          getDatabase().then(db => db.products())
        ]);
        respond(res, 200, source + "\n;(() => { const overrides = " + JSON.stringify(products) +
          "; const data = window.DIMSUM_DATA; window.BUSIPIT_LAB = true; window.DIMSUM_DATA = Object.freeze({...data, products: data.products.map(p=>({...p,...overrides[p.id]}))}); })();",
          contentTypes[".js"]);
        return;
      }
      if (req.method === "GET" && url.pathname === "/healthz") {
        try {
          const { getDatabase } = await import("./backend/voucher-db.mjs");
          await (await getDatabase()).ping();
          await fs.access(storage, constants.W_OK);
          respond(res, 200, "OK");
        } catch {
          respond(res, 503, "Lab belum siap.");
        }
        return;
      }
    }
    if (url.pathname === "/api/vouchers") {
      const allowedOrigin = liveServerOrigins.has(req.headers.origin);
      if (allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Vary", "Origin");
      }
      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
      let size = 0; const chunks = [];
      for await (const chunk of req) { size += chunk.length; if (size > 65536) { respond(res, 413, "Permintaan terlalu besar."); return; } chunks.push(chunk); }
      const headers = { ...req.headers };
      const request = new Request("http://" + req.headers.host + req.url, {method:req.method,headers,...(req.method === "POST" ? {body:Buffer.concat(chunks)} : {})});
      // Only the local lab gateway sets this header. App ports are not published.
      const clientIp = labInstance && typeof headers["x-lab-client-ip"] === "string" &&
        isIP(headers["x-lab-client-ip"]) ? headers["x-lab-client-ip"] : req.socket.remoteAddress;
      const response = await (await voucherApi)(request,clientIp);
      res.writeHead(response.status, Object.fromEntries(response.headers));res.end(await response.text());return;
    }
    const isUploadPath = ["/api/payment-proofs", "/upload-photo"].includes(url.pathname);
    if (labInstance && url.pathname === "/api/lab/reports") {
      const origin = "http://" + req.headers.host;
      if (!["GET", "POST"].includes(req.method)) { respond(res, 405, "Metode tidak didukung."); return; }
      if (req.method === "POST" && req.headers.origin !== origin) { respond(res, 403, "Permintaan tidak diizinkan."); return; }
      const auth = await (await voucherApi)(new Request(origin + "/api/vouchers?action=labProof", {
        headers: { cookie: req.headers.cookie || "" }
      }));
      if (!auth.ok) { respond(res, auth.status, "Masuk sebagai admin."); return; }
      labJobs ||= (await import("./backend/lab-jobs.mjs")).openLabJobs(process.env.DATABASE_URL);
      const result = req.method === "POST" ? await labJobs.enqueue() : await labJobs.list();
      respond(res, req.method === "POST" ? 202 : 200, JSON.stringify(result), "application/json; charset=utf-8");
      return;
    }
    if (labInstance && req.method === "GET" && /^\/lab-proof\/[a-f0-9]{48}$/.test(url.pathname)) {
      const request = new Request("http://" + req.headers.host + "/api/vouchers?action=labProof", {
        headers: { cookie: req.headers.cookie || "" }
      });
      const auth = await (await voucherApi)(request);
      if (!auth.ok) respond(res, auth.status, "Masuk sebagai admin untuk melihat bukti.");
      else await serveProof(url.pathname.slice("/lab-proof/".length), res);
      return;
    }
    if (isUploadPath && liveServerOrigins.has(req.headers.origin)) {
      res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS" && isUploadPath) {
      res.writeHead(204);
      res.end();
    } else if (req.method === "POST" && isUploadPath) {
      await uploadProof(req, res);
    } else if (req.method === "GET" && /^\/proof\/[a-f0-9]{48}$/.test(url.pathname)) {
      await serveProof(url.pathname.slice("/proof/".length), res);
    } else if (req.method === "GET") {
      await serveStatic(url.pathname, res);
    } else {
      respond(res, 405, "Metode tidak didukung.");
    }
  } catch (error) {
    console.error(error);
    if (!res.headersSent) respond(res, 500, "Server sedang bermasalah.");
  }
});

server.listen(port, process.env.HOST || "0.0.0.0", () => {
  console.log(`Dimsum Busipit tersedia di http://localhost:${server.address().port}`);
});
