import { getStore } from "@netlify/blobs";

export default async function cleanupProofs() {
  const store = getStore({ name: "payment-proofs", consistency: "strong" });
  let deleted = 0;
  for await (const page of store.list({ paginate: true })) {
    for (const { key } of page.blobs) {
      const entry = await store.getMetadata(key);
      const expiresAt = Number(entry?.metadata?.expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
        await store.delete(key);
        deleted += 1;
      }
    }
  }
  console.log(`Menghapus ${deleted} bukti pembayaran kedaluwarsa.`);
}

export const config = { schedule: "@daily" };
