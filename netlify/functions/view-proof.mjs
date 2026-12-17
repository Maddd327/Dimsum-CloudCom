import { getStore } from "@netlify/blobs";

const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

export default async function viewProof(request, context) {
  if (request.method !== "GET") return new Response("Metode tidak didukung.", { status: 405, headers });
  const id = context.params.id;
  if (!/^[a-f0-9]{48}$/.test(id || "")) return new Response("Bukti pembayaran tidak ditemukan.", { status: 404, headers });

  try {
    const store = getStore({ name: "payment-proofs", consistency: "strong" });
    const entry = await store.getWithMetadata(id, { type: "arrayBuffer" });
    if (!entry) return new Response("Bukti pembayaran tidak ditemukan.", { status: 404, headers });
    const expiresAt = Number(entry.metadata?.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
      await store.delete(id);
      return new Response("Bukti pembayaran sudah kedaluwarsa.", { status: 404, headers });
    }
    const type = entry.metadata?.contentType;
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) {
      return new Response("Bukti pembayaran tidak valid.", { status: 415, headers });
    }
    return new Response(entry.data, { headers: { ...headers, "Content-Type": type } });
  } catch {
    return new Response("Bukti sementara tidak dapat dibuka. Silakan coba lagi.", { status: 503, headers });
  }
}

export const config = { path: "/proof/:id" };
