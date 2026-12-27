# Pomfy – ukážka mobilnej appky

Funkčná ukážka (PWA) pre vinárstvo Martin Pomfy, Vinosady: overenie veku, sprievodca chuťou
(4 ťuknutia → 3 odporúčané vína), e-shop, registrácia pre osoby aj firmy (−15 %, faktúra),
košík a objednávka naoko. **Nič sa reálne nepredáva ani neplatí.**

Na začiatku si zákazník vyberie **Pre seba** alebo **Pre firmu**. Firma (reštaurácia, vinotéka) vidí
objednávku predvyplnenú podľa poslednej, ceny bez DPH, počty po kartónoch (6 ks) a po objednaní si
**rezervuje termín rozvozu** podľa dní, keď ide auto do jej regiónu (`app/js/delivery.js`).

**Otvoriť:** https://jkvacala-maker.github.io/pomfy-demo/
Na telefóne: iPhone → Safari → Zdieľať → *Pridať na plochu*. Android → Chrome → ⋮ → *Inštalovať aplikáciu*.

## Štruktúra
- `app/` – samotná appka (statické súbory, nasadzujú sa na GitHub Pages)
- `app/data/products.json` – snapshot vín z pomfy.sk (WooCommerce Store API)
- `app/data/taste.json` – chuťový profil vín (farba, sladkosť, telo, jedlá) – **na kontrolu technológom**
- `app/js/recommend.js` – logika odporúčania, `shop.js` – ceny/košík/registrácia
- `app/js/b2b.js` – firemná objednávka, `delivery.js` – regióny, rozvozové dni, uzávierka, sviatky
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
