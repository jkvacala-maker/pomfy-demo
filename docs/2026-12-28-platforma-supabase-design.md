# Vínna platforma: Supabase a appky – návrh

*Stav: schválené Jarom 28. 12. 2026. Pracovný názov platformy je „Vínna platforma“, konečný názov doladí Jaro.*

## Zámer

Z dema pre Pomfy sa má stať **jedna platforma pre viacero vinárstiev**, ktorú používajú ich admini, ich firemní odberatelia a súkromní zákazníci. Každé vinárstvo má vlastné logo, farby a dáta. Každý používateľ vidí len to, na čo má právo. Platforma vyjde ako **jedna appka** v App Store a Google Play (Jarovo rozhodnutie z 28. 12. 2026) a súbežne ako web.

Prečo: demo ukázalo, že tok zákazník → admin → notifikácia funguje. Chýba skutočné prihlásenie, oddelenie vinárstiev a server, aby objednávka z jedného telefónu došla na druhý.

## Ciele

- Prihlásenie e-mailom a jednorazovým kódom, bez hesiel.
- **Roly:**
  - prevádzkovateľ platformy (Jaro, brat),
  - admin vinárstva (vinárstvo môže mať viacerých),
  - člen firmy (firma môže mať viacerých),
  - súkromný zákazník.
- **Oddelenie vynútené v databáze** (Row Level Security), nie len v appke:
  - admin vidí len svoje vinárstvo, jeho odberateľov a objednávky;
  - člen firmy vidí len svoju firmu;
  - zákazník vidí len svoje objednávky a vinárstva, ktoré si pridal.
- **Vzťah odberateľ – vinárstvo:**
  - Zákazník alebo firma môže mať viac vinárstiev.
  - Vinárstvo rozhoduje o prístupe. Režim `public` znamená, že sa pridá ktokoľvek. Režim `code` znamená pridanie s kódom vinárstva. Režim `invite` znamená iba na pozvánku.
  - Firemný odberateľ je vždy najprv `pending`, kým ho admin neschváli.
- **Zľava odberateľa** je v rozsahu 0 / 10 / 15 / 20 / 25 / 30 / 50 %, platí na celú objednávku a štandard je 0 %. Je to rovnaké pravidlo ako v deme, len uložené na serveri.
- **Vinárstvo si spravuje údaje v admine:** logo, farby, vína, regióny rozvozu, časy odberu, nastavenia. Import z Google tabuľky (formát z dema) ostáva ako pomôcka na prvé naplnenie.
- **Objednávky, príprava a notifikácie:**
  - objednávky a odklikávanie prípravy ostávajú ako v deme;
  - zmena stavu sa ostatným zobrazí hneď (Realtime);
  - notifikácia „na ceste / pripravené na odber“ ide ako push v appke a v rámci webu ako doteraz.
- Prehľad predaja v admine (denne, 7 a 30 dní) počítaný zo serverových dát.

## Mimo rozsahu v1

- Online platba kartou. Firmy platia na faktúru, súkromní zákazníci pri doručení alebo odbere. Stripe Connect je samostatný budúci krok.
- Napojenie na existujúce systémy vinárstiev (WooCommerce, ERP, sklad). Je to budúca „cesta B“.
- Vlastná appka pre jednotlivé vinárstvo (white-label).
- Fakturácia a účtovníctvo. Platforma faktúry nevystavuje, iba eviduje, že je objednávka na faktúru.
- Vyhľadávanie a odporúčanie naprieč všetkými vinárstvami. Zoznam verejných vinárstiev áno, marketplace logika nie.

## Čo nesmie nastať (anti-ciele)

- Admin alebo zákazník vidí dáta iného vinárstva alebo inej firmy.
- Zákazník si upraví cenu alebo zľavu v telefóne a server ju prijme. **Ceny a zľavy prepočítava vždy server.**
- Do appky sa dostane tajný kľúč (service role). V klientovi je len verejný (publishable) kľúč.
- Notifikácie, ktoré používateľ nečakal. Posielajú sa len pri zmene stavu vlastnej objednávky.
- Rozbije sa demo. Odkaz `pomfy-demo` funguje ďalej bez prihlásenia, s lokálnymi dátami.

## Obmedzenia

