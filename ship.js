// Fitur !ship: bank kalimat dan logika pemilihan balasan.
// Placeholder: {pengirim} = @pengirim, {target} = @target, {a} dan {b} = dua orang pada mode pasangan.
// Semua kalimat ada di sini supaya mudah ditambah atau diubah tanpa menyentuh logika.

export const noTargetComments = [
  'Wah {pengirim}, sok jadi mak comblang tapi orangnya aja belum ada. Mau jodohin siapa, angin? 🌬️',
  '{pengirim} sibuk mikirin kecocokan orang lain, padahal jodoh sendiri aja belum kelihatan. Tag dulu, jangan cuma nyender di command 🙄',
  'Hebat ya {pengirim}, mak comblang tanpa klien. Mau ship siapa, tembok? 🧱',
  '{pengirim} udah siap jadi cupid, sayangnya panahnya kosong. Tag orangnya dulu, Kak 🏹',
  'Kurang target, {pengirim}. Jangan-jangan kamu mau ship diri kamu sama kenangan mantan? 😏',
];

export const singleTargetComments = [
  'Eh {pengirim}, {target} belum minta dijodohin, loh. Kasihan, kayaknya dia lagi cari kerjaan, bukan pacar 😂',
  '{pengirim} main jodoh-jodohan sepihak. {target} sih santai aja, kayaknya pura-pura nggak lihat 👀',
  'Pede banget {pengirim} ngejodohin {target} tanpa izin. Kalau ditolak, jangan nangis di grup ya 🤭',
  '{target}, maaf ya, kamu dijodohin {pengirim} secara sepihak. Surat protes bisa diajukan ke admin grup 📨',
  'Kelewat pede, {pengirim}. {target} bahkan belum sempat jawab, udah dipasangin duluan 🙃',
];

export const selfShipComments = [
  '{pengirim} mau ship diri sendiri? Cinta sejati emang selalu dimulai dari cermin 🪞😂',
  'Halu tingkat dewa. {pengirim} jatuh cinta sama bayangan sendiri, dan bayangannya juga cuek 🫠',
  'Self-love kelewat batas, {pengirim}. Boleh suka diri sendiri, tapi jangan sampai nikah sama pantulan kaca 💍🪞',
  '{pengirim} ship diri sendiri, cinta bertepuk sebelah tangan level maksimal. Yang sebelah tangan itu tangan kamu sendiri 🤏',
];

// Komentar pasangan dibagi per rentang persentase (acak 0-100)
export const pairComments = {
  '0-20': [
    'Wah, {a} sama {b} itu kayak charger sama HP mati: tahu cocok, tapi nggak nyambung-nyambung 🔌',
    'Cocok? Hmm, kayaknya lebih cocok kalau kalian jadi temen debat aja 😅',
    'Dari hitungan kami, {a} dan {b} lebih cocok jadi tetangga yang saling pura-pura nggak kenal 🙃',
  ],
  '21-50': [
    'Lumayan lah, tapi masih kayak mie instan tanpa telur, kurang greget 🍜',
    'Setengah jalan, setengah lagi kayaknya ditinggal di grup ini 🫤',
    'Ada harapannya, tapi harapannya juga udah kecapekan 😴',
  ],
  '51-80': [
    'Lumayan nih! Tinggal jujur sama perasaan, jangan kebanyakan gengsi 😏',
    'Cocok, tapi jangan keburu baper. Nanti yang traktir cilok siapa? 🍢',
    'Angkanya enak dilihat, tinggal nunggu satu pihak berani ngomong duluan 💬',
  ],
  '81-100': [
    'Wah, ini sih kebangetan. Undang kami ke nikahannya ya, jangan lupa bawa cilok 😭💍',
    'Cocok parah! Tinggal bilang "ayo", nggak usah drama 🥹',
    'Hampir sempurna. Kalau kalian nggak jadian, kami yang protes ke Tuhan 🙏',
  ],
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const numOf = (jid) => jid.split('@')[0];

function pairRange(percent) {
  if (percent <= 20) return '0-20';
  if (percent <= 50) return '21-50';
  if (percent <= 80) return '51-80';
  return '81-100';
}

function progressBar(percent) {
  const filled = Math.round(percent / 10);
  return '💖'.repeat(filled) + '🤍'.repeat(10 - filled);
}

// Pilih 2 JID berbeda secara acak dari daftar anggota. Mengembalikan null kalau kurang dari 2.
export function pickRandomPair(jids) {
  const list = [...new Set(jids.filter(Boolean))];
  if (list.length < 2) return null;
  const i = Math.floor(Math.random() * list.length);
  let j = Math.floor(Math.random() * (list.length - 1));
  if (j >= i) j++;
  return [list[i], list[j]];
}

// senderJid: JID pengirim. targetJids: daftar JID target (mention atau reply), boleh kosong/duplikat.
// Mengembalikan { text, mentions } siap dikirim ke sock.sendMessage.
export function buildShip(senderJid, targetJids) {
  const targets = [...new Set(targetJids.filter(Boolean))];
  const mention = (text, map) => {
    let out = text;
    for (const [key, jid] of Object.entries(map)) out = out.replaceAll(`{${key}}`, `@${numOf(jid)}`);
    return out;
  };

  // Tanpa target
  if (targets.length === 0) {
    return { text: mention(pick(noTargetComments), { pengirim: senderJid }), mentions: [senderJid] };
  }

  // Target sama dengan pengirim (atau semua target sama dengan pengirim)
  if (targets.length === 1 && targets[0] === senderJid) {
    return { text: mention(pick(selfShipComments), { pengirim: senderJid }), mentions: [senderJid] };
  }

  // Satu target orang lain
  if (targets.length === 1) {
    const t = targets[0];
    return {
      text: mention(pick(singleTargetComments), { pengirim: senderJid, target: t }),
      mentions: [senderJid, t],
    };
  }

  // Dua target (atau lebih, dipakai dua pertama)
  const [a, b] = targets;
  const percent = Math.floor(Math.random() * 101);
  const comment = mention(pick(pairComments[pairRange(percent)]), { a, b });
  const text = [
    '💘 *SHIP CHECKER* 💘',
    '',
    `@${numOf(a)} ❤️ @${numOf(b)}`,
    `${progressBar(percent)} *${percent}%*`,
    '',
    comment,
  ].join('\n');
  return { text, mentions: [a, b] };
}
