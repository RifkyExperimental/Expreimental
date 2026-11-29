// Daftar kalimat untuk !kiss dan !hug. Dipisah dari logika bot supaya mudah ditambah atau diubah.
// Placeholder: {pengirim} = @orang yang kirim command, {target} = @orang yang di-tag.
// Tiap gaya dipilih acak, lalu satu kalimat di dalam gaya itu dipilih acak.

export const ACTION_LINES = {
  kiss: {
    romantis: [
      '{pengirim} pelan-pelan cium pipi {target} sambil bisik "kamu manis banget hari ini" 💕',
      '{pengirim} cium kening {target} lembut, lalu senyum sendiri 🥰',
      '{pengirim} kasih kecup manis di pipi {target}, hati langsung meleleh 💗',
    ],
    brutal: [
      '{pengirim} NYOSOR {target} tanpa aba-aba, MWAH MWAH MWAH, ga ada rem! 💥',
      '{pengirim} langsung nyerbu {target} dan cium bertubi-tubi, heboh satu kampung 🔥',
      '{pengirim} ga kasih kesempatan kabur, {target} dicium habis-habisan 😤💋',
    ],
    mengokop: [
      '{pengirim} nempel kayak lem ke {target}, ciumannya ga mau lepas 🫠',
      '{pengirim} nyosor {target} terus ga bisa dilepas, {target} pasrah aja 😵',
      '{pengirim} cium {target} lengket banget, sampai susah dipisahin 🙈',
    ],
    'malu-malu': [
      '{pengirim} cium {target} sekilas terus kabur sambil pipi merah 😳💨',
      '{pengirim} mau cium {target} tapi malah ngumpet di balik bantal 🙈',
      '{pengirim} kecup {target} kilat, langsung lari sembunyi di pojokan 🫣',
    ],
  },
  hug: {
    erat: [
      '{pengirim} peluk {target} erat banget sampai susah napas 🤗',
      '{pengirim} nempel kayak perangko ke {target}, pelukan kenceng ga mau lepas 💪',
      '{pengirim} dekap {target} kuat-kuat, ga boleh kabur ya! 🫂',
    ],
    'malu-malu': [
      '{pengirim} pelan-pelan maju meluk {target}, ragu-ragu tapi tetap dipeluk 😳',
      '{pengirim} canggung nyoba meluk {target}, tangannya bingung mau ditaruh mana 🙈',
      '{pengirim} meluk {target} pelan-pelan sambil nunduk malu 🥺',
    ],
    antusias: [
      '{pengirim} lari langsung nubruk dan meluk {target} penuh semangat! 🏃💨',
      '{pengirim} teriak "PELUKK!" lalu hop, meluk {target} heboh 🤩',
      '{pengirim} girang banget dan langsung meluk {target} kenceng 🎉',
    ],
  },
};

// Kalimat asli dari user. Dipakai kalau tanpa tag (command ke bot saja),
// dan 50% kalau ada tag (ditag ke target, 50% sisanya pakai ACTION_LINES)
export const ORIGINAL_LINES = {
  kiss: [
    'Siniii bub emmmuuuaahhh',
    'Ih apaan sih mau cium-cium iyuhh',
    'Awwww lagi manja ya bub? Mwahh~',
    'Sini cium aja aku.. aku ga ngelarang kok~',
  ],
  hug: [
    'Bolehh.. sini aku peyukk',
    'peluk? Gamau ah blom mandi kamu',
    'ehh peluk? Iya.. sini..',
    'Pelukan? Ya.. tinggal peluk doang susah amat!',
  ],
};

// Dipakai kalau pengirim men-tag dirinya sendiri (hanya {pengirim})
export const SELF_LINES = {
  kiss: [
    '{pengirim} mau cium diri sendiri? Narsis amat, cari orang lain dulu 🤣',
    '{pengirim} nyosor pipi sendiri pakai tangan? Kreatif sih, tapi tag orang lain aja 😭',
  ],
  hug: [
    '{pengirim} peluk diri sendiri? Sabar ya, nanti ada yang meluk kok 🥹',
    '{pengirim} meluk badan sendiri di pojokan, kasihan amat... tag orang lain dong 😂',
  ],
};
