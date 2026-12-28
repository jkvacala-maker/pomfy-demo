# Vínna appka – ukážka (PWA)

Ukážka mobilnej appky pre vinárstva. Prvé vinárstvo je **Martin Pomfy, Vinosady**, druhé
(vymyslené) **Vinárstvo Nová Hora**, aby bolo vidieť, že appka funguje pre ktorékoľvek vinárstvo.
**Nič sa reálne nepredáva ani neplatí.** Všetko je uložené len v telefóne, na ktorom appka beží.

**Otvoriť:** https://jkvacala-maker.github.io/pomfy-demo/
· iné vinárstvo: https://jkvacala-maker.github.io/pomfy-demo/?vinarstvo=nova-hora
Na plochu: iPhone → Safari → Zdieľať → *Pridať na plochu*. Android → Chrome → ⋮ → *Inštalovať aplikáciu*.

### Tri samostatné appky (na porovnanie)
| Appka | Odkaz | Na ploche ako |
|---|---|---|
| Zákazník | https://jkvacala-maker.github.io/pomfy-demo/?app=zakaznik | Pomfy |
| Firma (reštaurácia, vinotéka) | https://jkvacala-maker.github.io/pomfy-demo/?app=firma | Pomfy Firmy |
| Vinárstvo (admin) | https://jkvacala-maker.github.io/pomfy-demo/?app=vinarstvo | Pomfy Admin |

Každá sa otvorí rovno vo svojej úlohe, bez prepínania. Zdieľajú objednávky, zľavy a dáta vinárstva
(v tom istom prehliadači), účet a košík má každá vlastný. Otvorené vedľa seba v troch oknách sa
zmeny prejavia hneď: objednávka zo zákazníckej appky sa objaví v admine, *Odchod na cestu* v admine
ukáže zákazníkovi správu. Odkaz bez `?app=` je všetko v jednom.

### Zľava odberateľa
Admin → *Odberatelia*: pri každom odberateľovi (firma podľa IČO, osoba podľa e-mailu) sa dá zvoliť
10, 15, 20, 25, 30 alebo 50 %. **Štandard je 0 %** (bez zľavy). Zvolená zľava sa uplatní automaticky
v košíku na celú objednávku. Vinárstvo môže v Nastaveniach tabuľky (`firemna_zlava`) zmeniť štandard
pre firmy, individuálna zľava ho vždy nahrádza. Cena dopravy sa počíta zo sumy po zľave.

### Prehľad predaja
Admin → *Prehľad*: dnes (objednávky, fľaše, suma a zmena oproti včerajšku), súčty za 7 a 30 dní
s priemernou objednávkou a tabuľka posledných 14 dní. Ráta sa podľa dňa objednania, sumy sú s DPH,
po zľavách a vrátane dopravy.

## Čo appka vie
- **Pre seba:** sprievodca chuťou (4 ťuknutia → 3 vína), obchod, košík, **kuriér alebo osobný odber**.
- **Pre firmu:** ukážková firma bez registrácie, objednávka predvyplnená podľa poslednej, ceny bez DPH,
  počty po kartónoch, **rezervácia rozvozu** alebo **odber** vo vinárstve.
- **Sledovanie objednávky** s časovou osou a **upozornenie**, keď víno vyrazí alebo je pripravené na odber
  (v appke vždy, systémová notifikácia ak ju zákazník povolí).
- **Vstup pre vinárstvo (admin):** objednávky podľa stavu, zoznam na prípravu s odkliknutím položiek,
  *Pripravené* → *Odchod na cestu* / *Vyzdvihnuté* → *Doručené*, súčet fliaš na prípravu za deň,
  denný prehľad predaja, zľavy odberateľov, správa dát.

## Ukážka na jednom telefóne
1. Zákazník objedná (Pre seba alebo Pre firmu).
2. Účet → *Vstup pre vinárstvo* (alebo odkaz na úvodnej obrazovke) → objednávka → odklikať fľaše → *Pripravené* → *Odchod na cestu*.
3. Späť do appky (záložka *Appka*): zákazník vidí „Vaše víno je na ceste“.
Admin má aj tlačidlo *Pridať ukážkové objednávky* (firma s rozvozom, osoba s odberom, osoba s kuriérom).

## Dáta vinárstva = Google tabuľka
Každé vinárstvo má tabuľku so 4 hárkami: **Vina**, **Rozvoz**, **Odber**, **Nastavenia**.
Šablóny: `app/templates/<id>-tabulka.xlsx` (Pomfy je predvyplnené z e-shopu).

