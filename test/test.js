// npm test
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const c = require('../web/core.js').Core(), Sifra = require('../web/sifra.js'), { aktualizuj, slova } = require('../src/aktualizuj.js'), gov = require('../src/zakazky-gov.js'), ozn = require('../src/oznameni.js');
const has = (t, k) => c.contains(c.index(t), k);
for (const f of ['opravy', 'opravu', 'oprav', 'opravách', 'opravami', 'OPRAVA']) assert(has('x ' + f + ' y', 'oprava'), f);
for (const f of ['stavebních', 'stavebního', 'stavebním']) assert(has(f + ' práce', 'stavební práce'), f);
for (const f of ['softwaru', 'software']) assert(has(f, 'software'), f);
assert(!has('práce a stavební', 'stavební práce'));
assert(!has('digitální podpora', 'IT'));
assert(has('Dodávka IT techniky', 'IT'));
assert(has('elektrobusů', 'elektro*') && !has('elektrobusů', 'elektro'));
const z = { nazev: 'Oprava mostu', popis: 'dodávka léků', cpv: ['45221111'] };
assert.equal(c.score(z, [{ vyraz: 'most', vaha: 3 }, { vyraz: 'cpv:45', vaha: 1 }]).body, 8);
assert(c.score(z, [{ vyraz: 'lék', vaha: 0 }]).vyrazeno);
const link = i => `<a href="https://vvz.nipez.cz/vyhledat-formular/${i}">A &amp; B\n</a>`;
const id = '0'.repeat(8) + '-0000-0000-0000-' + '0'.repeat(12);
assert.deepEqual(c.parseMail(link(id) + link(id) + '<a href="https://nd.vvz.nipez.cz/notifikace/odhlasit?id=1">x</a>'), [{ id, nazev: 'A & B' }]);

assert.deepEqual(slova('oprava = 5\nlék = vyřadit\n\nmost'), [{ vyraz: 'oprava', vaha: 5 }, { vyraz: 'lék', vaha: 0 }, { vyraz: 'most', vaha: 3 }]);
assert.throws(() => slova('oprava = hodně'));

