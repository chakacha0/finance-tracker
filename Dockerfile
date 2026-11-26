FROM node:22-alpine
WORKDIR /app

COPY package*.json ./
# sequelize-cli лежит в devDependencies, а он нужен для миграций,
# поэтому ставим все зависимости (без --only=production)
RUN npm ci

COPY . .

EXPOSE 3000

# сначала миграции, потом запуск сервера
CMD ["sh", "-c", "npx sequelize-cli db:migrate && node server.js"]