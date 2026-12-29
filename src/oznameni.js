// Ranní mail s novými relevantními zakázkami. Odesílá se ze stejné schránky, ze které se čte.
const core = require('../web/core.js').Core();
const MAX = 50, ZDROJE = { vvz: 'Věstník', gov: 'Zakázky GOV' };
const praha = (d, o) => new Date(d).toLocaleString('cs-CZ', { timeZone: 'Europe/Prague', ...o });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function prijemci(text) {
  const l = [...new Set((text || '').split(/[\s,;]+/).filter(Boolean))];
  if (l.some(a => !/^[^@<>]+@[^@<>]+\.[^@<>]+$/.test(a))) throw new Error('PRIJEMCI obsahuje neplatnou adresu');
  return l;
}

/** Ranní mail jednou denně: jakmile dorazí dnešní Věstník, nejpozději po 9. hodině (víkendy, svátky). */
function jeCas({ ted, posledni, vestnikDnes }) {
  const den = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  if (posledni && den(posledni) === den(ted)) return false;
  return vestnikDnes || Number(new Date(ted).toLocaleString('sv-SE', { timeZone: 'Europe/Prague', hour: '2-digit' })) >= 9;
}

/** Mail se zakázkami přidanými po `od` (bez něj se všemi), nebo null, když není co poslat. */
function sestav(zaznamy, slova, web, od) {
  const boduje = slova.some(k => k.vaha > 0);
  const l = core.sluc(zaznamy.map(z => ({ ...z })), {}).filter(z => !od || z.pridano > od).map(z => ({ ...z, r: core.score(z, slova) }))
    .filter(z => !z.r.vyrazeno && (!boduje || z.r.body > 0))
    .sort((a, b) => b.r.body - a.r.body || (a.datum < b.datum ? 1 : -1));
  if (!l.length) return null;
  const radky = l.slice(0, MAX).map(z => ({
    nazev: z.nazev, url: z.url || 'https://vvz.nipez.cz/vyhledat-formular/' + z.id,
    info: [z.zadavatel, z.lhuta && 'lhůta ' + praha(z.lhuta, { dateStyle: 'medium', timeStyle: 'short' }),
      z.hodnota && Number(z.hodnota).toLocaleString('cs-CZ') + ' ' + z.mena, z.zdroje.map(k => ZDROJE[k] || k).join(' + ')].filter(Boolean).join(' · '),
    proc: z.r.shody.length ? `${z.r.body} b.: ${z.r.shody.map(s => s.vyraz).join(', ')}` : ''
  }));
  const uvod = boduje ? `Nové zakázky podle klíčových slov: ${l.length}` : `Nové zakázky: ${l.length} (společná klíčová slova zatím nejsou nastavená)`;
  const zbytek = l.length > MAX ? `Dalších ${l.length - MAX} najdete na stránce.` : '';
  return {
    predmet: `Zakázky ${praha(Date.now(), { day: 'numeric', month: 'numeric' })}: ${l.length} nových`,
    text: [uvod, ...radky.map(r => [r.nazev, r.info, r.proc, r.url].filter(Boolean).join('\n')), zbytek, 'Všechny zakázky: ' + web].filter(Boolean).join('\n\n'),
    html: `<div style="font:15px/1.5 Arial,sans-serif;color:#1d2521;max-width:640px"><p><b>${esc(uvod)}</b></p>` +
      radky.map(r => `<p style="margin:0 0 16px"><a href="${esc(r.url)}" style="color:#17614a;font-weight:bold">${esc(r.nazev)}</a><br><span style="color:#5d6862;font-size:13px">${esc(r.info)}${r.proc ? '<br>' + esc(r.proc) : ''}</span></p>`).join('') +
      `<p>${zbytek} <a href="${esc(web)}" style="color:#17614a">Otevřít všechny zakázky</a></p></div>`
  };
}

/** Příjemci jsou ve skryté kopii, navzájem se nevidí. */
async function odesli({ user, pass, komu, zprava }) {
  const t = require('nodemailer').createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, '') } });
  try {
    await t.sendMail({ from: { name: 'Hlídač zakázek', address: user }, to: user, bcc: komu, subject: zprava.predmet, text: zprava.text, html: zprava.html });
  } catch (e) { // e.message může obsahovat adresy a log je veřejný
    throw new Error('odeslání selhalo (' + (e.responseCode || e.code || 'neznámá chyba') + ')');
  }
}

module.exports = { prijemci, jeCas, sestav, odesli };
