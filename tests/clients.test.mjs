import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

async function load(path) {
  let code = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  if (path.endsWith('.ts')) code = stripTypeScriptTypes(code);
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
}

test('Zero earnings never use the customer fee. Missing milestones show as unknown.', async () => {
  const { earningLabel, deliveryTime } = await load('delivery/src/lib/earnings.js');
  assert.equal(earningLabel({ delivery_partner_earning: 0, delivery_charge: 99 }), '₹0');
  assert.equal(earningLabel({ delivery_charge: 99 }), '—');
  assert.equal(deliveryTime({ created_at: '2026-12-01T00:00Z', updated_at: '2026-12-02T00:00Z' }), '—');
  assert.equal(deliveryTime({ picked_up_at: '2026-12-01T00:00Z', delivered_at: '2026-12-01T00:11Z' }), '11 mins');
});

test('Only matching INR captures can confirm a payment', async () => {
  const { matchesCapture } = await load('supabase/supabase/functions/_shared/capture.ts');
  const paid = { id: 'pay_example', status: 'captured', amount: 4995, currency: 'INR', order_id: 'order_demo' };
  const valid = p => matchesCapture(p, 'order_demo', 49.95);
  assert.ok(valid(paid));
  for (const diff of [{id:''}, {status:'failed'}, {status:'authorized'}, {amount:4996}, {order_id:'wrong'}, {currency:'USD'}]) {
    assert.equal(valid({ ...paid, ...diff }), false);
  }
});

for (const app of ['admin','customer','provider']) {
  test(app + ' pagination reads beyond a response cap and propagates errors', async () => {
    const { readPages } = await load(app + '/src/lib/pages.js');
    const records = Array.from({length:1051}, (_,i) => i);
    const page = (from, to) => ({ data: records.slice(from,Math.min(from+40,to+1)), count: records.length });
    assert.deepEqual(await readPages(() => ({range:page})),records);
    await assert.rejects(readPages(() => ({range:(from,to) => from ? {error:new Error('offline')} : page(from,to)})),/offline/);
  });
}
