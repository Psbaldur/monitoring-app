// Zdroj: Věstník veřejných zakázek. Další zdroje (např. média) mohou mít vlastní soubor vedle.
const API = 'https://api.vvz.nipez.cz/api/submissions/';

async function json(cesta) {
  const r = await fetch(API + cesta, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** Vrací [hlavní záznam, formuláře]. */
exports.stahni = id => Promise.all([json(id), json('children/search?submission=' + id)]);
