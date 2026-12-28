/** Napojení na Gmail, Tabulku a Věstník. Jednou ručně spusťte funkci nastav(). */
var API = 'https://api.vvz.nipez.cz/api/submissions/';
var MAILY = 'from:vvz@nipez.cz subject:Uveřejnění newer_than:30d';
var LIMIT_MS = 4 * 60 * 1000; // Apps Script běh po 6 minutách ukončí
var HODINA_KONTROLY = 8; // českého času; mail z Věstníku chodí kolem 7:01
var DNI_V_PREHLEDU = 120;
// Sloupce listu Zakazky
var ID = 1, STAV = 2, DATA = 3, HODNOCENI = 4, POZNAMKA = 5;

/** První spuštění: založí tabulku, zapne denní kontrolu a načte maily. */
function nastav() {
  tabulka_();
  zrusSpoustec_('synchronizuj');
  ScriptApp.newTrigger('synchronizuj').timeBased().everyDays(1).atHour(HODINA_KONTROLY).nearMinute(0)
    .inTimezone('Europe/Prague').create();
  console.log(synchronizuj());
}

function zrusSpoustec_(funkce) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === funkce) ScriptApp.deleteTrigger(t);
  });
}

/** Jednorázové pokračování, když se podrobnosti nestihly nebo Věstník neodpovídal. */
function dokonci() { synchronizuj(); }

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Hlídač zakázek')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function tabulka_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('TABULKA');
  if (id) return SpreadsheetApp.openById(id);
  var t = SpreadsheetApp.create('Hlídač zakázek – data');
  [['Zakazky', ['id', 'stav', 'data', 'hodnoceni', 'poznamka']], ['Maily', ['id']], ['Slova', ['vyraz', 'vaha']]].forEach(function (l) {
    var s = t.insertSheet(l[0]);
    s.getRange(1, 1, s.getMaxRows(), l[1].length).setNumberFormat('@');
    s.getRange(1, 1, 1, l[1].length).setValues([l[1]]);
    s.setFrozenRows(1);
  });
  t.deleteSheet(t.getSheets()[0]);
  p.setProperty('TABULKA', t.getId());
  return t;
}

function radky_(list, sloupcu) {
  var n = list.getLastRow() - 1;
  return n > 0 ? list.getRange(2, 1, n, sloupcu).getValues() : [];
}

function pridej_(list, radky) {
  if (!radky.length) return;
  var od = list.getLastRow() + 1, chybi = od + radky.length - 1 - list.getMaxRows();
  if (chybi > 0) list.insertRowsAfter(list.getMaxRows(), chybi);
  list.getRange(od, 1, radky.length, radky[0].length).setNumberFormat('@').setValues(radky);
}

/** Apostrof zajistí, že Tabulka text nikdy nevyhodnotí jako vzorec. */
function text_(s) { return s ? "'" + s : ''; }

/** Načte nové maily a doplní podrobnosti. Co nestihne, dodělá za 10 minut. */
function synchronizuj() {
  var zamek = LockService.getScriptLock();
  if (!zamek.tryLock(1000)) return 'Kontrola už běží, zkuste to za chvíli.';
  try {
    var konec = Date.now() + LIMIT_MS, core = Core(), t = tabulka_();
    var nove = nactiMaily_(t, core);
    var zbyva = nactiPodrobnosti_(t.getSheetByName('Zakazky'), core, konec);
    zrusSpoustec_('dokonci');
    if (zbyva) ScriptApp.newTrigger('dokonci').timeBased().after(10 * 60 * 1000).create();
    return 'Nových zakázek: ' + nove + (zbyva ? ', podrobnosti zbývá načíst u ' + zbyva : '');
  } finally {
    zamek.releaseLock();
  }
}

function nactiMaily_(t, core) {
  var maily = t.getSheetByName('Maily'), zakazky = t.getSheetByName('Zakazky');
  var hotove = {}, zname = {}, ids = [], strana, nove = 0;
  radky_(maily, 1).forEach(function (r) { hotove[r[0]] = true; });
  do {
    var o = Gmail.Users.Messages.list('me', { q: MAILY, maxResults: 100, pageToken: strana });
    (o.messages || []).forEach(function (m) { if (!hotove[m.id]) ids.push(m.id); });
    strana = o.nextPageToken;
  } while (strana);
  if (!ids.length) return 0;
  radky_(zakazky, 1).forEach(function (r) { zname[r[0]] = true; });
  ids.reverse().forEach(function (id) {
    var m = Gmail.Users.Messages.get('me', id, { format: 'full' });
    var datum = new Date(Number(m.internalDate)).toISOString();
    var radky = core.parseMail(html_(m.payload)).filter(function (z) {
      return !zname[z.id] && (zname[z.id] = true);
    }).map(function (z) {
      return [z.id, 'ceka', JSON.stringify({ nazev: z.nazev, datum: datum }), '', ''];
    });
    pridej_(zakazky, radky);
    pridej_(maily, [[id]]);
    nove += radky.length;
  });
  return nove;
}

