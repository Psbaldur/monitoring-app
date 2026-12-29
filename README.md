# Hlídač zakázek

Každý den přečte mail z Věstníku veřejných zakázek a veřejný seznam na zakazky.gov.cz a zakázky zveřejní
zašifrované na GitHub Pages. Stránka se otevře jen s heslem, dešifruje se až v prohlížeči.

![Náhled](docs/nahled.png)

## Nastavení (jednou)

1. **Maily.** Na webu Věstníku nastavte odběr na schránku určenou jen pro tuto aplikaci.
   Případně je do ní automaticky přeposílejte filtrem `from:vvz@nipez.cz`. Ručně přeposlané maily se berou jen při prvním spuštění, viz `PREPOSLAL`.
2. **Heslo aplikace.** V Google účtu té schránky zapněte dvoufázové ověření a na
   https://myaccount.google.com/apppasswords vytvořte heslo aplikace (16 písmen).
3. **Secrets.** V repozitáři **Settings → Secrets and variables → Actions → New repository secret** přidejte:

   | Název | Hodnota |
   |---|---|
   | `GMAIL_ADRESA` | adresa schránky |
   | `GMAIL_HESLO` | heslo aplikace z kroku 2 |
   | `HESLO` | heslo ke stránce, aspoň 16 znaků, nejlépe 5 náhodných slov |
   | `PREPOSLAL` | nepovinné: adresa, ze které jste maily ručně přeposlali; platí jen do uložení prvních zakázek, pak ji můžete smazat |
   | `PRIJEMCI` | nepovinné: adresy pro ranní mail, oddělené čárkou nebo řádkem |
   | `SLOVA` | nepovinné: společná klíčová slova, viz níže |

4. **Viditelnost.** GitHub Pages ze soukromého repozitáře vyžadují placený tarif. V tarifu zdarma ho změňte na veřejný
   (**Settings → General → Danger Zone → Change visibility**). Veřejný pak bude kód a zašifrovaná data, ne Secrets.
5. **Pages.** **Settings → Pages → Source: GitHub Actions**.
6. **První spuštění.** **Actions → Aktualizace zakázek → Run workflow**. Načte posledních 30 dní, může trvat přes 10 minut.
   Adresa stránky se objeví u doběhlé úlohy.

Dál běží sama každý den. GitHub plánované běhy zpožďuje a občas vynechá, proto jich je ráno deset (každou půlhodinu)
a tři odpoledne. Stačí, když proběhne jeden; ostatní bez nových mailů nic neukládají.

## Ranní mail

Na adresy v `PRIJEMCI` chodí jednou denně nové zakázky, které odpovídají slovům v `SLOVA`, s odkazy a lhůtami.
Každá zakázka se pošle jen jednou, v den, kdy se objevila. Odejde, jakmile dorazí ranní mail z Věstníku, nejpozději při první kontrole po 9:00. Když nic neodpovídá, neposílá se.
Příjemci se navzájem nevidí. Vyzkoušení: **Actions → Aktualizace zakázek → Run workflow** a zaškrtnout zkušební mail.

## Klíčová slova

Společná slova pro všechny jsou v `SLOVA`, na každém řádku jedno:

```
rekonstrukce = 5
informační systém = 3
cpv:72 = 3
lék = vyřadit
```

Kdokoli si je na stránce může upravit, ale jen ve svém prohlížeči. Tlačítko **Kopírovat slova** je převede do tohoto formátu
pro vložení do `SLOVA`; projeví se po další aktualizaci. Skloňování se řeší samo, `elektro*` najde vše, co tak začíná.
Zkratky do tří znaků musí sedět přesně. Shoda v názvu nebo CPV platí dvojnásob.

## Zdroje

- **Věstník** (`src/vestnik.js`): z mailu vezme odkazy a stáhne podrobnosti včetně CPV a hodnoty.
- **Zakázky GOV** (`src/zakazky-gov.js`): čte přímo seznam na portálu, mail ani odběr nejsou potřeba. Bere jen neukončené zakázky.
  Seznam neobsahuje CPV ani hodnotu, výrazy `cpv:` u nich proto neplatí. Portál omezuje počet dotazů, detaily se proto nestahují.
- Zakázka se stejným názvem a zadavatelem v obou zdrojích se ukáže jednou.

Na stránce zůstávají všechny zakázky do konce lhůty, potom se samy smažou. Zakázky bez lhůty zmizí po 90 dnech.

## Bezpečnost a omezení

- Zašifrovaná data si může kdokoli stáhnout a heslo zkoušet hádat, proto musí být dlouhé.
- Změna hesla: změňte `HESLO`, smažte složku `web/data` a spusťte aktualizaci (vrátí se posledních 30 dní).
  Kdo znal staré heslo, dál přečte starší data z historie repozitáře.
- Hodnocení a poznámky zůstávají v prohlížeči, kolegové je nevidí.
- Data se čtou z rozhraní, které používá web Věstníku. Není to doložené veřejné API a může se změnit.
  Jeho `robots.txt` zakazuje automatické procházení; aplikace otevírá jen zakázky z mailů, zpravidla jednou a s pauzami.
  Podmínky ověřte u provozovatele.

## Vývoj

`npm ci && npm test`. Zdroje jsou zapsané v `src/zdroje.js`, další (například média) lze přidat tam.
Starší varianta pro Google Apps Script je v historii, commit `d9c7df6`.
