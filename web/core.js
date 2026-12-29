/** Čtení mailu, vytěžení údajů a bodování. Používá server i prohlížeč. */
function Core() {
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

  function decode(s) {
    return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, function (all, e) {
      if (e[0] !== '#') return ENT[e.toLowerCase()] || all;
      var hex = e[1].toLowerCase() === 'x';
      return String.fromCodePoint(parseInt(e.slice(hex ? 2 : 1), hex ? 16 : 10));
    });
  }

  /** Vrátí zakázky z mailu. Odkazy na správu a odhlášení odběru záměrně ignoruje. */
  function parseMail(html) {
    var re = /<a\s[^>]*href="https:\/\/vvz\.nipez\.cz\/vyhledat-formular\/([0-9a-f-]{36})"[^>]*>([\s\S]*?)<\/a>/gi;
    var out = [], seen = {}, m;
    while ((m = re.exec(html))) {
      if (seen[m[1]]) continue;
      seen[m[1]] = true;
      out.push({ id: m[1], nazev: decode(m[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() });
    }
    return out;
  }

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  var SUF = ['ymi', 'imi', 'ami', 'emi', 'eho', 'iho', 'emu', 'imu', 'ych', 'ich', 'ach', 'ech', 'ovi',
    'ym', 'im', 'um', 'em', 'am', 'ou', 'a', 'e', 'i', 'o', 'u', 'y'];

  /** Hrubé odříznutí české koncovky ze slova bez diakritiky. */
  function stem(w) {
    if (w.length < 4) return w;
    for (var i = 0; i < SUF.length; i++) {
      var s = SUF[i];
      if (w.length - s.length >= 3 && w.slice(-s.length) === s) return w.slice(0, -s.length);
    }
    return w;
  }

  function words(s) { return norm(s).match(/[a-z0-9]+/g) || []; }

  function index(text) {
    var w = words(text);
    return { w: w, s: w.map(stem) };
  }

  /** Víceslovný výraz musí stát ve slovech za sebou; "text*" hledá začátek slova. */
  function contains(ix, term) {
    var t = norm(term).match(/[a-z0-9]+\*?/g) || [];
    if (!t.length) return false;
    for (var i = 0; i + t.length <= ix.w.length; i++) {
      var ok = true;
      for (var j = 0; j < t.length && ok; j++) {
        ok = t[j].slice(-1) === '*' ? ix.w[i + j].indexOf(t[j].slice(0, -1)) === 0 : ix.s[i + j] === stem(t[j]);
      }
      if (ok) return true;
    }
    return false;
  }

  /**
   * slova: [{ vyraz, vaha }]; váha 0 = vyřadit. Výraz "cpv:45" porovnává začátek CPV kódu.
   * Shoda v názvu nebo CPV se počítá dvojnásobně.
   */
  function score(z, slova) {
    var name = index(z.nazev), rest = index([z.popis, z.zadavatel].join(' \n '));
    var r = { body: 0, shody: [], vyrazeno: false };
    slova.forEach(function (k) {
      var cpv = /^cpv:\s*(\d+)/i.exec(k.vyraz), mult;
      if (cpv) mult = (z.cpv || []).some(function (c) { return String(c).indexOf(cpv[1]) === 0; }) ? 2 : 0;
      else mult = contains(name, k.vyraz) ? 2 : contains(rest, k.vyraz) ? 1 : 0;
      if (!mult) return;
      if (!k.vaha) r.vyrazeno = true;
      r.body += k.vaha * mult;
      r.shody.push({ vyraz: k.vyraz, body: k.vaha * mult });
    });
    return r;
  }

  /**
   * Složí záznam z veřejných dat Věstníku: hlavni = /submissions/{id},
   * formulare = /submissions/children/search. Kontaktní osoby se neukládají.
   */
  function extract(hlavni, formulare) {
    var d = hlavni.data || {}, f = {};
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach(function (k) {
        if (/^BT-/.test(k)) (f[k] = f[k] || []).push(o[k]);
        else walk(o[k]);
      });
    })((formulare || []).map(function (x) { return x.data; }));
    function all(keys) {
      var out = [];
      keys.forEach(function (k) {
        (f[k] || []).forEach(function (v) {
          (Array.isArray(v) ? v : [v]).forEach(function (x) { x = String(x).trim(); if (x && out.indexOf(x) < 0) out.push(x); });
        });
      });
      return out;
    }
    var h = (f['BT-27-Procedure'] || [])[0] || ((f['BT-27-Lot'] || []).length === 1 ? f['BT-27-Lot'][0] : null) ||
      (f['BT-161-NoticeResult'] || [])[0] || {};
    var nazev = d.nazevZakazky || '';
    var texty = all(['BT-24-Procedure', 'BT-21-Lot', 'BT-24-Lot']).filter(function (t) { return t !== nazev; });
    return {
      zadavatel: (d.zadavatele || []).map(function (z) { return z.nazev; }).filter(Boolean).join(', '),
      druh: String(d.uzivatelskyNazevFormulare || '').replace(/^(Kopie:\s*)*([A-Z]*\d+\s+)?/, ''),
      cislo: d.evCisloZakazkyVvz || '',
      lhuta: d.lhutaNabidkyZadosti || '',
      popis: texty.join('\n').slice(0, 15000),
      cpv: all(['BT-262-Procedure', 'BT-263-Procedure', 'BT-262-Lot', 'BT-263-Lot']),
      hodnota: h._value || null,
      mena: h._currencyID || ''
    };
  }

  /** Zakázku z obou zdrojů vrátí jednou, podle Věstníku, který má i CPV a hodnotu. hod = hodnocení podle id. */
  function sluc(vse, hod) {
    function klic(z) { return norm(z.nazev).replace(/[^a-z0-9]+/g, ' ').trim() + '|' + norm(z.zadavatel).replace(/[^a-z0-9]+/g, ' ').trim(); }
    var vvz = {};
    vse.forEach(function (z) { z.zdroje = [z.zdroj]; if (z.zdroj === 'vvz') (vvz[klic(z)] = vvz[klic(z)] || []).push(z); });
    return vse.filter(function (z) {
      var v = z.zdroj === 'gov' && vvz[klic(z)];
      if (!v) return true;
      v.forEach(function (x) { x.zdroje = ['vvz', 'gov']; if (!(z.pridano > x.pridano)) x.pridano = z.pridano; if (hod[z.id] && !hod[x.id]) hod[x.id] = hod[z.id]; });
      return false;
    });
  }

  return { sluc: sluc, extract: extract, norm: norm, parseMail: parseMail, contains: contains, index: index, stem: stem, score: score };
}

if (typeof module !== 'undefined') module.exports = { Core: Core };
