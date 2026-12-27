# Admin a viac vinárstiev: plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Spec:** `docs/2026-12-27-admin-vinarstva-design.md`
**Test:** `node --test "tests/*.test.mjs"` + `node tests/smoke/ui-smoke.mjs [welcome|person|company|admin]`

## Global Constraints
- Logika bez DOM v `app/js/*.js` (prenesie sa do natívnej appky). DOM len v `app.js` a `admin.js`.
- Hodnoty v tabuľke sú slovensky pre vinára: farba `biele|červené|ružové|perlivé`, sladkosť `suché|polosuché|polosladké`,
  telo `ľahké|stredné|plné`, jedlá `ryba, hydina, mäso, syry, zelenina, dezert`, príležitosti `aperitív, večera, oslava, darček, len tak`,
  dni `po ut st št pi so ne`, ceny `11,05` alebo `11.05`, aktívne `áno|nie`.
- Interné tvary sa nemenia: wine `{id, slug, name, price, regularPrice, image, category, summary, description, inStock, stock}`, taste ako doteraz.

## Review Focus
1. Prázdne riadky a prázdne stĺpce na konci z Google (gviz pridáva `""`) → ignorovať. Test v Task 1.
2. Cena s čiarkou, medzerou alebo „€" → správne centy. Test v Task 1.
3. Nedostupná tabuľka (sieť, zlé ID, nezdieľaná → HTML namiesto CSV) → zabudované dáta a chyba v Dátach. Test v Task 4.
4. *Pripravené* stlačené bez odkliknutia všetkého → stav sa nezmení. Test v Task 3.
5. Odber v deň, keď je vinárstvo zatvorené alebo sviatok → neponúkne sa. Test v Task 2.

### Task 1: `catalog.js` – CSV a mapovanie (`tests/catalog.test.mjs`)
- `parseCSV(text) → string[][]` (úvodzovky, čiarky a nové riadky v úvodzovkách, CRLF, BOM).
- `toRecords(rows) → object[]` (hlavička → kľúče bez diakritiky a malými, prázdne riadky preč).
- `parsePrice(s) → int centy | null`.
- `mapWinery({vina, rozvoz, odber, nastavenia}) → {wines, taste, regions, pickup, settings, errors:string[]}`.
- `tools/export_sheet_template.py` + zabudované `app/wineries/pomfy/*.csv` z dnešných JSON; test: CSV Pomfy → rovnaké vína a chuť ako dnešné JSON (potom JSON zmazať, testy prejdú na `tests/helpers.mjs`).

### Task 2: konfigurovateľné termíny a ceny (`delivery.test.mjs`, `shop.test.mjs`)
- `deliverySlots(regionId, now, weeks = 3, opts = {})`, `opts = {regions, cutoffHour}`; región môže mať vlastné `windows`.
- `pickupSlots(pickup:[{day, from, to}], now, days = 14) → [{date, weekday, windows:[{label, free:true}]}]` od zajtra, bez sviatkov a zatvorených dní.
- `configurePricing({companyDiscount, shipping, freeFrom})` v `shop.js`; bez volania platia doterajšie hodnoty.

### Task 3: `orders.js` – model objednávky (`tests/orders.test.mjs`)
- `createOrder({customer, items, wines, account, fulfilment, now}) → order` so `status:'new'`, `picked:{}`, `history`.
- `togglePicked(order, wineId, now)` (prvé odkliknutie → `preparing`), `allPicked(order)`.
- `advance(order, now) → order` (`new|preparing → ready` len ak `allPicked`; `ready → shipped` pri rozvoze/kuriérovi, pri odbere `ready → done`; `shipped → done`).
- `nextAction(order) → {label, status} | null`, `statusLabel(order)`, `notificationFor(order) → {title, body} | null`.
- `pickList(orders, wines, date?) → [{wine, qty, orders:n}]` pre otvorené objednávky.

### Task 4: vinárstva, načítanie dát, stav (`tests/winery.test.mjs`, `store.test.mjs`)
- `app/wineries/index.json`: `[{id, name, sheetId?}]`; `nova-hora` s 4 vínami.
- `loadWinery(id, {fetchText, sheetId}) → {…mapWinery, source:'sheet'|'bundled', error?}`; HTML odpoveď = chyba.
- `loadState(prefix)` / `saveState(state, prefix)`; objednávky nového tvaru, staré zahodiť.

### Task 5: UI zákazník (`app.js`)
- Branding z Nastavení, výber vinárstva z URL, kreslená fľaša bez fotky.
- Doručenie/odber pri objednávke osoby aj firmy, sledovanie `#/stav/<id>`, „Moje objednávky" v Účte, banner notifikácie, žiadosť o povolenie notifikácií.

### Task 6: UI admin (`admin.js`)
- `#/admin`, `#/admin/obj/<id>`, `#/admin/priprava`, `#/admin/data`; odkaz z úvodnej obrazovky; systémová notifikácia pri `shipped`/`ready-pickup`.

### Task 7: šablóna, nasadenie, README
- `templates/pomfy-tabulka.xlsx`, `templates/nova-hora-tabulka.xlsx`, návod v README; CI s variantom `admin`; push a overenie live.
