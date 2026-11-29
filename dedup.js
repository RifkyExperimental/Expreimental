// Deduplikasi pesan masuk berdasarkan msg.key.id. Hanya di memori, dibatasi jumlah dan umur (TTL)
// supaya RAM panel tetap kecil. Pesan yang sama (retry/lag/listener ganda) tidak diproses dua kali.
const seen = new Map(); // id pesan -> waktu terlihat (ms), urutan masuk = urutan umur
const MAX_IDS = 500;
const TTL_MS = 10 * 60 * 1000; // 10 menit

// true kalau id ini sudah pernah diproses. Kalau belum, id dicatat sekarang.
export function isDuplicateMessage(id) {
  if (!id) return false;
  const now = Date.now();
  // Buang entri paling lama selama lewat TTL atau jumlahnya melebihi batas
  for (const [k, t] of seen) {
    if (seen.size <= MAX_IDS && now - t <= TTL_MS) break;
    seen.delete(k);
  }
  if (seen.has(id)) return true;
  seen.set(id, now);
  return false;
}
