"use strict";

const bcrypt = require("bcrypt");
const { QueryTypes } = require("sequelize");
const validatePassword = require("../utils/validatePassword");

const EMAIL = "rauheishaveronika@gmail.com";
const ACCOUNT_NAME = "Основная карта для повседневных расходов";
const BUDGETS = {
  "Жильё и коммунальные услуги": 920,
  "Продукты и супермаркеты": 410,
  "Транспорт": 120,
  "Кафе и рестораны": 155,
  "Здоровье": 110,
  "Культура и досуг": 160,
  "Образование": 125,
  "Связь и подписки": 90,
  "Дом и быт": 125,
  "Подарки": 110,
  "Одежда и обувь": 155,
  "Поездки": 240,
};
const MONTHLY_OPERATIONS = [
  // День, категория, сумма со знаком и варианты описания по месяцам.
  [1, "Зарплата", 2380, "Основная выплата по зарплате за прошлый месяц"],
  [2, "Жильё и коммунальные услуги", -760, "Аренда квартиры за текущий месяц"],
  [2, "Продукты и супермаркеты", -96.40, "Овощи, курица и крупы, чтобы приготовить обеды на рабочую неделю",
    "Рыба, молодой картофель и зелень для домашних ужинов", "Бакалея, фрукты и молочные продукты на неделю"],
  [3, "Связь и подписки", -37.50, "Ежемесячная оплата домашнего интернета"],
  [4, "Транспорт", -48.20, "Проездной на метро и наземный транспорт"],
  [5, "Кафе и рестораны", -26.30, "Завтрак в пекарне после утренней прогулки", "Обед с коллегой между встречами",
    "Кофе и два круассана по дороге в парк"],
  [6, "Дом и быт", -28.80, "Стиральный порошок и средство для кухни", "Фильтры для кувшина и губки для посуды",
    "Пакеты для сортировки отходов и бытовые мелочи"],
  [7, "Продукты и супермаркеты", -58.60, "Свежий хлеб, сыр и ягоды на рынке", "Фрукты, творог и орехи для перекусов",
    "Яйца, фермерский сыр и овощи с рынка"],
  [8, "Связь и подписки", -24.90, "Абонентская плата за мобильную связь"],
  [9, "Здоровье", -32.40, "Аптечные покупки для домашней аптечки", "Витамины и пластыри в дорогу",
    "Покупки в аптеке после консультации"],
  [10, "Культура и досуг", -41.60, "Два билета на вечерний показ в кино", "Билеты на экскурсию по выставочным залам",
    "Место на акустическом концерте в небольшом зале"],
  [11, "Продукты и супермаркеты", -74.85, "Продукты для домашней пиццы и салата к приходу гостей",
    "Ингредиенты для пасты с грибами и завтраков на выходные", "Покупки для супа, запеканки и перекусов"],
  [12, "Образование", -58, "Оплата занятий разговорным английским"],
  [13, "Кафе и рестораны", -48.70, "Ужин с друзьями после кино", "Поздний обед в небольшом грузинском кафе",
    "Два блюда и чай в кафе после выставки"],
  [14, "Транспорт", -19.80, "Такси домой после поздней встречи", "Такси до вокзала с вещами",
    "Поездка на такси после визита в мастерскую"],
  [15, "Зарплата", 620, "Аванс за первую половину месяца"],
  [16, "Продукты и супермаркеты", -67.35, "Мясо, крупы и овощи для нескольких обедов с собой",
    "Йогурт, фрукты и продукты для домашних сэндвичей", "Замороженные овощи, рыба и рис для будних ужинов"],
  [17, "Подарки", -54.20, "Книга и открытка на день рождения подруги", "Цветы и сладости к семейному ужину",
    "Чайный набор и упаковка для подарка коллеге"],
  [18, "Подработка", 270, "Гонорар за оформление презентации для небольшого проекта",
    "Оплата за вычитку текстов для каталога мастерской", "Гонорар за монтаж короткого видео к городскому событию"],
  [19, "Дом и быт", -36.70, "Лампочки и удлинитель для рабочего стола", "Полотенце и органайзер для ванной",
    "Стеклянные контейнеры для хранения приготовленных обедов"],
  [20, "Связь и подписки", -15.90, "Ежемесячная подписка на музыку и подкасты"],
  [21, "Продукты и супермаркеты", -69.10, "Кофе в зёрнах, хлеб и овощи к выходным", "Молоко, яйца и продукты для выпечки",
    "Батон, сливочное масло и продукты для семейного завтрака"],
  [22, "Жильё и коммунальные услуги", -132.45, "Оплата воды, электричества и обслуживания дома по квитанции"],
  [23, "Кафе и рестораны", -29.60, "Чай и десерты после прогулки по городу", "Ланч в кафе рядом с библиотекой",
    "Суп и сэндвич по дороге с курсов"],
  [24, "Здоровье", -24, "Аптечные расходы и средства ухода", "Покупка назального спрея и термометра",
    "Раствор для линз и увлажняющие капли"],
  [25, "Культура и досуг", -43, "Материалы для занятия по керамике", "Билет на камерный спектакль",
    "Оплата участия в мастер-классе по печатной графике"],
  [26, "Продукты и супермаркеты", -74.30, "Овощи, зелень и продукты для семейного ужина",
    "Покупки для запечённой рыбы и гарнира", "Бакалея и ингредиенты для пирога к выходным"],
  [27, "Образование", -29, "Учебные материалы к занятиям английским", "Рабочая тетрадь для разговорного курса",
    "Пособие по иллюстрации для домашних упражнений"],
  [28, "Транспорт", -14.50, "Поездка домой с покупками для квартиры", "Такси после вечернего занятия",
    "Поездка от вокзала после возвращения в город"],
];

