# Iron Front — сайт с предложкой

## Запуск
1. Установи Node.js 18+
2. `npm install`
3. `ADMIN_PASSWORD=твой-пароль npm start`  (Windows: `set ADMIN_PASSWORD=твой-пароль && npm start`)
4. Сайт: http://localhost:3000   Админка: http://localhost:3000/admin.html

## Выложить в интернет (Render)
1. Залей папку на GitHub.
2. render.com → New → Web Service → выбери репозиторий.
3. Build: `npm install`, Start: `npm start`.
4. В Environment добавь `ADMIN_PASSWORD` (сложный пароль).
5. ВАЖНО: на бесплатном тарифе диск стирается при перезапуске. Добавь Disk (платно) и поставь `DATA_DIR` на его путь, либо используй VPS.
