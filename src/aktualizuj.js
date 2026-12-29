// Načte nové maily, doplní podrobnosti a uloží zašifrovaná data do web/data (jeden soubor na den).
const fs = require('fs'), path = require('path');
const Sifra = require('../web/sifra.js');

const DNI = 30, ITERACE = 600000, DAVKA = 5, MAX_POKUSU = 10;
const denPraha = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });

/** Řádky "rekonstrukce = 3" nebo "lék = vyřadit"; bez hodnoty platí váha 3. */
function slova(text) {
  return (text || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean).map(r => {
    const [vyraz, v] = r.split('=').map(x => x.trim());
    const n = v === undefined || v === '' ? 3 : /^vy/i.test(v) ? 0 : Number(v);
    if (!vyraz || !(n >= 0)) throw new Error('SLOVA: nesrozumitelný řádek (očekávám např. "rekonstrukce = 3")');
    return { vyraz, vaha: n };
  });
}

async function aktualizuj({ slozka, heslo, textSlov, preposlal, nactiMaily, zdroje = require('./zdroje'), pauza = 1000 }) {
  if (!heslo || heslo.trim().length < 16) throw new Error('HESLO musí mít aspoň 16 znaků, nejlépe 5 náhodných slov.');
  const spolecna = slova(textSlov);
  fs.mkdirSync(slozka, { recursive: true });
  const cesta = n => path.join(slozka, n), soubor = cesta('index.json');
  const index = fs.existsSync(soubor) ? JSON.parse(fs.readFileSync(soubor)) : { sul: Sifra.sul(), iterace: ITERACE, dny: [] };
  const klic = await Sifra.klic(heslo, index.sul, index.iterace);
  const cti = async n => {
    try { return await Sifra.desifruj(klic, n, fs.readFileSync(cesta(n))); }
    catch (e) { throw new Error('Uložená data nejdou dešifrovat. Změnilo se HESLO? Postup je v README.'); }
  };
  const pis = async (n, o) => fs.writeFileSync(cesta(n), await Sifra.zasifruj(klic, n, o));

  const dny = {}, zname = new Set(), zmeneno = new Set();
  if (fs.existsSync(cesta('slova.enc'))) await cti('slova.enc'); // odhalí změněné heslo dřív, než se cokoli zapíše
  for (const d of index.dny.slice(-DNI - 10)) {
    dny[d] = await cti(d + '.enc');
    dny[d].forEach(z => zname.add(z.id));
  }

  // Ručně přeposlané maily se berou jen do chvíle, než se uloží první zakázky.
  const odesilatele = zdroje.map(z => z.od);
  if (preposlal && preposlal.trim() && !index.dny.length) odesilatele.push(preposlal.trim());

  let nove = 0;
  for (const m of await nactiMaily(DNI, odesilatele)) {
    const d = denPraha(m.datum);
    const vlastni = zdroje.filter(z => z.od === m.od);
    for (const zdroj of vlastni.length ? vlastni : zdroje) for (const z of zdroj.zMailu(m.html)) {
      if (zname.has(z.id)) continue;
      zname.add(z.id);
      (dny[d] = dny[d] || []).push({ ...z, zdroj: zdroj.klic, datum: m.datum.toISOString(), stav: 'ceka' });
      zmeneno.add(d); nove++;
    }
  }

  const fronta = Object.keys(dny).sort().reverse().flatMap(d => dny[d].filter(z => z.stav === 'ceka').map(z => [d, z]));
  while (fronta.length) {
    const davka = fronta.splice(0, DAVKA);
    const ok = await Promise.all(davka.map(async ([d, z]) => {
      zmeneno.add(d);
      try {
        const zdroj = zdroje.find(x => x.klic === z.zdroj);
        Object.assign(z, await zdroj.podrobnosti(z), { stav: 'hotovo' });
        delete z.pokusy;
        return true;
      } catch (e) {
        z.pokusy = (z.pokusy || 0) + 1;
        if (z.pokusy >= MAX_POKUSU) z.stav = 'chyba';
        console.warn(z.id + ': ' + e.message);
        return false;
      }
    }));
    if (!ok.some(Boolean)) { console.warn('Zdroj neodpovídá, zbytek doplní další běh.'); break; }
    if (fronta.length) await new Promise(r => setTimeout(r, pauza)); // šetříme servery zdrojů
  }

  for (const d of zmeneno) await pis(d + '.enc', dny[d]);
  const stara = fs.existsSync(cesta('slova.enc')) ? await cti('slova.enc') : null;
  const novaSlova = JSON.stringify(stara) !== JSON.stringify(spolecna);
  if (novaSlova) await pis('slova.enc', spolecna);
  // Běhů je denně víc; ukládá se první úspěšný a pak jen ty, které něco přinesly.
  const dnes = denPraha(new Date());
  const zmena = zmeneno.size > 0 || novaSlova || !index.aktualizovano || denPraha(new Date(index.aktualizovano)) !== dnes;
  index.dny = [...new Set([...index.dny, ...zmeneno])].sort();
  if (zmena) index.aktualizovano = new Date().toISOString();
  if (zmena) fs.writeFileSync(soubor, JSON.stringify(index, null, 1) + '\n');
  const ceka = Object.values(dny).flat().filter(z => z.stav === 'ceka').length;
  console.log(`Nových zakázek: ${nove}, bez podrobností zbývá: ${ceka}${zmena ? '' : ', beze změny'}`);
  return { nove, ceka, zmena };
}

module.exports = { aktualizuj, slova };

if (require.main === module) {
  const { GMAIL_ADRESA, GMAIL_HESLO, HESLO, SLOVA, PREPOSLAL } = process.env;
  aktualizuj({
    slozka: path.join(__dirname, '../web/data'), heslo: HESLO, textSlov: SLOVA, preposlal: PREPOSLAL,
    nactiMaily: (dni, od) => require('./gmail').nactiMaily(GMAIL_ADRESA, GMAIL_HESLO, dni, od)
  }).then(r => {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `zmena=${r.zmena || process.env.GITHUB_EVENT_NAME !== 'schedule'}\n`);
  }).catch(e => { console.error('::error::' + (e.authenticationFailed ? 'Gmail odmítl přihlášení. Zkontrolujte GMAIL_ADRESA a GMAIL_HESLO (heslo aplikace).' : e.message)); process.exit(1); });
}
