// Fitur AFK: !afk <alasan>, kartu AFK (gambar), notif saat di-tag/di-reply, sambutan saat balik.
// Data disimpan di afk.json (panel root) supaya tetap ada setelah restart.
import { readFileSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { Jimp, loadFont, measureTextHeight, HorizontalAlign } from 'jimp';
import { SANS_16_WHITE, SANS_32_WHITE, SANS_64_WHITE } from 'jimp/fonts';
import { AFK_DEFAULT_REASONS, AFK_WELCOME_LINES } from './afk_lines.js';

const DATA_FILE = 'afk.json';
const W = 900;          // lebar kartu
const AV = 220;         // ukuran PP
const TEXT_X = 300;     // posisi teks kanan
const TEXT_W = 560;     // lebar maksimal teks
const MAX_MENTION_CARDS = 3;

let db = {};
try { db = JSON.parse(readFileSync(DATA_FILE, 'utf8')) || {}; } catch { db = {}; }
// Data lama (kunci tanpa ID grup) dibuang: status AFK sekarang berlaku per grup
for (const k of Object.keys(db)) if (!k.includes('|')) delete db[k];

const cardCache = new Map(); // kunci AFK -> PNG kartu, diisi saat !afk
const fontCache = {};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const numOf = (jid) => jid.split('@')[0];

// Kunci status AFK = ID chat + ID pengirim. Jadi AFK di grup A tidak berlaku di grup B.
// Di chat pribadi, ID chat adalah ID lawan bicara, jadi tetap terpisah per chat.
const keyOf = (chatJid, userJid) => `${chatJid}|${userJid}`;

// Samakan format JID (buang nomor device, misal 123:4@s.whatsapp.net -> 123@s.whatsapp.net)
function normJid(j) {
  if (!j) return j;
  const [user, server] = j.split('@');
  return `${user.split(':')[0]}@${server}`;
}

function senderOf(sock, msg, jid) {
  return msg.key.fromMe ? normJid(sock.user.id) : normJid(msg.key.participant || jid);
}

function ctxOf(content) {
  for (const key of Object.keys(content || {})) {
    const ci = content[key]?.contextInfo;
    if (ci) return ci;
  }
  return null;
}

async function saveDb() {
  const tmp = DATA_FILE + '.tmp';
  await writeFile(tmp, JSON.stringify(db, null, 2));
  await rename(tmp, DATA_FILE); // ganti file secara atomik
}

async function getFont(name) {
  fontCache[name] ??= loadFont(name);
  return fontCache[name];
}

function formatDuration(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} detik`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} menit`;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? `${h} jam ${mm} menit` : `${h} jam`;
}

function pickBucket(ms) {
  const m = ms / 60000;
  if (m < 5) return 'cepat';
  if (m < 45) return 'tigapuluh';
  if (m < 120) return 'satujam';
  if (m < 300) return 'tigajam';
  return 'lama';
}

const fmtTime = (ms) =>
  new Date(ms).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }).replace('.', ':') + ' WIB';

function circleMask(size) {
  const m = new Jimp({ width: size, height: size, color: 0x000000ff });
  const r = size / 2;
  const data = m.bitmap.data;
  m.scan(0, 0, size, size, (x, y, idx) => {
    const dx = x + 0.5 - r;
    const dy = y + 0.5 - r;
    if (dx * dx + dy * dy <= r * r) {
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
    }
  });
  return m;
}

// PP WhatsApp; kalau gagal/privat/tidak ada, pakai avatar huruf awal
async function getAvatar(sock, jid, name) {
  try {
    const url = await sock.profilePictureUrl(jid, 'image');
    if (url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const img = await Jimp.read(Buffer.from(await res.arrayBuffer()));
        img.resize({ w: AV, h: AV });
        return img;
      }
    }
  } catch { /* pakai avatar default */ }
  const img = new Jimp({ width: AV, height: AV, color: 0x64748bff });
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  img.print({
    font: await getFont(SANS_64_WHITE),
    x: 0,
    y: 78,
    text: { text: initial, alignmentX: HorizontalAlign.CENTER },
    maxWidth: AV,
  });
  return img;
}

