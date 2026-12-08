import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const execFileP = promisify(execFile);

// Semua paket dimuat dengan await import() (ESM)
const wa = await import('@xbibzlibrary/whatsbibz');
const pino = (await import('pino')).default;
const QRCode = (await import('qrcode')).default;

const {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
  downloadMediaMessage,
  jidNormalizedUser,
  normalizeMessageContent,
} = wa;

const PORT = Number(process.env.PORT || process.env.SERVER_PORT || 3000);
import { ACTION_LINES, ORIGINAL_LINES, SELF_LINES } from './lines.js';
import { buildShip, pickRandomPair } from './ship.js';
import { handleAfk, handleAfkCommand } from './afk.js';
import { handleInfo } from './info.js';
import { handleWatermark, withStickerMeta, DEFAULT_WATERMARK } from './wm.js';
import { tagGate, markTagUsed, harshWarning, cooldownNotice } from './antispam.js';
import { initOwners, handleOwnerCommand, isOwner } from './owner.js';
import { initControl, isGroupOff, handleOnOff, handlePanelDisable } from './control.js';
import { handleBonk } from './bonk.js';
import { handleSoundCustom, handleSoundVideo } from './soundcstm.js';

const MAX_STICKER_BYTES = 500 * 1024;

// Menu !menu. Command rahasia (!owner, !unowner) sengaja tidak ditulis di sini.
// Item = [command, deskripsi]. Kata pertama command dipakai juga oleh !info.
const MENU_SECTIONS = [
  {
    title: '⚙️ Umum & Grup',
    items: [
      ['!menu', 'daftar perintah'],
      ['!ping', 'tes koneksi bot'],
      ['!info', 'info bot, status & uptime'],
      ['!afk [alasan]', 'pasang status AFK'],
      ['!tageveryone <teks>', 'mention semua _(admin, owner)_'],
      ['!on', 'nyalakan bot di grup _(admin, owner)_'],
      ['!off', 'matikan bot di grup _(admin, owner)_'],
      ['!paneldisable', 'matikan proses panel _(owner)_'],
    ],
  },
  {
    title: '🖼️ Stiker',
    items: [
      ['!sa', 'gambar jadi stiker'],
      ['!savid', 'video jadi stiker'],
      ['!savidsound', 'video jadi stiker + audio'],
      ['!sasoundcstm', 'gambar/GIF + audio jadi stiker suara _(maks 13 detik)_'],
      ['!wm <teks>', 'ganti watermark _(reply stiker)_'],
    ],
  },
  {
    title: '💞 Interaksi',
    items: [
      ['!kiss [@tag]', 'kirim kiss'],
      ['!hug [@tag]', 'kirim pelukan'],
      ['!pat [@tag]', 'elus kepala'],
      ['!ship [@tag / random]', 'cek kecocokan grup'],
    ],
  },
];

// Header bingkai tipis di paling atas !menu. Ubah teks di sini untuk ganti credit.
const MENU_CREDIT = [
  '╭─────────────────',
  '│ *Expreimental Bot*',
  '│ _by Rifky Bokep_',
  '│ _Free to use • Jangan di-spam & pakai sewajarnya_',
  '╰─────────────────',
  '',
];

const MENU_TEXT = [
  ...MENU_CREDIT,
  ...MENU_SECTIONS.flatMap((sec) => [
    `*${sec.title}*`,
    ...sec.items.map(([cmd, desc]) => `› \`${cmd}\` ${desc}`),
    '',
  ]),
  '_Caption command untuk kirim media, atau reply pesan/media yang sudah ada._',
  '_Ketik command di atas untuk mulai._',
].join('\n');


let latestQr = null;   // QR terbaru, ditampilkan di halaman web
let isConnected = false;
let sock = null;

// ---------- Halaman QR kecil di port panel ----------
http.createServer(async (req, res) => {
  if (req.url?.startsWith('/qr.png')) {
    if (!latestQr) { res.writeHead(404); return res.end('QR belum tersedia'); }
    const png = await QRCode.toBuffer(latestQr, { type: 'png', width: 320, margin: 2 });
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    return res.end(png);
  }
  const status = isConnected
    ? '<h2>Bot sudah terhubung ✅</h2>'
    : latestQr
      ? '<h2>Scan QR ini di WhatsApp &gt; Perangkat tertaut</h2><img src="/qr.png?t=' + Date.now() + '" width="320" height="320"><p>Halaman refresh otomatis tiap 5 detik.</p>'
      : '<h2>Menunggu QR...</h2><p>Halaman refresh otomatis tiap 5 detik.</p>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>Bot WA</title></head><body style="font-family:sans-serif;text-align:center;padding:24px">${status}</body></html>`);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Halaman QR jalan di port ${PORT}`);
});

