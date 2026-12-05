// Encoder untuk fitur !sasoundcstm (dipakai soundcstm.js).
// - encodeAudio: potong audio maks 13 detik, lalu Ogg Opus mono. Audio besar/panjang pakai bitrate lebih rendah.
// - encodeVisual: gambar/GIF/video jadi WebP animasi, diturunkan bertahap (fps, skala, kualitas) sampai <= 500 KiB.
// Semua file hasil ditulis di folder temp milik pemanggil. Penghapusan folder temp ada di soundcstm.js (finally).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { stat } from 'node:fs/promises';
import path from 'node:path';

const execFileP = promisify(execFile);

export const SOUNDCSTM_MAX_SECONDS = 13;
export const STICKER_MAX_BYTES = 500 * 1024;
const BIG_AUDIO_BYTES = 1024 * 1024; // di atas 1 MB dianggap audio besar
const FFMPEG_TIMEOUT = 90000;

// Tahap penurunan kualitas, dari yang paling bagus ke paling hemat.
// Ukuran gambar SELALU 512x512 penuh (skala stiker standar WA, tidak diperkecil).
// fps = frame per detik (6-10), q = kualitas WebP (0-100).
const STICKER_SIZE = 512;
const TIERS = [
  { fps: 10, q: 60 },
  { fps: 10, q: 45 },
  { fps: 8, q: 40 },
  { fps: 8, q: 30 },
  { fps: 6, q: 30 },
  { fps: 6, q: 20 },
];

function ffmpeg(args, timeout = FFMPEG_TIMEOUT) {
  return execFileP('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
    timeout,
    maxBuffer: 1024 * 1024,
  });
}

export async function probeDuration(file) {
  const { stdout } = await execFileP('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
    timeout: 30000,
  });
  const d = Number(stdout.trim());
  if (!Number.isFinite(d) || d <= 0) throw new Error('durasi audio tidak terbaca');
  return d;
}

// Audio: potong ke maxSeconds, lalu mono Opus. Dua tahap (stereo 64k lalu mono) karena pola ini sudah terbukti bisa diputar di WA.
// Audio besar (> 1 MB) atau panjang (> 13 detik) memakai mono 16k, lainnya mono 24k.
// keepQuality (khusus foto): potong ke maxSeconds lalu Opus stereo 96k tanpa downscale, satu tahap.
// Kalau proses ini gagal, otomatis turun ke jalur lama (mono) sebagai fallback darurat.
export async function encodeAudio(inFile, dir, audioBytes, maxSeconds = SOUNDCSTM_MAX_SECONDS, { keepQuality = false } = {}) {
  const duration = await probeDuration(inFile);
  const out = path.join(dir, 'audio.ogg');

  if (keepQuality) {
    try {
      await ffmpeg(['-i', inFile, '-t', String(maxSeconds), '-map', '0:a:0', '-vn',
        '-c:a', 'libopus', '-b:a', '96k', '-ac', '2', '-ar', '48000', '-f', 'ogg', out]);
      const seconds = Math.min(maxSeconds, Math.max(1, await probeDuration(out)));
      return { file: out, seconds, big: false, quality: 'high' };
    } catch (err) {
      console.error('[soundcstm] encode audio kualitas tinggi gagal, pakai fallback mono:', err?.message);
    }
  }

  const big = audioBytes > BIG_AUDIO_BYTES || duration > maxSeconds;
  const stereo = path.join(dir, 'audio_stereo.ogg');
  await ffmpeg(['-i', inFile, '-t', String(maxSeconds), '-map', '0:a:0', '-vn',
    '-c:a', 'libopus', '-b:a', '64k', '-ac', '2', '-ar', '48000', '-f', 'ogg', stereo]);
  await ffmpeg(['-i', stereo, '-vn', '-c:a', 'libopus', '-b:a', big ? '16k' : '24k', '-ac', '1', '-ar', '48000',
    '-f', 'ogg', out]);

  const seconds = Math.min(maxSeconds, Math.max(1, await probeDuration(out)));
  return { file: out, seconds, big, quality: 'low' };
}

// Potong audio yang sudah jadi ke durasi lebih pendek (tanpa encode ulang, hemat CPU)
export async function trimAudio(file, dir, seconds) {
  const out = path.join(dir, `audio_${seconds}s.ogg`);
  await ffmpeg(['-i', file, '-t', String(seconds), '-c:a', 'copy', '-f', 'ogg', out]);
  return out;
}

// Cek apakah file punya stream audio (dipakai !savidsound sebelum encode)
export async function hasAudioStream(file) {
  const { stdout } = await execFileP('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index',
    '-of', 'csv=p=0', file], { timeout: 30000 });
  return stdout.trim().length > 0;
}

// Audio tidak boleh senyap: volumedetect, minimal di atas -70 dB
export async function isAudible(file) {
  const { stderr } = await execFileP('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-i', file,
    '-af', 'volumedetect', '-f', 'null', '-'], { timeout: 60000 });
  const m = stderr.match(/max_volume:\s*(-?[\d.]+|-inf)\s*dB/i);
  return Boolean(m) && m[1] !== '-inf' && Number(m[1]) > -70;
}

// Visual: gambar diam dibuat tetap diam tapi punya frame (noise sangat kecil), GIF/video di-loop.
// Semua diputar selama durasi audio. Mengembalikan { file, tier, size } atau null kalau tidak muat.
// loop: video diulang sampai durasi habis (default true, untuk !sasoundcstm); false = diputar sekali (!savidsound)
export async function encodeVisual(inFile, kind, duration, dir, { loop = true } = {}) {
  const out = path.join(dir, 'sticker.webp');
  const inputArgs = kind === 'image'
    ? ['-loop', '1', '-framerate', '10', '-i', inFile]
    : (loop ? ['-stream_loop', '-1', '-i', inFile] : ['-i', inFile]);
  const motion = kind === 'image' ? 'noise=alls=6:allf=t,' : '';

  for (const tier of TIERS) {
    const vf = `${motion}fps=${tier.fps},scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease:flags=lanczos,` +
      'format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
    await ffmpeg([...inputArgs, '-t', duration.toFixed(2), '-an', '-vf', vf, '-c:v', 'libwebp_anim',
      '-q:v', String(tier.q), '-loop', '0', '-compression_level', '5', '-threads', '2', out]);
    const size = (await stat(out)).size;
    console.log(`[soundcstm] fps ${tier.fps} q ${tier.q} durasi ${duration.toFixed(1)}s -> ${size} byte`);
    if (size <= STICKER_MAX_BYTES) return { file: out, tier, size };
  }
  return null;
}
