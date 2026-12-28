# Platforma, fáza 1a: databáza, práva a nasadenie – plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Postaviť v Supabase databázu platformy s oddelením vinárstiev (RLS), pokrytú testami a nasadzovanú z GitHubu. Pomfy a Nová Hora v nej budú naplnené z existujúcich CSV.

**Architecture:** Prístup je migrácie ako kód. SQL migrácie ležia v `supabase/migrations/` a pgTAP testy v `supabase/tests/`. Testuje sa na lokálnom Supabase v Dockeri v GitHub Actions. Po merge do `main` sa migrácie aplikujú na ostrý projekt. Seed SQL sa generuje z `app/wineries/*/*.csv` cez existujúci `mapWinery`, takže pravidlá čítania tabuľky existujú raz.

**Tech Stack:** Supabase (Postgres 15+, Auth), pgTAP, Supabase CLI cez `supabase/setup-cli@v1` (len v CI), Node 24 bez npm závislostí.

**Spec:** `docs/2026-12-28-platforma-supabase-design.md`

**Ďalšie plány fázy 1 (samostatne, po tomto):**
- 1b: serverové operácie (`place_order`, `advance_order`, `toggle_picked`, `cancel_order`, pozvánky, `join_winery`, `delete_account`);
- 1c: klient (rozhranie `data`: `local` | `supabase`, prihlásenie, výber vinárstva, admin nad serverom, nový web).

## Global Constraints

- **Firemný PC nespustí Supabase CLI ani Docker.** Každý test databázy beží v GitHub Actions. Cyklus RED/GREEN je teda push na vetvu `platforma-db` a čítanie výsledku CI (`gh run watch`).
- **V repozitári ani v chate nesmú byť tajné údaje.** Verejné smú byť URL `https://ghaanbkgudnwmaolyqoh.supabase.co` a publishable kľúč. `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` a `SUPABASE_PROJECT_REF` vloží Jaro do GitHub Secrets.
- **Zľavy:** množina `{0, 0.10, 0.15, 0.20, 0.25, 0.30, 0.50}`, štandard 0.
- **Stavy objednávky:** `new, preparing, ready, shipped, done, cancelled`.
- **Sumy sú v centoch** (`integer`). Hodnoty sú zhodné s `app/js/*` (DPH 23 %).
- **Klient do `orders`, `order_events` a `customer_links.status` / `.discount_rate` nezapisuje nikdy.** Zapisovať budú len funkcie z plánu 1b (`security definer`).
- **IČO je jedinečné** (len číslice, 8 znakov).
- **Viditeľnosť vinárstva:** `public | code | invite`.
- **Demo `pomfy-demo` a jeho testy sa nemenia.** CI webu musí ostať zelené.

## Review Focus

1. **Admin dvoch vinárstiev** vidí obe, ale nie tretie. Test v Task 3.
2. **Člen firmy A** nevidí objednávky firmy B, ani keď obe nakupujú v tom istom vinárstve. Test v Task 3.
3. **Anonym, teda neprihlásený používateľ:**
   - vidí katalóg `public` vinárstva;
   - nevidí katalóg `code` ani `invite` vinárstva, ani `join_code`.
   - Test v Task 3.
4. **Zákazník** zmení vlastný `customer_links` riadok (`status` → approved, `discount_rate` → 0.5). Očakávané: zmena sa odmietne. Test v Task 3.
5. **Seed spustený dvakrát** nevytvorí duplikáty (idempotentný `on conflict`). Test v Task 4.

---

### Task 1: Kostra Supabase a CI

**Files:**
- Create: `supabase/config.toml` (`project_id = "vino-platforma"`, Auth `site_url` zatiaľ `https://jkvacala-maker.github.io/pomfy-demo/`)
- Create: `supabase/migrations/20261228000000_init.sql` (`create extension if not exists pgtap with schema extensions; create extension if not exists citext with schema extensions;`)
- Create: `supabase/tests/000_smoke.test.sql`
- Create: `.github/workflows/db.yml`

**Interfaces:**
- Produces: CI job `db-test` (push na ľubovoľnú vetvu, ak sa zmení `supabase/**` alebo `tools/seed_sql.mjs`). Ďalšie tasky do neho len pridávajú testy.

