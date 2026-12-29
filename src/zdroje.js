// Zdroje zakázek. Každý má nove({ zname, prvni }) → záznamy s id, nazev, datum a stav,
// a pokud vrací stav "ceka", také podrobnosti(zaznam). Média lze přidat jako další položku.
const core = require('../web/core.js').Core();
const VESTNIK = 'vvz@nipez.cz', DNI = 30;

module.exports = ({ GMAIL_ADRESA, GMAIL_HESLO, PREPOSLAL }) => [
  {
    klic: 'vvz', nazev: 'Věstník',
    nove: async ({ prvni }) => {
      // Ručně přeposlané maily se berou jen do chvíle, než se uloží první zakázky.
      const od = [VESTNIK].concat(prvni && PREPOSLAL && PREPOSLAL.trim() || []);
      const maily = await require('./gmail').nactiMaily(GMAIL_ADRESA, GMAIL_HESLO, DNI, od);
      return maily.flatMap(m => core.parseMail(m.html).map(z => ({ ...z, datum: m.datum.toISOString(), stav: 'ceka' })));
    },
    podrobnosti: async z => core.extract(...await require('./vestnik').stahni(z.id))
  },
  { klic: 'gov', nazev: 'Zakázky GOV', nove: ({ zname }) => require('./zakazky-gov').nove(zname) }
];