function html_(cast) {
  if (cast.mimeType === 'text/html' && cast.body && cast.body.data) {
    var d = cast.body.data;
    return Utilities.newBlob(typeof d === 'string' ? Utilities.base64DecodeWebSafe(d) : d).getDataAsString('UTF-8');
  }
  return (cast.parts || []).map(html_).join('');
}

/** Vrací počet zakázek, které zůstaly nenačtené. */
function nactiPodrobnosti_(list, core, konec) {
  var fronta = radky_(list, STAV).map(function (r, i) { return { radek: i + 2, id: r[0], stav: r[1] }; })
    .filter(function (r) { return r.stav === 'ceka'; }).reverse();
  var zbyva = 0;
  while (fronta.length && Date.now() < konec) {
    var davka = fronta.splice(0, 5), dotazy = [];
    davka.forEach(function (r) { dotazy.push(dotaz_(r.id), dotaz_('children/search?submission=' + r.id)); });
    var odp = null, selhalo = 0;
    try { odp = UrlFetchApp.fetchAll(dotazy); } catch (e) { console.warn('Věstník neodpovídá: ' + e.message); }
    davka.forEach(function (r, i) {
      var z = JSON.parse(list.getRange(r.radek, DATA).getValue()), stav = 'hotovo';
      try {
        Object.assign(z, core.extract(json_(odp[2 * i]), json_(odp[2 * i + 1])));
        delete z.pokusy;
      } catch (e) {
        selhalo++;
        z.pokusy = (z.pokusy || 0) + 1;
        stav = z.pokusy < 20 ? 'ceka' : 'chyba';
        if (stav === 'ceka') zbyva++;
        console.warn(r.id + ': ' + e.message);
      }
      list.getRange(r.radek, STAV, 1, 2).setValues([[stav, JSON.stringify(z)]]);
    });
    if (selhalo === davka.length) break; // výpadek Věstníku, zkusí to další běh
    Utilities.sleep(1000); // šetříme server Věstníku
  }
  return zbyva + fronta.length;
}

function dotaz_(cesta) {
  return { url: API + cesta, headers: { Accept: 'application/json' }, muteHttpExceptions: true };
}

function json_(o) {
  if (!o || o.getResponseCode() !== 200) throw new Error('HTTP ' + (o ? o.getResponseCode() : 'bez odpovědi'));
  return JSON.parse(o.getContentText());
}

// ---- Volá webové rozhraní ----

function nactiData() {
  var t = tabulka_(), od = new Date(Date.now() - DNI_V_PREHLEDU * 864e5).toISOString();
  var zakazky = radky_(t.getSheetByName('Zakazky'), 5).map(function (r) {
    return Object.assign(JSON.parse(r[DATA - 1]), { id: r[ID - 1], stav: r[STAV - 1], hodnoceni: r[HODNOCENI - 1], poznamka: r[POZNAMKA - 1] });
  }).filter(function (z) { return z.datum > od || z.hodnoceni === 'ano'; });
  var slova = radky_(t.getSheetByName('Slova'), 2).map(function (r) { return { vyraz: r[0], vaha: Number(r[1]) }; });
  return JSON.stringify({ zakazky: zakazky, slova: slova });
}

function ulozSlova(slova) {
  var s = tabulka_().getSheetByName('Slova'), n = s.getLastRow() - 1;
  var radky = slova.map(function (k) { return [text_(String(k.vyraz).slice(0, 80)), String(Number(k.vaha) || 0)]; });
  if (n > 0) s.getRange(2, 1, n, 2).clearContent();
  pridej_(s, radky);
}

function ulozHodnoceni(id, hodnoceni, poznamka) {
  var s = tabulka_().getSheetByName('Zakazky');
  var i = radky_(s, 1).findIndex(function (r) { return r[0] === id; });
  if (i < 0) throw new Error('Zakázka nenalezena');
  s.getRange(i + 2, HODNOCENI, 1, 2).setValues([[['ano', 'ne'].indexOf(hodnoceni) < 0 ? '' : hodnoceni, text_(String(poznamka).slice(0, 5000))]]);
}