- [ ] **Step 1:** test `000_smoke.test.sql`:
  - `select plan(1); select has_schema('public'); select * from finish();`
  - Navyše zámerne chybný druhý test `select is(1, 2, 'red check');`, aby bolo vidno, že CI test naozaj spúšťa.
- [ ] **Step 2:** workflow `db.yml`:
  - kroky: `actions/checkout@v4` → `supabase/setup-cli@v1` (version: latest) → `supabase start -x studio,imgproxy,inbucket,edge-runtime,logflare,vector,supavisor` → `supabase db reset` → `supabase test db`;
  - vetva `platforma-db`, push, `gh run watch`.
  - Expected: FAIL s `red check`.
- [ ] **Step 3:** odstrániť `red check` a zvýšiť `plan(1)`. Push. Expected: job zelený.
- [ ] **Step 4:** commit `ci(db): supabase skeleton with pgTAP in GitHub Actions`.

### Task 2: Schéma

**Files:**
- Create: `supabase/migrations/20261228000100_schema.sql`
- Test: `supabase/tests/010_schema.test.sql`

**Interfaces:**
- Produces: tabuľky a stĺpce. Plány 1b a 1c a Task 3–4 ich používajú presne takto.

**Typy:**
- `visibility as enum ('public','code','invite')`
- `member_role ('owner','staff')`, v appke „Winery Staff“
- `stock_kind ('receipt','count','adjust','order','cancel')`
- `org_role ('owner','member')`
- `link_status ('pending','approved','blocked')`
- `order_status ('new','preparing','ready','shipped','done','cancelled')`
- `fulfilment_type ('delivery','courier','pickup')`
- `invite_kind ('winery_admin','org_member','customer')`

**Tabuľky:** `id uuid default gen_random_uuid()`, ak nie je uvedené inak.

**Vinárstvo a jeho dáta**
- `wineries`
  - identita: `id`, `slug text unique check (slug ~ '^[a-z0-9-]{2,40}$')`, `name`, `short_name`
  - vzhľad: `about`, `address`, `city`, `phone`, `email`, `logo_path`, `color_main`, `color_accent` (check hex)
  - prístup: `visibility default 'invite'`, `join_code text`
  - ceny a objednávky: `company_discount numeric(3,2) default 0` (check množina), `shipping int default 490`, `free_from int default 7000`, `cutoff_hour int default 14 check (0..23)`, `order_prefix text check (~ '^[A-Z]{1,4}$')`
  - `created_at`
- `winery_members(winery_id fk cascade, user_id fk auth.users cascade, role member_role, primary key(winery_id,user_id))`
- `wines`
  - kľúč: `winery_id fk cascade`, `slug`, `unique(winery_id, slug)`
  - obsah: `name`, `category text check in ('biele','cervene','ruzove','perlive')`
  - ceny: `price int check > 0`, `regular_price int`
  - text a obrázok: `image text`, `summary`, `description`
  - stav: `in_stock bool default true`, `active bool default true`, `sort int`
  - sklad: `stock int null check (stock >= 0)`, `low_stock int default 12`, `available bool generated always as (case when stock is null then in_stock else stock > 0 end) stored`
  - chuť: `taste jsonb not null` (tvar `{color,sweetness,body,occasions,foods,note}` z `mapWinery`)
- `delivery_regions(winery_id, code text, name, days int[] check (days <@ '{0,1,2,3,4,5,6}'), windows jsonb, unique(winery_id, code))`
- `stock_moves(winery_id, wine_id fk wines cascade, kind stock_kind, delta int, stock_after int check (stock_after >= 0), note text, by uuid, at timestamptz default now())`
- `pickup_hours(winery_id, weekday int 0..6, opens time, closes time check (closes > opens), primary key(winery_id, weekday))`

**Firmy**
- `organizations(name, ico text unique check (ico ~ '^[0-9]{8}$'), dic, address, city, created_at)`
- `org_members(org_id, user_id, role org_role, pk(org_id,user_id))`

