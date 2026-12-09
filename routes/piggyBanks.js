const express = require("express");
const models = require("../models");
const authMiddleware = require("../middleware/auth");
const { listPiggyBanks } = require("../utils/piggyBanks");
const { addBaseAmounts } = require("../utils/addBaseAmounts");
const { DEFAULT_CURRENCY } = require("../utils/currencies");
const rateService = require("../utils/rateService");

const router = express.Router();
router.use(authMiddleware);

router.get("/", async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [list, user] = await Promise.all([
      listPiggyBanks(models, userId),
      models.User.findByPk(userId, { attributes: ["baseCurrency"] }),
    ]);
    const baseCurrency = user?.baseCurrency || DEFAULT_CURRENCY;
    const date = new Date().toISOString().slice(0, 10);
    const banks = list.map((bank) => ({
      id: bank.id,
      name: bank.name,
      currency: bank.currency,
      current: Number(bank.current),
      goal: Number(bank.goal),
    }));
    const positive = banks.filter((bank) => bank.current !== 0)
      .map((bank) => ({ id: bank.id, currency: bank.currency, date, amount: bank.current }));
    const converted = new Map((await addBaseAmounts(rateService, baseCurrency, positive))
      .map(({ id, baseAmount }) => [id, baseAmount]));
    res.json({
      baseCurrency,
      banks: banks.map((bank) => ({
        ...bank,
        baseAmount: bank.current === 0 ? 0 : converted.get(bank.id),
      })),
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
