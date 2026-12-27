# Pomfy ukážka – firemná objednávka a rezervácia rozvozu (návrh)

*27. 12. 2026, schválené Jarom v konverzácii („áno … poď sprav to").*

## Prečo
Reštaurácie a vinotéky si víno doobjednávajú opakovane. Nechcú nakupovať ako v e-shope. Chcú
vidieť svoje vína, upraviť počty a vedieť, kedy im víno privezú.

## Čo sa mení
1. **Rozdvojka na začiatku** (po overení veku): *Súkromná osoba* → appka ako doteraz;
   *Firma / prevádzka* → registrácia firmy (ak ešte nie je) → firemná objednávka.
2. **Firemná objednávka** (`#/firma`): nie tabuľka, ale karty s fľašou a krátkym biznisovým popisom:
   - názov, farba, sladkosť, k čomu ponúknuť, teplota podávania
   - cena **bez DPH** za fľašu (firemná cena −15 % z ceny s DPH, prepočítaná na bez DPH)
   - dostupnosť (vypredané = sivé, nedá sa objednať)
   - počet: + / − po **6 fľašiach (kartón)**, číslo sa dá prepísať ručne
   - „naposledy: N ks" a hore **Zopakovať poslednú objednávku**
   - spodná lišta: počet fliaš, spolu bez DPH, s DPH, tlačidlo **Vybrať termín rozvozu**
3. **Rezervácia rozvozu** (`#/firma/termin`): dni rozvozu pre región prevádzky na 3 týždne dopredu,
   každý deň má 2 okná (8:00–11:00, 13:00–16:00), časť je „obsadená". Uzávierka je deň vopred o 14:00,
   bez sviatkov. Výber → **Potvrdiť objednávku**.
4. **Potvrdenie** (`#/firma/hotovo`): „Zavezieme v utorok 30. 12. medzi 8:00–11:00 na <adresa>".
   Objednávka sa uloží do histórie a predvyplní nasledujúcu objednávku.
5. **Rozvozy** (`#/firma/rozvozy`): nadchádzajúce a minulé objednávky s termínmi.

## Moje rozhodnutia (Jaro/brat môžu opraviť)
- Regióny a dni: Bratislava ut + pi, Malé Karpaty (Pezinok, Modra, Senec) st, Trnava št,
  Nitra pi, ostatné Slovensko po dohode → piatok.
- Rozvoz pre firmy je zadarmo (vlastné auto vinárstva).
- „Obsadené" okná sú v ukážke generované deterministicky z dátumu, nie skutočné.
- Teplota podávania sa odvodí z farby a tela vína, netreba nové dáta.
- Registrácia firmy pridá adresu prevádzky a región.
- Firemný režim má vlastné spodné menu: Objednať / Vína / Rozvozy / Účet.

## Ne-ciele
Skutočná kapacita áut, potvrdzovanie termínu človekom, notifikácie, export pre vinárstvo.

## Prístup
Rozšírenie existujúcej PWA. Nová logika v `delivery.js` (termíny) a `b2b.js` (objednávka),
obrazovky v `app.js`. Iný prístup tu nedáva zmysel: ukážka už beží a toto je jej ďalšia vetva.
