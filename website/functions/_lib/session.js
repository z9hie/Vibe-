import { readCookie } from './http.js';

const COOKIE_NAME = 'vibecodrs_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeBase64Url(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decodeBase64Url(value) {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function signingKey(secret, usage) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage,
  );
}

export async function createSessionCookie(user, secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Не настроен секрет сессии.');
  const payload = encodeBase64Url(encoder.encode(JSON.stringify({
    provider: user.provider || 'telegram',
    id: user.id,
    name: user.name,
    expires: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })));
  const key = await signingKey(secret, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
  const value = COOKIE_NAME + '=' + payload + '.' + encodeBase64Url(signature);
  return value + '; Path=/; Max-Age=' + SESSION_SECONDS + '; HttpOnly; Secure; SameSite=Lax';
}

export async function getSession(request, secret) {
  if (typeof secret !== 'string' || secret.length < 32) return null;
  const [payload, signature, ...extra] = readCookie(request, COOKIE_NAME).split('.');
  if (!payload || !signature || extra.length) return null;
  try {
    const key = await signingKey(secret, ['verify']);
    const valid = await crypto.subtle.verify('HMAC', key, decodeBase64Url(signature), encoder.encode(payload));
    if (!valid) return null;
    const session = JSON.parse(decoder.decode(decodeBase64Url(payload)));
    if (!['telegram', 'email'].includes(session.provider) || typeof session.id !== 'string' ||
        typeof session.name !== 'string' || !Number.isFinite(session.expires) ||
        session.expires <= Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch {
    return null;
  }
}

export function clearSessionCookie() {
  return COOKIE_NAME + '=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
}
