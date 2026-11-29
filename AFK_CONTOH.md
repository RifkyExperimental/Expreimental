# Contoh alur fitur AFK

## 1. Masuk AFK (`!afk <alasan>`)
Bot membalas dengan kartu AFK (gambar) dan teks:
```
@Budi sekarang AFK.
Alasan: lagi makan siang
Sejak 12:05 WIB.
```
Tanpa alasan, bot memilih salah satu alasan default dari `AFK_DEFAULT_REASONS`.

## 2. Saat ada yang tag atau reply orang AFK
Bot mengirim kartu AFK orang itu:
```
@Budi lagi AFK sejak 12:05 WIB (25 menit lalu).
Alasan: lagi makan siang
```

## 3. Saat balik dari AFK (sambutan per durasi)
- 1 detik sampai 5 menit (cepat): `@Budi balik dalam 2 menit? Lu abis dari toilet apa gimana, kok cepet amat 🚽`
- sekitar 30 menit (tigapuluh): `@Budi balik setelah 30 menit. Tanggung amat, kayak nunggu mie instan tapi keburu bosen 🍜`
- sekitar 1 jam (satujam): `@Budi, 1 jam AFK. Tadi ke mana aja? Jangan bilang ketiduran lagi, mager banget kamu 😴`
- sekitar 3 jam (tigajam): `Akhirnya @Budi muncul setelah 3 jam. Kirain udah pindah kota, bilang aja kalau udah lupa sama grup 🥲`
- 5 jam atau lebih (lama): `WOI @Budi BALIK JUGA! 6 jam lu ke mana, udah pindah alam atau baru sadar punya HP? 📱👽`

Status AFK dihapus setelah sambutan. Kalimat bisa diedit di `afk_lines.js`.
