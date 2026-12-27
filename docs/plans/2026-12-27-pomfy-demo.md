# Pomfy appka – ukážka: plán implementácie

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Statická PWA pre vinárstvo Pomfy: overenie veku, sprievodca chuťou, e-shop so 17 vínami, registrácia osoba/firma, košík a objednávka naoko.

**Architecture:** Čisté HTML/CSS/JS (ES moduly), bez build kroku a bez npm. Logika (odporúčanie, ceny, validácia) v samostatných moduloch testovaných `node --test`; UI v `app.js` s hash routerom. Dáta sú snapshot z WooCommerce Store API v JSON.

**Tech Stack:** HTML5, CSS, vanilla JS (ES2022 moduly), service worker + manifest, Python 3.10 (stdlib) na snapshot, Node 24 test runner, GitHub Pages.

**Spec:** `docs/2026-12-27-pomfy-demo-design.md`

## Global Constraints
- Jazyk UI: slovenčina. Mobile-first, cieľ šírka 360–430 px, desktop centrovaný stĺpec max 480 px.
- Žiadne npm závislosti, žiadny CDN framework. Fonty systémové alebo Google Fonts cez `<link>`.
- Python 3.10: vo výrazoch f-stringov žiadne spätné lomky ani rovnaké úvodzovky.
- Sieť ide cez proxy `http://127.0.0.1:3128` (curl `-x`, Python `urllib` cez env).
- Firemná zľava: **−15 %**. Doprava zadarmo od **70 €**, inak **4,90 €** (moja voľba, pomfy.sk cenu dopravy na úvodnej stránke neuvádza).
- Ceny v dátach v centoch (int), zobrazenie `11,05 €`.
- Produkty s cenou 0 € (darček) sa nezobrazujú ani neodporúčajú.
- Stav (vek, účet, košík) v `localStorage` pod kľúčmi `pomfy.age`, `pomfy.account`, `pomfy.cart`.
- Headless prehliadač je politikou zakázaný: UI over `node --check`, testami logiky a otvorením cez `start`.

