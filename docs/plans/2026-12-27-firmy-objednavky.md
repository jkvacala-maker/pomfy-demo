# Firemná objednávka a rezervácia rozvozu: plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rozdvojka osoba/firma, firemná objednávka s fľašami a kartónmi, výber termínu rozvozu, história.
**Architecture:** Rozšírenie PWA. Čistá logika v `app/js/delivery.js` a `app/js/b2b.js` (testy `node --test`), UI v `app/js/app.js`, stav v `store.js`.
**Spec:** `docs/2026-12-27-firmy-objednavky-design.md`

## Global Constraints
- DPH 23 %. Firemná cena s DPH = `unitPrice(wine, company)` zo `shop.js`; bez DPH = `Math.round(gross * 100 / 123)`.
- Kartón = 6 fliaš, max 600 fliaš na víno.
- Časové pásmo zariadenia; dátumy sa porovnávajú ako lokálne `YYYY-MM-DD`.
- Sviatky SR (fixné): 01-01, 01-06, 05-01, 05-08, 07-05, 08-29, 09-01, 09-15, 11-01, 11-17, 12-24, 12-25, 12-26.
- localStorage kľúče `pomfy.mode` ("person"|"company"|null) a `pomfy.orders` (pole), poškodené → default.

## Review Focus
1. Objednávka po 14:00 deň pred rozvozom → ten deň sa už neponúkne. Test v Task 1.
2. Rozvozový deň pripadne na sviatok (napr. 6. 1.) → preskočí sa. Test v Task 1.
3. Posledná objednávka obsahuje víno, ktoré je teraz vypredané alebo zmizlo → predvyplní sa len dostupné. Test v Task 2.
4. Ručne zadaný počet „abc", záporný alebo 10 000 → 0 resp. max 600. Test v Task 2.
5. Firma bez regiónu (starší účet z prvej verzie) → región „ostatne". Test v Task 1.

### Task 1: Termíny rozvozu — `app/js/delivery.js`, `tests/delivery.test.mjs`
- `export const REGIONS` = `[{id, label, days:number[]}]` (0 = nedeľa): bratislava [2,5], male-karpaty [3], trnava [4], nitra [5], ostatne [5].
- `export const WINDOWS` = `['8:00 – 11:00', '13:00 – 16:00']`
- `export function deliverySlots(regionId, now: Date, weeks = 3) → [{date:'YYYY-MM-DD', weekday:number, windows:[{label, free:boolean}]}]`: dni regiónu od zajtra po `now + weeks*7`, bez sviatkov, bez dní, kde `now` je po uzávierke (deň pred o 14:00). Obsadenosť: okno obsadené, ak `(dayOfMonth * 7 + windowIndex * 3) % 5 === 0`; aspoň jedno okno v dni je vždy voľné. Neznámy región → `ostatne`.
- `export function formatDay(date:'YYYY-MM-DD') → 'utorok 30. 12.'`
- Testy: cutoff (pondelok 13:59 vs 14:01 pre utorok), sviatok 6. 1. 2027 (streda, male-karpaty) chýba, neznámy región = piatky, každý deň má aspoň 1 voľné okno, formatDay.

### Task 2: Firemná objednávka — `app/js/b2b.js`, `tests/b2b.test.mjs`
- `export const CARTON = 6`, `export const MAX_QTY = 600`
- `export function netPrice(wine, account) → int` (bez DPH)
- `export function clampQty(v) → int` (NaN/záporné → 0, > 600 → 600, zaokrúhli dole)
- `export function step(qty, dir) → int` (+6/−6, min 0, prichytí na násobok 6)
- `export function prefill(lastOrder, wines) → {[id]: qty}` (len existujúce a skladom)
- `export function orderTotals(items, wines, account) → {lines, bottles, net, vat, gross}`
- `export function servingTemp(taste) → '8 – 10 °C'` (sparkling 6–8, rose 8–10, white body≤2 8–10 / 3 10–12, red body≤2 14–16 / 3 16–18)
- Testy: Review Focus 3 a 4, step 5→6 / 7→12 / 6→0, súčty net+vat=gross, teploty.

### Task 3: Stav a obrazovky — `store.js`, `app.js`, `app.css`, `index.html`, smoke
- store: `mode`, `orders` v `loadState/saveState` (+ testy na poškodené dáta).
- Rozdvojka `#/vitaj` po overení veku, ak `mode` nie je nastavený. Prepínač režimu v Účte.
- Firemná registrácia pridá `address`, `city`, `region` (select z REGIONS).
- Routy `#/firma`, `#/firma/termin`, `#/firma/hotovo/<id>`, `#/firma/rozvozy`; firemné menu Objednať / Vína / Rozvozy / Účet.
- Rozpracované počty firmy v `state.b2bDraft` (aby prežili prechod na termín).
- Smoke: firemné routy v režime company bez výnimiek a s textom „bez DPH" a „Zavezieme".

### Task 4: Nasadenie
Push na main → Actions zelené → `curl` live URL 200.