(async () => {
  const slozka = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-')), heslo = 'zkušební heslo jen pro test';
  const id2 = id.replace(/^0/, '1');
  let stazeno = 0, vypadek = true, govVypadek = false;
  const zdroje = [
    { klic: 'vvz', nazev: 'Věstník', nove: async () => c.parseMail(link(id) + link(id2)).map(z => ({ ...z, datum: '2026-12-27T23:30:00Z', stav: 'ceka' })),
      podrobnosti: async z => { if (vypadek && z.id === id2) throw new Error('HTTP 503'); stazeno++; return c.extract({ data: { nazevZakazky: 'A & B', zadavatele: [{ nazev: 'Město' }] } }, [{ data: { 'BT-24-Lot': 'Popis' } }]); } },
    { klic: 'gov', nazev: 'Zakázky GOV', nove: async () => { if (govVypadek) throw new Error('HTTP 403'); return []; } }
  ];
  const beh = (h = heslo) => aktualizuj({ slozka, heslo: h, textSlov: 'most = 5', pauza: 0, zdroje });
  assert.deepEqual(await beh(), { nove: 2, ceka: 1, zmena: true });
  vypadek = false;
  assert.deepEqual(await beh(), { nove: 0, ceka: 0, zmena: true });
  assert.deepEqual(await beh(), { nove: 0, ceka: 0, zmena: false });
  assert.equal(stazeno, 2, 'hotové zakázky se nestahují znovu');
  govVypadek = true;
  assert.equal((await beh()).zmena, true, 'výpadek zdroje se zapíše pro zobrazení na stránce');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(slozka, 'index.json'))).varovani, ['Zakázky GOV']);
  govVypadek = false; await beh();

  // Zakázky GOV: přeskočí zadané, pokračuje na další stránku a skončí u známých
  const p = (n, stav = 'AKTIVNI_NEUKONCEN') => ({ identifikator_NIPEZ: 'R' + n, nazev_verejne_zakazky: 'Z' + n, stav, typ_zadavaciho_postupu: 'DNS', strankovaci_token: 't' + n });
  const stranky = { '': [p(1), p(2, 'DOKONCEN_ZADAN')], t2: [p(3, 'ZRUSEN')], t3: [p(4), p(5)], t5: [p(5)] }, dotazy = [];
  const nacti = async t => { dotazy.push(t); return { polozky: stranky[t], posledni_stranka: false }; };
  const g = await gov.nove(new Set(['gov-R5']), { nacti, pauza: 0 });
  assert.deepEqual(g.map(z => z.id), ['gov-R1', 'gov-R4']);
  assert.equal(g[0].url, 'https://zakazky.gov.cz/verejne-zakazky/detail-zakazky-dns/R1');
  assert.deepEqual(dotazy, ['', 't2', 't3', 't5']);
  // Ranní mail
  const posta = [], o = { web: 'https://web/', odesli: async z => { posta.push(z); } };
  const sMailem = x => aktualizuj({ slozka, heslo, textSlov: 'most = 5\nlék = vyřadit', pauza: 0, oznam: o, zdroje: [{ klic: 'gov', nazev: 'G', nove: async () => x }] });
  const zaz = (i, nazev, datum = '2026-01-05T06:00:00Z') => ({ id: 'gov-' + i, nazev, datum, stav: 'hotovo' });
  const casPuvodni = ozn.jeCas; ozn.jeCas = () => true;
  const ixSoubor = path.join(slozka, 'index.json'), upravIx = o => fs.writeFileSync(ixSoubor, JSON.stringify({ ...JSON.parse(fs.readFileSync(ixSoubor)), ...o }));
  upravIx({ oznameno: undefined });
  assert.equal((await beh()).zmena, true);
  assert(JSON.parse(fs.readFileSync(ixSoubor)).oznameno, 'výchozí stav se uloží, i když není nic nového');
  upravIx({ oznameno: new Date(Date.now() - 864e5).toISOString() });
  await sMailem([zaz('a', 'Oprava <mostu>'), zaz('b', 'Nákup PC'), zaz('c', 'Most pro lék')]);
  assert.equal(posta.length, 1);
  assert(posta[0].html.includes('Oprava &lt;mostu&gt;') && !/Nákup PC|Most pro/.test(posta[0].html));
  await sMailem([]);
  assert.equal(posta.length, 1, 'stejná zakázka se neposílá dvakrát');
  o.odesli = async () => { throw new Error('výpadek'); };
  await sMailem([zaz('d', 'Nový most')]);
  o.odesli = async z => { posta.push(z); };
  await sMailem([]);
  assert(posta.length === 2 && posta[1].html.includes('Nový most'), 'po výpadku se pošle v dalším běhu');
  const dvojice = [{ ...zaz('e', 'Most E'), zdroj: 'gov', pridano: '2026-01-05' }, { ...zaz('f', 'Most E'), zdroj: 'vvz', pridano: '2026-01-06' }];
  assert.equal(ozn.sestav(dvojice, [], '', '2026-01-05T12'), null, 'už poslaná zakázka z druhého zdroje se neposílá znovu');
  assert(ozn.sestav(dvojice, [], '', '2026-01-04').predmet.includes(': 1 '));
  ozn.jeCas = casPuvodni;
  const cas = (t, posledni, vestnikDnes) => ozn.jeCas({ ted: Date.parse(t), posledni, vestnikDnes });
  assert(!cas('2026-12-29T05:13:00Z', null, false) && cas('2026-12-29T06:13:00Z', null, true) && cas('2026-12-29T08:13:00Z', null, false));
  assert(!cas('2026-12-29T09:13:00Z', '2026-12-29T06:13:00Z', true) && cas('2026-12-30T06:13:00Z', '2026-12-29T06:13:00Z', true));
  assert.deepEqual(ozn.prijemci('a@b.cz, c@d.cz\na@b.cz'), ['a@b.cz', 'c@d.cz']);
  assert.throws(() => ozn.prijemci('nesmysl'));

  // Mazání po lhůtě: zmizí obsah, zakázka se nevrátí a prázdný starý den se smaže celý
  const stare = () => sMailem([{ ...zaz('x', 'Stará'), lhuta: '2026-01-10T10:00:00Z' }, { ...zaz('y', 'Živá', '2026-01-06T06:00:00Z'), lhuta: '2099-01-01T10:00:00Z' }]);
  await stare();
  upravIx({ aktualizovano: '2026-02-01T00:00:00Z' });
  await stare();
  const kl = JSON.parse(fs.readFileSync(ixSoubor)), kk = await Sifra.klic(heslo, kl.sul, kl.iterace);
  const den = async d => Sifra.desifruj(kk, d + '.enc', fs.readFileSync(path.join(slozka, d + '.enc')));
  assert.equal((await den('2026-01-06')).find(z => z.id === 'gov-y').nazev, 'Živá');
  assert(kl.dny.includes('2026-01-05') ? (await den('2026-01-05')).find(z => z.id === 'gov-x').smazano : true);

  const ix = JSON.parse(fs.readFileSync(path.join(slozka, 'index.json')));
  assert(ix.dny.includes('2026-12-28')); // den podle českého času
  const obsah = fs.readFileSync(path.join(slozka, '2026-12-28.enc'));
  const k = await Sifra.klic(heslo, ix.sul, ix.iterace);
  assert.equal((await Sifra.desifruj(k, '2026-12-28.enc', obsah))[1].popis, 'Popis');
  await assert.rejects(Sifra.desifruj(k, 'jiny.enc', obsah));
  await assert.rejects(beh('jiné heslo, které nesedí'), /dešifrovat/);
  await assert.rejects(beh('krátké'), /16 znaků/);
  fs.rmSync(slozka, { recursive: true });
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