1. Google Drive → *Nový → Nahrať súbor* → šablóna → otvoriť → *Súbor → Uložiť ako tabuľku Google*.
2. *Zdieľať → Všeobecný prístup → Ktokoľvek s odkazom → Čitateľ*.
3. V appke: *Vstup pre vinárstvo → Dáta* → vložiť odkaz → *Načítať z tabuľky*.
   Natrvalo: doplniť `sheetId` do `app/wineries/index.json`.

Appka číta tabuľku pri každom otvorení. Ak je nedostupná, použije zabudované dáta
(`app/wineries/<id>/*.csv`) a v *Dátach* ukáže dôvod. Chybné riadky vypíše po slovensky
(„Vína, riadok 5: neznáma farba …“) a ostatné vína fungujú ďalej.

Hodnoty: farba `biele, červené, ružové, perlivé` · sladkosť `suché, polosuché, polosladké` ·
telo `ľahké, stredné, plné` · k jedlu `ryba, hydina, mäso, syry, zelenina, dezert` ·
príležitosť `aperitív, večera, oslava, darček, len tak` · dni `po ut st št pi so ne` ·
sklad prázdny = skladom, 0 = vypredané · aktívne `nie` = skryté.

## Nové vinárstvo
1. Pridať záznam do `app/wineries/index.json`.
2. Vytvoriť `app/wineries/<id>/` so 4 CSV (alebo upraviť `tools/export_sheet_template.py` a spustiť ho).
3. Odkaz pre zákazníkov: `…/pomfy-demo/?vinarstvo=<id>`.

## Štruktúra
- `app/js/` – logika bez DOM (prenesie sa do natívnej appky): `catalog` (tabuľka → dáta), `winery` (načítanie),
  `orders` (stavy objednávky, notifikácie, zoznam na prípravu), `delivery` (rozvoz, odber, sviatky), `shop`, `b2b`,
  `recommend`, `demo`, `store`. Obrazovky: `app.js` (zákazník), `admin.js` (vinárstvo).
- `tools/` – `fetch_products.py` (snapshot e-shopu Pomfy), `export_sheet_template.py` (CSV + šablóny), `make_icons.py`.
- `docs/` – návrhy a plány.

## Testy
```
node --test "tests/*.test.mjs"
for m in welcome company person admin nova app-vinarstvo app-firma app-zakaznik; do node tests/smoke/ui-smoke.mjs $m; done
```
Smoke test prejde celé toky (objednávka → admin → notifikácia) so zjednodušeným DOM. Vzhľad treba pozrieť na telefóne.

## Ďalší krok (ostré appky)
Supabase (databáza objednávok a vín, prihlásenie admina, push notifikácie) a natívne appky pre iPhone a Android.
Stĺpce tabuľky zodpovedajú budúcim tabuľkám v databáze, logika v `app/js/` sa prenesie.

## Databáza platformy (Supabase)

Platforma pre viac vinárstiev beží na Supabase (projekt `ghaanbkgudnwmaolyqoh`, Frankfurt). Návrh je v
`docs/2026-12-28-platforma-supabase-design.md`.

- `supabase/migrations/`: schéma a práva (RLS). Každý vidí len svoje vinárstvo, firmu a objednávky.
- `supabase/tests/`: pgTAP testy. Bežia v GitHub Actions (workflow *Database*) na lokálnom Supabase.
- `supabase/seed.sql`: Pomfy a Nová Hora. Generuje sa príkazom `node tools/seed_sql.mjs > supabase/seed.sql`
  z `app/wineries/*/*.csv`. Iba dopĺňa chýbajúce riadky, úpravy vinárstva nikdy neprepíše.
- **Sklad** (Winery Staff): `record_stock(víno, 'receipt'|'count'|'adjust', počet, poznámka)` a `stock_overview(vinárstvo)`.
  Zákazník počet fliaš nevidí, vidí len `available`.

**Nasadenie:** po pushi do `main` workflow aplikuje migrácie a seed. Potrebuje tri GitHub Secrets
(Settings → Secrets and variables → Actions):

| Secret | Odkiaľ |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | supabase.com → účet vpravo hore → Access Tokens → Generate |
| `SUPABASE_DB_PASSWORD` | heslo databázy zadané pri vytvorení projektu |
| `SUPABASE_PROJECT_REF` | `ghaanbkgudnwmaolyqoh` |

Kým nie sú nastavené, nasadenie sa preskočí a CI ostane zelené.

**Prvý správca platformy:** prihlás sa raz (vznikne používateľ). Potom v Supabase → SQL Editor:
`insert into platform_admins select id from auth.users where email = 'tvoj@email';`