// ---------- Koneksi WhatsApp ----------
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');

  let version;
  try {
    ({ version } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) }));
    console.log('Versi WA Web:', version);
  } catch (e) {
    console.log('Gagal ambil versi WA Web terbaru, pakai default:', e?.message || e);
  }

  sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    autoFollowChannel: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      latestQr = qr;
      isConnected = false;
      console.log(`QR baru. Buka halaman port ${PORT} untuk scan.`);
    }

    if (connection === 'open') {
      isConnected = true;
      latestQr = null;
      console.log('Bot tersambung ke WhatsApp.');
    }

    if (connection === 'close') {
      isConnected = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('Perangkat dikeluarkan dari WhatsApp (loggedOut). Hapus folder auth lalu restart untuk scan QR ulang.');
        return;
      }
      console.log('Koneksi putus, mencoba lagi... code:', code, lastDisconnect?.error?.message || '');
      setTimeout(() => startBot().catch((e) => console.error('Gagal start ulang:', e?.message || e)), 3000);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try {
        await handleMessage(sock, msg);
      } catch (e) {
        console.error('Error handler pesan:', e?.message || e);
      }
    }
  });
}

// ---------- Handler perintah ----------
async function handleMessage(sock, msg) {
  if (!msg.message) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;

  // Perintah dari nomor bot sendiri (fromMe) juga diproses di mana saja, termasuk grup

  const content = normalizeMessageContent(msg.message) || {};
  const text = (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    ''
  ).trim();

  // AFK: sambutan saat user AFK balik, dan notif kartu AFK saat di-tag/di-reply
  await handleAfk(sock, msg, jid, content, text);

  if (!text.startsWith('!')) return;
  const cmd = text.slice(1).split(/\s+/)[0].toLowerCase();

  // Grup yang di-off: hanya !on dan !paneldisable yang diproses (control.js)
  if (jid.endsWith('@g.us') && isGroupOff(jid) && cmd !== 'on' && cmd !== 'paneldisable') return;

  // !on / !off = nyalakan atau matikan respon bot di grup (admin grup, owner, nomor bot)
  if (cmd === 'on' || cmd === 'off') {
    await handleOnOff(sock, msg, jid, cmd);
    return;
  }

  // !paneldisable = matikan proses bot (owner, nomor bot)
  if (cmd === 'paneldisable') {
    await handlePanelDisable(sock, msg, jid);
    return;
  }

  if (cmd === 'ping') {
    await sock.sendMessage(jid, { text: 'pong' }, { quoted: msg });
    return;
  }

  // !sa = foto jadi stiker gambar biasa
  if (cmd === 'sa') {
    await handleImageSticker(sock, msg, jid, content);
    return;
  }

  // !savid = video jadi stiker animasi tanpa suara
  if (cmd === 'savid') {
    await handleVideoSticker(sock, msg, jid, content);
    return;
  }

  // !savidsound = video jadi sound sticker (bersuara)
  if (cmd === 'savidsound') {
    await handleSoundVideo(sock, msg, jid, { wa, logger: pino({ level: 'silent' }) });
    return;
  }

  // !sasoundcstm = gambar/GIF/video + audio jadi stiker bersuara, maks 13 detik (soundcstm.js)
  if (cmd === 'sasoundcstm') {
    await handleSoundCustom(sock, msg, jid, content, getContextInfo(content), {
      wa,
      logger: pino({ level: 'silent' }),
    });
    return;
  }

  // !kiss dan !hug = kalimat acak, tag target dan balas ke pengirim kalau ada target
  if (cmd === 'kiss' || cmd === 'hug') {
    await handleAction(sock, msg, jid, content, cmd);
    return;
  }

  // !pat = elus kepala target, wajib tag atau reply
  if (cmd === 'pat') {
    await handlePat(sock, msg, jid, content);
    return;
  }

  // !ship = cek kecocokan (logika dan kalimat di ship.js)
  if (cmd === 'ship') {
    await handleShip(sock, msg, jid, content, text);
    return;
  }

  // !afk [alasan] = tandai AFK dan kirim kartu AFK
  if (cmd === 'afk') {
    await handleAfkCommand(sock, msg, jid, text);
    return;
  }

  // !info = ringkasan bot (status, uptime, prefix, daftar command)
  if (cmd === 'info') {
    await handleInfo(sock, msg, jid, MENU_SECTIONS, '!');
    return;
  }

  // !wm <teks> = ganti watermark stiker yang di-reply (wm.js)
  if (cmd === 'wm') {
    await handleWatermark(sock, msg, jid, content, text, {
      downloadMediaMessage,
      normalizeMessageContent,
      logger: pino({ level: 'silent' }),
    });
    return;
  }

  // !owner / !unowner = rahasia, hanya creator (owner.js). Tidak ada di !menu.
  if (cmd === 'owner' || cmd === 'unowner') {
    await handleOwnerCommand(sock, msg, jid, getContextInfo(content), text, cmd);
    return;
  }

  // !bonk = sarkas untuk member ngawur (owner, nomor bot). Tidak ada di !menu. (bonk.js)
  if (cmd === 'bonk') {
    await handleBonk(sock, msg, jid, getContextInfo(content));
    return;
  }

  // !menu = daftar semua perintah
  if (cmd === 'menu') {
    await sock.sendMessage(jid, { text: MENU_TEXT }, { quoted: msg });
    return;
  }

  // !tageveryone (isi pesan) = tag semua anggota grup tanpa menampilkan @nama
  if (cmd === 'tageveryone') {
    await handleTagEveryone(sock, msg, jid, text);
  }
}

