// Zdroj: portál Zakázky GOV. Čte veřejný seznam (název, popis, zadavatel, lhůta), mail není potřeba.
// Detaily se záměrně nestahují: portál omezuje počet dotazů a po několika rychlých za sebou vrací 403.
const API = 'https://api.isd.nipez.cz/isd/seznam/zakazek/hlavni-seznam';
const WEB = 'https://zakazky.gov.cz/verejne-zakazky/';
const DETAIL = { VEREJNA_ZAKAZKA: 'detail-zakazky/', DNS: 'detail-zakazky-dns/', SYSTEM_KVALIFIKACE: 'detail-zakazky-system-kvalifikace/', SOUTEZ_O_NAVRH: 'detail-zakazky-soutez-o-navrh/' };
const DRUH = { DNS: 'Dynamický nákupní systém', SYSTEM_KVALIFIKACE: 'Systém kvalifikace', SOUTEZ_O_NAVRH: 'Soutěž o návrh' };
const NA_STRANKU = 50, STRANEK = 10;

async function stranka(token) {
  const r = await fetch(API, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      filtr: { skupinaZakazek: 'VSE' },
      strankovani: { strankovaci_token_zaznamu: token, pocet_zaznamu: NA_STRANKU },
      razeni: { atribut: 'DATUM_UVEREJNENI_NA_ZAKAZKY_GOV', typ_razeni: 'SESTUPNE' }
    })
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** Nové neukončené zakázky od nejnovější. Při chybě nevrátí nic, aby mezi běhy nevznikla mezera. */
exports.nove = async function (zname, { nacti = stranka, pauza = 2000, stranek = STRANEK } = {}) {
  const out = [], ted = Date.now();
  let token = '';
  for (let s = 0; s < stranek; s++) {
    if (s) await new Promise(r => setTimeout(r, pauza));
    const d = await nacti(token);
    if (!Array.isArray(d.polozky)) throw new Error('portál změnil formát dat');
    let nova = 0, znama = 0;
    for (const p of d.polozky) {
      const id = 'gov-' + p.identifikator_NIPEZ;
      if (zname.has(id)) { znama++; continue; }
      if (p.stav && !['AKTIVNI_NEUKONCEN', 'NAPLANOVAN'].includes(p.stav)) continue; // zadané a zrušené
      nova++;
      out.push({
        id, stav: 'hotovo', nazev: p.nazev_verejne_zakazky || '', zadavatel: p.nazev_zadavatele || '',
        popis: (p.popis_predmetu || '').slice(0, 15000), lhuta: p.lhuta_pro_podani || '',
        druh: DRUH[p.typ_zadavaciho_postupu] || '', cpv: [],
        url: WEB + (DETAIL[p.typ_zadavaciho_postupu] ? DETAIL[p.typ_zadavaciho_postupu] + encodeURIComponent(p.identifikator_NIPEZ) : ''),
        datum: new Date(ted - out.length * 1000).toISOString() // seznam datum neuvádí, zachová se aspoň pořadí
      });
    }
    if (d.posledni_stranka || !d.polozky.length || (znama && !nova)) break;
    token = d.polozky[d.polozky.length - 1].strankovaci_token;
  }
  return out;
};
