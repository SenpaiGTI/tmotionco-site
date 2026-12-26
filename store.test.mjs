// Run with Node 24: node --test store.test.mjs. All provider requests are mocked.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { onRequestGet as catalog } from './functions/api/products.js';
import { onRequestPost as checkout } from './functions/api/checkout.js';
import { onRequestPost as webhook } from './functions/webhook/stripe.js';
import * as admin from './functions/api/admin/printify.js';

const env = {
  PRINTIFY_SHOP_ID: '42', ADMIN_SECRET: 'fixture', PRINTIFY_API_TOKEN: 'fixture',
  STRIPE_SECRET_KEY: 'fixture', STRIPE_WEBHOOK_SECRET: 'fixture'
};
const product = {
  id: 'shirt', title: 'Studio shirt', visible: true,
  variants: [1, 2, 3].map(id => ({id, price: 1000 * id, title: String(id), is_enabled: true, is_available: id !== 1})),
  images: [
    {src: 'https://example.org/back', is_default: true, variant_ids:[1,3]},
    {src: 'https://example.org/front', variant_ids:[3], position:'front'}
  ]
};
const calls = [];
let replies;
beforeEach(() => {
  calls.length = 0;
  replies = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    assert.ok(replies.length, 'Unexpected request');
    const [data, status = 200] = replies.shift();
    return Response.json(data, { status });
  };
});
const request = (data, headers = {}) => new Request('https://example.org/', {
  method: 'POST', headers, body: typeof data === 'string' ? data : JSON.stringify(data)
});
const buy = (data = {}) => checkout({env, request: request({product_id: 'shirt', variant_id: 3, ...data})});

test('catalog skips hidden and unavailable products and picks an available cover variant', async () => {
  replies = [[{data: [product, {...product, visible:false}, {...product, variants:[]}]}]];
  const {products} = await (await catalog({env})).json();
  assert.equal(products.length, 1);
  assert.deepEqual(products[0].variants.map(v => v.id), [3, 2]);
  assert.equal(products[0].variantImages[3], 'https://example.org/front');
});
test('unconfigured branch previews use only the public read-only catalog', async () => {
  const url = 'https://review.tmotionco.pages.dev/api/products';
  replies = [[{products:[product]}]];
  const response = await catalog({request:new Request(url),env:{}});
  assert.deepEqual(await response.json(), {products:[product],previewOnly:true});
  assert.deepEqual(calls, [{url:'https://tmotionco.com/api/products',redirect:'error'}]);
});
test('missing keys never cause a production loop or unconfigured checkout', async () => {
  const live = new Request('https://tmotionco.com/api/products');
  assert.equal((await catalog({request:live,env:{}})).status,502);
  assert.equal((await checkout({env:{},request:request({product_id:'shirt',variant_id:3})})).status,503);
  assert.equal(calls.length,0);
});
test('bad requests do not reach checkout providers', async () => {
  for (const data of [{quantity:11},{quantity:0},{variant_id:'3x'},{product_id:''}]) {
    assert.equal((await buy(data)).status, 400);
  }
  assert.equal((await checkout({env, request:request('{')})).status, 400);
  assert.equal(calls.length, 0);
});
test('hidden products and unavailable options cannot be purchased', async () => {
  replies = [[{...product,visible:false}], [product]];
  assert.equal((await buy()).status, 404);
  assert.equal((await buy({variant_id:1})).status, 400);
  assert.equal(calls.length, 2);
});
test('checkout gets one product, sets the server price, variant image and return URLs', async () => {
  replies = [[product], [{url:'https://checkout.stripe.com/example'}]];
  assert.equal((await buy({price:1})).status, 200);
  assert.ok(calls[0].url.endsWith('/products/shirt.json'));
  const form = new URLSearchParams(calls[1].body);
  assert.equal(form.get('line_items[0][price_data][unit_amount]'),'3000');
  assert.equal(form.get('line_items[0][price_data][product_data][images][0]'),product.images[1].src);
  assert.equal(form.get('success_url'),'https://example.org/?session_id={CHECKOUT_SESSION_ID}#merch');
  assert.equal(form.get('cancel_url'),'https://example.org/#merch');
});
test('provider errors are not reflected to shoppers', async () => {
  replies = [[product], [{error:{message:'provider detail'}}, 400], [{}, 503]];
  for (const res of [await buy(), await catalog({env})]) {
    assert.equal(res.status,502);
    assert.doesNotMatch(await res.text(), /provider detail|fixture/);
  }
});
test('admin requires authentication and deletion uses POST only', async () => {
  const url = 'https://example.org/?action=delete_product&product_id=shirt';
  const headers = {'x-admin-key':env.ADMIN_SECRET};
  assert.equal((await admin.onRequestGet({env,request:new Request(url)})).status,401);
  assert.equal((await admin.onRequestGet({env,request:new Request(url,{headers})})).status,405);
  assert.equal(calls.length,0);
  replies = [[{}]];
  assert.equal((await admin.onRequestPost({env,request:new Request(url,{method:'POST',headers})})).status,200);
  assert.equal(calls[0].method,'DELETE');
});

