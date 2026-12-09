// Находит (или создаёт) у пользователя основную категорию расходов и подкатегорию в ней.
// Используется, когда операции создаются автоматически (например, платёж по кредиту).
async function ensureSubcategory(Category, userId, rootName, subName, transaction, type = "expense") {
  const [root] = await Category.findOrCreate({
    where: { userId, type, parentId: null, name: rootName },
    defaults: { budget: null },
    transaction,
  });
  const [sub] = await Category.findOrCreate({
    where: { userId, type, parentId: root.id, name: subName },
    transaction,
  });
  return sub;
}

module.exports = { ensureSubcategory };