const encoder = new TextEncoder();

function hexBytes(value) {
  if (!/^[a-f\d]{64}$/i.test(value)) return null;
  return Uint8Array.from(value.match(/.{2}/g), (pair) => Number.parseInt(pair, 16));
}

function cleanName(value) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
    : '';
}

export async function verifyTelegramUser(user, botToken) {
  if (!user || typeof user !== 'object' || typeof botToken !== 'string' || !botToken) return null;
  const suppliedHash = typeof user.hash === 'string' ? hexBytes(user.hash) : null;
  const userId = String(user.id ?? '');
  const authDate = Number(user.auth_date);
  const now = Math.floor(Date.now() / 1000);
  if (!suppliedHash || !/^\d{1,20}$/.test(userId) || !Number.isSafeInteger(Number(userId)) ||
      !Number.isSafeInteger(authDate) || authDate > now + 30 || now - authDate > 300) return null;

  const checkString = Object.keys(user)
    .filter((key) => key !== 'hash' && user[key] !== undefined && user[key] !== null)
    .sort()
    .map((key) => key + '=' + String(user[key]))
    .join('\n');
  const secret = await crypto.subtle.digest('SHA-256', encoder.encode(botToken));
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(checkString)));
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected[index] ^ suppliedHash[index];
  if (difference !== 0) return null;

  const name = [cleanName(user.first_name), cleanName(user.last_name)].filter(Boolean).join(' ').slice(0, 80);
  if (!name) return null;
  return { id: userId, name };
}

export function validBotUsername(value) {
  const username = typeof value === 'string' ? value.trim().replace(/^@/, '') : '';
  return /^[a-zA-Z0-9_]{5,32}$/.test(username) ? username : '';
}
