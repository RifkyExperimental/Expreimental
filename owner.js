// Owner tambahan: !owner dan !unowner (rahasia, tidak tampil di !menu).
// Creator utama = nomor bot sendiri (sock.user). Hanya creator yang boleh memakai command ini.
// Daftar owner tambahan disimpan di owners.json (panel root) dengan modul fs bawaan.
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';

const FILE = path.resolve('owners.json');
const owners = new Map(); // id (nomor tanpa device dan server) -> { id, jid, at }

// Nomor saja: "628123:12@s.whatsapp.net" -> "628123", "1234@lid" -> "1234"
export function userPart(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

function validJid(j) {
  return typeof j === 'string' && j.includes('@') && !j.endsWith('@g.us') && !j.endsWith('@broadcast');
}

// Semua identitas pengirim dalam bentuk nomor. Untuk @lid, field Alt berisi nomor asli, jadi diprioritaskan.
export function senderIds(sock, msg) {
  const k = msg.key || {};
  const raw = k.fromMe
    ? [sock.user?.id, sock.user?.lid]
    : [k.participantAlt, k.remoteJidAlt, k.participant, k.remoteJid];
  return [...new Set(raw.filter(validJid).map(userPart).filter(Boolean))];
}

export function creatorIds(sock) {
  return [sock.user?.id, sock.user?.lid].filter(validJid).map(userPart);
}

export function isCreator(sock, msg) {
  const me = creatorIds(sock);
  return senderIds(sock, msg).some((id) => me.includes(id));
}

// Owner = creator (nomor bot) atau owner tambahan yang terdaftar. Siap dipakai untuk cek izin fitur lain.
export function isOwner(sock, msg) {
  return isCreator(sock, msg) || senderIds(sock, msg).some((id) => owners.has(id));
}

export async function initOwners() {
  try {
    const list = JSON.parse(await readFile(FILE, 'utf8'));
    for (const o of Array.isArray(list) ? list : []) if (o?.id) owners.set(o.id, o);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[owner] gagal baca owners.json:', e.message);
  }
  console.log(`[owner] ${owners.size} owner tambahan dimuat.`);
}

// Tulis ke file sementara lalu ganti, supaya file tidak rusak kalau panel mati saat menulis
async function save() {
  const tmp = FILE + '.tmp';
  await writeFile(tmp, JSON.stringify([...owners.values()], null, 2));
  await rename(tmp, FILE);
}

// Target: mention @tag, lalu reply, lalu nomor yang diketik
function resolveTarget(ctx, text) {
  const mention = ctx?.mentionedJid?.[0];
  if (validJid(mention)) return mention;
  if (validJid(ctx?.participant)) return ctx.participant;
  let digits = text.split(/\s+/).slice(1).join('').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  if (digits.length >= 8) return `${digits}@s.whatsapp.net`;
  return null;
}

// cmd = 'owner' atau 'unowner'. ctx = contextInfo pesan (dari getContextInfo di index.js)
export async function handleOwnerCommand(sock, msg, jid, ctx, text, cmd) {
  if (!isCreator(sock, msg)) {
    // Rahasia: tidak ada balasan untuk selain creator, hanya log
    console.log(`[owner] !${cmd} diabaikan. remoteJid=${msg.key?.remoteJid} participant=${msg.key?.participant} ids=${senderIds(sock, msg).join(',')}`);
    return;
  }
  const targetJid = resolveTarget(ctx, text);
  if (!targetJid) {
    await sock.sendMessage(jid, { text: `Tag, reply, atau ketik nomornya. Contoh: !${cmd} @orang` }, { quoted: msg });
    return;
  }
  const id = userPart(targetJid);
  const reply = (t) => sock.sendMessage(jid, { text: t, mentions: [targetJid] }, { quoted: msg });

  if (creatorIds(sock).includes(id)) {
    await reply(`@${id} adalah creator utama. Haknya tetap dan tidak bisa diubah lewat command ini.`);
    return;
  }

  if (cmd === 'owner') {
    if (owners.has(id)) {
      await reply(`@${id} sudah terdaftar sebagai owner.`);
      return;
    }
    owners.set(id, { id, jid: targetJid, at: new Date().toISOString() });
    try {
      await save();
      await reply(`Oke, @${id} sekarang jadi owner bot.`);
    } catch (err) {
      owners.delete(id);
      console.error('[owner] gagal simpan:', err.message);
      await reply(`Gagal menyimpan owner: ${err.message}`);
    }
    return;
  }

  // !unowner
  if (!owners.has(id)) {
    await reply(`@${id} belum terdaftar sebagai owner.`);
    return;
  }
  const old = owners.get(id);
  owners.delete(id);
  try {
    await save();
    await reply(`Oke, @${id} sudah dihapus dari owner.`);
  } catch (err) {
    owners.set(id, old);
    console.error('[owner] gagal simpan:', err.message);
    await reply(`Gagal menyimpan perubahan: ${err.message}`);
  }
}
