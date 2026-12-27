# Pomfy appka – funkčná ukážka (návrh)

*27. 12. 2026, schválené Jarom v konverzácii („poď").*

## Prečo
Jarov brat je hlavný technológ vo vinárstve Martin Pomfy (Vinosady). Chce mať mobilnú appku
s e-shopom ako projekt. Ukážka mu má dať niečo hmatateľné, čo otvorí na telefóne a ukáže vo vinárstve.

## Ciele
- Funguje na iPhone aj Androide cez odkaz, dá sa „pridať na plochu" (PWA).
- Overenie veku 18+ pri prvom otvorení.
- **Sprievodca chuťou:** 4 ťuknutia (farba → sladkosť → ľahké/plné → príležitosť/jedlo) → top 3 vína s vysvetlením „prečo".
- E-shop: 17 reálnych vín (fotky, ceny, popis), filtre, detail, košík.
- Registrácia: *Súkromná osoba* (meno, e-mail) alebo *Firma* (názov, IČO, DIČ/IČ DPH) → firemná cena −15 %, faktúra.
- Objednávka: súhrn → potvrdenie. Platba len naoko.
- Vizuál podľa pomfy.sk, slovenčina, mobile-first.

## Ne-ciele
- Žiadny reálny predaj, platby, napojenie na ostrý WooCommerce košík.
- Žiadne natívne buildy, App Store ani Google Play.
- Žiadny server ani databáza; účet a košík žijú v localStorage telefónu.

## Anti-ciele
- Ukážka nesmie vyzerať ako generická šablóna; má pôsobiť ako appka vinárstva.
- Odporúčanie nesmie vrátiť prázdny výsledok — vždy aspoň 3 vína (najbližšie zhody).

## Prístupy
1. **PWA, statické HTML/CSS/JS** — zvolené. Jeden kód, oba telefóny, žiadny build ani npm (firemný proxy/exec politika), hosting zadarmo.
2. React Native / Expo — bližšie k ostrej appke, ale build pre iPhone potrebuje Mac/Apple účet a npm za proxy je krehké. Na ukážku zbytočné.
3. Flutter — rovnaký problém plus ťažké SDK na firemnom PC.

## Dáta
- Jednorazový snapshot z verejného WooCommerce Store API `https://www.pomfy.sk/wp-json/wc/store/v1/products`
  skriptom `tools/fetch_products.py` → `app/data/products.json`. Fotky sa odkazujú z pomfy.sk (nesťahujú sa).
- Chuťové atribúty (farba, sladkosť, telo, aróma, párovanie s jedlom) API nemá → doplnené ručne
  v `app/data/taste.json` podľa názvu, odrody a popisu. *Moja voľba; brat ich môže opraviť.*
- Darčekový produkt za 0 € sa v obchode a odporúčaní nezobrazuje.

## Odporúčanie
Bodovanie, nie ML: každá odpoveď pridáva body vínam podľa atribútov, zoradí sa a vezmú sa top 3.
Pri každom víne 1 veta „prečo" zložená z odpovedí, na ktoré sedí.

## Hosting
Verejné GitHub repo `pomfy-demo` na účte jkvacala-maker + GitHub Pages
(privátne repá na Free nemajú Pages). Kód a dáta budú teda verejné.

## Nechané na staviteľa
Rozloženie obrazoviek, ikony, presné texty, poradie filtrov.
