// Zdroje mailů: podle odesílatele se vybere, jak z mailu získat zakázky a jak doplnit podrobnosti.
const core = require('../web/core.js').Core();

module.exports = [
  {
    klic: 'vvz',
    od: 'vvz@nipez.cz',
    zMailu: core.parseMail,
    podrobnosti: async z => core.extract(...await require('./vestnik').stahni(z.id))
  }
];
