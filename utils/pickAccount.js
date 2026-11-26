// Счёт для списания: должен принадлежать пользователю и быть в нужной валюте.
class AccountError extends Error {}

async function pickAccount({ Account }, userId, currency, accountId, transaction) {
  if (accountId !== undefined && accountId !== null && accountId !== "") {
    const account = await Account.findOne({
      where: { id: Number(accountId) || 0, userId },
      transaction,
    });
    if (!account) throw new AccountError("Счёт не найден");
    if (account.currency !== currency) {
      throw new AccountError(`Выберите счёт в валюте ${currency}`);
    }
    return account;
  }
  // счёт не указан — берём первый подходящий по валюте
  const account = await Account.findOne({
    where: { userId, currency },
    order: [["id", "ASC"]],
    transaction,
  });
  if (!account) {
    throw new AccountError(
      `Нет счёта в валюте ${currency}. Создайте его на странице «Счета»`,
    );
  }
  return account;
}

module.exports = { pickAccount, AccountError };