const MONTHLY_EVENTS = [
  [
    [6, "Культура и досуг", -37, "Билеты на вечернюю экскурсию по городу"],
    [14, "Подарки", -86, "Подарочный сертификат в книжный магазин для сестры"],
    [20, "Возвраты и кешбэк", 32.80, "Кешбэк за покупки в супермаркетах за прошлый месяц"],
  ],
  [
    [7, "Одежда и обувь", -138, "Повседневные ботинки на смену старой паре"],
    [16, "Поездки", -113.60, "Билеты в Гродно на выходные и обратно"],
    [26, "Подработка", 195, "Оплата за серию фотографий для страницы кофейни"],
  ],
  [
    [5, "Дом и быт", -73.90, "Набор посуды для маленькой кухни"],
    [12, "Одежда и обувь", -89, "Тёплый свитер для прохладных вечеров"],
    [19, "Возвраты и кешбэк", 41.50, "Возврат за отменённое занятие в творческой студии"],
  ],
  [
    [8, "Поездки", -184, "Ночь в гостевом доме во время поездки в Брест"],
    [15, "Здоровье", -76, "Плановый осмотр у стоматолога"],
    [23, "Подработка", 280, "Гонорар за вёрстку программы небольшого фестиваля"],
  ],
  [
    [9, "Подарки", -64.50, "Букет и набор конфет для семейного праздника"],
    [16, "Одежда и обувь", -164, "Непромокаемая куртка для прогулок и поездок"],
    [24, "Возвраты и кешбэк", 48.20, "Возврат за одежду, которая не подошла по размеру"],
  ],
  [
    [9, "Поездки", -67, "Билеты на электричку и автобус для поездки на озеро"],
    [13, "Образование", -46, "Разовое занятие по обработке фотографий"],
    [22, "Подработка", 230, "Оплата за оформление стенда для ярмарки ремесленников"],
  ],
];

const CATEGORY_TYPES = new Map(
  [...MONTHLY_OPERATIONS, ...MONTHLY_EVENTS.flat()].map(([, category, amount]) => [
    category, amount > 0 ? "income" : "expense",
  ]),
);
const CATEGORY_NAMES = [...CATEGORY_TYPES.keys()];

async function findUser(sequelize, transaction) {
  // Синхронизируемся с регистрацией по тому же email.
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:email))", {
    replacements: { email: EMAIL }, transaction,
  });
  const users = await sequelize.query(
    'SELECT id, "emailVerifiedAt" FROM "Users" WHERE lower(email) = :email FOR UPDATE',
    { replacements: { email: EMAIL }, transaction, type: QueryTypes.SELECT },
  );
  if (users.length > 1) {
    throw new Error("В базе несколько пользователей с этим email.");
  }
  return users[0];
}

function findDemoAccount(sequelize, userId, transaction) {
  return sequelize.query(
    'SELECT id, "createdAt" FROM "Accounts" WHERE "userId" = :userId AND name = :name FOR UPDATE',
    { replacements: { userId, name: ACCOUNT_NAME }, transaction, type: QueryTypes.SELECT },
  );
}