- Supabase je na Jarovom **súkromnom** účte, región **Frankfurt (eu-central-1)**, na začiatok bezplatná verzia. Bezplatný projekt sa po 7 dňoch nečinnosti uspí, pre ostrú prevádzku treba Pro (~25 USD mesačne).
- **Firemný Windows** nespustí nepodpísané .exe, takže Supabase CLI ani Android/iOS build lokálne nepôjdu. Všetko pôjde cez **GitHub Actions**, ako nasadenie webu dnes a ako pri BikerideHud.
- Tajné údaje (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`) zadá Jaro sám do GitHub Secrets. Do chatu ani do repozitára nejdú.
- Klient ostáva vanilla JS bez build kroku. `supabase-js` sa pribalí ako jeden ESM súbor do `app/vendor/`.
- Repozitár je verejný. Nesmú v ňom byť osobné údaje ani kľúče okrem verejného URL projektu a publishable kľúča.
- **Požiadavky obchodov:**
  - vekové hodnotenie 18+ a vekový filter pri vstupe;
  - zmazanie účtu priamo v appke (Apple ho vyžaduje);
  - zásady ochrany súkromia na verejnej URL;
  - v obchode uvedený predajca, teda vydavateľský účet.
  - Platba za fyzický tovar nejde cez Apple, takže sa jej poplatok netýka.
  - Pri prihlasovaní e-mailom nie je potrebné „Sign in with Apple“.

## Zvažované prístupy

| Prístup | Výhody | Nevýhody |
|---|---|---|
| **Supabase + súčasný web zabalený do Capacitor** (zvolené) | kód dema sa použije ďalej; jeden kód pre web, iPhone aj Android; prihlásenie, RLS, Realtime aj úložisko súborov v jednej službe | appka je web vo vnútri natívneho obalu; na tento typ appky to stačí |
| Supabase + prepísanie do React Native / Expo | natívnejší pocit | prepisovanie všetkého; build krok a npm na firemnom PC |
| Firebase namiesto Supabase | dobré push notifikácie | NoSQL sťažuje oddelenie vinárstiev a reporty; Jaro už má Supabase |
| Ostať na Google Sheets | nič nové | nevie prihlásenie ani práva, objednávky by sa nedostali na iný telefón; pre platformu nepoužiteľné |

Jaro zvolil: Supabase, potom appky, **jedna spoločná appka**. Capacitor je moja voľba (stavateľa) z dôvodov v tabuľke.

## Návrh

### Pilot (Jarovo rozhodnutie: minimálne náklady)

- **Fáza 1 beží ako uzavretý pilot na webe (PWA), náklady 0 €.** Používa sa Supabase Free, GitHub Pages a vstavaný e-mail Supabase.
- Prihlasovanie sa najprv testuje len na členoch Supabase tímu (Jaro, brat).
- Pred pozvaním externých testerov: doména (~10 € ročne) a vlastný SMTP cez Resend (free tier). Je to zmena konfigurácie, nie kódu.
- Fáza 2 (appky do obchodov) začne až po pilote. Apple a Google účty sa dovtedy nekupujú.

### Fázy

1. **Fáza 1 – server a web.**
   - Supabase schéma, RLS, prihlásenie, pozvánky, objednávky cez server a admin nad serverovými dátami.
   - Výstup: web, kde si vinárstvo spravuje dáta a zákazníci z rôznych telefónov objednávajú.
   - Pomfy a Nová Hora sa naplnia importom z existujúcich CSV.
2. **Fáza 2 – appky.**
   - Capacitor obal, push notifikácie (FCM a APNs), build v GitHub Actions a odoslanie do obchodov.
   - Vyžaduje Apple Developer a Google Play účty (Jaro alebo prevádzkovateľ).

### Dátová vrstva v klientovi

- Obrazovky prestanú pristupovať priamo k `store.js`. Pôjdu cez rozhranie `data`, ktoré má dve implementácie:
  - `local`: dnešné demo, localStorage, bez prihlásenia;
  - `supabase`: platforma.
- Demo sa zapína odkazom (`?demo=1` alebo dnešná adresa `pomfy-demo`), platforma je predvolená v appke.
- Čisté moduly (`shop`, `b2b`, `delivery`, `orders`, `recommend`, `catalog`) ostávajú bez zmeny API.

### Schéma (Postgres)

Navrhujem tieto tabuľky. Stavateľ môže upraviť stĺpce, nie hranice prístupu.

- `wineries`
  - stĺpce: `id`, `slug`, `name`, `short_name`, `logo_path`, `color_main`, `color_accent`, `settings jsonb`
  - `settings jsonb` obsahuje doprava, zadarmo od, uzávierka, predpona, štandardná firemná zľava
  - prístup: `visibility` (`public | code | invite`), `join_code`
- `winery_members`
  - stĺpce: `winery_id`, `user_id`, `role` (`owner | staff`), v appke „Winery Staff“
  - Owner pozýva a odoberá adminov.
- `organizations` (firmy): `id`, `name`, `ico`, `dic`, `address`, `city`
- `org_members`: `org_id`, `user_id`, `role` (`owner | member`)
- `customer_links`: vzťah odberateľ – vinárstvo
  - stĺpce: `winery_id`, buď `user_id` (osoba) alebo `org_id` (firma), `status` (`pending | approved | blocked`), `discount_rate` (CHECK v množine), `region_id`
- `wines`
  - stĺpce: `winery_id` a stĺpce z dnešného `Vina.csv`, vrátane chuťového profilu
  - obrázok: `image_path` v Storage alebo externá URL
- `delivery_regions`: `winery_id`, `name`, `days int[]`, `windows jsonb`
- `pickup_hours`: `winery_id`, `weekday`, `from`, `to`
- `orders`
  - stĺpce: `id`, `winery_id`, `number` (predpona + poradie), `placed_by` (user), `org_id` (nullable), `status`, `fulfilment jsonb`
  - obsah objednávky: `lines jsonb` (snapshot), `totals jsonb`, `picked jsonb`
  - čas: `created_at`
- `order_events`: `order_id`, `status`, `at`, `by` (história a časová os)
- `invitations`
  - stĺpce: `email`, `kind` (`winery_admin | org_member | customer`), `winery_id` / `org_id`, `token_hash`, `expires_at`, `accepted_at`
- `push_tokens`: `user_id`, `token`, `platform` (fáza 2)
- `platform_admins`: `user_id` (Jaro, brat). Môže zakladať vinárstva a pozývať prvého ownera.

### Pravidlá prístupu (RLS)

- Pomocné funkcie: `is_platform_admin()`, `is_winery_admin(w)`, `is_org_member(o)`, `has_link(w)` (approved vzťah aktuálneho používateľa alebo jeho firmy).
- `wines`, `delivery_regions`, `pickup_hours` a verejné stĺpce `wineries`:
  - čítanie: verejné pre `public` vinárstva, inak len s vzťahom;
  - zápis: len admin vinárstva.
- `orders`:
  - čítanie: admin vinárstva, zákazník, ktorý ju vytvoril, a členovia jeho firmy;
  - zápis z klienta: žiadny priamy INSERT ani UPDATE.
- `customer_links`:
  - zákazník vidí svoje, admin vidí a mení vzťahy svojho vinárstva (schválenie, zľava, región);
  - zákazník si nemôže zmeniť `status` ani `discount_rate`.

### Serverové operácie

Edge Functions alebo RPC vykonávajú všetky zápisy, pri ktorých ide o peniaze alebo práva:

- `place_order(winery_id, items, fulfilment)`: overí vzťah, sklad a termín a **prepočíta ceny a zľavu zo servera**.
  - Výpočet použije tie isté moduly `shop.js`/`b2b.js`/`delivery.js` (Deno Edge Function ich importuje). Pravidlá cien tak existujú raz.
- `advance_order(order_id)` a `toggle_picked(order_id, wine_id)`: len admin vinárstva, prechody podľa `orders.js`, zápis do `order_events`. Pri `shipped/ready` sa odošle notifikácia.
- `invite(kind, email, target)` a `accept_invitation(token)`: pošle e-mail s odkazom a po prihlásení priradí rolu.
- `join_winery(slug, code?)`: podľa `visibility` vytvorí vzťah `approved` (osoba vo `public`) alebo `pending`.
- `delete_account()`: zmaže používateľa a anonymizuje jeho objednávky. Vinárstvu ostane záznam o predaji, nie osobné údaje.

### Toky

- **Nové vinárstvo:** platform admin ho založí, pošle pozvánku ownerovi. Owner sa prihlási a vyplní logo a nastavenia, prípadne naimportuje tabuľku a pozve adminov.
- **Firma:** člen sa zaregistruje (IČO a adresa) a pridá vinárstvo cez odkaz alebo kód. Vzťah je `pending`, admin ho v *Odberateľoch* schváli a nastaví zľavu a región. Ďalších kolegov pozve owner firmy.
- **Zákazník:**
  - v appke vidí „Moje vinárstva“ a zoznam verejných vinárstiev; pridá si ich ťuknutím alebo kódom;
  - prepína medzi nimi;
  - každé vinárstvo má v appke svoje logo a farby, rovnako ako dnes `?vinarstvo=`.
- **Objednávka:** rovnaká ako v deme, ale cez `place_order`. Admin ju uvidí hneď cez Realtime.

### Overovanie

- **Unit testy** čistých modulov ostávajú (`node --test`).
- **RLS testy** (pgTAP, `supabase db test`) v GitHub Actions na lokálnom Supabase v Dockeri. Ku každému pravidlu je test „cudzí admin / cudzia firma / anonym nevidí a nezmení“.
- **Migrácie** v `supabase/migrations/`. Po merge do main ich GitHub Action aplikuje na projekt.
- **Smoke test UI** (stub DOM) pre `local` implementáciu. Pre `supabase` implementáciu test proti lokálnemu Supabase v CI.

## Rozhodnutia po kontrole stavateľom (moje, Jaro ich môže zmeniť)

- **IČO je na platforme jedinečné.**
  - Prvý registrujúci sa stáva ownerom firmy.
  - Ďalší ľudia sa do firmy dostanú len na pozvánku od ownera.
  - Spor (niekto obsadil cudzie IČO) rieši platform admin.
  - Pred zneužitím zľavy chráni to, že firmu musí schváliť každé vinárstvo zvlášť.
- **Kód vinárstva:** platný kód súkromnú osobu schváli hneď, firma s kódom je stále `pending`, kým ju admin neschváli.
- **Firma v stave `pending`** vidí katalóg za bežné ceny, ale ako firma objednať nemôže. `place_order` ju odmietne s vysvetlením „čaká na schválenie vinárstvom“.
- **Jeden účet môže mať viac rolí.** Napríklad admin vinárstva A, člen firmy a súkromný zákazník vinárstva B.
  - Appka má prepínač „Nakupujem ako: ja / Firma X“ a vstup do adminu, ak ho používateľ má.
  - Každá objednávka nesie, za koho je (osoba alebo firma), a podľa toho sa určí cena, DPH a spôsob platby.
- **Sklad (doplnené na Jarovu žiadosť 28. 12. 2026):**
  - Admini vinárstva sa v appke volajú **Winery Staff**. V databáze je rola `owner | staff`.
  - Staff má sekciu **Sklad**, kde zapisuje počet fliaš: *príjem*, *inventúra* (nastaví presný stav) a *korekcia*.
  - Každý zápis je pohyb v `stock_moves` (kto, kedy, koľko, poznámka).
  - `place_order` odpočíta fľaše atomicky a pri nedostatku objednávku odmietne. Zrušenie fľaše vráti.
  - Víno bez zadaného stavu (`stock is null`) sa nesleduje a platí preň príznak na sklade / vypredané.
  - Zákazník presný počet nevidí, vidí len `available`.
  - Staff vidí upozornenie pod hranicou `low_stock` (predvolene 12 fliaš).
- **Zrušenie objednávky:** pribudne stav `cancelled`.
  - Zákazník môže zrušiť objednávku v stave `new`.
  - Admin môže zrušiť alebo odmietnuť kedykoľvek pred `shipped` / vyzdvihnutím, s dôvodom, ktorý sa zákazníkovi zobrazí.
- **Adresa platformy:** vlastný web oddelený od `pomfy-demo`. Na začiatok samostatné GitHub Pages repo, neskôr vlastná doména s konečným názvom. Na túto adresu sa nastavia povolené presmerovania v Supabase Auth a odkazy v pozvánkach.

## Čo ostáva na stavateľa

- Presné stĺpce a indexy, tvar `jsonb` polí, číslovanie objednávok.
- Šablóna e-mailov (pozvánka, kód). Odosielanie: Supabase Auth SMTP, na začiatok vstavaný.
- Či je `place_order` Edge Function alebo SQL RPC volajúca spoločnú logiku. Podmienka: pravidlá cien sa nesmú duplikovať bez testu, ktorý porovná oba výpočty.
- Ako presne vyzerá výber vinárstva v appke.

## Otvorené pre Jara (neblokuje fázu 1)

- Konečný názov appky.
- Kto bude vydavateľ v obchodoch (Jaro, brat alebo firma) a kto je prevádzkovateľ podľa GDPR. Na tom závisia texty zásad ochrany súkromia a obchodných podmienok.
- Apple a Google účty pred fázou 2.
