// Счёт по умолчанию — самый старый счёт пользователя. Если счетов нет, создаётся «Основной».
async function getDefaultAccount({ Account, User, sequelize }, userId, transaction) {
  const first = (t) => Account.findOne({
    where: { userId },
    order: [["id", "ASC"]],
    transaction: t,
  });
  const account = await first(transaction);
  if (account) return account;

  async function createIfMissing(t) {
    // Both account endpoints can run concurrently for a new user.
    const user = await User.findByPk(userId, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
    const existing = await first(t);
    if (existing) return existing;
    return Account.create({
      userId,
      name: "Основной",
      type: "card",
      currency: user?.baseCurrency || "BYN",
      initialBalance: 0,
    }, { transaction: t });
  }
  return transaction ? createIfMissing(transaction) : sequelize.transaction(createIfMissing);
}

module.exports = { getDefaultAccount };
