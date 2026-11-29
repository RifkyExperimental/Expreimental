// Anti-spam untuk !tageveryone, per user per grup (di memori, reset saat restart).
// - Setelah !tageveryone berhasil dijalankan, berlaku cooldown 10 detik.
// - Percobaan saat masih cooldown dihitung sebagai spam beruntun. Di bawah 5 hanya diberi tahu sisa cooldown.
// - Percobaan ke-5 beruntun = teguran keras (JANGAN SPAM!!!), cooldown diperpanjang, hitungan di-reset.
// - Jeda >= 10 detik tanpa percobaan juga me-reset hitungan spam.
const COOLDOWN_MS = 10_000;
const MAX_STRIKES = 5;
const IDLE_RESET_MS = 10_000;

const state = new Map(); // key -> { cooldownUntil, strikes, last }

function getState(key) {
  let s = state.get(key);
  if (!s) {
    s = { cooldownUntil: 0, strikes: 0, last: 0 };
    state.set(key, s);
  }
  return s;
}

// Dipanggil SEBELUM tag massal. Mengembalikan status: 'ok' | 'cooldown' | 'harsh'
export function tagGate(key) {
  const now = Date.now();
  const s = getState(key);
  if (now >= s.cooldownUntil && now - s.last >= IDLE_RESET_MS) s.strikes = 0;
  s.last = now;

  if (now >= s.cooldownUntil) return { status: 'ok' };

  s.strikes++;
  if (s.strikes >= MAX_STRIKES) {
    s.strikes = 0;
    s.cooldownUntil = now + COOLDOWN_MS;
    return { status: 'harsh' };
  }
  return { status: 'cooldown', remaining: Math.ceil((s.cooldownUntil - now) / 1000) };
}

// Dipanggil SETELAH !tageveryone berhasil dikirim: mulai cooldown 10 detik
export function markTagUsed(key) {
  const now = Date.now();
  const s = getState(key);
  s.cooldownUntil = now + COOLDOWN_MS;
  s.strikes = 0;
  s.last = now;
}

export function harshWarning(num) {
  return `@${num} JANGAN SPAM!!! Kamu sudah mengirim !tageveryone berulang kali tanpa jeda. Ini PERINGATAN KERAS: berhenti sekarang juga! Tunggu 10 detik dan jangan ulangi lagi, atau kamu akan terus ditegur!`;
}

export function cooldownNotice(num, remaining) {
  return `@${num} Tunggu dulu ya, !tageveryone masih cooldown. Coba lagi dalam ${remaining} detik. JANGAN SPAM!`;
}

// Bersihkan data lama supaya memori tidak membengkak
setInterval(() => {
  const now = Date.now();
  for (const [k, s] of state) if (s.cooldownUntil < now && now - s.last > 60_000) state.delete(k);
}, 5 * 60 * 1000).unref();
