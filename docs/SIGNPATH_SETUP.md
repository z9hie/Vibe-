# Подпись Windows-сборок через SignPath

Это разовая настройка владельца проекта. Слушателям ничего устанавливать или настраивать не нужно.

## Перед заявкой

1. Включи двухфакторную аутентификацию на GitHub и в будущем аккаунте SignPath.
2. Убедись, что репозиторий публичный, содержит `LICENSE`, описание функций в `README.md` и уже опубликованный Windows-релиз.
3. Проверь, что в README есть ссылка на `CODE_SIGNING.md` с политикой подписи.

## Заявка

Открой https://signpath.org/apply и укажи:

- **Project name:** VibePlayer
- **Repository:** https://github.com/z9hie/Vibe-
- **Download page:** https://github.com/z9hie/Vibe-/releases
- **License:** MIT
- **CI system:** GitHub Actions
- **Description:** Компактный музыкальный плеер для Windows с Dynamic Island, поиском Jamendo, очередью и избранным.

## После одобрения

В SignPath создай проект и настрой подпись PE-файлов (`.exe`) с проверкой метаданных: product name и product version должны совпадать с VibePlayer.

В GitHub открой **Settings → Secrets and variables → Actions** и добавь:

### Variables

- `SIGNPATH_ENABLED` = `true`
- `SIGNPATH_ORGANIZATION_ID` — Organization ID из SignPath
- `SIGNPATH_PROJECT_SLUG` — slug проекта
- `SIGNPATH_SIGNING_POLICY_SLUG` — slug политики подписи, обычно `release-signing`
- `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` = `windows-executables`

### Secret

- `SIGNPATH_API_TOKEN` — API-токен SignPath

Токен нельзя отправлять в чат или коммитить в репозиторий.

## Выпуск подписанной версии

1. Создай новый тег версии, например `v0.1.1`.
2. GitHub Actions соберёт `.exe` и отправит запрос на подпись.
3. Подтверди запрос в панели SignPath.
4. После завершения workflow в GitHub Release появятся подписанные установщик и portable-версия.

Даже после подписи SmartScreen может некоторое время показывать предупреждение, пока накапливается репутация. Полностью исключить его при установке из интернета позволяет распространение через Microsoft Store.
