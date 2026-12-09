## Task execution rules

- Analyze only files relevant to the current task.
- Do not scan the entire repository unnecessarily.
- Avoid reading the same files repeatedly.
- Do not perform unrelated refactoring.
- Prefer minimal and targeted changes.
- Reuse existing architecture and business logic.
- Split large tasks into independent stages.
- Run targeted tests before running the full test suite.
- Avoid repeatedly executing identical failed commands.
- Report blockers instead of retrying indefinitely.
- Provide concise summaries of completed changes.

# Инструкции для Codex

## Где вносить изменения

- В корне находится сервер на JavaScript/CommonJS. `server.js` подключает Express-маршруты из `routes/`, создаёт общий HTTP-сервер для API и `sockets.js`. Проверки входных данных и координация операций находятся в обработчиках, общие расчёты и правила — в `utils/`, модели и ассоциации — в `models/`.
- `my-app/` — отдельный npm-пакет с React SPA на JavaScript/JSX и ES-модулях. Точки входа — `src/main.jsx` и `src/App.jsx`. Страницы и компоненты находятся в `src/components/`, HTTP-вызовы — в `src/api/`, общие функции — в `src/lib/`, стили экранов — в `src/style/`.
- Подключай новые HTTP-вызовы через общий Axios-клиент `my-app/src/api/client.js`. Меняя API, проверь соответствующий клиентский модуль и его потребителей. Сохраняй стиль соседнего кода, именование React-компонентов в PascalCase и русскоязычные сообщения интерфейса.
- Стек по Dockerfile и lock-файлам: Node.js 22, PostgreSQL 16, Express 5.2.1, Sequelize 6.37.8, Sequelize CLI 6.6.5, `pg` 8.23.0, Socket.IO и клиент 4.8.4, bcrypt 6.0.0, jsonwebtoken 9.0.3. Фронтенд: React/React DOM 19.3.0, React Router 7.18.5, Axios 1.20.0, Vite 8.3.1, Oxlint 1.86.0. Версии npm-зависимостей сверяй с соответствующим `package-lock.json`. `mongoose` объявлен в корне, подключение приложения к БД реализовано через Sequelize и PostgreSQL.

## Инварианты бизнес-логики

- Баланс счёта вычисляется из `initialBalance` и движений по операциям, переводам и вкладам. Используй `utils/overdraft.js` для расчёта движений и проверки списания. При изменении денежных потоков проверяй итоговое изменение каждого затронутого счёта, включая удаление дохода или перевода. Отрицательный баланс допускается для типа `credit`. Проводки из одной операции и проверку баланса выполняй в одной транзакции БД с блокировкой затронутых строк по существующему шаблону.
- При привязке счёта и категории проверяй владельца, валюту счёта и тип категории там, где их требует операция. См. `utils/pickAccount.js`, `utils/defaultAccount.js` и `resolveCategory` в `routes/transactions.js`. У старых записей возможны пустые `userId`, `accountId`, `currency` и `categoryId`; текстовое поле `category` сохранено для совместимости.
- Обычные операции имеют `source: "manual"`. Погашения кредитов, взносы в копилки и корректировки баланса создают связанные записи с `source` соответственно `loan`, `piggy` и `adjustment`. API истории также возвращает синтетические записи вкладов с `type: "deposit"` и строковым `id`. Учитывай `readOnly` в журнале и сохраняй серверный запрет редактирования и удаления связанных записей.
- Графики платежей по кредитам и проценты по вкладам рассчитываются в `utils/loanMath.js` и `utils/depositMath.js`. `utils/deposits.js` доначисляет проценты при обращении к данным. Чтение списка вкладов, счетов или истории может записывать начисления. При изменении типов движений проверяй баланс, историю и аналитику.
- Используй `utils/rateService.js` для конвертации. Курсы НБ РБ хранятся относительно BYN и кэшируются по валюте и дате. Исторический `baseAmount` рассчитывается на дату операции, сводка счетов — по текущему курсу. `baseAmount: null` означает отсутствие курса. Учитывай `DECIMAL` из PostgreSQL и даты `DATEONLY` при расчётах и сериализации. Отчёты фронтенда находятся в `my-app/src/components/analytics/` и `my-app/src/lib/analytics.js`.

## Авторизация, валидация и ошибки