async function renderCard(sock, jid, rec) {
  const reason = rec.reason;
  const fTitle = await getFont(SANS_64_WHITE);
  const fBig = await getFont(SANS_32_WHITE);
  const fSmall = await getFont(SANS_16_WHITE);
  const reasonH = measureTextHeight(fBig, reason, TEXT_W);
  const H = Math.max(420, 300 + reasonH + 50);

  const card = new Jimp({ width: W, height: H, color: 0x1f2937ff });
  card.print({ font: fTitle, x: 40, y: 30, text: 'AFK' });

  const av = await getAvatar(sock, jid, rec.name);
  av.mask({ src: circleMask(AV), x: 0, y: 0 });
  card.composite(av, 40, 130);

  card.print({ font: fBig, x: TEXT_X, y: 140, text: rec.name, maxWidth: TEXT_W });
  card.print({ font: fSmall, x: TEXT_X, y: 200, text: 'Status: sedang AFK' });
  card.print({ font: fSmall, x: TEXT_X, y: 230, text: `Sejak ${fmtTime(rec.since)}` });
  card.print({ font: fSmall, x: TEXT_X, y: 270, text: 'Alasan:' });
  card.print({ font: fBig, x: TEXT_X, y: 300, text: reason, maxWidth: TEXT_W });

  return card.getBuffer('image/png');
}

async function getCard(sock, jid, rec, ck) {
  if (cardCache.has(ck)) return cardCache.get(ck);
  const png = await renderCard(sock, jid, rec);
  cardCache.set(ck, png);
  return png;
}

// Dipanggil dari index.js untuk SETIAP pesan (sebelum cek prefix "!").
// Menangani sambutan saat user AFK balik dan notif saat AFK di-tag/di-reply.
export async function handleAfk(sock, msg, jid, content, text) {
  const cmd = text.startsWith('!') ? text.slice(1).split(/\s+/)[0].toLowerCase() : '';
  if (cmd === 'afk') return; // command !afk dihandle handleAfkCommand
  const senderJid = senderOf(sock, msg, jid);
  const skey = keyOf(jid, senderJid);

  try {
    // 1) User yang sedang AFK kirim pesan lagi -> sambutan sesuai durasi
    if (db[skey]) {
      const rec = db[skey];
      const ms = Date.now() - rec.since;
      delete db[skey];
      cardCache.delete(skey);
      await saveDb();
      const line = pick(AFK_WELCOME_LINES[pickBucket(ms)])
        .replaceAll('{pengirim}', `@${numOf(senderJid)}`)
        .replaceAll('{durasi}', formatDuration(ms));
      await sock.sendMessage(jid, { text: line, mentions: [senderJid] }, { quoted: msg });
    }

    // 2) Ada yang di-tag atau di-reply dan orangnya sedang AFK -> kirim kartu AFK
    const ctx = ctxOf(content);
    const targets = new Set((ctx?.mentionedJid || []).map(normJid));
    if (ctx?.quotedMessage && ctx.participant) targets.add(normJid(ctx.participant));
    targets.delete(senderJid);

    let sent = 0;
    for (const t of targets) {
      const tkey = keyOf(jid, t);
      const rec = db[tkey];
      if (!rec) continue;
      if (++sent > MAX_MENTION_CARDS) break;
      const png = await getCard(sock, t, rec, tkey);
      const dur = formatDuration(Date.now() - rec.since);
      await sock.sendMessage(
        jid,
        {
          image: png,
          caption: `@${numOf(t)} lagi AFK sejak ${fmtTime(rec.since)} (${dur} lalu).\nAlasan: ${rec.reason}`,
          mentions: [t],
        },
        { quoted: msg },
      );
    }
  } catch (err) {
    console.error('AFK gagal:', err?.message || err);
  }
}

// !afk [alasan]: simpan status AFK dan kirim kartu AFK
export async function handleAfkCommand(sock, msg, jid, text) {
  const senderJid = senderOf(sock, msg, jid);
  const skey = keyOf(jid, senderJid);
  const typed = text.slice(4).trim().replace(/\s+/g, ' ').slice(0, 200);
  const reason = typed || pick(AFK_DEFAULT_REASONS);
  const name = (msg.pushName || numOf(senderJid)).slice(0, 40);
  const rec = { since: Date.now(), reason, name };
  db[skey] = rec;
  cardCache.delete(skey);
  await saveDb();

  const caption = `@${numOf(senderJid)} sekarang AFK.\nAlasan: ${reason}\nSejak ${fmtTime(rec.since)}.`;
  try {
    const png = await getCard(sock, senderJid, rec, skey);
    await sock.sendMessage(jid, { image: png, caption, mentions: [senderJid] }, { quoted: msg });
  } catch (err) {
    console.error('Kartu AFK gagal:', err?.message || err);
    await sock.sendMessage(jid, { text: caption, mentions: [senderJid] }, { quoted: msg });
  }
}
