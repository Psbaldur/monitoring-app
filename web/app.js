var $ = function (i) { return document.getElementById(i); };
var core = Core(), S = { zakazky: [], slova: [], spolecna: [] }, tab = 'nove', limit = 50;
var ZDROJE = { vvz: 'Věstník', gov: 'Zakázky GOV' };
var TABS = { nove: 'Nehodnocené', ano: 'Zajímavé', ne: 'Nezajímavé', vyr: 'Vyřazené slovem', vse: 'Vše' };

function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function say(t) { $('stav').textContent = t; }
// localStorage může být v prohlížeči zakázaný, aplikace pak funguje bez ukládání.
function uloz(k, v) { try { if (v == null) localStorage.removeItem('hz.' + k); else localStorage.setItem('hz.' + k, JSON.stringify(v)); return true; } catch (e) { say('Prohlížeč nedovolil uložení.'); return false; } }
function precti(k) { try { return JSON.parse(localStorage.getItem('hz.' + k)); } catch (e) { return null; } }
function day(s) { return s ? new Date(s).toLocaleDateString('cs-CZ') : ''; }

function rescore() { S.zakazky.forEach(function (z) { z.r = core.score(z, S.slova); }); limit = 50; draw(); }

function visible() {
  var q = $('q').value.trim(), now = Date.now(), so = $('sort').value;
  var l = S.zakazky.filter(function (z) {
    if (tab === 'vyr' ? !z.r.vyrazeno : tab !== 'vse' && (z.r.vyrazeno && tab === 'nove' || (z.hodnoceni || 'nove') !== tab)) return false;
    if (tab === 'nove' && $('only').checked && S.slova.some(function (k) { return k.vaha; }) && !z.r.body) return false;
    if ($('zdroj').value && z.zdroje.indexOf($('zdroj').value) < 0) return false;
    if ($('open').checked && !(z.lhuta && new Date(z.lhuta) > now)) return false;
    return !q || core.contains(core.index([z.nazev, z.zadavatel, z.popis].join(' ')), q.split(/\s+/).map(function (w) { return w.replace(/\*?$/, '*'); }).join(' '));
  });
  var by = {
    body: function (a, b) { return b.r.body - a.r.body || (a.datum < b.datum ? 1 : -1); },
    lhuta: function (a, b) { return (a.lhuta ? +new Date(a.lhuta) : Infinity) - (b.lhuta ? +new Date(b.lhuta) : Infinity) || 0; },
    datum: function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; }
  };
  return l.sort(by[so]);
}

