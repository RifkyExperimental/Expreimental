// Fitur !info: ringkasan bot (nama, status, uptime, prefix, daftar command, cara pakai).
const STARTED_AT = Date.now();

function formatUptime(ms) {
  const totalMin = Math.floor(ms / 60000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  const parts = [];
  if (d) parts.push(`${d} hari`);
  if (h) parts.push(`${h} jam`);
  parts.push(`${m} menit`);
  return parts.join(' ');
}

// sections: MENU_SECTIONS dari index.js, supaya daftar command selalu sama dengan !menu
export async function handleInfo(sock, msg, jid, sections, prefix = '!') {
  const commands = sections
    .flatMap((sec) => sec.items.map(([cmd]) => cmd.split(' ')[0]))
    .filter((c, i, arr) => arr.indexOf(c) === i);
  const botName = sock.user?.name || 'Bot WA';

  const text = [
    '╭━━━━━━━━━━━━━━━╮',
    '   *🤖 INFO BOT*',
    '╰━━━━━━━━━━━━━━━╯',
    '',
    `• *Nama:* ${botName}`,
    '• *Status:* ✅ Aktif',
    `• *Uptime:* ${formatUptime(Date.now() - STARTED_AT)}`,
    `• *Prefix:* \`${prefix}\``,
    `• *Jumlah command:* ${commands.length}`,
    '',
    '*📋 Daftar command:*',
    commands.map((c) => `\`${c}\``).join(', '),
    '',
    '*💡 Cara pakai:*',
    '• Ketik command langsung, bisa di chat pribadi atau grup.',
    '• *Tag:* ketik command lalu @orang, contoh `!kiss @orang`.',
    '• *Reply:* reply pesan orang lain, lalu ketik command.',
    '• *Media:* kirim foto/video dengan caption command, atau reply media yang sudah ada.',
    '• Ketik `!menu` untuk penjelasan lengkap.',
  ].join('\n');

  await sock.sendMessage(jid, { text }, { quoted: msg });
}
