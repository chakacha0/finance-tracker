// Общий экземпляр сервиса курсов (один кэш на всё приложение)
const models = require("../models");
const { createRateService } = require("./exchangeRates");

module.exports = createRateService(models);