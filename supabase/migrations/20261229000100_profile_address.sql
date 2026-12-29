-- Účet zákazníka: adresa doručenia (predvyplní sa pri kuriérovi). Vidí a mení ju len vlastník profilu.
alter table profiles
  add column address text not null default '' check (length(address) <= 200),
  add column city text not null default '' check (length(city) <= 120);
grant insert (address, city), update (address, city) on profiles to authenticated;
