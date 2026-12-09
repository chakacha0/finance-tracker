"use strict";

const seed = require("../seeders/20261209020000-demo-veronika");

module.exports = {
  up(queryInterface) {
    return seed.up(queryInterface, { skipMissingUserWithoutPassword: true });
  },

  down(queryInterface) {
    return seed.down(queryInterface);
  },
};