**Odberatelia**
- `customer_links`
  - odberateľ: `winery_id`, `user_id uuid null`, `org_id uuid null`, `check (num_nonnulls(user_id, org_id) = 1)`
  - vzťah: `status link_status default 'pending'`, `discount_rate numeric(3,2) default 0` (check množina), `region_id uuid null fk delivery_regions`
  - jedinečnosť: unique index `(winery_id, user_id)` where user_id not null, `(winery_id, org_id)` where org_id not null
  - `created_at`

**Objednávky**
- `orders`
  - kto: `winery_id`, `number text`, `placed_by uuid fk auth.users`, `org_id uuid null`
  - stav: `status order_status default 'new'`
  - obsah: `fulfilment_type`, `fulfilment jsonb`, `lines jsonb`, `totals jsonb`, `picked jsonb default '{}'`, `cancel_reason text`
  - čas: `created_at default now()`
  - jedinečnosť: `unique(winery_id, number)`
- `order_events(order_id fk cascade, status order_status, at timestamptz default now(), by uuid)`

**Pozvánky a platforma**
- `invitations`
  - komu a kam: `email citext`, `kind invite_kind`, `winery_id null`, `org_id null`, `role text`
  - token a platnosť: `token_hash text unique`, `expires_at`, `accepted_at`, `created_by`
- `platform_admins(user_id pk fk auth.users)`

**Kroky**
- [ ] **Step 1:** `010_schema.test.sql`:
  - `has_table` pre všetkých 13 tabuliek;
  - `col_is_unique('organizations','ico')`;
  - `throws_ok` pre: insert `wineries` s `company_discount 0.12`, `customer_links` s oboma `user_id` aj `org_id`, `organizations` s `ico '1234'`, `wines` s `price 0`;
  - `lives_ok` pre platný riadok každej z týchto tabuliek;
  - `enum_has_labels('order_status', array['new','preparing','ready','shipped','done','cancelled'])`.
  - Expected: FAIL (tabuľky neexistujú).
- [ ] **Step 2:** migrácia podľa zoznamu vyššie. Indexy na všetky `winery_id`, `org_id`, `user_id` a `orders(winery_id, created_at)`.
- [ ] **Step 3:** push. Expected: `db-test` zelený.
- [ ] **Step 4:** commit `feat(db): platform schema`.

### Task 3: Práva (RLS)

**Files:**
- Create: `supabase/migrations/20261228000200_rls.sql`
- Test: `supabase/tests/020_rls.test.sql`
- Create: `supabase/tests/_helpers.sql` (načítaný na začiatku každého testu cez `\ir`)

**Interfaces:**
- Produces: funkcie `public.is_platform_admin() → bool`, `is_winery_admin(w uuid) → bool`, `is_org_member(o uuid) → bool`, `has_link(w uuid) → bool` (approved vzťah používateľa alebo jeho firmy).
  - Všetky sú `stable security definer set search_path = public`.
  - Plán 1b ich používa vo funkciách.
- Produces (helpers): `tests.create_user(email) → uuid` vloží do `auth.users`. `tests.as(uid)` vykoná `set local role authenticated` + `set local request.jwt.claims = json_build_object('sub', uid, 'role', 'authenticated')`. `tests.as_anon()` vykoná `set local role anon`.

**Pravidlá:** RLS zapnuté na všetkých tabuľkách.

- **`wineries`**
  - select: `visibility = 'public' or has_link(id) or is_winery_admin(id) or is_platform_admin()`
  - update: `is_winery_admin(id)`
  - insert/delete: `is_platform_admin()`
  - **`join_code` nikto okrem adminov.** Riešenie: `revoke select (join_code) on wineries from anon, authenticated` a funkcia `winery_join_code(w)` len pre adminov.
- **`wines`, `delivery_regions`, `pickup_hours`**
  - select: rovnako ako vinárstvo
  - insert/update/delete: `is_winery_admin(winery_id)`
- **`wines.stock`, `low_stock`, `stock_moves`**
  - **`stock` a `low_stock` vidí len staff.** Riešenie: `revoke select (stock, low_stock)` pre `anon, authenticated` a view `staff_stock` (`security_invoker`, filter `is_winery_admin`).
  - `stock_moves`: select len staff
  - zápis do `stock_moves` a `wines.stock` len cez funkciu