function card(z) {
  var a = el('article'), b = el('div'), h = el('h3'), l = el('a', '', z.nazev);
  a.appendChild(el('div', 'sc' + (z.r.body ? '' : ' z'), z.r.body));
  l.href = z.url || 'https://vvz.nipez.cz/vyhledat-formular/' + z.id; l.target = '_blank'; l.rel = 'noopener';
  h.appendChild(l); b.appendChild(h);
  b.appendChild(el('div', 'mut', [z.zdroje.map(function (k) { return ZDROJE[k] || k; }).join(' + '), z.zadavatel, z.druh, z.hodnota && Number(z.hodnota).toLocaleString('cs-CZ') + ' ' + (z.mena || ''), z.cpv && z.cpv.length && 'CPV ' + z.cpv.join(', ')].filter(Boolean).join(' · ')));
  if (z.lhuta) { var d = (new Date(z.lhuta) - Date.now()) / 864e5; b.appendChild(el('div', d > 0 && d < 7 ? 'soon' : 'mut', (d > 0 ? 'Lhůta do ' : 'Lhůta vypršela ') + day(z.lhuta))); }
  if (z.stav === 'ceka') b.appendChild(el('div', 'mut', 'Podrobnosti se ještě načítají, hodnotí se jen název.'));
  if (z.stav === 'chyba') b.appendChild(el('div', 'mut', 'Podrobnosti se nepodařilo načíst, hodnotí se jen název.'));
  if (z.popis) { var t = z.popis, p = el('p', '', t.slice(0, 280)); b.appendChild(p); if (t.length > 280) { p.textContent += '…'; var m = el('button', '', 'Celý popis'); m.onclick = function () { p.textContent = t; m.remove(); }; b.appendChild(m); } }
  if (z.r.shody.length) { var s = el('div', 'row'); s.style.margin = '8px 0'; z.r.shody.forEach(function (k) { var c = el('span', 'chip' + (k.body ? '' : ' ex'), k.vyraz + (k.body ? ' +' + k.body : '')); c.style.paddingRight = '9px'; s.appendChild(c); }); b.appendChild(s); }
  var r = el('div', 'row'); r.style.marginTop = '8px';
  [['ano', 'Zajímá mě'], ['ne', 'Nezajímá']].forEach(function (o) {
    var x = el('button', '', o[1]); x.setAttribute('aria-pressed', z.hodnoceni === o[0]);
    x.onclick = function () { z.hodnoceni = z.hodnoceni === o[0] ? '' : o[0]; save(z); draw(); }; r.appendChild(x);
  });
  b.appendChild(r);
  if (z.hodnoceni || z.poznamka) { var n = el('textarea'); n.style.marginTop = '8px'; n.placeholder = 'Poznámka'; n.setAttribute('aria-label', 'Poznámka'); n.maxLength = 5000; n.value = z.poznamka || ''; n.onchange = function () { z.poznamka = n.value; save(z); }; b.appendChild(n); }
  a.appendChild(b); return a;
}
function save(z) {
  var h = precti('hodnoceni') || {};
  if (z.hodnoceni || z.poznamka) h[z.id] = { h: z.hodnoceni || '', p: z.poznamka || '' }; else delete h[z.id];
  if (uloz('hodnoceni', h)) say('Uloženo');
}

function draw() {
  var t = $('tabs'); t.textContent = '';
  Object.keys(TABS).forEach(function (k) { var b = el('button', '', TABS[k]); b.setAttribute('aria-pressed', k === tab); b.onclick = function () { tab = k; limit = 50; draw(); }; t.appendChild(b); });
  var ks = $('ks'); ks.textContent = S.slova.length ? '' : 'Zatím žádná slova, zobrazují se všechny zakázky.';
  S.slova.forEach(function (k, i) { var c = el('span', 'chip' + (k.vaha ? '' : ' ex'), k.vyraz + (k.vaha ? ' · ' + k.vaha : ' · vyřadit')), x = el('button', '', '×'); x.setAttribute('aria-label', 'Odebrat ' + k.vyraz); x.onclick = function () { S.slova.splice(i, 1); keep(); }; c.appendChild(x); ks.appendChild(c); });
  $('spol').hidden = !precti('slova'); $('kopir').hidden = !S.slova.length;
  var l = visible(), f = document.createDocumentFragment();
  l.slice(0, limit).forEach(function (z) { f.appendChild(card(z)); });
  if (!l.length) f.appendChild(el('section', '', S.zakazky.length ? 'Žádná zakázka neodpovídá filtru.' : 'Zatím žádné zakázky. Objeví se po první aktualizaci.'));
  $('list').textContent = ''; $('list').appendChild(f);
  $('cnt').textContent = 'Zobrazeno ' + Math.min(limit, l.length) + ' z ' + S.zakazky.length + ' zakázek';
  $('more').hidden = l.length <= limit;
}
function keep() { if (uloz('slova', S.slova)) say('Uloženo'); rescore(); }