- Для закрытых HTTP-маршрутов используй `middleware/auth.js` и `req.user.id`. Выборки и изменения личных ресурсов ограничивай владельцем. Для `/admin` после `auth` вызывается `requireAdmin`, который проверяет актуальную роль в БД. `RequireAuth` и `RoleRoute` управляют переходами в интерфейсе, доступ к данным проверяет сервер.
- `routes/userAuth.js` хеширует пароли bcrypt и проверяет их правила через `utils/validatePassword.js`. Access JWT действует 15 минут, refresh JWT — 7 дней. В БД хранится один SHA-256-хеш refresh на пользователя, он заменяется при входе и обновлении, очищается при выходе. Клиент хранит токены в `localStorage` и объединяет параллельные обновления после `401` через общий Axios-клиент.
- Для копилок согласуй изменения в `sockets.js` и `my-app/src/components/layout/PiggyBank.jsx`: access JWT передаётся в `handshake.auth.token`, доступ к комнате и взнос проверяются по членству, ожидаемые ошибки идут через callback `{ ok: false, error }`. HTTP-список копилок для аналитики находится в `routes/piggyBanks.js`.
- Валидируй входные данные на сервере до записи, включая числовые границы, допустимые значения и принадлежность связанных записей. Сохраняй контракт `{ error }` и `details` там, где их читает клиент. Используй `400` для некорректного запроса, `401` для отсутствующей или недействительной сессии, `403` для недостаточных прав, `404` для отсутствующей записи, `409` для конфликта. Для новых неожиданных ошибок используй общий обработчик `server.js` через `next(error)`.

## Конфигурация, БД и команды

- `config/config.js` выбирает PostgreSQL через `DATABASE_URL` для `development`, `test` и `production`. Для локального запуска задай `DATABASE_URL`, `JWT_SECRET` и `JWT_REFRESH_SECRET` в окружении бэкенда. Для Compose нужны также `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`; Compose формирует URL с хостом `db`. Текущий `.env.example` содержит JS-фрагмент, поэтому значения сверяй с `docker-compose.yml`, `config/config.js` и `utils/tokens.js`. Храни реальные секреты в локальном окружении.
- Меняй схему новой датированной миграцией `up`/`down` в `migrations/` и синхронизируй модель в `models/`. `models/index.js` автоматически загружает модели и вызывает `associate`. Проверяй миграции на чистой и обновляемой локальной БД с учётом старых данных. Файл `migrations/20261115000000-admin-user.js` выполняется при миграции и создаёт либо повышает администратора по `ADMIN_EMAIL`. Перед запуском на своей тестовой БД явно задай `ADMIN_EMAIL` и `ADMIN_PASSWORD`, поскольку в миграции есть встроенные значения. Демо-сидер в `seeders/` загружает старые операции без владельца; его откат удаляет все операции.
- Из корня: `npm ci` и `npm --prefix my-app ci` устанавливают зависимости по двум lock-файлам. Для локальной БД — `npx sequelize-cli db:migrate`, затем `node server.js` (порт `3000`, проверка процесса `GET /health`). В корневом `package.json` скриптов нет.
- Из корня: `npm --prefix my-app run dev`, `npm --prefix my-app run lint`, `npm --prefix my-app run build`, `npm --prefix my-app run preview`. `VITE_API_URL` задаёт адрес API, по умолчанию клиент использует `http://localhost:3000`.
- `docker compose up --build` поднимает PostgreSQL, бэкенд, Nginx и Adminer. Контейнер бэкенда выполняет миграции при старте. В Docker фронтенд собирается с `VITE_API_URL=/api`; `my-app/nginx.conf` убирает префикс `/api/` при проксировании, обслуживает `/socket.io/` и возвращает `index.html` для маршрутов SPA.
- Тестовых файлов и npm-скриптов тестирования в репозитории нет. Для изменений фронтенда запускай lint и build. Для серверных изменений проверяй затронутые HTTP- и Socket.IO-сценарии на отдельной локальной БД, включая ожидаемые отказы и связанные изменения баланса. `GET /health` подтверждает ответ процесса.

## Рекомендации, требующие согласования владельца

- Заменить JS-фрагмент в `.env.example` шаблоном переменных с безопасными заглушками.
- Убрать встроенные учётные данные администратора и согласовать способ его создания для новых и уже развёрнутых БД с учётом применённой миграции.
- Согласовать тестовый стек и добавить регрессии для расчёта баланса, миграций старых данных и проверки прав доступа.
