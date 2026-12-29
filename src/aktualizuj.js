// Načte nové maily, doplní podrobnosti a uloží zašifrovaná data do web/data (jeden soubor na den).
const fs = require('fs'), path = require('path');
const Sifra = require('../web/sifra.js');

const ozn = require('./oznameni');
const DNI_ZPET = 40, DNI_BEZ_LHUTY = 90, ITERACE = 600000, DAVKA = 5, MAX_POKUSU = 10;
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

async function aktualizuj({ slozka, heslo, textSlov, zdroje, oznam, zkusebni, pauza = 1000 }) {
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
  for (const d of index.dny) {
    dny[d] = await cti(d + '.enc');
    dny[d].forEach(z => zname.add(z.id));
  }

  let nove = 0;
  const varovani = [];
  for (const zdroj of zdroje) {
    try {
      for (const z of await zdroj.nove({ zname, prvni: !index.dny.length })) {
        if (zname.has(z.id)) continue;
        zname.add(z.id);
        const d = denPraha(new Date(z.datum));
        (dny[d] = dny[d] || []).push({ ...z, zdroj: zdroj.klic, pridano: new Date().toISOString() });
        zmeneno.add(d); nove++;
      }
    } catch (e) { // výpadek jednoho zdroje nesmí zastavit ostatní
      const proc = e.authenticationFailed ? 'Gmail odmítl přihlášení, zkontrolujte GMAIL_ADRESA a GMAIL_HESLO' : e.message;
      console.log(`::warning::${zdroj.nazev}: ${proc}`);
      varovani.push(zdroj.nazev);
    }
  }
  if (varovani.length === zdroje.length) throw new Error('Žádný zdroj se nepodařilo načíst.');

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

  // Jednou denně smaže zakázky po lhůtě. Zůstane jen id, aby se nevrátily ze starších mailů.
  const dnes = denPraha(new Date());
  const denPred = n => denPraha(new Date(Date.now() - n * 864e5));
  if (!index.aktualizovano || denPraha(new Date(index.aktualizovano)) !== dnes) {
    for (const d of Object.keys(dny)) {
      dny[d] = dny[d].map(z => {
        if (z.smazano || z.stav === 'ceka' || !(z.lhuta ? new Date(z.lhuta) < Date.now() : d < denPred(DNI_BEZ_LHUTY))) return z;
        zmeneno.add(d);
        return { id: z.id, zdroj: z.zdroj, smazano: true };
      });
      if (d < denPred(DNI_ZPET) && dny[d].every(z => z.smazano)) {
        delete dny[d]; zmeneno.delete(d);
        index.dny = index.dny.filter(x => x !== d);
        fs.rmSync(cesta(d + '.enc'), { force: true });
      }
    }
  }

  let odeslano = false;
  const vychozi = !index.oznameno;
  if (vychozi) index.oznameno = new Date().toISOString(); // první běh jen načte výchozí stav, neposílá ho
  if (oznam) {
    const ted = Date.now(), vse = Object.values(dny).flat().filter(z => !z.smazano && !(z.lhuta && new Date(z.lhuta) < ted));
    const vestnikDnes = vse.some(z => z.zdroj === 'vvz' && denPraha(new Date(z.datum)) === denPraha(new Date(ted)));
    try {
      if (zkusebni) {
        const z = ozn.sestav(vse, spolecna, oznam.web);
        if (z) await oznam.odesli({ ...z, predmet: 'Zkouška: ' + z.predmet });
        console.log(z ? 'Zkušební mail odeslán.' : 'Zkušební mail: žádná zakázka neodpovídá slovům.');
      } else if (ozn.jeCas({ ted, posledni: index.oznameno, vestnikDnes })) {
        const od = [index.oznameno, new Date(ted - 3 * 864e5).toISOString()].sort()[1]; // po delší pauze jen poslední 3 dny
        const z = ozn.sestav(vse, spolecna, oznam.web, od);
        if (z) await oznam.odesli(z);
        console.log(z ? 'Ranní mail odeslán.' : 'Ranní mail: nic nového podle slov, neposílá se.');
        index.oznameno = new Date(ted).toISOString();
        odeslano = true;
      }
    } catch (e) {
      console.log('::warning::Rozesílání: ' + e.message);
      varovani.push('odeslání ranního mailu');
    }
  }

  for (const d of zmeneno) await pis(d + '.enc', dny[d]);
  const stara = fs.existsSync(cesta('slova.enc')) ? await cti('slova.enc') : null;
  const novaSlova = JSON.stringify(stara) !== JSON.stringify(spolecna);
  if (novaSlova) await pis('slova.enc', spolecna);
  // Běhů je denně víc; ukládá se první úspěšný a pak jen ty, které něco přinesly.
  const jinaVarovani = JSON.stringify(index.varovani || []) !== JSON.stringify(varovani);
  const zmena = odeslano || vychozi || jinaVarovani || zmeneno.size > 0 || novaSlova || !index.aktualizovano || denPraha(new Date(index.aktualizovano)) !== dnes;
  index.dny = [...new Set([...index.dny, ...zmeneno])].sort();
  index.varovani = varovani;
  if (zmena) index.aktualizovano = new Date().toISOString();
  if (zmena) fs.writeFileSync(soubor, JSON.stringify(index, null, 1) + '\n');
  const ceka = Object.values(dny).flat().filter(z => z.stav === 'ceka').length;
  console.log(`Nových zakázek: ${nove}, bez podrobností zbývá: ${ceka}${zmena ? '' : ', beze změny'}`);
  return { nove, ceka, zmena };
}

module.exports = { aktualizuj, slova };

if (require.main === module) {
  const { HESLO, SLOVA, GMAIL_ADRESA: user, GMAIL_HESLO: pass, PRIJEMCI, ZKUSEBNI, GITHUB_REPOSITORY = '/' } = process.env;
  const hlavni = async () => {
    const [vlastnik, repo] = GITHUB_REPOSITORY.split('/'), web = `https://${vlastnik.toLowerCase()}.github.io/${repo}/`;
    const komu = ozn.prijemci(PRIJEMCI);
    if (ZKUSEBNI === 'true' && !komu.length) throw new Error('Chybí PRIJEMCI v Secrets.');
    return aktualizuj({
      slozka: path.join(__dirname, '../web/data'), heslo: HESLO, textSlov: SLOVA, zdroje: require('./zdroje')(process.env),
      oznam: komu.length ? { web, odesli: zprava => ozn.odesli({ user, pass, komu, zprava }) } : null, zkusebni: ZKUSEBNI === 'true'
    });
  };
  hlavni().then(r => {
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `zmena=${r.zmena || process.env.GITHUB_EVENT_NAME !== 'schedule'}\n`);
  }).catch(e => { console.error('::error::' + e.message); process.exit(1); });
}