async function soubor(n) {
  var r = await fetch('data/' + n, { cache: 'no-cache' });
  if (!r.ok) throw new Error(n === 'index.json' && r.status === 404 ? 'Data ještě nebyla vytvořena.' : 'Soubor ' + n + ' nejde načíst (' + r.status + ').');
  return r;
}
/** Zakázku z obou zdrojů ukáže jednou, podle Věstníku, který má i CPV a hodnotu. */
function sluc(vse, hod) {
  function klic(z) { return core.norm(z.nazev).replace(/[^a-z0-9]+/g, ' ').trim() + '|' + core.norm(z.zadavatel).replace(/[^a-z0-9]+/g, ' ').trim(); }
  var vvz = {};
  vse.forEach(function (z) { z.zdroje = [z.zdroj]; if (z.zdroj === 'vvz') (vvz[klic(z)] = vvz[klic(z)] || []).push(z); });
  return vse.filter(function (z) {
    var v = z.zdroj === 'gov' && vvz[klic(z)];
    if (!v) return true;
    v.forEach(function (x) { x.zdroje = ['vvz', 'gov']; if (hod[z.id] && !hod[x.id]) hod[x.id] = hod[z.id]; });
    return false;
  });
}
async function otevri(klic, index) {
  var cti = async function (n) { return Sifra.desifruj(klic, n, await (await soubor(n)).arrayBuffer()); };
  S.spolecna = await cti('slova.enc');
  var hod = precti('hodnoceni') || {};
  var dny = await Promise.all(index.dny.slice(-90).map(function (d) { return cti(d + '.enc'); }));
  S.zakazky = sluc([].concat.apply([], dny), hod);
  S.zakazky.forEach(function (z) { var h = hod[z.id] || {}; z.hodnoceni = h.h || ''; z.poznamka = h.p || ''; });
  $('varovani').hidden = !(index.varovani || []).length;
  $('varovani').textContent = 'Při poslední kontrole se nepodařilo načíst: ' + (index.varovani || []).join(', ') + '. Zkusí se to znovu.';
  S.slova = precti('slova') || S.spolecna.slice();
  $('zamek').hidden = true; $('app').hidden = false;
  say('Aktualizováno ' + new Date(index.aktualizovano).toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short' }));
  rescore();
}
function zamek(t) { $('app').hidden = true; $('zamek').hidden = false; $('hs').textContent = t || ''; $('hb').disabled = false; $('heslo').focus(); }

$('hf').onsubmit = async function (e) {
  e.preventDefault(); $('hb').disabled = true; $('hs').textContent = 'Otevírám…';
  try {
    var index = await (await soubor('index.json')).json();
    var k = await Sifra.klic($('heslo').value, index.sul, index.iterace);
    await otevri(k, index);
    $('heslo').value = '';
    if ($('pamatuj').checked) uloz('klic', await Sifra.exportuj(k));
  } catch (x) { zamek(x.name === 'OperationError' ? 'Nesprávné heslo.' : x.message); }
};
$('zamkni').onclick = function () { uloz('klic', null); location.reload(); };
$('spol').onclick = function () { uloz('slova', null); S.slova = S.spolecna.slice(); rescore(); say('Platí společná slova'); };
$('kopir').onclick = function () {
  navigator.clipboard.writeText(S.slova.map(function (k) { return k.vyraz + ' = ' + (k.vaha || 'vyřadit'); }).join('\n'))
    .then(function () { say('Zkopírováno'); }, function () { say('Kopírování se nezdařilo'); });
};
$('kf').onsubmit = function (e) {
  e.preventDefault(); var v = $('kv').value.trim(); if (!v) return;
  S.slova = S.slova.filter(function (k) { return k.vyraz.toLowerCase() !== v.toLowerCase(); });
  S.slova.push({ vyraz: v, vaha: +$('kw').value }); $('kv').value = ''; keep();
};
$('more').onclick = function () { limit += 50; draw(); };
['q', 'sort', 'zdroj', 'only', 'open'].forEach(function (i) { $(i).addEventListener('input', function () { limit = 50; draw(); }); });
(async function () {
  var k = precti('klic');
  if (!k) return zamek();
  try { await otevri(await Sifra.importuj(k), await (await soubor('index.json')).json()); }
  catch (e) { if (e.name === 'OperationError') { uloz('klic', null); zamek('Heslo se změnilo, zadejte nové.'); } else zamek(e.message); }
})();
