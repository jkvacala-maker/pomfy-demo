-- Rozšírenia pre platformu. pgTAP je len na testy (v ostrom projekte nevadí).
create extension if not exists pgtap with schema extensions;
create extension if not exists citext with schema extensions;
