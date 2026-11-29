// Fitur !wm: ganti watermark (nama pack dan author) pada stiker WebP.
// Tanpa library tambahan: metadata WhatsApp (chunk EXIF di WebP) dibuat langsung dengan Buffer.
import { randomUUID } from 'node:crypto';

// Watermark default untuk stiker buatan bot (!sa, !savid, dan !wm tanpa teks)
export const DEFAULT_WATERMARK = 'Made by experimental bot by Rifkeh';

function chunksOf(buf) {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('File stiker bukan WebP');
  }
  const list = [];
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    list.push({ id, data: Buffer.from(buf.subarray(off + 8, off + 8 + size)) });
    off += 8 + size + (size % 2);
  }
  return list;
}

// Ukuran gambar dari header VP8 atau VP8L (dipakai kalau perlu membuat chunk VP8X)
function frameSize(list) {
  const vp8 = list.find((c) => c.id === 'VP8 ');
  if (vp8) return { w: vp8.data.readUInt16LE(6) & 0x3fff, h: vp8.data.readUInt16LE(8) & 0x3fff };
  const vp8l = list.find((c) => c.id === 'VP8L');
  if (vp8l) {
    const bits = vp8l.data.readUInt32LE(1);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  return { w: 512, h: 512 };
}

// Blok TIFF kecil berisi JSON metadata pack, format yang dibaca WhatsApp
function buildExif(packname, author) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': randomUUID(),
    'sticker-pack-name': packname,
    'sticker-pack-publisher': author,
    emojis: [],
  }), 'utf8');
  const head = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // header TIFF little-endian, IFD di offset 8
    0x01, 0x00,                                     // 1 entry
    0x41, 0x57, 0x07, 0x00,                         // tag 0x5741, tipe UNDEFINED
    0x00, 0x00, 0x00, 0x00,                         // panjang JSON (diisi di bawah)
    0x16, 0x00, 0x00, 0x00,                         // offset JSON = 22
  ]);
  head.writeUInt32LE(json.length, 14);
  return Buffer.concat([head, json]);
}

// Kembalikan WebP yang sama dengan nama pack dan author diganti (chunk EXIF lama dibuang)
export function withStickerMeta(webp, packname, author = '') {
  const list = chunksOf(webp).filter((c) => c.id !== 'EXIF');
  const exif = buildExif(packname, author);
  const vp8x = list.find((c) => c.id === 'VP8X');
  if (vp8x) {
    vp8x.data[0] |= 0x08; // flag EXIF
  } else {
    const { w, h } = frameSize(list);
    const d = Buffer.alloc(10);
    d[0] = 0x08;
    d.writeUIntLE(w - 1, 4, 3);
    d.writeUIntLE(h - 1, 7, 3);
    list.unshift({ id: 'VP8X', data: d });
  }
  list.push({ id: 'EXIF', data: exif });

  const parts = [];
  for (const c of list) {
    const head = Buffer.alloc(8);
    head.write(c.id, 0, 4, 'ascii');
    head.writeUInt32LE(c.data.length, 4);
    parts.push(head, c.data);
    if (c.data.length % 2) parts.push(Buffer.alloc(1));
  }
  const body = Buffer.concat(parts);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 4, 'ascii');
  riff.writeUInt32LE(body.length + 4, 4);
  riff.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([riff, body]);
}

// !wm <teks>: reply stiker, lalu kirim stiker yang sama dengan watermark baru
// deps: { downloadMediaMessage, normalizeMessageContent, logger }
export async function handleWatermark(sock, msg, jid, content, text, deps) {
  const typed = text.slice(3).trim().replace(/\s+/g, ' ').slice(0, 60);
  const wmText = typed || DEFAULT_WATERMARK;
  const ctx = content.extendedTextMessage?.contextInfo || null;
  const quoted = ctx?.quotedMessage ? deps.normalizeMessageContent(ctx.quotedMessage) : null;

  if (!quoted?.stickerMessage) {
    await sock.sendMessage(jid, { text: 'Reply stiker yang mau diberi watermark, lalu ketik `!wm <teks>`. Tanpa teks dipakai watermark default.' }, { quoted: msg });
    return;
  }
  await sock.sendMessage(jid, { text: 'Sedang memasang watermark...' }, { quoted: msg });
  try {
    const dlMsg = {
      key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
      message: quoted,
    };
    const buf = await deps.downloadMediaMessage(dlMsg, 'buffer', {}, { logger: deps.logger, reuploadRequest: sock.updateMediaMessage });
    const out = withStickerMeta(buf, wmText, wmText);
    await sock.sendMessage(jid, { sticker: out }, { quoted: msg });
  } catch (err) {
    console.error('Watermark gagal:', err?.message);
    await sock.sendMessage(jid, { text: `Gagal pasang watermark: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  }
}
