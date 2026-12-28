/** Šifrování sdílené serverem i prohlížečem: PBKDF2 → AES-256-GCM nad gzipovaným JSONem. */
var Sifra = (function () {
  var S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  function b64(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  async function proud(u, t) {
    return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(t)).arrayBuffer());
  }
  return {
    sul: function () { return b64(crypto.getRandomValues(new Uint8Array(16))); },
    klic: async function (heslo, sul, iterace) {
      var z = await S.importKey('raw', enc.encode(heslo.trim().normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
      return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(sul), iterations: iterace }, z,
        { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    },
    exportuj: async function (k) { return b64(new Uint8Array(await S.exportKey('raw', k))); },
    importuj: function (s) { return S.importKey('raw', unb64(s), 'AES-GCM', false, ['decrypt']); },
    // Název souboru je součástí ověření, soubory tedy nejde zaměnit.
    zasifruj: async function (k, nazev, obj) {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      var gz = await proud(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
      var c = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(nazev) }, k, gz));
      var out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out;
    },
    desifruj: async function (k, nazev, u) {
      u = new Uint8Array(u);
      var gz = await S.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: enc.encode(nazev) }, k, u.slice(12));
      return JSON.parse(dec.decode(await proud(new Uint8Array(gz), new DecompressionStream('gzip'))));
    }
  };
})();
if (typeof module !== 'undefined') module.exports = Sifra;
