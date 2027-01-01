// Všetky čítania appky na jednom mieste (používa ich UI aj integračný test proti skutočnému Supabase).
import * as M from './model.js';

export const WINERY_COLS = 'id,slug,name,short_name,about,address,city,phone,email,logo_path,color_main,color_accent,visibility,company_discount,shipping,free_from,cutoff_hour,order_prefix';
const LINK_COLS = 'id,winery_id,user_id,org_id,status,discount_rate,region_id,wineries(id,slug,name,short_name,visibility,logo_path,color_main,color_accent,company_discount)';

export async function me(api, uid) {
  const [profile, access, orgs, platformAdmin] = await Promise.all([
    api.select('profiles', { user_id: `eq.${uid}`, select: 'name,phone,address,city' }),
    api.rpc('my_access'),
    api.select('org_members', { user_id: `eq.${uid}`, select: 'role,organizations(id,name,ico,dic,address,city)' }),
    api.rpc('is_platform_admin').catch(() => false),
  ]);
  const myOrgs = (orgs || []).filter((o) => o.organizations).map((o) => ({ ...o.organizations, role: o.role }));
  const ids = myOrgs.map((o) => o.id);
  const who = ids.length ? { or: `(user_id.eq.${uid},org_id.in.(${ids.join(',')}))` } : { user_id: `eq.${uid}` };
  const links = await api.select('customer_links', { ...who, select: LINK_COLS });
  return { profile: profile[0] || null, access: access || [], orgs: myOrgs, platformAdmin: platformAdmin === true, links };
}

export const publicWineries = (api) => api.select('wineries', { visibility: 'eq.public', select: 'id,slug,name,short_name,color_main', order: 'name' });
export const wineryBySlug = async (api, slug) => (await api.select('wineries', { slug: `eq.${slug}`, select: WINERY_COLS }))[0] || null;

export async function catalog(api, wineryId) {
  const [wines, regions, pickup] = await Promise.all([
    api.select('wines', { winery_id: `eq.${wineryId}`, active: 'eq.true', select: 'id,slug,name,category,price,regular_price,image,summary,description,available,taste', order: 'sort,name' }),
    api.select('delivery_regions', { winery_id: `eq.${wineryId}`, select: 'id,code,name,days,windows', order: 'sort' }),
    api.select('pickup_hours', { winery_id: `eq.${wineryId}`, select: 'weekday,opens,closes' }),
  ]);
  return { wines: wines.map(M.toWine), regions: regions.map(M.toRegion), pickup: M.toPickup(pickup) };
}

export function myOrders(api, uid, orgIds, extra = {}) {
  const who = orgIds.length ? { or: `(placed_by.eq.${uid},org_id.in.(${orgIds.join(',')}))` } : { placed_by: `eq.${uid}` };
  return api.select('orders', { ...who, select: '*,wineries(slug,short_name)', order: 'created_at.desc', ...extra });
}
export const orderEvents = (api, id) => api.select('order_events', { order_id: `eq.${id}`, select: 'status,note,at', order: 'at' });
/** Uloží len polia, ktoré formulár poslal (formulár na domove nemá adresu, nesmie ju zmazať). */
export function saveProfile(api, uid, d) {
  const row = { user_id: uid };
  for (const k of ['name', 'phone', 'address', 'city']) if (d[k] !== undefined) row[k] = String(d[k] || '').trim();
  return api.upsert('profiles', row, 'user_id');
}

// Winery Staff
export const wineryOrders = (api, wid) => api.select('orders', { winery_id: `eq.${wid}`, select: '*', order: 'created_at.desc', limit: 300 });
export const wineryOrder = async (api, wid, id) => (await api.select('orders', { id: `eq.${id}`, winery_id: `eq.${wid}`, select: '*' }))[0] || null;
export async function stockData(api, wid) {
  const [rows, moves] = await Promise.all([
    api.rpc('stock_overview', { p_winery: wid }),
    api.select('stock_moves', { winery_id: `eq.${wid}`, select: 'kind,delta,stock_after,note,at,wines(name)', order: 'at.desc', limit: 30 }),
  ]);
  return { rows, moves };
}
export async function customersData(api, wid) {
  const [list, regions] = await Promise.all([
    api.rpc('winery_customers', { p_winery: wid }),
    api.select('delivery_regions', { winery_id: `eq.${wid}`, select: 'id,name', order: 'sort' }),
  ]);
  return { list, regions };
}
export const salesReport = (api, wid, from, to) => api.rpc('sales_report', { p_winery: wid, p_from: from, p_to: to });
export const sales = (api, wid, days = 30) => api.rpc('sales_daily', { p_winery: wid, p_days: days });
export async function settingsData(api, wid) {
  const [wines, team, code, pickup, regions, stock] = await Promise.all([
    api.select('wines', { winery_id: `eq.${wid}`, select: 'id,slug,name,category,price,regular_price,image,summary,active,available,sort', order: 'sort,name' }),
    api.rpc('winery_team', { p_winery: wid }),
    api.rpc('winery_join_code', { w: wid }),
    api.select('pickup_hours', { winery_id: `eq.${wid}`, select: 'weekday,opens,closes' }),
    api.select('delivery_regions', { winery_id: `eq.${wid}`, select: 'id,code,name,days,windows,sort', order: 'sort,name' }),
    api.rpc('stock_overview', { p_winery: wid }).catch(() => []),
  ]);
  const left = new Map((stock || []).map((r) => [r.id, r.stock]));
  return { wines: wines.map((w) => ({ ...w, stock: left.get(w.id) ?? null })), team, code, pickup, regions };
}
