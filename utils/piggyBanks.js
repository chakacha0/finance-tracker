async function listPiggyBanks({ PiggyMember, PiggyBank }, userId) {
  const memberships = await PiggyMember.findAll({ where: { userId }, attributes: ["piggyBankId"] });
  const ids = memberships.map((member) => member.piggyBankId);
  if (!ids.length) return [];
  return PiggyBank.findAll({ where: { id: ids }, order: [["createdAt", "DESC"]] });
}

module.exports = { listPiggyBanks };
