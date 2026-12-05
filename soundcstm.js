// Stiker suara: !sasoundcstm (gambar/GIF/video + audio) dan !savidsound (video dengan audionya sendiri).
// Encoder ada di soundcstm-encode.js. Semua file sementara dibuat di folder temp dan dihapus di finally.
//
// !sasoundcstm, input lewat reply (satu pesan hanya bisa reply satu pesan lain), dua pola:
//   1. Gambar/GIF/video dengan caption !sasoundcstm, sambil reply audio (voice note / mp3).
//   2. Audio dikirim sebagai dokumen dengan caption !sasoundcstm, sambil reply gambar/GIF/video.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { withStickerMeta, DEFAULT_WATERMARK } from './wm.js';
import {
  SOUNDCSTM_MAX_SECONDS, STICKER_MAX_BYTES, encodeAudio, encodeVisual, hasAudioStream, isAudible, probeDuration, trimAudio,
} from './soundcstm-encode.js';

export { SOUNDCSTM_MAX_SECONDS };
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const PHOTO_MAX_SECONDS = 30; // batas audio untuk foto (gambar statis)

// Cari gambar/GIF/video dari pesan perintah atau dari pesan yang di-reply
function findVisual(sources) {
  for (const s of sources) {
    if (s.content.imageMessage) return { dlMsg: s.dlMsg, media: s.content.imageMessage, kind: 'image' };
    if (s.content.videoMessage) return { dlMsg: s.dlMsg, media: s.content.videoMessage, kind: 'video' };
  }
  return null;
}

// Cari audio: audioMessage (voice note / audio) atau dokumen dengan mimetype audio/*
function findAudio(sources) {
  for (const s of sources) {
    if (s.content.audioMessage) return { dlMsg: s.dlMsg, media: s.content.audioMessage };
    const doc = s.content.documentMessage;
    if (doc?.mimetype?.startsWith('audio/')) return { dlMsg: s.dlMsg, media: doc };
  }
  return null;
}

// Durasi yang dicoba berurutan: durasi penuh dulu, lalu dipangkas 9 dan 6 detik kalau fps/kualitas belum cukup.
// Foto tidak dipangkas: audio tetap utuh sampai 30 detik, yang diturunkan hanya fps/kualitas.
function durationSteps(full, photo) {
  if (photo) return [full];
  return [full, ...[9, 6].filter((d) => d < full)];
}

// Inti pembuatan stiker suara, dipakai dua command: audio (potong, mono) lalu visual (WebP bertahap <= 500 KiB).
// Mengembalikan { webp, audio, seconds }. Melempar error yang jelas kalau tidak bisa.
async function buildSoundSticker({ dir, visualPath, kind, audioPath, audioBytes, maxSeconds, loop, keepQuality = false }) {
  const audio = await encodeAudio(audioPath, dir, audioBytes, maxSeconds, { keepQuality });
  if (!(await isAudible(audio.file))) throw new Error('audio senyap atau terlalu pelan');
  for (const seconds of durationSteps(audio.seconds, keepQuality)) {
    const visual = await encodeVisual(visualPath, kind, seconds, dir, { loop });
    if (visual) {
      const audioFile = seconds < audio.seconds ? await trimAudio(audio.file, dir, seconds) : audio.file;
      return { webp: await readFile(visual.file), audio: await readFile(audioFile), seconds };
    }
  }
  throw new Error(`stiker tidak muat di ${STICKER_MAX_BYTES / 1024} KiB walau fps, kualitas, dan durasi sudah diturunkan. Coba GIF/video yang lebih sederhana atau lebih pendek`);
}

// Upload dan kirim stiker suara seperti sendVideoAsSoundSticker (library). Pesan perintah jadi quote.
async function sendSoundSticker(sock, wa, jid, msg, { webp, audio, seconds }) {
  if (!sock.user?.id || typeof sock.waUploadToServer !== 'function' || typeof sock.relayMessage !== 'function') {
    throw new Error('socket belum siap untuk upload');
  }
  const { stickerMessage } = await wa.prepareWAMessageMedia(
    { sticker: webp, mimetype: 'image/webp', width: 512, height: 512, isAnimated: true },
    { upload: sock.waUploadToServer },
  );
  const { audioMessage } = await wa.prepareWAMessageMedia(
    { audio, mimetype: 'audio/ogg; codecs=opus', seconds, ptt: false },
    { upload: sock.waUploadToServer },
  );
  if (!stickerMessage?.directPath || !audioMessage?.directPath) throw new Error('upload stiker suara tidak berhasil');
  stickerMessage.audioMessage = audioMessage;

  // Salin pesan perintah untuk quote, supaya pesan asli tidak berubah
  const quoted = wa.proto.WebMessageInfo.decode(
    wa.proto.WebMessageInfo.encode(wa.proto.WebMessageInfo.fromObject(msg)).finish(),
  );
  const full = wa.generateWAMessageFromContent(jid, { audioStickerMessage: { message: { stickerMessage } } }, {
    userJid: sock.user.id,
    quoted,
  });
  await sock.relayMessage(jid, full.message, { messageId: full.key.id });
}

