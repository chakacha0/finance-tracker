const SYSTEM_CATEGORY_NAMES = new Set(["вклады", "кредиты", "копилки"]);

function isSystemCategoryName(name) {
  return typeof name === "string" && SYSTEM_CATEGORY_NAMES.has(name.trim().toLowerCase());
}

module.exports = { isSystemCategoryName };
