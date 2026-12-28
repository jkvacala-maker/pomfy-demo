// Seed SQL pre Supabase z tabuliek vinárstiev v app/wineries/<id>/*.csv (rovnaké čítanie ako appka: mapWinery).
// Použitie: node tools/seed_sql.mjs > supabase/seed.sql
// Seed len dopĺňa chýbajúce riadky (on conflict do nothing), nikdy neprepíše, čo si vinárstvo upravilo.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mapWinery } from '../app/js/catalog.js';

export const sqlText = (v) => `'${String(v ?? '').replace(/'/g, "''")}'`;
const num = (v) => (Number.isFinite(v) ? String(v) : 'null');
const json = (v) => `${sqlText(JSON.stringify(v ?? {}))}::jsonb`;
const hhmm = (s) => {
  const m = String(s).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
};

export function seedSql(list) {
  const out = ['-- Generované: node tools/seed_sql.mjs > supabase/seed.sql (needitovať ručne).', ''];
  for (const { id, sheets } of list) {
    const w = mapWinery(sheets);
    if (w.errors.length) throw new Error(`${id}: ${w.errors.join('; ')}`);
    const s = w.settings;
    const wid = `(select id from wineries where slug = ${sqlText(id)})`;
    out.push(`-- ${s.name}`);
    out.push(`insert into wineries (slug, name, short_name, about, address, city, phone, email, logo_path, color_main, color_accent, visibility, company_discount, shipping, free_from, cutoff_hour, order_prefix)
values (${[id, s.name, s.shortName].map(sqlText).join(', ')}, ${[s.about, s.address, s.city, s.phone, s.email, s.logo, s.colorMain, s.colorAccent].map(sqlText).join(', ')}, 'public', ${num(s.companyDiscount)}, ${num(s.shipping)}, ${num(s.freeFrom)}, ${num(s.cutoffHour)}, ${sqlText(s.orderPrefix)})
on conflict (slug) do nothing;`);
    w.wines.forEach((v, i) => {
      out.push(`-- wine ${id}/${v.slug}
insert into wines (winery_id, slug, name, category, price, regular_price, image, permalink, summary, description, in_stock, sort, taste, stock)
select ${wid}, ${sqlText(v.slug)}, ${sqlText(v.name)}, ${sqlText(v.category)}, ${num(v.price)}, ${num(v.regularPrice)}, ${sqlText(v.image)}, ${sqlText(v.permalink)}, ${sqlText(v.summary)}, ${sqlText(v.description)}, ${v.inStock ? 'true' : 'false'}, ${i}, ${json(w.taste[v.slug])}, ${num(v.stock)}
on conflict (winery_id, slug) do nothing;`);
    });
    w.regions.forEach((r, i) => {
      out.push(`-- region ${id}/${r.id}
insert into delivery_regions (winery_id, code, name, days, windows, sort)
select ${wid}, ${sqlText(r.id)}, ${sqlText(r.label)}, '{${r.days.join(',')}}', ${json(r.windows)}, ${i}
on conflict (winery_id, code) do nothing;`);
    });
    for (const p of w.pickup) {
      const [from, to] = String(p.label).split(/[–-]/).map(hhmm);
      out.push(`-- pickup ${id}/${p.day}
insert into pickup_hours (winery_id, weekday, opens, closes)
select ${wid}, v.weekday, v.opens::time, v.closes::time from (values (${p.day}, ${sqlText(from)}, ${sqlText(to)})) as v (weekday, opens, closes)
on conflict (winery_id, weekday) do nothing;`);
    }
    out.push('');
  }
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('../app/wineries/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', root), 'utf8'));
  const read = (id, sheet) => readFileSync(fileURLToPath(new URL(`${id}/${sheet}.csv`, root)), 'utf8');
  const list = index.map(({ id }) => ({ id, sheets: { vina: read(id, 'Vina'), rozvoz: read(id, 'Rozvoz'), odber: read(id, 'Odber'), nastavenia: read(id, 'Nastavenia') } }));
  process.stdout.write(seedSql(list));
}