- **Funkcia `record_stock(wine uuid, kind stock_kind, qty int, note text) → int`** (nový stav)
  - `receipt`: +qty
  - `count`: nastaví presne qty, delta = qty − stav
  - `adjust`: ±qty
  - Vyhodí chybu pre nie-staff, pri zápornom výsledku a pri druhoch `order` / `cancel`, tie patria do 1b.
  - Zapíše pohyb a vráti nový stav.
- **`winery_members`**
  - select: člen toho istého vinárstva alebo platform admin
  - zápis: owner vinárstva alebo platform admin. Ownera nemožno odobrať, ak je posledný (trigger).
- **`organizations`**
  - select: člen firmy alebo admin vinárstva, ktoré má s firmou vzťah
  - insert: `authenticated`. Owner sa doplní triggerom `after insert`.
  - update: owner firmy
- **`org_members`**
  - select: členovia tej firmy
  - zápis: owner firmy
- **`customer_links`**
  - select: `user_id = auth.uid() or is_org_member(org_id) or is_winery_admin(winery_id)`
  - update: len `is_winery_admin(winery_id)`
  - insert/delete z klienta: žiadne, robí to `join_winery` v 1b
- **`orders`, `order_events`**
  - select: `is_winery_admin(winery_id) or placed_by = auth.uid() or is_org_member(org_id)`
  - insert/update/delete z klienta: žiadne
- **`invitations`, `platform_admins`**
  - z klienta žiadny prístup

**Kroky**
- [ ] **Step 1:** `020_rls.test.sql`. Pripraví 3 vinárstva:
  - A `public`, B `code`, C `invite`;
  - admin `a1` vo vinárstve A a B;
  - admin `c1` vo vinárstve C;
  - firmy F1 a F2 s členmi `f1`, `f2`, obe approved v A;
  - zákazníka `p1` approved v C;
  - po jednej objednávke F1, F2 a `p1`.

  Testy (`results_eq` / `is_empty` / `throws_ok`):
  - [ ] anonym vidí vína A, nevidí vína B ani C (Review Focus 3);
  - [ ] anonym ani `p1` nevidia `join_code` (permission denied);
  - [ ] `a1` vidí objednávky A a B, nevidí objednávku `p1` v C (Review Focus 1);
  - [ ] `f1` vidí objednávku F1, nevidí F2 (Review Focus 2);
  - [ ] `p1` vidí svoju objednávku, nevidí objednávky A;
  - [ ] `p1` UPDATE vlastného `customer_links` (`status`, `discount_rate 0.5`) zmení 0 riadkov a hodnota ostane 0 (Review Focus 4);
  - [ ] `f1` INSERT do `orders` vyhodí chybu;
  - [ ] `a1` UPDATE `customer_links.discount_rate = 0.25` pre F1 v A prejde, v C zmení 0 riadkov;
  - [ ] `a1` nemôže upraviť `wines` vinárstva C;
  - [ ] `c1` nemôže odobrať sám seba ako posledného ownera.
  - [ ] anonym a `p1` nemôžu čítať `wines.stock`;
  - [ ] `a1` `record_stock(wine A, 'receipt', 24)` vráti 24, potom `'count', 20` vráti 20 a pohyb má delta −4;
  - [ ] `'adjust', -25` vyhodí chybu;
  - [ ] `a1` nad vínom C vyhodí chybu;
  - [ ] `available` je false pri stock 0 a true pri `stock null`, ak `in_stock`.

  Expected: FAIL (RLS ešte nie je).
- [ ] **Step 2:** migrácia s funkciami, `alter table … enable row level security` a policies podľa zoznamu. Granty: `anon` len select na katalógové tabuľky, `authenticated` podľa policies.
- [ ] **Step 3:** push. Expected: zelený `db-test`.
- [ ] **Step 4:** commit `feat(db): row level security for wineries, companies and orders`.

### Task 4: Seed z existujúcich CSV

**Files:**
- Create: `tools/seed_sql.mjs`
- Create: `supabase/seed.sql` (generovaný, commitnutý)
- Test: `tests/seed.test.mjs`, `supabase/tests/030_seed.test.sql`

