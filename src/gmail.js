const { ImapFlow } = require('imapflow');

function htmlCast(uzel) {
  if (uzel.type === 'text/html') return uzel.part || '1';
  for (const u of uzel.childNodes || []) { const p = htmlCast(u); if (p) return p; }
  return null;
}

/** Maily od daných odesílatelů za posledních `dni` dní jako [{ od, datum, html }], od nejstaršího. Nic ve schránce nemění. */
exports.nactiMaily = async function (user, pass, dni, odesilatele) {
  const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user, pass: pass.replace(/\s/g, '') }, logger: false });
  await c.connect();
  try {
    const vse = (await c.list()).find(b => b.specialUse === '\\All');
    await c.mailboxOpen(vse ? vse.path : 'INBOX', { readOnly: true });
    const uids = new Map();
    for (const from of odesilatele) {
      const nalez = await c.search({ from, since: new Date(Date.now() - dni * 864e5) }, { uid: true });
      (nalez || []).forEach(u => uids.set(u, from));
    }
    const out = [];
    for (const [uid, od] of uids) {
      const m = await c.fetchOne(String(uid), { internalDate: true, bodyStructure: true }, { uid: true });
      const cast = m && htmlCast(m.bodyStructure);
      if (!cast) continue;
      const kusy = [];
      for await (const k of (await c.download(String(uid), cast, { uid: true })).content) kusy.push(k);
      out.push({ od, datum: new Date(m.internalDate), html: Buffer.concat(kusy).toString('utf8') });
    }
    return out.sort((a, b) => a.datum - b.datum);
  } finally {
    await c.logout().catch(() => {});
  }
};
