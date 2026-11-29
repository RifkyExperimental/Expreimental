// Bank kalimat untuk fitur AFK. Mudah diedit tanpa menyentuh logika.
// Placeholder: {pengirim} = @user yang balik dari AFK, {durasi} = lama AFK (misal "1 jam 5 menit").

// Alasan default kalau user cuma ketik !afk tanpa alasan
export const AFK_DEFAULT_REASONS = [
  'lagi ngilang sebentar, jangan dicariin dulu',
  'lagi nyari sinyal kehidupan, doain ya',
  'lagi mager tapi siap dibangunin kalau penting',
  'lagi kabur dari kenyataan sementara',
];

// Sambutan saat user AFK balik, dipilih dari rentang durasi AFK
// cepat: < 5 menit | tigapuluh: 5-45 menit | satujam: 45 menit - 2 jam
// tigajam: 2-5 jam | lama: 5 jam atau lebih
export const AFK_WELCOME_LINES = {
  cepat: [
    '{pengirim} balik dalam {durasi}? Lu abis dari toilet apa gimana, kok cepet amat 🚽',
    'Lah, {pengirim} baru {durasi} udah nongol lagi. Kaget gw, kirain lu lagi kencing 😳',
    '{pengirim} cuma {durasi} AFK. Mau nge-save nomor orang terus kelupaan ya? 🤨',
    'Gercep banget, {pengirim}. Baru {durasi} udah balik, AFK-nya kayak mampir warung doang 🏃',
  ],
  tigapuluh: [
    '{pengirim} balik setelah {durasi}. Tanggung amat, kayak nunggu mie instan tapi keburu bosen 🍜',
    'Hayoo {pengirim}, {durasi} AFK itu ngapain? Jangan bilang cuma scroll doang 😏',
    '{pengirim} udah balik setelah {durasi}. Cukup buat rebahan sih, tapi lumayan lah 😌',
  ],
  satujam: [
    '{pengirim}, {durasi} AFK. Tadi ke mana aja? Jangan bilang ketiduran lagi, mager banget kamu 😴',
    'Balik juga akhirnya, {pengirim}. {durasi} kamu ngilang ke pasar atau ke planet lain? 🪐',
    'Wih {pengirim} udah balik. Grup nungguin {durasi} kayak kuburan, sepi banget 💀',
  ],
  tigajam: [
    'Akhirnya {pengirim} muncul setelah {durasi}. Kirain udah pindah kota, bilang aja kalau udah lupa sama grup 🥲',
    '{durasi} tanpa kabar, {pengirim}. Ini bukan AFK lagi, ini udah kayak hilang di telan drama 🎭',
    'Ya ampun {pengirim}, {durasi}. Aku udah mau bikin acara peringatan buat kamu 🕯️',
  ],
  lama: [
    'WOI {pengirim} BALIK JUGA! {durasi} lu ke mana, udah pindah alam atau baru sadar punya HP? 📱👽',
    '{pengirim} ditelan bumi selama {durasi}, dan sekarang muncul kayak hantu tengah malam 👻',
    'Selamat datang kembali di dunia nyata, {pengirim}. Berita dunia udah ganti {durasi} ini 📰',
    '{durasi} AFK, {pengirim}? Kami udah bikin tim pencari, tapi tim-nya ikut AFK juga 🧭',
  ],
};
