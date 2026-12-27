# Admin, viac vinárstiev, Google tabuľka, odber (návrh)

*27. 12. 2026, schválené Jarom: cesta A (jeden telefón), dáta z Google tabuľky, „postav to".*

## Prečo
Appka má slúžiť viacerým vinárstvam. Vinárstvo si samo spravuje vína a nastavenia v tabuľke,
vidí objednávky ako zoznam na prípravu a zákazníkovi dá vedieť, keď víno vyrazí. Neskôr z toho
budú natívne appky a Supabase, preto je logika v čistých moduloch bez DOM.

## Rozsah
1. **Vinárstva:** `app/wineries/index.json` zoznam; vinárstvo cez `?vinarstvo=<id>` (default `pomfy`,
   pamätá sa). Každé má zabudované CSV v `app/wineries/<id>/` (Vina, Rozvoz, Odber, Nastavenia)
   a voliteľne Google tabuľku. Farby, logo, názov, zľava, doprava, uzávierka idú z Nastavení.
   Druhé, vymyslené vinárstvo „Vinárstvo Nová Hora" (4 vína, bez fotiek → kreslená fľaša).
2. **Zdroj dát:** Google tabuľka (zdieľaná „každý s odkazom: zobraziť"), čítaná cez
   `docs.google.com/spreadsheets/d/<ID>/gviz/tq?tqx=out:csv&sheet=<hárok>`. ID sa zadá v admine
   (Dáta) alebo v `index.json`. Pri chybe appka použije zabudované CSV a admin vidí chybu.
   Validácia riadkov s hláškami pre vinára („Vína, riadok 5: neznáma farba ‚bielé'").
3. **Šablóna:** `tools/export_sheet_template.py` → `templates/<id>-tabulka.xlsx` (4 hárky) na import
   do Google tabuliek; Pomfy predvyplnené z e-shopu + chuťové profily.
4. **Objednávky (jednotný model)** osoby aj firmy: stav `new → preparing → ready → shipped → done`,
   odkliknuté položky, história stavov. *Pripravené* až po odkliknutí všetkého.
   Pri odbere: `ready` = „pripravené na vyzdvihnutie", `done` = vyzdvihnuté.
5. **Doručenie / odber:** osoba: kuriér (2–3 prac. dni, cena z Nastavení) alebo odber vo vinárstve
   (deň z otváracích hodín, od zajtra, bez sviatkov). Firma: rozvoz s rezerváciou okna alebo odber.
6. **Admin** (`#/admin`, odkaz „Vstup pre vinárstvo" na úvode, bez hesla v ukážke):
   Objednávky (filtre podľa stavu), detail s checklistom a tlačidlami ďalšieho kroku,
   Na prípravu (súčet fliaš po vínach za deň), Dáta (zdroj, posledné načítanie, chyby, ID tabuľky).
7. **Notifikácie zákazníkovi:** pri `shipped` (a `ready` pri odbere) banner v appke pri ďalšom
   otvorení zákazníckej časti + systémová notifikácia cez service worker, ak ju zákazník povolil
   (pýtame sa po objednávke). Sledovanie objednávky s časovou osou (`#/stav/<id>`).

## Moje rozhodnutia
- Kuriér pre osoby bez výberu termínu; vlastný rozvoz s oknami len pre firmy.
- Staré objednávky z predošlej verzie (bez `status`) sa zahodia, demo objednávka sa vytvorí nanovo.
- Kľúče v localStorage sú per vinárstvo (`<id>.cart` …), Pomfy si ponechá `pomfy.*`.
- Ukážková Pomfy Demo s.r.o. ostáva; pre Novú Horu analogicky „Nová Hora Demo s.r.o.".

## Ne-ciele
Server, prihlasovanie admina, zápis do tabuľky z appky, skutočné SMS/e-maily, platby.
