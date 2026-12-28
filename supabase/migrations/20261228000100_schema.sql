-- Schéma platformy: vinárstva, Winery Staff, firmy, odberatelia, vína a sklad, objednávky, pozvánky.
-- Sumy v centoch. Zľavy len z množiny {0, 10, 15, 20, 25, 30, 50 %}.

create type visibility as enum ('public', 'code', 'invite');
create type member_role as enum ('owner', 'staff');
create type org_role as enum ('owner', 'member');
create type link_status as enum ('pending', 'approved', 'blocked');
create type order_status as enum ('new', 'preparing', 'ready', 'shipped', 'done', 'cancelled');
create type fulfilment_type as enum ('delivery', 'courier', 'pickup');
create type invite_kind as enum ('winery_admin', 'org_member', 'customer');
create type stock_kind as enum ('receipt', 'count', 'adjust', 'order', 'cancel');

create function public.is_discount(r numeric) returns boolean language sql immutable as $$
  select r in (0, 0.10, 0.15, 0.20, 0.25, 0.30, 0.50)
$$;

create table wineries (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(name) between 1 and 120),
  short_name text not null check (length(short_name) between 1 and 40),
  about text not null default '',
  address text not null default '',
  city text not null default '',
  phone text not null default '',
  email text not null default '',
  logo_path text not null default '',
  color_main text not null default '#4a1626' check (color_main ~* '^#[0-9a-f]{6}$'),
  color_accent text not null default '#b08d57' check (color_accent ~* '^#[0-9a-f]{6}$'),
  visibility visibility not null default 'invite',
  join_code text,
  company_discount numeric(3, 2) not null default 0 check (is_discount(company_discount)),
  shipping integer not null default 490 check (shipping >= 0),
  free_from integer not null default 7000 check (free_from >= 0),
  cutoff_hour integer not null default 14 check (cutoff_hour between 0 and 23),
  order_prefix text not null default 'OBJ' check (order_prefix ~ '^[A-Z]{1,4}$'),
  created_at timestamptz not null default now()
);

create table winery_members (
  winery_id uuid not null references wineries on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role member_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (winery_id, user_id)
);
create index on winery_members (user_id);

create table wines (
  id uuid primary key default gen_random_uuid(),
  winery_id uuid not null references wineries on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{1,120}$'),
  name text not null,
  category text not null check (category in ('biele', 'cervene', 'ruzove', 'sumive')),
  price integer not null check (price > 0),
  regular_price integer check (regular_price is null or regular_price > 0),
  image text not null default '',
  permalink text not null default '',
  summary text not null default '',
  description text not null default '',
  in_stock boolean not null default true,
  active boolean not null default true,
  sort integer not null default 0,
  taste jsonb not null default '{}',
  stock integer check (stock is null or stock >= 0),
  low_stock integer not null default 12 check (low_stock >= 0),
  available boolean generated always as (active and case when stock is null then in_stock else stock > 0 end) stored,
  created_at timestamptz not null default now(),
  unique (winery_id, slug)
);
create index on wines (winery_id);

create table stock_moves (
  id uuid primary key default gen_random_uuid(),
  winery_id uuid not null references wineries on delete cascade,
  wine_id uuid not null references wines on delete cascade,
  kind stock_kind not null,
  delta integer not null,
  stock_after integer not null check (stock_after >= 0),
  note text not null default '',
  order_id uuid,
  by uuid references auth.users on delete set null,
  at timestamptz not null default now()
);
create index on stock_moves (wine_id, at desc);
create index on stock_moves (winery_id, at desc);

create table delivery_regions (
  id uuid primary key default gen_random_uuid(),
  winery_id uuid not null references wineries on delete cascade,
  code text not null check (code ~ '^[a-z0-9-]{1,40}$'),
  name text not null,
  days integer[] not null default '{}' check (days <@ '{0,1,2,3,4,5,6}'),
  windows jsonb not null default '[]',
  sort integer not null default 0,
  unique (winery_id, code)
);

create table pickup_hours (
  winery_id uuid not null references wineries on delete cascade,
  weekday integer not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null check (closes > opens),
  primary key (winery_id, weekday)
);

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 160),
  ico text not null unique check (ico ~ '^[0-9]{8}$'),
  dic text not null default '',
  address text not null default '',
  city text not null default '',
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role org_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on org_members (user_id);

create table customer_links (
  id uuid primary key default gen_random_uuid(),
  winery_id uuid not null references wineries on delete cascade,
  user_id uuid references auth.users on delete cascade,
  org_id uuid references organizations on delete cascade,
  status link_status not null default 'pending',
  -- null = štandard vinárstva (company_discount pre firmy, 0 pre osoby); hodnota = individuálna zľava odberateľa
  discount_rate numeric(3, 2) check (discount_rate is null or is_discount(discount_rate)),
  region_id uuid references delivery_regions on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(user_id, org_id) = 1)
);
create unique index on customer_links (winery_id, user_id) where user_id is not null;
create unique index on customer_links (winery_id, org_id) where org_id is not null;
create index on customer_links (user_id);
create index on customer_links (org_id);

create table orders (
  id uuid primary key default gen_random_uuid(),
  winery_id uuid not null references wineries on delete cascade,
  number text not null,
  placed_by uuid references auth.users on delete set null,
  org_id uuid references organizations on delete set null,
  status order_status not null default 'new',
  fulfilment_type fulfilment_type not null,
  fulfilment jsonb not null default '{}',
  customer jsonb not null default '{}',
  lines jsonb not null default '[]',
  totals jsonb not null default '{}',
  picked jsonb not null default '{}',
  cancel_reason text,
  created_at timestamptz not null default now(),
  unique (winery_id, number)
);
create index on orders (winery_id, created_at desc);
create index on orders (placed_by);
create index on orders (org_id);
alter table stock_moves add foreign key (order_id) references orders on delete set null;

create table order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders on delete cascade,
  status order_status not null,
  note text not null default '',
  by uuid references auth.users on delete set null,
  at timestamptz not null default now()
);
create index on order_events (order_id, at);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  email extensions.citext not null,
  kind invite_kind not null,
  winery_id uuid references wineries on delete cascade,
  org_id uuid references organizations on delete cascade,
  role text not null default '',
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(winery_id, org_id) >= 1)
);

create table platform_admins (
  user_id uuid primary key references auth.users on delete cascade
);
