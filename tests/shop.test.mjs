import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitPrice, cartTotals, validateAccount, formatPrice } from '../app/js/shop.js';

const wines = [
  { id: 1, slug: 'a', price: 1105 },
  { id: 2, slug: 'b', price: 3000 },
];
const person = { type: 'person', name: 'Eva', email: 'eva@example.sk' };
const company = { type: 'company', name: 'Eva', email: 'eva@firma.sk', companyName: 'Firma s.r.o.', ico: '36123456', dic: '2020123456', address: 'Hlavná 1', city: 'Pezinok', region: 'male-karpaty' };

test('standard discount is 0 % for everyone; an individual rate is rounded to cents', () => {
  assert.equal(unitPrice(wines[0], person), 1105);
  assert.equal(unitPrice(wines[0], company), 1105);
  assert.equal(unitPrice(wines[0], company, 0.15), 939);
  assert.equal(unitPrice(wines[0], null), 1105);
});

test('shipping 4,90 € below 70 €, free from 70 €', () => {
  assert.equal(cartTotals({ 2: 2 }, wines, person).shipping, 490);
  assert.equal(cartTotals({ 2: 2 }, wines, person).total, 6490);
  const free = cartTotals({ 2: 2, 1: 1 }, wines, person);
  assert.equal(free.subtotal, 7105);
  assert.equal(free.shipping, 0);
  assert.equal(cartTotals({}, wines, person).shipping, 0);
});

test('vat is the 23 % share included in the total', () => {
  const t = cartTotals({ 2: 3 }, wines, person);
  assert.equal(t.vat, Math.round((9000 * 23) / 123));
});

test('unknown wine ids are skipped', () => {
  const t = cartTotals({ 999: 2, 1: 1 }, wines, person);
  assert.equal(t.lines.length, 1);
  assert.equal(t.subtotal, 1105);
});

test('company pays list price by default; an assigned discount reprices the cart', () => {
  const cart = { 1: 2 };
  assert.equal(cartTotals(cart, wines, company).goods, cartTotals(cart, wines, person).goods);
  assert.ok(cartTotals(cart, wines, company, 0.15).total < cartTotals(cart, wines, person).total);
});

test('account validation', () => {
  assert.equal(validateAccount(person).ok, true);
  assert.equal(validateAccount(company).ok, true);
  assert.equal(validateAccount({ ...company, ico: '36 123 456' }).ok, true);
  assert.ok(validateAccount({ ...company, ico: '1234567' }).errors.ico);
  assert.ok(validateAccount({ ...person, email: 'jaro' }).errors.email);
  assert.ok(validateAccount({ ...person, name: ' ' }).errors.name);
  assert.ok(validateAccount({ ...company, companyName: '' }).errors.companyName);
  assert.ok(validateAccount({ ...company, dic: '12' }).errors.dic);
  assert.ok(validateAccount({ ...company, address: '' }).errors.address);
  assert.ok(validateAccount({ ...company, city: ' ' }).errors.city);
  assert.equal(validateAccount({ ...person, address: '' }).ok, true);
  assert.equal(validateAccount({ ...company, icDph: 'SK2020123456' }).ok, true);
  assert.ok(validateAccount({ ...company, icDph: 'CZ1' }).errors.icDph);
});

test('price formatting', () => {
  assert.equal(formatPrice(1105), '11,05 €');
  assert.equal(formatPrice(0), '0,00 €');
});

test('pricing can be configured per winery', async () => {
  const shop = await import('../app/js/shop.js');
  shop.configurePricing({ companyDiscount: 0.1, shipping: 390, freeFrom: 5000 });
  try {
    assert.equal(shop.unitPrice({ price: 1000 }, { type: 'company' }), 900);
    assert.equal(shop.cartTotals({ 1: 4 }, [{ id: 1, price: 1000 }], null).shipping, 390);
    assert.equal(shop.cartTotals({ 1: 5 }, [{ id: 1, price: 1000 }], null).shipping, 0);
  } finally {
    shop.configurePricing({});
  }
  assert.equal(shop.unitPrice({ price: 1000 }, { type: 'company' }), 1000);
});

test('customer discount replaces the default company discount and applies to the whole order', async () => {
  const { cartTotals, discountRate, customerKey, DISCOUNT_OPTIONS } = await import('../app/js/shop.js');
  assert.deepEqual(DISCOUNT_OPTIONS, [0.1, 0.15, 0.2, 0.25, 0.3, 0.5]);
  const eva = { type: 'person', name: 'Eva', email: ' Eva@X.sk ' };
  const firm = { type: 'company', email: 'a@b.sk', ico: '36 123 456' };
  assert.equal(customerKey(eva), 'mail:eva@x.sk');
  assert.equal(customerKey(firm), 'ico:36123456');
  assert.equal(discountRate(eva), 0);
  assert.equal(discountRate(firm), 0);
  assert.equal(discountRate(eva, { 'mail:eva@x.sk': 0.2 }), 0.2);
  assert.equal(discountRate(firm, { 'ico:36123456': 0.5 }), 0.5);
  const ws = [{ id: 1, price: 1105 }, { id: 2, price: 3000 }];
  const t = cartTotals({ 1: 3, 2: 2 }, ws, eva, 0.2);
  assert.equal(t.subtotal, 3 * 1105 + 6000);
  assert.equal(t.discountRate, 0.2);
  assert.equal(t.discount, Math.round(9315 * 0.2));
  assert.equal(t.goods, 9315 - 1863);
  assert.equal(t.shipping, 0);
  assert.equal(t.total, 7452);
  assert.equal(t.lines[0].unit, 1105);
  // zľava môže stiahnuť objednávku pod hranicu dopravy zadarmo
  assert.equal(cartTotals({ 2: 3 }, ws, eva, 0.3).shipping, 490);
});
