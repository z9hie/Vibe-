// Адрес серверного прокси. Jamendo client_id хранится только на сервере
// и никогда не попадает в desktop-клиент.
export const JAMENDO_PROXY_URL = (
  import.meta.env.VITE_JAMENDO_PROXY_URL || ''
).trim().replace(/\/+$/, '');

export const JAMENDO_ENABLED = JAMENDO_PROXY_URL.length > 0;