// deps: { wa (modul whatsbibz), logger, ctx = contextInfo dari pesan perintah }
export async function handleSoundCustom(sock, msg, jid, content, ctx, deps) {
  const { wa, logger } = deps;
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });

  // Pesan yang di-reply (kalau ada), dibungkus seperti pesan biasa agar bisa di-download
  const quotedContent = ctx?.quotedMessage ? wa.normalizeMessageContent(ctx.quotedMessage) : null;
  const sources = [{ dlMsg: msg, content }];
  if (quotedContent) {
    sources.push({
      dlMsg: { key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, message: quotedContent },
      content: quotedContent,
    });
  }

  const visual = findVisual(sources);
  const audio = findAudio(sources);
  if (!visual && !audio) {
    return reply('Pakai: kirim gambar/GIF/video dengan caption !sasoundcstm sambil reply audio, atau kirim audio dengan caption !sasoundcstm sambil reply gambar/GIF/video.');
  }
  if (!visual) return reply('Gambar, GIF, atau video-nya belum ada. Reply media itu dengan !sasoundcstm.');
  if (!audio) return reply('Audio-nya belum ada. Reply audio (voice note atau mp3) dengan !sasoundcstm.');

  await reply('Sedang membuat stiker suara...');
  const dir = await mkdtemp(path.join(tmpdir(), 'scust-'));
  try {
    const dl = { logger, reuploadRequest: sock.updateMediaMessage };
    const visBuf = await wa.downloadMediaMessage(visual.dlMsg, 'buffer', {}, dl);
    const audBuf = await wa.downloadMediaMessage(audio.dlMsg, 'buffer', {}, dl);
    if (visBuf.length > MAX_INPUT_BYTES || audBuf.length > MAX_INPUT_BYTES) {
      throw new Error('file terlalu besar, maksimal 20 MB per file');
    }

    const visIn = path.join(dir, visual.kind === 'image' ? 'in.img' : 'in.vid');
    const audIn = path.join(dir, 'in.aud');
    await writeFile(visIn, visBuf);
    await writeFile(audIn, audBuf);

    // Foto: audio sampai 30 detik tanpa downscale, gambar diam. GIF/video: di-loop, maksimal 13 detik.
    const photo = visual.kind === 'image';
    const out = await buildSoundSticker({
      dir, visualPath: visIn, kind: visual.kind, audioPath: audIn, audioBytes: audBuf.length,
      maxSeconds: photo ? PHOTO_MAX_SECONDS : SOUNDCSTM_MAX_SECONDS, loop: true, keepQuality: photo,
    });
    out.webp = withStickerMeta(out.webp, DEFAULT_WATERMARK);
    await sendSoundSticker(sock, wa, jid, msg, out);
  } catch (err) {
    console.error('Stiker suara custom gagal:', err?.code, err?.message);
    await reply(`Gagal membuat stiker suara: ${err?.message || 'error tidak diketahui'}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// !savidsound: video dengan audionya sendiri jadi stiker suara. Audio dan durasi mengikuti video (maks 13 detik), video diputar sekali.
export async function handleSoundVideo(sock, msg, jid, { wa, logger }) {
  await sock.sendMessage(jid, { text: 'Sedang membuat sticker...' }, { quoted: msg });
  const dir = await mkdtemp(path.join(tmpdir(), 'vidsnd-'));
  try {
    const video = await wa.downloadVideoForSoundSticker(msg);
    const inFile = path.join(dir, 'in.mp4');
    await writeFile(inFile, video);
    if (!(await hasAudioStream(inFile))) throw new Error('video ini tidak punya audio. Pakai !savid untuk stiker tanpa suara.');

    const duration = await probeDuration(inFile);
    const out = await buildSoundSticker({
      dir, visualPath: inFile, kind: 'video', audioPath: inFile, audioBytes: video.length,
      maxSeconds: Math.min(SOUNDCSTM_MAX_SECONDS, duration), loop: false,
    });
    await sendSoundSticker(sock, wa, jid, msg, out);
  } catch (err) {
    console.error('Sticker gagal:', err?.code, err?.message);
    await sock.sendMessage(jid, { text: `Gagal membuat sticker: ${err?.message || 'error tidak diketahui'}` }, { quoted: msg });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