function makeOperations(now, categories, userId, accountId) {
  const operations = [];
  for (let month = MONTHLY_EVENTS.length - 1; month >= 0; month--) {
    for (const [day, category, amount, ...descriptions] of [...MONTHLY_OPERATIONS, ...MONTHLY_EVENTS[month]]) {
      if (month === 0 && day > now.getUTCDate()) continue;
      const { id: categoryId, name, type } = categories.get(category);
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - month, day));
      const variationInCents = descriptions.length > 1 ? month * (day % 5 - 2) * 47 : 0;
      operations.push({
        userId, accountId, categoryId, type,
        description: descriptions[month % descriptions.length],
        category: name,
        amount: (Math.round(Math.abs(amount) * 100) + variationInCents) / 100,
        currency: "BYN",
        source: "manual",
        date: date.toISOString().slice(0, 10),
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  return operations;
}

module.exports = {
  async up(queryInterface, { skipMissingUserWithoutPassword = false } = {}) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      const now = new Date();
      const timestamps = { createdAt: now, updatedAt: now };
      let user = await findUser(sequelize, transaction);
      if (!user) {
        const password = process.env.DEMO_PASSWORD;
        if (!password && skipMissingUserWithoutPassword) return;
        const errors = validatePassword(password);
        if (errors.length) {
          throw new Error(`Задайте DEMO_PASSWORD для новой учётки: ${errors.join(", ")}`);
        }
        [user] = await queryInterface.bulkInsert("Users", [{
          email: EMAIL,
          passwordHash: await bcrypt.hash(password, 10),
          emailVerifiedAt: now,
          role: "user",
          baseCurrency: "BYN",
          ...timestamps,
        }], { returning: true, transaction });
      } else if (!user.emailVerifiedAt) {
        await queryInterface.bulkUpdate("Users", {
          emailVerifiedAt: now,
          emailVerificationHash: null,
          emailVerificationExpiresAt: null,
          updatedAt: now,
        }, { id: user.id }, { transaction });
      }

      const userId = user.id;
      const accounts = await findDemoAccount(sequelize, userId, transaction);
      if (accounts.length) {
        // У счёта и операций из одной загрузки совпадает createdAt.
        const [{ exists }] = await sequelize.query(
          'SELECT EXISTS (SELECT 1 FROM "Transactions" WHERE "accountId" = :id AND "userId" = :userId AND "createdAt" = :createdAt)',
          { replacements: { ...accounts[0], userId }, type: QueryTypes.SELECT, transaction },
        );
        if (accounts.length === 1 && exists) return;
        throw new Error(`Счёт «${ACCOUNT_NAME}» уже существует. Проверьте его перед загрузкой записей.`);
      }

      const [account] = await queryInterface.bulkInsert("Accounts", [{
        userId, name: ACCOUNT_NAME, type: "card", currency: "BYN", initialBalance: 320,
        ...timestamps,
      }], { returning: true, transaction });
      const existingCategories = await sequelize.query(`
        SELECT DISTINCT ON (name) id, name, type FROM "Categories"
        WHERE "userId" = :userId AND "parentId" IS NULL AND name IN (:names)
          AND type = CASE WHEN name IN (:incomeNames) THEN 'income' ELSE 'expense' END
        ORDER BY name, id
      `, {
        replacements: { userId, names: CATEGORY_NAMES, incomeNames: CATEGORY_NAMES.filter((name) => CATEGORY_TYPES.get(name) === "income") },
        transaction, type: QueryTypes.SELECT,
      });
      const categoriesByName = new Map(existingCategories.map((category) => [category.name, category]));
      const missingCategories = CATEGORY_NAMES.filter((name) => !categoriesByName.has(name));
      if (missingCategories.length) {
        const categories = await queryInterface.bulkInsert("Categories", missingCategories.map((name) => ({
          userId, name, type: CATEGORY_TYPES.get(name), budget: BUDGETS[name] ?? null, ...timestamps,
        })), { returning: true, transaction });
        for (const category of categories) categoriesByName.set(category.name, category);
      }
      await queryInterface.bulkInsert("Transactions", makeOperations(now, categoriesByName, userId, account.id), {
        transaction,
      });
    });
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      const user = await findUser(sequelize, transaction);
      if (!user) return;
      const accounts = await findDemoAccount(sequelize, user.id, transaction);
      if (!accounts.length) return;
      if (accounts.length > 1) throw new Error(`Найдено несколько счетов «${ACCOUNT_NAME}».`);

      const [{ id, createdAt }] = accounts;
      const replacements = { id, createdAt, userId: user.id, names: CATEGORY_NAMES };
      const [{ seeded, inUse }] = await sequelize.query(`
        SELECT EXISTS (
          SELECT 1 FROM "Transactions"
          WHERE "accountId" = :id AND "userId" = :userId AND "createdAt" = :createdAt
        ) AS seeded, (
          EXISTS (SELECT 1 FROM "Transactions"
            WHERE "accountId" = :id AND ("createdAt" <> :createdAt OR "userId" IS DISTINCT FROM :userId))
          OR EXISTS (SELECT 1 FROM "Transfers" WHERE "fromAccountId" = :id OR "toAccountId" = :id)
          OR EXISTS (SELECT 1 FROM "Deposits" WHERE "payoutAccountId" = :id)
        ) AS "inUse"
      `, { replacements, transaction, type: QueryTypes.SELECT });
      if (!seeded || inUse) throw new Error("Счёт изменён или используется в других операциях.");

      await queryInterface.bulkDelete("Transactions", { accountId: id, userId: user.id, createdAt }, { transaction });
      await sequelize.query(`
        DELETE FROM "Categories" c
        WHERE c."userId" = :userId AND c."createdAt" = :createdAt AND c.name IN (:names)
          AND NOT EXISTS (SELECT 1 FROM "Transactions" t WHERE t."categoryId" = c.id)
          AND NOT EXISTS (SELECT 1 FROM "Categories" child WHERE child."parentId" = c.id)
      `, { replacements, transaction });
      await queryInterface.bulkDelete("Accounts", { id, userId: user.id }, { transaction });
    });
  },
};
