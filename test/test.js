// node test/test.js [cesta k .eml]
const assert = require('assert'), fs = require('fs'), path = require('path'), Module = require('module');
const load = f => { const m = new Module(f); m._compile(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), f); return m.exports; };
const c = load('Core.gs').Core();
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
if (process.argv[2]) {
  const raw = fs.readFileSync(process.argv[2], 'latin1');
  const html = Buffer.from(raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
  const l = c.parseMail(html); console.log('mail:', l.length, 'zakázek;', l[7].nazev);
}
console.log('OK');