// !tageveryone: mention semua anggota grup, teks yang tampil hanya isi pesan
async function handleTagEveryone(sock, msg, jid, text) {
  if (!jid.endsWith('@g.us')) {
    await sock.sendMessage(jid, { text: 'Perintah !tageveryone hanya bisa dipakai di grup.' }, { quoted: msg });
    return;
  }
  // Anti-spam: cooldown 10 detik setelah sukses, teguran keras kalau spam beruntun
  const senderKey = msg.key.fromMe ? jidNormalizedUser(sock.user.id) : jidNormalizedUser(msg.key.participant || msg.participant || jid);
  const spamKey = `${jid}|${senderKey}`;
  const gate = tagGate(spamKey);
  if (gate.status !== 'ok') {
    const num = senderKey.split('@')[0];
    const notice = gate.status === 'harsh' ? harshWarning(num) : cooldownNotice(num, gate.remaining);
    await sock.sendMessage(jid, { text: notice, mentions: [senderKey] }, { quoted: msg });
    return;
  }
  const body = text.slice('!tageveryone'.length).trim() || '📢';
  try {
    const meta = await sock.groupMetadata(jid);
    const same = (a, b) => !!a && !!b && jidNormalizedUser(a) === jidNormalizedUser(b);
    const isAdmin = (p) => p?.admin === 'admin' || p?.admin === 'superadmin';
    const senderId = msg.key.participant || msg.participant;
    const sender = meta.participants.find((p) => same(p.id, senderId) || same(p.lid, senderId));
    // Izin: admin grup, owner (termasuk owner tambahan), atau nomor bot
    if (!isAdmin(sender) && !isOwner(sock, msg)) {
      await sock.sendMessage(jid, { text: 'Perintah !tageveryone hanya bisa dipakai oleh admin grup, owner, atau nomor bot.' }, { quoted: msg });
      return;
    }
    const me = sock.user?.id;
    const meLid = sock.user?.lid;
    const bot = meta.participants.find((p) => same(p.id, me) || same(p.id, meLid) || same(p.lid, me) || same(p.lid, meLid));
    if (!isAdmin(bot)) {
      await sock.sendMessage(jid, { text: 'Bot harus dijadikan admin grup dulu untuk memakai !tageveryone.' }, { quoted: msg });
      return;
    }
    const mentions = meta.participants.map((p) => p.id);
    await sock.sendMessage(jid, { text: body, mentions }, { quoted: msg });
    markTagUsed(spamKey);
    // Hapus pesan command asli untuk semua orang (delete for everyone). Gagal hapus tidak boleh membatalkan tag.
    try {
      await sock.sendMessage(jid, { delete: msg.key });
    } catch (delErr) {
      console.error('Hapus pesan !tageveryone gagal:', delErr?.message);
    }
  } catch (err) {
    console.error('TagEveryone gagal:', err?.message);
    await sock.sendMessage(jid, { text: `Gagal tag semua: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  }
}

// Cari media (image/video) dari caption perintah atau dari pesan yang di-reply
function resolveMedia(jid, msg, content, type) {
  if (content[type]) return { dlMsg: msg, media: content[type] };
  const ctx = content.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage ? normalizeMessageContent(ctx.quotedMessage) : null;
  if (quoted?.[type]) {
    return {
      dlMsg: { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, message: quoted },
      media: quoted[type],
    };
  }
  return null;
}

// !savid: video jadi stiker animasi tanpa suara (webp, maks 500 KiB)
async function handleVideoSticker(sock, msg, jid, content) {
  const target = resolveMedia(jid, msg, content, 'videoMessage');
  if (!target) {
    await sock.sendMessage(jid, { text: 'Kirim atau reply video dengan perintah !savid' }, { quoted: msg });
    return;
  }
  await sock.sendMessage(jid, { text: 'Sedang membuat stiker video...' }, { quoted: msg });
  const dir = await mkdtemp(path.join(tmpdir(), 'vid-'));
  try {
    const buf = await downloadMediaMessage(target.dlMsg, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
    const inp = path.join(dir, 'in.mp4');
    const out = path.join(dir, 'out.webp');
    await writeFile(inp, buf);
    // Coba beberapa kualitas sampai muat 500 KiB
    let webp = null;
    for (const q of [60, 40, 25, 10]) {
      await execFileP('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', inp,
        '-an', '-t', '6',
        '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba',
        '-c:v', 'libwebp', '-loop', '0', '-lossless', '0', '-q:v', String(q), out]);
      const size = (await stat(out)).size;
      if (size <= MAX_STICKER_BYTES) { webp = await readFile(out); break; }
    }
    if (!webp) throw new Error('Video terlalu kompleks, tidak muat 500 KiB. Coba video yang lebih sederhana atau lebih pendek.');
    await sock.sendMessage(jid, { sticker: withStickerMeta(webp, DEFAULT_WATERMARK) }, { quoted: msg });
  } catch (err) {
    console.error('Stiker video gagal:', err?.message);
    await sock.sendMessage(jid, { text: `Gagal membuat stiker video: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// !sa: foto jadi stiker gambar biasa (webp 512x512)
async function handleImageSticker(sock, msg, jid, content) {
  const target = resolveMedia(jid, msg, content, 'imageMessage');
  if (!target) {
    await sock.sendMessage(jid, { text: 'Kirim atau reply foto dengan perintah !sa' }, { quoted: msg });
    return;
  }
  await sock.sendMessage(jid, { text: 'Sedang membuat stiker foto...' }, { quoted: msg });
  const dir = await mkdtemp(path.join(tmpdir(), 'img-'));
  try {
    const buf = await downloadMediaMessage(target.dlMsg, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
    const inp = path.join(dir, 'in.img');
    const out = path.join(dir, 'out.webp');
    await writeFile(inp, buf);
    await execFileP('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', inp,
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba',
      '-c:v', 'libwebp', '-lossless', '0', '-q:v', '80', '-frames:v', '1', out]);
    const webp = await readFile(out);
    await sock.sendMessage(jid, { sticker: withStickerMeta(webp, DEFAULT_WATERMARK) }, { quoted: msg });
  } catch (err) {
    console.error('Stiker foto gagal:', err?.message);
    await sock.sendMessage(jid, { text: `Gagal membuat stiker foto: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// !ship random: pilih 2 anggota grup secara acak (khusus grup)
async function handleShipRandom(sock, msg, jid) {
  if (!jid.endsWith('@g.us')) {
    await sock.sendMessage(jid, { text: 'Perintah `!ship random` khusus untuk grup. Di chat pribadi pakai `!ship @tag @tag` ya.' }, { quoted: msg });
    return;
  }
  try {
    const meta = await sock.groupMetadata(jid);
    const botIds = [sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j));
    const members = meta.participants
      .map((p) => p.id || p.lid)
      .filter((j) => j && j.includes('@'))
      .map((j) => jidNormalizedUser(j))
      .filter((j) => !botIds.includes(j));
    const pair = pickRandomPair(members);
    if (!pair) {
      await sock.sendMessage(jid, { text: 'Anggota grup belum cukup untuk !ship random (minimal 2 orang selain bot).' }, { quoted: msg });
      return;
    }
    const senderJid = msg.key.fromMe ? jidNormalizedUser(sock.user.id) : jidNormalizedUser(msg.key.participant || jid);
    const { text, mentions } = buildShip(senderJid, pair);
    await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
  } catch (err) {
    console.error('Ship random gagal:', err?.message);
    await sock.sendMessage(jid, { text: `Gagal !ship random: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  }
}

async function handleShip(sock, msg, jid, content, cmdText) {
  if (cmdText.split(/\s+/)[1]?.toLowerCase() === 'random') {
    await handleShipRandom(sock, msg, jid);
    return;
  }
  const ctx = getContextInfo(content);
  const senderJid = msg.key.fromMe ? jidNormalizedUser(sock.user.id) : jidNormalizedUser(msg.key.participant || jid);
  const targets = [...(ctx?.mentionedJid || []), ctx?.participant]
    .filter(Boolean)
    .map((j) => jidNormalizedUser(j));
  const { text, mentions } = buildShip(senderJid, targets);
  await sock.sendMessage(jid, { text, mentions }, { quoted: msg });
}

async function handlePat(sock, msg, jid, content) {
  const ctx = getContextInfo(content);
  const senderJid = msg.key.fromMe ? jidNormalizedUser(sock.user.id) : jidNormalizedUser(msg.key.participant || jid);
  const targetRaw = ctx?.mentionedJid?.[0] || ctx?.participant;
  const targetJid = targetRaw ? jidNormalizedUser(targetRaw) : null;
  console.log(`[pat] sender=${senderJid} target=${targetJid} mentioned=${JSON.stringify(ctx?.mentionedJid || [])} participant=${ctx?.participant}`);
  if (!targetJid || targetJid === senderJid) {
    await sock.sendMessage(jid, { text: 'Tag orang dulu buat dipat, contoh: !pat @orang' }, { quoted: msg });
    return;
  }
  const senderNum = senderJid.split('@')[0];
  const targetNum = targetJid.split('@')[0];
  await sock.sendMessage(
    jid,
    { text: `@${targetNum} kepalanya sedang dielus-elus oleh @${senderNum}`, mentions: [senderJid, targetJid] },
    { quoted: msg },
  );
}

// Ambil contextInfo dari tipe pesan apa pun (teks, reply, gambar, video, dll)
function getContextInfo(content) {
  for (const key of Object.keys(content || {})) {
    const ci = content[key]?.contextInfo;
    if (ci) return ci;
  }
  return null;
}

async function handleAction(sock, msg, jid, content, action) {
  const ctx = getContextInfo(content);
  const senderJid = msg.key.fromMe ? jidNormalizedUser(sock.user.id) : jidNormalizedUser(msg.key.participant || jid);
  const targetRaw = ctx?.mentionedJid?.[0] || ctx?.participant;
  const targetJid = targetRaw ? jidNormalizedUser(targetRaw) : null;
  console.log(`[${action}] sender=${senderJid} target=${targetJid} mentioned=${JSON.stringify(ctx?.mentionedJid || [])} participant=${ctx?.participant}`);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const senderNum = senderJid.split('@')[0];
  const mentionSender = (text) => text.replaceAll('{pengirim}', `@${senderNum}`);

  // Tanpa tag: balasan lucu, hanya pengirim yang di-mention
  if (!targetJid) {
    await sock.sendMessage(jid, { text: pick(ORIGINAL_LINES[action]) }, { quoted: msg });
    return;
  }
  // Tag diri sendiri: balasan kocak tersendiri
  if (targetJid === senderJid) {
    await sock.sendMessage(jid, { text: mentionSender(pick(SELF_LINES[action])), mentions: [senderJid] }, { quoted: msg });
    return;
  }
  // Tag orang lain: 50% kalimat asli (ditag ke target), 50% gaya acak dengan {pengirim} dan {target}
  const targetNum = targetJid.split('@')[0];
  if (Math.random() < 0.5) {
    await sock.sendMessage(
      jid,
      { text: `@${targetNum} ${pick(ORIGINAL_LINES[action])}`, mentions: [targetJid] },
      { quoted: msg },
    );
    return;
  }
  const styles = ACTION_LINES[action];
  const style = pick(Object.keys(styles));
  const text = pick(styles[style])
    .replaceAll('{pengirim}', `@${senderNum}`)
    .replaceAll('{target}', `@${targetNum}`);
  await sock.sendMessage(jid, { text, mentions: [senderJid, targetJid] }, { quoted: msg });
}

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e?.message || e));
process.on('uncaughtException', (e) => console.error('uncaughtException:', e?.message || e));

await initOwners();
await initControl();
startBot().catch((e) => console.error('Gagal start bot:', e?.message || e));
