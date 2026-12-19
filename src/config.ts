// Идентификатор приложения Jamendo передаётся во время сборки.
// Не сохраняй его в Git: для локальной сборки используй .env.local,
// а для GitHub Actions — секрет VITE_JAMENDO_CLIENT_ID.
export const JAMENDO_CLIENT_ID = (
  import.meta.env.VITE_JAMENDO_CLIENT_ID || ''
).trim();

export const JAMENDO_ENABLED = JAMENDO_CLIENT_ID.length > 0;