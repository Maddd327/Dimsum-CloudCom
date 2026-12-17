import { randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs";

const maxProofBytes = 4 * 1024 * 1024;
const proofLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export default async function uploadProof(request) {
  if (request.method !== "POST") return new Response("Metode tidak didukung.", { status: 405, headers });
  if (Number(request.headers.get("content-length")) > maxProofBytes) {
    return new Response("Foto maksimal 4 MB.", { status: 413, headers });
  }

  const chunks = [];
  let size = 0;
  const reader = request.body?.getReader();
  try {
    if (reader) {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxProofBytes) {
          await reader.cancel();
          return new Response("Foto maksimal 4 MB.", { status: 413, headers });
        }
        chunks.push(value);
      }
    }
  } catch {
    return new Response("Foto belum berhasil diterima. Silakan coba lagi.", { status: 400, headers });
  } finally {
    reader?.releaseLock();
  }
  if (size === 0) {
    return new Response("Foto maksimal 4 MB.", { status: 413, headers });
  }
  const photo = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { photo.set(chunk, offset); offset += chunk.byteLength; }
  const type = imageType(photo);
  if (!type) return new Response("Gunakan foto JPG, PNG, atau WebP.", { status: 415, headers });

  const id = randomBytes(24).toString("hex");
  try {
    const store = getStore({ name: "payment-proofs", consistency: "strong" });
    await store.set(id, photo.buffer, {
      metadata: { contentType: type, expiresAt: Date.now() + proofLifetimeMs }
    });
  } catch {
    return new Response("Penyimpanan bukti sedang tidak tersedia. Silakan coba lagi.", { status: 503, headers });
  }

  return Response.json({ url: `/proof/${id}` }, { status: 201, headers });
}

export const config = { path: ["/api/payment-proofs", "/upload-photo"] };
