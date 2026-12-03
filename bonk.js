// !bonk: sarkas untuk member yang kirim command/pesan ngawur.
// Khusus owner (termasuk owner tambahan) dan nomor bot. Tidak tampil di !menu.
// Target: pengirim pesan yang di-reply, atau user yang di-tag.
import { isOwner } from './owner.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Balasan kalau ada command ngawur (misalnya !sex) di pesan yang di-reply
const WITH_CMD = [
  (u, c) => `🔨 BONK! @${u} Hah, fitur \`${c}\`?! Ngapain coba... get some help.`,
  (u, c) => `🔨 BONK! @${u} \`${c}\` itu apa? Ini bot, bukan tempat curhat. Get some help.`,
  (u, c) => `🔨 BONK! @${u} Kepikiran \`${c}\` di jam segini? Pikir dulu sebelum ngetik. Get some help.`,
];

// Balasan singkat tanpa command (tag, atau reply yang tidak memakai prefix)
const PLAIN = [
  (u) => `🔨 BONK! @${u} ... get some help.`,
  (u) => `🔨 BONK! @${u} Mikir dulu sebelum ngetik. Get some help.`,
  (u) => `🔨 BONK! @${u} Yang waras ngalah ya. Get some help.`,
];

const userOf = (jid) => String(jid || '').split('@')[0].split(':')[0];

// Teks dari pesan yang di-reply (berbagai tipe pesan)
function quotedText(q) {
  const m = q?.ephemeralMessage?.message ?? q?.viewOnceMessage?.message ?? q ?? {};
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '';
}

// Ambil kata pertama yang diawali "!" dari teks, tanpa karakter markdown
function ngawurCommand(txt) {
  const m = String(txt || '').match(/(^|\s)(![^\s]+)/);
  return m ? m[2].replace(/[`*_~]/g, '').slice(0, 30) : '';
}

// ctx = getContextInfo(content) dari index.js
export async function handleBonk(sock, msg, jid, ctx) {
  // Diam saat bukan owner/nomor bot, sama seperti command rahasia lain
  if (!isOwner(sock, msg)) return;

  let target = null;
  let cmd = '';
  if (ctx?.quotedMessage && ctx.participant) {
    target = ctx.participant;
    cmd = ngawurCommand(quotedText(ctx.quotedMessage));
  } else if (ctx?.mentionedJid?.length) {
    target = ctx.mentionedJid[0];
  }

  if (!target) {
    await sock.sendMessage(jid, { text: 'Pakai !bonk dengan reply pesan orangnya, atau tag @user.' }, { quoted: msg });
    return;
  }

  const u = userOf(target);
  const text = cmd ? pick(WITH_CMD)(u, cmd) : pick(PLAIN)(u);
  await sock.sendMessage(jid, { text, mentions: [target] }, { quoted: msg });
}
