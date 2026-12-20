# vibecodrs.tech

Минимальная статическая страница VibePlayer. Сборка не нужна. Кнопки читают публичный GitHub Release репозитория `z9hie/Vibe-` и показывают опубликованные установщик и portable-файл.

## Cloudflare Workers (текущий способ публикации)

Команды выполняются из папки `website`:

```powershell
npx --yes wrangler@4 login
npm test
npm run deploy
```

Worker называется `vibeplayer`. `build.mjs` копирует только публичные файлы в `dist`, а `worker.js` подключает существующие обработчики `/api/*`. Исходники серверной части и секреты в статические файлы не попадают.

### Отзывы и Telegram

Создай базу командой `npx --yes wrangler@4 d1 create vibeplayer-reviews`. Добавь полученный `database_id` в `wrangler.jsonc`:

```json
"d1_databases": [{
  "binding": "DB",
  "database_name": "vibeplayer-reviews",
  "database_id": "ID из результата команды",
  "migrations_dir": "migrations"
}]
```

Примени схему: `npx --yes wrangler@4 d1 migrations apply vibeplayer-reviews --remote`.
Добавь `TELEGRAM_BOT_USERNAME` (имя бота без `@`) в секцию `vars` конфигурации. Секреты вводи только через интерактивные команды:

```powershell
npx --yes wrangler@4 secret put TELEGRAM_BOT_TOKEN
npx --yes wrangler@4 secret put SESSION_SECRET
```

`SESSION_SECRET` — случайный секрет длиной не менее 32 символов. Не сохраняй секреты в Git. После изменения конфигурации выполни `npm run deploy`. Без этих настроек страница работает, но отзывы и вход недоступны.

### Домен

Добавь `vibecodrs.tech` в Cloudflare и замени NS у регистратора на выданные Cloudflare. Сохрани существующие DNS-записи, особенно почтовые. После активации зоны открой Worker → Settings → Domains & Routes → Add → Custom Domain и укажи `vibecodrs.tech`. Cloudflare настроит DNS для Worker и HTTPS. Для Telegram Login укажи этот домен через `/setdomain` в BotFather.

## Cloudflare Pages (альтернативный способ)

Создай Pages project из GitHub-репозитория `z9hie/Vibe-` со следующими параметрами:

- Production branch: `main`
- Root directory: `website`
- Build command: оставить пустым
- Build output directory: `.`

После первого успешного деплоя открой **Workers & Pages → проект → Custom domains** и добавь `vibecodrs.tech`. Если домен зарегистрирован у другого регистратора, сначала добавь зону в Cloudflare и установи выданные Cloudflare nameservers у регистратора. HTTPS выпустится автоматически после проверки DNS.

## Публикация загрузок

Сайт читает последний опубликованный GitHub Release через публичный API. Он находит `.exe` по именам `VibePlayer Setup ...exe` и `VibePlayer ...exe`. Когда в релиз добавят установщик и portable-файл, кнопки начнут вести на прямые ссылки. До этого они ведут на список релизов GitHub и показывают статус.

В репозитории уже есть локальные файлы `release/VibePlayer Setup 0.1.1.exe` и `release/VibePlayer 0.1.1.exe`. Чтобы сайт их раздавал, прикрепи оба файла к опубликованному релизу GitHub. После публикации Cloudflare Pages не нужно деплоить заново, список версий загружается на странице.
