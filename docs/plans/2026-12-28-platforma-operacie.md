# Platforma, fáza 1b: serverové operácie – plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Všetko, kde ide o peniaze, sklad alebo práva, bude ako databázové funkcie (RPC) s testami.

**Architecture:**
- Funkcie sú `security definer` v jednej migrácii `20261228000300_operations.sql`.
- **Ceny počíta SQL**, nie Edge Function. Dôvod: odpočet skladu a vznik objednávky musia byť v jednej transakcii. Edge Function by tú atomickosť nezaručila a v CI sa testuje ťažšie.
- Zhodu s `shop.js` / `b2b.js` stráži generovaný test `041_pricing.test.sql`. Vytvára ho `tools/price_fixtures.mjs` z JS výpočtu a node test overuje, že je aktuálny.

**Spec:** `docs/2026-12-28-platforma-supabase-design.md` (+ rozhodnutia v ňom). **Predchádza:** `2026-12-28-platforma-db.md` (1a).

## Global Constraints

- Globálne obmedzenia z 1a platia ďalej.
- **Nové tabuľky** dostanú v Supabase automaticky granty pre `anon` a `authenticated`. Každá nová tabuľka preto začína `revoke all … from anon, authenticated`.
- **`customer_links.discount_rate`:** `null` znamená štandard vinárstva (`company_discount` pre firmy, 0 pre osoby). Hodnota (aj 0) je individuálna zľava. Zmena v schéme 1a, pokým nie je nasadená.
- **Dnešok a uzávierka** sa počítajú v `Europe/Bratislava`.
- **Chybové kódy:** `42501` je bez práva, `22023` je neplatný vstup, `P0001` je obchodné pravidlo (napr. nedostatok fliaš).

## Review Focus

1. Dvaja zákazníci súčasne kupujú posledné fľaše → `for update` na víne, druhý dostane chybu. Test: nedostatok fliaš zlyhá a sklad ostane nezmenený.
2. Zrušenie po čiastočnom odklikaní vráti všetky fľaše, nielen odkliknuté. Test v 040.
3. Firma čakajúca na schválenie objednať nemôže, osobne áno (ak je vinárstvo verejné). Test v 040.
4. Rozvoz na deň mimo regiónu alebo po uzávierke → chyba. Test v 040.
5. Pozvánka použitá iným e-mailom alebo po expirácii → chyba. Test v 050.

## Funkcie

- `place_order(p_winery uuid, p_items jsonb, p_fulfilment jsonb, p_org uuid default null) → orders`
  - `p_items` = `{wine_id: qty}`
  - osoba: `courier | pickup`, firma: `delivery | pickup`
  - prepočet cien a zľavy, kontrola termínu a skladu, odpočet skladu (`stock_moves.kind = 'order'`)
  - číslo `PREFIX-00001` z `wineries.order_seq`
  - `customer` snapshot z `profiles` a `organizations`
- `toggle_picked(p_order uuid, p_line text) → orders`, `advance_order(p_order uuid) → orders`
  - prechody ako v `orders.js`, zápis do `order_events`
- `cancel_order(p_order uuid, p_reason text) → orders`
  - staff do `ready` vrátane, zákazník len `new`
  - vráti sklad (`cancel`)
- `join_winery(p_slug text, p_code text default null, p_org uuid default null) → customer_links`
- `create_invitation(p_kind invite_kind, p_email text, p_winery uuid, p_org uuid, p_role text) → text` (token, v DB len sha256)
- `accept_invitation(p_token text) → jsonb`
- `create_winery(p_slug, p_name, p_short_name, p_prefix, p_owner_email) → text`
  - len platform admin, vráti token pozvánky pre ownera
- `delete_account() → void`
  - anonymizuje `orders.customer`
  - odmietne, ak je používateľ jediný owner vinárstva
  - vo firme povýši najstaršieho člena na ownera
- `sales_daily(p_winery uuid, p_days int default 30) → table(day date, orders int, bottles int, gross int)`
  - staff, bez zrušených
- Tabuľka `profiles(user_id, name, phone)`: RLS len vlastný riadok.
- Realtime publikácia: `orders`, `order_events`, `customer_links`.

## Úlohy

1. **RED:** `040_orders.test.sql`, `050_access.test.sql` (pozvánky, join, delete_account, sales_daily), `tools/price_fixtures.mjs` + `041_pricing.test.sql` + `tests/price_fixtures.test.mjs`. Push. Expected: FAIL (funkcie neexistujú).
2. **GREEN:** migrácia `20261228000300_operations.sql` a úprava `discount_rate` v 1a. Push. Expected: všetky DB testy zelené, `node --test` zelené.
3. Commit a ledger.
