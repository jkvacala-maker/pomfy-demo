# Pomfy – ukážka mobilnej appky

Funkčná ukážka (PWA) pre vinárstvo Martin Pomfy, Vinosady: overenie veku, sprievodca chuťou
(4 ťuknutia → 3 odporúčané vína), e-shop, registrácia pre osoby aj firmy (−15 %, faktúra),
košík a objednávka naoko. **Nič sa reálne nepredáva ani neplatí.**

**Otvoriť:** https://jkvacala-maker.github.io/pomfy-demo/
Na telefóne: iPhone → Safari → Zdieľať → *Pridať na plochu*. Android → Chrome → ⋮ → *Inštalovať aplikáciu*.

## Štruktúra
- `app/` – samotná appka (statické súbory, nasadzujú sa na GitHub Pages)
- `app/data/products.json` – snapshot vín z pomfy.sk (WooCommerce Store API)
- `app/data/taste.json` – chuťový profil vín (farba, sladkosť, telo, jedlá) – **na kontrolu technológom**
- `app/js/recommend.js` – logika odporúčania, `shop.js` – ceny/košík/registrácia
- `tools/fetch_products.py` – obnova snapshotu, `tools/make_icons.py` – ikony
- `docs/` – návrh a plán

## Aktualizácia vín
```
python tools/fetch_products.py     # nové víno potom doplň do app/data/taste.json
node --test "tests/*.test.mjs"     # test zlyhá, ak niektorému vínu chýba chuťový profil
```

## Lokálne
```
python -m http.server 8090 -d app
```
