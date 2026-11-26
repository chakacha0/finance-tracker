// Счёт по умолчанию — самый старый счёт пользователя. Если счетов нет, создаётся «Основной».
async function getDefaultAccount({ Account, User }, userId, transaction) {
  let account = await Account.findOne({
    where: { userId },
    order: [["id", "ASC"]],
    transaction,
  });
  if (!account) {
    const user = await User.findByPk(userId, { transaction });
    account = await Account.create(
      {
        userId,
        name: "Основной",
        type: "card",
        currency: user?.baseCurrency || "BYN",
        initialBalance: 0,
      },
      { transaction },
    );
  }
  return account;
}

module.exports = { getDefaultAccount };