// Kontrol bot: !on / !off per grup (admin grup, owner, nomor bot) dan !paneldisable (owner, nomor bot).
// Status grup off disimpan di groups-state.json (panel root) dengan modul fs bawaan.
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { senderIds, isOwner, userPart } from './owner.js';

const FILE = path.resolve('groups-state.json');
const offGroups = new Map(); // jid grup -> { at, by }

export async function initControl() {
  try {
    const list = JSON.parse(await readFile(FILE, 'utf8'));
    for (const g of Array.isArray(list) ? list : []) if (g?.jid) offGroups.set(g.jid, g);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('[control] gagal baca groups-state.json:', e.message);
  }
  console.log(`[control] ${offGroups.size} grup dalam status off.`);
}

export function isGroupOff(jid) {
  return offGroups.has(jid);
}

// Tulis ke file sementara lalu ganti, supaya file tidak rusak kalau panel mati saat menulis
async function save() {
  const tmp = FILE + '.tmp';
  await writeFile(tmp, JSON.stringify([...offGroups.values()], null, 2));
  await rename(tmp, FILE);
}

async function isGroupAdmin(sock, jid, msg) {
  const meta = await sock.groupMetadata(jid);
  const ids = new Set(senderIds(sock, msg));
  return meta.participants.some((p) =>
    (p.admin === 'admin' || p.admin === 'superadmin') &&
    (ids.has(userPart(p.id)) || ids.has(userPart(p.lid))),
  );
}

// !on / !off. Saat grup off, router hanya meneruskan !on ke sini.
export async function handleOnOff(sock, msg, jid, cmd) {
  if (!jid.endsWith('@g.us')) {
    await sock.sendMessage(jid, { text: `Perintah !${cmd} hanya bisa dipakai di grup.` }, { quoted: msg });
    return;
  }
  const wasOff = offGroups.has(jid);
  let allowed = isOwner(sock, msg);
  if (!allowed) {
    try {
      allowed = await isGroupAdmin(sock, jid, msg);
    } catch (err) {
      console.error('[control] cek admin gagal:', err.message);
    }
  }
  if (!allowed) {
    // Saat grup off, penolakan dibuat diam supaya grup tidak terganggu
    if (!wasOff) await sock.sendMessage(jid, { text: `Perintah !${cmd} hanya bisa dipakai admin grup, owner, atau nomor bot.` }, { quoted: msg });
    return;
  }

  const old = offGroups.get(jid);
  if (cmd === 'off') {
    if (wasOff) {
      await sock.sendMessage(jid, { text: 'Bot sudah off di grup ini.' }, { quoted: msg });
      return;
    }
    offGroups.set(jid, { jid, at: new Date().toISOString(), by: userPart(senderIds(sock, msg)[0]) });
  } else {
    if (!wasOff) {
      await sock.sendMessage(jid, { text: 'Bot sudah on di grup ini.' }, { quoted: msg });
      return;
    }
    offGroups.delete(jid);
  }
  try {
    await save();
    await sock.sendMessage(jid, {
      text: cmd === 'off'
        ? 'Bot dimatikan di grup ini. Admin grup, owner, atau nomor bot bisa menyalakan lagi dengan !on.'
        : 'Bot aktif lagi di grup ini.',
    }, { quoted: msg });
  } catch (err) {
    // Batalkan perubahan di memori kalau file gagal ditulis
    if (old) offGroups.set(jid, old); else offGroups.delete(jid);
    console.error('[control] gagal simpan:', err.message);
    await sock.sendMessage(jid, { text: `Gagal menyimpan status: ${err.message}` }, { quoted: msg });
  }
}

// !paneldisable: matikan proses bot dari sisi aplikasi. Hanya owner atau nomor bot, selain itu diabaikan.
export async function handlePanelDisable(sock, msg, jid) {
  if (!isOwner(sock, msg)) {
    console.log(`[control] !paneldisable diabaikan. remoteJid=${msg.key?.remoteJid} ids=${senderIds(sock, msg).join(',')}`);
    return;
  }
  await sock.sendMessage(jid, { text: 'Bot dimatikan dari panel. Untuk menyalakan lagi, buka web KiosPanel dan start panel.' }, { quoted: msg });
  console.log('[control] !paneldisable dijalankan owner, proses berhenti.');
  setTimeout(() => process.exit(0), 1500);
}
