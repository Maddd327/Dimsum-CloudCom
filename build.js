"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

async function build() {
  const { exportVoucherData } = await import("./scripts/export-voucher-data.mjs");
  await exportVoucherData();
  const root = __dirname;
  const output = path.join(root, "dist");
  const { optimizeImages } = await import("./scripts/optimize-images.mjs");
  await optimizeImages();
  await fs.rm(output, { recursive: true, force: true });
  await fs.mkdir(output);

  for (const name of ["index.html", "katalog.html", "cart.html", "pembayaran.html", "contact.html", "riwayat-voucher.html", "voucher-preview.html", "admin-voucher.html", "admin-voucher-preview.html"]) {
    await fs.copyFile(path.join(root, name), path.join(output, name));
  }
  for (const name of ["css", "js", "assets", "fotprod"]) {
    await fs.cp(path.join(root, name), path.join(output, name), {
      recursive: true,
      filter: (source) => !path.basename(source).startsWith(".")
    });
  }
  console.log("Website siap di folder dist.");
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