const shipping = {name:'Test Person',address:{line1:'Delivery',city:'Town',state:'MN',postal_code:'00000',country:'US'}};
const session = {
  id:'cs_fixture', mode:'payment', livemode:true, payment_status:'paid',
  customer_details:{email:'test@example.org',address:{...shipping.address,line1:'Billing'}},
  collected_information:{shipping_details:shipping},
  metadata:{printify_product_id:'shirt', printify_variant_id:'3', printify_shop_id:'42',quantity:'1'}
};
function notify(overrides = {}, type = 'checkout.session.completed', age = 0) {
  const body = JSON.stringify({type,livemode:true,data:{object:{...session,...overrides}}});
  const stamp = Math.floor(Date.now()/1000)-age;
  const sig = createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(`${stamp}.${body}`).digest('hex');
  return webhook({env,request:request(body,{'stripe-signature':`t=${stamp},v1=${sig},v1=${'0'.repeat(64)}`})});
}
test('missing signatures and stale deliveries are rejected', async () => {
  assert.equal((await webhook({env,request:request({})})).status,400);
  assert.equal((await notify({},undefined,600)).status,400);
  assert.equal(calls.length,0);
});
test('unpaid, test and unrelated sessions do not start production', async () => {
  for (const data of [{payment_status:'unpaid'},{livemode:false},{metadata:{}}]) {
    assert.equal((await notify(data)).status,200);
  }
  assert.equal(calls.length,0);
});
test('billing alone cannot trigger shipping', async () => {
  assert.equal((await notify({collected_information:null})).status,422);
  assert.equal(calls.length,0);
});
test('paid current and legacy sessions use the shipping address even during key rotation', async () => {
  for (const event of ['checkout.session.completed','checkout.session.async_payment_succeeded']) {
    replies = [[{id:'order'}],[{}]];
    const data = event.endsWith('completed') ? {} : {collected_information:null,shipping_details:shipping};
    assert.equal((await notify(data,event)).status,200);
    assert.equal(JSON.parse(calls.at(-2).body).address_to.address1,'Delivery');
    assert.ok(calls.at(-1).url.endsWith('/order/send_to_production.json'));
  }
});
test('duplicate delivery does not resubmit an active job', async () => {
  replies = [[{order:{id:'order',external_id:session.id}},409],[{status:'in-production'}]];
  assert.equal((await notify()).status,200);
  assert.equal(calls.length,2);
  assert.equal(calls[1].method,undefined);
});
test('interrupted fulfillment can resume the same draft', async () => {
  replies = [[{id:'order'}],[{},500],[{order:{id:'order',external_id:session.id}},409],[{status:'on-hold'}],[{}]];
  assert.equal((await notify()).status,502);
  assert.equal((await notify()).status,200);
  assert.equal(calls[1].url,calls[4].url);
});