**Interfaces:**
- Consumes: `mapWinery` z `app/js/catalog.js`, `app/wineries/index.json`.
- Produces:
  - `export function seedSql(wineries: {id, sheets}[]) → string`
  - CLI `node tools/seed_sql.mjs > supabase/seed.sql`

**Mapovanie:**
- `settings.shortName` → `short_name`, `colorMain` → `color_main`, `companyDiscount` → `company_discount` a ďalšie polia podobne;
- `visibility 'public'`;
- vína `{slug, name, category, price, regularPrice, image, summary, description, inStock}` a `taste[slug]`;
- regióny `{id→code, name, days, windows}`;
- odber `{weekday, from, to}`.
- Texty sa escapujú cez `$q$…$q$` (dollar-quoting s tagom, ktorý sa v texte nevyskytuje), aby žiadny popis nerozbil SQL.
- Každý insert má tvar `on conflict (…) do update`.

**Kroky**
- [ ] **Step 1:** `tests/seed.test.mjs`:
  - `seedSql` pre Pomfy obsahuje `insert into wineries` so `slug 'pomfy'` a 15× `insert into wines`, každý s `on conflict (winery_id, slug) do update`;
  - text s `'` a `$` ostane neporušený;
  - pre `nova-hora` 4 vína.
  - Expected: FAIL (modul neexistuje).
- [ ] **Step 2:** implementovať `tools/seed_sql.mjs`, vygenerovať `supabase/seed.sql`. `node --test "tests/*.test.mjs"`. Expected: PASS a všetky staré testy zelené.
- [ ] **Step 3:** `030_seed.test.sql`:
  - po `db reset` (seed sa načíta automaticky): `select count(*) from wines where winery_id = (select id from wineries where slug='pomfy')` = 15, nova-hora = 4;
  - `\ir ../seed.sql` druhýkrát a počty sa nezmenia (Review Focus 5).
  - Push. Expected: zelený `db-test`.
- [ ] **Step 4:** commit `feat(db): seed Pomfy and Nová Hora from bundled CSV`.

### Task 5: Nasadenie na ostrý projekt

**Files:**
- Modify: `.github/workflows/db.yml` (job `db-deploy`)
- Modify: `README.md` (sekcia „Databáza“: ako sa nasadzuje, ktoré Secrets, ako pridať platform admina)

**Interfaces:**
- Produces:
  - Na `main` po zelenom `db-test`: `supabase link --project-ref "$SUPABASE_PROJECT_REF"` a `supabase db push --include-seed`.
  - Ak chýba ktorýkoľvek secret, job skončí so `::notice::Supabase secrets nie sú nastavené – nasadenie preskočené` a exit 0, aby CI na main nesčervenalo, kým Jaro Secrets nevloží.

**Kroky**
- [ ] **Step 1:** job `db-deploy` (`needs: db-test`, `if: github.ref == 'refs/heads/main'`, `environment: supabase-prod`) s vyššie opísanou kontrolou Secrets.
- [ ] **Step 2:** README a návod pre Jara:
  - GitHub → Settings → Secrets → Actions: `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access Tokens), `SUPABASE_DB_PASSWORD` (heslo z vytvorenia projektu), `SUPABASE_PROJECT_REF = ghaanbkgudnwmaolyqoh`;
  - prvý platform admin: po prvom prihlásení cez SQL editor `insert into platform_admins select id from auth.users where email = '…'`.
- [ ] **Step 3:** merge `platforma-db` do `main` (len so súhlasom Jara, ide o zmenu ostrej databázy), push, `gh run watch`.
  - Expected bez Secrets: notice a zelené.
  - Expected so Secrets: `db push` aplikuje 4 migrácie.
  - Overenie zvonka: `curl -x http://127.0.0.1:3128 "https://ghaanbkgudnwmaolyqoh.supabase.co/rest/v1/wines?select=slug&limit=1" -H "apikey: <publishable>"` vráti 1 riadok Pomfy.
- [ ] **Step 4:** commit `ci(db): deploy migrations and seed to Supabase on main`.
