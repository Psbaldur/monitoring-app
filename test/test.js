// npm test
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const c = require('../web/core.js').Core(), Sifra = require('../web/sifra.js'), { aktualizuj, slova } = require('../src/aktualizuj.js');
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
  const hledano = [];
  let stazeno = 0, vypadek = true;
  const beh = (h = heslo) => aktualizuj({
    slozka, heslo: h, textSlov: 'most = 5', preposlal: ' ja@example.com ', pauza: 0,
    nactiMaily: async (dni, od) => hledano.push(od.join()) && [{ od: 'vvz@nipez.cz', datum: new Date('2026-12-27T23:30:00Z'), html: link(id) + link(id2).replace('<a ', '<a target="_blank" ') }],
    zdroje: [{ klic: 'vvz', od: 'vvz@nipez.cz', zMailu: c.parseMail, podrobnosti: async z => { if (vypadek && z.id === id2) throw new Error('HTTP 503'); stazeno++; return c.extract({ data: { nazevZakazky: 'A & B', zadavatele: [{ nazev: 'Město' }] } }, [{ data: { 'BT-24-Lot': 'Popis' } }]); } }]
  });
  assert.deepEqual(await beh(), { nove: 2, ceka: 1, zmena: true });
  vypadek = false;
  assert.deepEqual(await beh(), { nove: 0, ceka: 0, zmena: true });
  assert.deepEqual(await beh(), { nove: 0, ceka: 0, zmena: false });
  assert.deepEqual(hledano, ['vvz@nipez.cz,ja@example.com', 'vvz@nipez.cz', 'vvz@nipez.cz']);
  assert.equal(stazeno, 2, 'hotové zakázky se nestahují znovu');
  const ix = JSON.parse(fs.readFileSync(path.join(slozka, 'index.json')));
  assert.deepEqual(ix.dny, ['2026-12-28']); // den podle českého času
  const obsah = fs.readFileSync(path.join(slozka, '2026-12-28.enc'));
  const k = await Sifra.klic(heslo, ix.sul, ix.iterace);
  assert.equal((await Sifra.desifruj(k, '2026-12-28.enc', obsah))[1].popis, 'Popis');
  await assert.rejects(Sifra.desifruj(k, 'jiny.enc', obsah));
  await assert.rejects(beh('jiné heslo, které nesedí'), /dešifrovat/);
  await assert.rejects(beh('krátké'), /16 znaků/);
  fs.rmSync(slozka, { recursive: true });
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
