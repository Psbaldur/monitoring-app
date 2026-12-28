# Hlídač zakázek

Čte maily z Věstníku veřejných zakázek, stáhne podrobnosti a řadí zakázky podle klíčových slov.
Běží ve vašem Google účtu (Apps Script), data ukládá do vaší Tabulky Google.

## Instalace (asi 10 minut, na počítači)

1. Přihlaste se do Google účtu, kam maily chodí (ideálně v samostatném profilu prohlížeče nebo anonymním okně, aby se nepletl s jiným účtem), otevřete https://script.google.com a zvolte **Nový projekt**. Pojmenujte ho.
2. **Nastavení projektu** (ozubené kolo) → zaškrtněte **Zobrazovat v editoru soubor manifestu appsscript.json**.
3. V **Editoru** nahraďte celý obsah souborů obsahem z tohoto balíčku:
   - `appsscript.json` → `appsscript.json`
   - `Kód.gs` (nebo `Code.gs`) → `Code.gs`
   - **+ → Skript**, název `Core` → `Core.gs`
   - **+ → HTML**, název `Index` → `Index.html`
4. Uložte. Nahoře vyberte funkci **nastav** a klikněte na **Spustit**.
5. Google požádá o oprávnění. Protože jde o váš vlastní neověřený skript, ukáže varování: **Rozšířené → Přejít na projekt**.
   Oprávnění: čtení Gmailu (jen čtení), Tabulky, připojení k Věstníku, plánované spouštění.
6. Po doběhnutí: **Nasadit → Nové nasazení → Webová aplikace**, spouštět jako **já**, přístup **jen já**. Dostanete adresu aplikace, uložte si ji do záložek.
7. V aplikaci přidejte klíčová slova.

Dál se maily kontrolují samy každý den kolem 8:00 (Google drží čas s odchylkou do 15 minut). Hodinu změníte v `Code.gs` u `HODINA_KONTROLY`, potom znovu spusťte `nastav`. Mimo to jde kontrolu spustit tlačítkem **Zkontrolovat maily**. První běh načte posledních 30 dní; co nestihne do 4 minut, dodělá sám po 10 minutách.

## Samostatná schránka

Maily z Věstníku musí chodit do účtu, ve kterém aplikace běží. Buď si na webu Věstníku nastavte odběr na novou adresu,
nebo je ve staré schránce přeposílejte: **Nastavení → Přeposílání a protokol POP/IMAP → Přidat adresu pro přeposílání**,
potvrďte kód, který přijde do nové schránky, a vytvořte filtr `from:vvz@nipez.cz` s akcí **Přeposlat**.
Ručně přeposlaný mail aplikace nenajde, protože má jiného odesílatele.

## Klíčová slova

- Váha 1, 3 nebo 5; shoda v názvu nebo CPV se počítá dvojnásobně.
- `rekonstrukce` najde běžné skloňované tvary, `elektro*` vše, co tak začíná, `cpv:45` skupinu CPV.
- Zkratky do tří znaků (IT, BIM) musí sedět přesně.
- „Vyřadit zakázku“ přesune zakázku do záložky Vyřazené slovem, nic se nemaže.

## Omezení

- Data se čtou z rozhraní, které používá sám web Věstníku. Není to doložené veřejné API, může se změnit. Pak se zakázky dál načtou z mailu, ale jen s názvem.
- `robots.txt` tohoto rozhraní zakazuje automatické procházení. Aplikace otevírá jen zakázky z vašich mailů, každou jednou a s prodlevami. Podmínky si případně ověřte u provozovatele Věstníku.
- Přílohy a zadávací dokumentace na profilech zadavatelů se neprocházejí.

## Úprava kódu

Po změně: **Nasadit → Spravovat nasazení → upravit → Nová verze**. Test logiky: `node test/test.js`.
