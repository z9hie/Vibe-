// Единый публичный идентификатор приложения Jamendo.
// Его можно встроить в desktop-клиент, но это не секрет: пользователи смогут его извлечь.
// Для сборки без изменения исходников используй VITE_JAMENDO_CLIENT_ID в .env.local.
const EMBEDDED_JAMENDO_CLIENT_ID = '';

export const JAMENDO_CLIENT_ID = (
  import.meta.env.VITE_JAMENDO_CLIENT_ID || EMBEDDED_JAMENDO_CLIENT_ID
).trim();

export const JAMENDO_ENABLED = JAMENDO_CLIENT_ID.length > 0;