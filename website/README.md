# vibecodrs.tech

Сайт VibePlayer: статическая страница, API отзывов и вход по коду из письма. `npm run build` копирует публичные файлы без сборщика. Кнопки читают публичный GitHub Release репозитория `z9hie/Vibe-` и показывают опубликованные установщик и portable-файл.

## Cloudflare Workers (текущий способ публикации)

Команды выполняются из папки `website`:

```powershell
npx --yes wrangler@4 login
npm test
npm run deploy
```

Worker называется `vibeplayer`. `build.mjs` копирует только публичные файлы в `dist`, а `worker.js` подключает существующие обработчики `/api/*`. Исходники серверной части и секреты в статические файлы не попадают.

### Отзывы и вход по почте

Для нового развёртывания создай базу командой `npx --yes wrangler@4 d1 create vibeplayer-reviews`. В существующем проекте база уже подключена, повторно создавать её не нужно. Пример привязки:

```json
"d1_databases": [{
  "binding": "DB",
  "database_name": "vibeplayer-reviews",
  "database_id": "ID из результата команды",
  "migrations_dir": "migrations"
}]
```

Примени схему: `npx --yes wrangler@4 d1 migrations apply vibeplayer-reviews --remote`.
Команда применяет все миграции, включая `0002_email_auth.sql`: существующие отзывы сохраняются.

Для отправки писем подключи Resend, подтверди домен отправителя и добавь `EMAIL_FROM` в `vars` конфигурации, например `VibePlayer <login@auth.vibecodrs.tech>`. Секреты вводи только через интерактивные команды:

```powershell
npx --yes wrangler@4 secret put RESEND_API_KEY
npx --yes wrangler@4 secret put SESSION_SECRET
```

`SESSION_SECRET` — случайный секрет длиной не менее 32 символов. Если он уже задан, не меняй без необходимости: это завершит существующие сессии. Не сохраняй секреты в Git. После изменения конфигурации выполни `npm run deploy`. Без настройки почты страница и чтение отзывов работают, но новые пользователи не могут войти. Полная инструкция: [DEPLOYMENT.md](DEPLOYMENT.md).

### Домен

Домен уже настроен. При работе над входом не меняй NS и привязку Worker. DNS-записи подтверждения почтового отправителя добавляются отдельно и не должны заменять существующие MX/TXT.

## Cloudflare Pages (альтернативный способ)

Создай Pages project из GitHub-репозитория `z9hie/Vibe-` со следующими параметрами:

- Production branch: `main`
- Root directory: `website`
- Build command: оставить пустым
- Build output directory: `.`

После первого успешного деплоя открой **Workers & Pages → проект → Custom domains** и добавь `vibecodrs.tech`. Если домен зарегистрирован у другого регистратора, сначала добавь зону в Cloudflare и установи выданные Cloudflare nameservers у регистратора. HTTPS выпустится автоматически после проверки DNS.

## Публикация загрузок

Сайт читает последний опубликованный GitHub Release через публичный API. Он находит `.exe` по именам `VibePlayer Setup ...exe` и `VibePlayer ...exe`. Когда в релиз добавят установщик и portable-файл, кнопки начнут вести на прямые ссылки. До этого они ведут на список релизов GitHub и показывают статус.

Сборка создаёт локальные файлы `release/VibePlayer Setup 0.1.2.exe` и `release/VibePlayer 0.1.2.exe`. Исходники в `main` и файлы в GitHub Releases обновляются отдельно: после изменения приложения нужно повысить версию, запустить Windows build и опубликовать новый релиз с обоими проверенными файлами. Сайт получает последний опубликованный релиз автоматически; для смены версии повторный деплой сайта не требуется.