## Review Focus
1. Kombinácia odpovedí bez presnej zhody (napr. červené + sladké) → stále 3 vína, najbližšie najprv. Test v Task 2.
2. IČO s medzerami („36 123 456") → akceptované po odstránení medzier. Test v Task 3.
3. Košík obsahuje víno, ktoré v snapshote už nie je → položka sa ticho vynechá, súčet nepadne. Test v Task 3.
4. Poškodený/cudzí obsah v `localStorage` → appka štartuje s prázdnym stavom. `loadState` v Task 4 obalený try/catch.
5. Zmena typu účtu po naplnení košíka → ceny v košíku sa prepočítajú (ceny sa nikdy neukladajú do košíka, iba id a počet). Test v Task 3.

---

### Task 1: Snapshot produktov a chuťové atribúty

**Files:**
- Create: `tools/fetch_products.py`, `app/data/products.json`, `app/data/taste.json`, `tests/data.test.mjs`

**Interfaces:**
- Produces `products.json`: pole `{id:int, slug:str, name:str, price:int, regularPrice:int, image:str, permalink:str, category:"biele"|"cervene"|"ruzove"|"sumive", summary:str}` (HTML entity dekódované, tagy odstránené, 0 € vynechané).
- Produces `taste.json`: objekt `slug → {color:"white"|"red"|"rose"|"sparkling", sweetness:"dry"|"offdry"|"semisweet", body:1|2|3, occasions:[..."aperitiv"|"vecera"|"oslava"|"darcek"|"len-tak"], foods:[..."ryba"|"hydina"|"maso"|"syry"|"zelenina"|"dezert"], note:str}`.

- [ ] **Step 1:** Test `tests/data.test.mjs`: každé `products.json` víno má záznam v `taste.json`; všetky enum hodnoty platné; `price > 0`; aspoň 15 vín.
- [ ] **Step 2:** `node --test tests/` → FAIL (súbory neexistujú).
- [ ] **Step 3:** `fetch_products.py` stiahne `https://www.pomfy.sk/wp-json/wc/store/v1/products?per_page=100`, mapuje kategóriu podľa `categories[].slug`, zapíše JSON (UTF-8, `ensure_ascii=False`, indent 2). Spusti ho.
- [ ] **Step 4:** Ručne vyplň `taste.json` z názvu, odrody, sladkosti v názve a `description`. Telo: Frizzante/MT/rosé = 1, Rizling/Veltlín/Pinot Gris = 2, X line/Selection/Cabernet/Merlot = 3.
- [ ] **Step 5:** `node --test tests/` → PASS. `git init`, commit `feat: product snapshot and taste attributes`.

### Task 2: Odporúčanie

**Files:** Create `app/js/recommend.js`, `tests/recommend.test.mjs`

**Interfaces:**
- Consumes Task 1 shapes.
- Produces `export const QUESTIONS` (4 otázky: `color`, `sweetness`, `body`, `pairing`; každá `{id, title, options:[{value,label,emoji}]}`, `color` a `pairing` majú možnosť `"any"` = „Prekvap ma") a `export function recommend(wines, taste, answers) → Array<{wine, score:number, reasons:string[]}>` dĺžky `min(3, wines.length)`.

Bodovanie: color zhoda +4 (`any` +2 všetkým); sweetness zhoda +3, susedná (dry↔offdry↔semisweet) +1; body `|rozdiel|` 0 → +2, 1 → +1; pairing: hodnota je jedlo alebo príležitosť, zhoda v `foods`∪`occasions` +2. Remíza → nižšia cena prvá. `reasons` = slovenské vety pre každú plnú zhodu (napr. „suché, ako máš rád").

- [ ] **Step 1:** Testy: (a) `{color:"red",sweetness:"dry",body:3,pairing:"maso"}` → prvé je červené suché telo 3; (b) `{color:"red",sweetness:"semisweet",...}` → 3 výsledky, všetky `score>0`; (c) všetko `any`/stred → 3 rôzne vína; (d) každé víno s plnou zhodou farby má neprázdne `reasons`.
- [ ] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS. **Step 5:** commit `feat: taste recommender`.

### Task 3: Ceny, košík, účet

**Files:** Create `app/js/shop.js`, `tests/shop.test.mjs`

**Interfaces:**
- `export function unitPrice(wine, account) → int` (firma: `Math.round(price*0.85)`).
- `export function cartTotals(cart:{[id]:qty}, wines, account) → {lines:[{wine,qty,unit,total}], subtotal, shipping, vat, total}`; neznáme id vynechá; `shipping` 0 ak `subtotal ≥ 7000`, inak 490; prázdny košík shipping 0. `vat` = DPH 23 % obsiahnutá v total (`Math.round(total*23/123)`).
- `export function validateAccount(data) → {ok:boolean, errors:{[field]:str}}`; typ `"person"`: `name` neprázdne, `email` obsahuje `@` a `.`; typ `"company"`: navyše `companyName`, `ico` = 8 číslic po odstránení medzier, `dic` = 10 číslic, `icDph` voliteľné `SK`+10 číslic.

- [ ] **Step 1:** Testy: firemná cena 1105 → 939; košík 6000 → shipping 490, 7000 → 0; neznáme id ignorované; prepnutie account person→company zníži `subtotal`; IČO `"36 123 456"` ok, `"1234567"` chyba `ico`; e-mail `"jaro"` chyba.
- [ ] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS. **Step 5:** commit `feat: pricing, cart and account validation`.

### Task 4: UI a PWA

**Files:** Create `app/index.html`, `app/css/app.css`, `app/js/app.js`, `app/js/store.js`, `app/manifest.webmanifest`, `app/sw.js`, `app/img/icon-192.png`, `app/img/icon-512.png`, `tools/make_icons.py`

**Interfaces:**
- Consumes Tasks 1–3.
- `store.js`: `loadState() → {age:bool, account:object|null, cart:object}` (try/catch, pri chybe default), `saveState(state)`.
- Routy (hash): `#/` domov, `#/chut` sprievodca, `#/vysledok`, `#/obchod?farba=`, `#/vino/<slug>`, `#/kosik`, `#/ucet`, `#/objednavka`, `#/hotovo`.

Obrazovky:
- **Overenie veku:** celá obrazovka, „Máte viac ako 18 rokov?" Áno / Nie (Nie → text, nič ďalej).
- **Domov:** logo POMFY, veľké tlačidlo „Na čo máš dnes chuť?", pod ním 4 dlaždice kategórií, spodná lišta Domov / Chuť / Obchod / Košík (badge počtu) / Účet.
- **Sprievodca:** 1 otázka na obrazovku, veľké karty s emoji, indikátor 1/4, späť. Po 4. ťuknutí výsledok: 3 karty (fotka, názov, cena podľa účtu, `reasons`, „Do košíka").
- **Obchod:** filter čipy farba + sladkosť, zoradenie podľa ceny, mriežka 2 stĺpce.
- **Detail:** fotka, cena (prečiarknutá `regularPrice` ak vyššia), `summary`, chuťový profil (sladkosť, telo bodkami), počet ± a „Do košíka".
- **Účet:** prepínač Súkromná osoba / Firma, formulár, chyby pri poli; firma vidí banner „Firemné ceny −15 % aktívne".
- **Košík / objednávka:** riadky, doprava, DPH, spolu; objednávka vyžaduje účet (inak presmeruje na `#/ucet`); adresa doručenia; „Odoslať objednávku (ukážka)" → `#/hotovo` s číslom `PMF-<timestamp>` a vyprázdni košík. Pri firme text „Faktúra bude vystavená na <companyName>, IČO <ico>".
- Štýl: krémové pozadie `#f6f1e7`, tmavá vínová `#5a1a2b`, zlatý akcent `#b08d57`, serif nadpisy (Cormorant Garamond), sans text (Inter). Fotky z pomfy.sk `loading="lazy"`.
- `sw.js`: cache-first pre app shell a JSON, network pre fotky.

- [ ] **Step 1:** Implementuj `store.js` + `app.js` + HTML/CSS + manifest + sw + ikony (`make_icons.py` cez Pillow z `C:\Users\Kvacalaj\.venv-pdf`, vínová podložka, „P").
- [ ] **Step 2:** `node --check` na každý `app/js/*.js` → bez chýb; `node --test tests/` → PASS.
- [ ] **Step 3:** Lokálne `python -m http.server 8090 -d app` (cez nohup), `curl` na `/`, `/data/products.json`, `/manifest.webmanifest` → 200. Otvor `start http://127.0.0.1:8090` na vizuálnu kontrolu Jarom.
- [ ] **Step 4:** Commit `feat: mobile UI and PWA shell`.

### Task 5: Zverejnenie

**Files:** Create `.github/workflows/pages.yml` (deploy priečinka `app/` cez `actions/upload-pages-artifact` + `actions/deploy-pages`), `README.md` (čo to je, odkaz, ako aktualizovať dáta).

- [ ] **Step 1:** `gh repo create jkvacala-maker/pomfy-demo --public --source . --push` a zapni Pages (`gh api -X POST repos/jkvacala-maker/pomfy-demo/pages -f build_type=workflow`).
- [ ] **Step 2:** Počkaj na zelený beh (`gh run watch`), `curl -I https://jkvacala-maker.github.io/pomfy-demo/` → 200 a `products.json` → 200.
- [ ] **Step 3:** Commit README s finálnym odkazom, push.
