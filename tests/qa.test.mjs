import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beginAttempt, authScreen, redirectUrl, nativeCallback, processCallback, webCallback,
  customerOrigin, rememberReturnPath, takeReturnPath, finishNativeLogin } from '../customer/src/lib/oauth.js';
import { quote } from '../customer/src/lib/quote.js';
import { productPhotoUrls } from '../customer/src/lib/imageUtils.js';
import { pricingIssues } from '../admin/src/lib/pricing.js';
import { available, variantsFor, cartAllowed } from '../customer/src/lib/availability.js';
import { serviceTree, serviceOptions, serviceRoute, backFromService } from '../customer/src/lib/services.js';
import { appointmentISO, indiaSlot } from '../shared/appointment.js';
import tamil from '../customer/src/lib/tamil.js';

const file = f => readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('product photos keep seller order and exact originals, excluding generated demo artwork',()=>{
  const primary='https://catalog.example/uploads/one.jpg?version=2.1';
  const secondary='https://catalog.example/uploads/other.webp';
  const mock='https://catalog.example/products/demo/rice-1.webp';
  assert.deepEqual(productPhotoUrls([mock,'',null,{},'  '+primary+' ',secondary,primary]),[primary,secondary]);
  assert.deepEqual(productPhotoUrls([mock,mock.replace('-1','-2'),'/bad','javascript:invalid']),[]);
  assert.deepEqual(productPhotoUrls(undefined),[]);
});
const load = s => import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
test('web and native OAuth redirects and single exchange', async () => {
  assert.throws(()=>redirectUrl('http://localhost:3000',false));
  assert.throws(()=>redirectUrl('https://127.0.0.1',false));
  assert.throws(()=>redirectUrl('https://shop.example',false));
  assert.equal(redirectUrl('http://localhost:8081',true),'http://localhost:8081/auth/callback');
  assert.equal(redirectUrl(customerOrigin,false),customerOrigin+'/auth/callback');
  assert.equal(webCallback(new URL(customerOrigin+'/?error=access_denied')).target,customerOrigin+'/');
  assert.equal(webCallback(new URL(customerOrigin+'/orders?code=unrelated')),undefined);
  assert.equal(authScreen(beginAttempt('Signup')),'Signup');
  assert.equal(authScreen(JSON.stringify({screen:'Signup',time:0})),'Login');
  assert.equal(authScreen(null),'Login');
  assert.equal(nativeCallback,JSON.parse(file('customer/app.json')).expo.scheme+'://auth/callback');
  let calls=0, errors=0;
  const receive = url => processCallback(url,nativeCallback,async()=>{ calls++; return {data:{session:{user:{id:'test'}}}}; },()=>errors++);
  await Promise.all([receive(nativeCallback+'?code=abc'),receive(nativeCallback+'?code=abc'),receive('other://?code=abc')]);
  await receive(nativeCallback+'?code=second');
  assert.equal(await receive(nativeCallback+'?code=abc'),true);
  await Promise.all([receive(nativeCallback+'?error=access_denied'),receive(nativeCallback+'#error=access_denied')]);
  assert.deepEqual([calls,errors],[2,1]);
  beginAttempt('Login');
  assert.equal(await receive(nativeCallback+'?code=ignored#error=access_denied'),false);
  assert.deepEqual([calls,errors],[2,2]);
});

test('native browser dismissal, mismatched callback and simultaneous Linking delivery',async()=>{
  beginAttempt('Signup');
  let calls=0;
  const messages=[];
  const report=message=>messages.push(message);
  const exchange=async()=>{calls++;return {data:{session:{user:{id:'fixture'}}}}};
  for(const type of ['dismiss','cancel']){
    assert.equal(await finishNativeLogin({type},exchange,report),false);
  }
  assert.deepEqual(messages,[]);
  assert.equal(await finishNativeLogin({type:'success',url:'other://auth/callback?code=foreign'},exchange,report),false);
  const url=nativeCallback+'?code=mobile';
  assert.deepEqual(await Promise.all([finishNativeLogin({type:'success',url},exchange,report),
    processCallback(url,nativeCallback,exchange,report)]),[true,true]);
  assert.equal(calls,1);
  assert.equal(messages.length,1);
});

test('auth destinations are single-use local paths and exclude auth routes',()=>{
  const values=new Map();
  global.sessionStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  try {
    for (const path of ['/orders','//example.com','/auth/callback','/signup','/login','/a/../login','/otp','/cart?code=1']) {
      global.window={location:{origin:customerOrigin,pathname:path}};
      rememberReturnPath();
      assert.equal(takeReturnPath(),path==='/orders'?path:undefined);
      assert.equal(takeReturnPath(),undefined);
    }
  } finally { delete global.sessionStorage; delete global.window; }
});

test('village aliases, no match versus offline, cancellation and confirmed pins',async()=>{
  const api = await load(file('customer/src/lib/addressSearch.js')
    .replace(/^import .*;/,"const MAP_API_KEY='';"));
  const original=global.fetch;
  try {
    global.fetch=async()=>({ok:true,json:async()=>({features:[]})});
    for (const alias of ['Karappadi','Kavilipalaiyam','Punjai Puliyampatti']) {
      const [match]=await api.searchAddresses(alias);
      assert.ok(match.approximate && api.validPin(match.latitude,match.longitude));
      assert.equal(api.confirmedAddress('2 West St, school, 638459',match),'2 West St, school, 638459');
    }
    assert.equal(api.validPin(91,12),false);
    assert.equal(api.validPin(null,12),false);
    assert.deepEqual(await api.searchAddresses('not found'),[]);
    const controller=new AbortController();
    controller.abort();
    await assert.rejects(api.searchAddresses('Karapadi',{signal:controller.signal}));
    global.fetch=async()=>({ok:false});
    await assert.rejects(api.searchAddresses('not found'),/unavailable/);
  } finally { global.fetch=original; }
});

test('missing, zero, single and split paise totals',()=>{
  const groups=[{items:[{unitPrice:10.05,quantity:1}]},{items:[{unitPrice:10.05,quantity:1}]}];
  const zone={in_range:true,delivery_charge:0,platform_fee_percent:0};
  for (const v of [null,undefined,'',-1,NaN]) {
    assert.equal(quote(groups,{...zone,delivery_charge:v}).priced,false);
    assert.equal(quote(groups,{...zone,platform_fee_percent:v}).priced,false);
  }
  assert.equal(quote(groups,zone).grandTotal,20.1);
  const paid={...zone,delivery_charge:30,platform_fee_percent:10};
  assert.equal(quote(groups.slice(0,1),paid).grandTotal,41.06);
  assert.equal(quote(groups,paid).grandTotal,82.12);
  assert.equal(quote(groups,{...paid,in_range:false}).priced,false);
  const slab=(a,b)=>({...zone,min_distance_km:a,max_distance_km:b});
  const report=pricingIssues({radius_km:10},[slab(1,4),slab(3,5),slab(6,5),{...slab(7,8),platform_fee_percent:null}]).join(' ');
  for(const pattern of [/Missing pricing/,/Overlap/,/Invalid/,/platform fee/])assert.match(report,pattern);
});

test('service type guards, product stock and packs',()=>{
  const item={itemType:'physical',unitPrice:10,productId:'p',stock_quantity:2,quantity:1};
  for(const type of ['service','vehicle_inquiry',null,'unknown'])assert.ok(!cartAllowed({...item,itemType:type},[]));
  assert.ok(cartAllowed(item,[item]));
  assert.ok(!cartAllowed(item,[{...item,quantity:2,variantId:'other'}]));
  assert.ok(!available({stock_quantity:0}));
  assert.ok(!available({is_available:false}));
  assert.ok(available({stock_quantity:null}));
  assert.deepEqual(variantsFor({variants:[{price:10,stock_quantity:0},{price:20,stock_quantity:1}]}).map(p=>p.price),[20]);
});

test('active service tree, bookable leaf, direct offerings and back stack',()=>{
  const node=(id,parent_id)=>({id,parent_id,is_active:true,item_type:'service',section_id:9});
  const tree=serviceTree([node(1),node(2,1),node(3,2),{...node(4),item_type:'physical'}, {...node(5),is_active:false}],
    [{id:20,category_id:2,is_active:true,section_id:9}]);
  assert.equal(tree.roots.length,1);
  assert.equal(tree.byId.get(2).direct[0].id,20);
  assert.deepEqual(serviceOptions(tree.roots[0]).map(item => [item.id,item.bookingId]),[[20,2],[2,undefined]]);
  assert.equal(serviceRoute(tree.roots[0])[0],'ServiceSubcategories');
  assert.deepEqual(serviceRoute(tree.byId.get(3)),['ServiceRequest',{serviceId:3}]);
  const actions=[];
  const nav={getState:()=>({index:1}),goBack:()=>actions.push('back'),navigate:(_,p)=>actions.push(p.screen)};
  backFromService(nav,false);
  nav.getState=()=>({index:0});
  backFromService(nav,false);
  backFromService(nav,true);
  assert.deepEqual(actions,['back','ServiceCategories','Home']);
});

test('appointment dates, optional values, leap day, past minutes and midnight IST',()=>{
  assert.equal(appointmentISO('',''),null);
  for(const pair of [['31/04/2028','12:00'],['29/02/2027','10:00'],['','10:00'],['21/12/2027','24:00']])
    assert.throws(()=>appointmentISO(...pair,0));
  const slot=appointmentISO('29/02/2028','00:10',0);
  assert.equal(slot,'2028-02-28T18:40:00.000Z');
  assert.deepEqual(indiaSlot(slot),{date:'29/02/2028',time:'00:10'});
  assert.throws(()=>appointmentISO('29/02/2028','00:09',Date.parse(slot)));
});

test('review destination and language switch, storage, fallback and interpolation',async()=>{
  assert.match(file('customer/src/screens/profile/ProfileScreen.js'),/navigate\('MyReviews'\)/);
  assert.match(file('customer/src/navigation/ProfileStack.js'),/name="MyReviews"/);
  let saved='en';
  global.qaStorage={getItem:async()=>saved,setItem:async(_,v)=>{saved=v;}};
  const source=file('customer/src/lib/language.js').replace(/^import .*;$/gm,'');
  const make=n=>load('const tamil='+JSON.stringify(tamil)+'; const SecureStoreAdapter=globalThis.qaStorage;\n'+source+'\n//'+n);
  const en=await make(1);
  assert.equal(en.translate('Cart'),'Cart');
  await en.setLanguage('ta');
  const ta=await make(2);
  assert.equal(ta.translate('Cart'),'கூடை');
  assert.equal(ta.translate('Untranslated'),'Untranslated');
  assert.match(ta.translate('Order #{0}',['ABC']),/ABC/);
  await ta.setLanguage('en');
  assert.equal(saved,'en');
  global.qaStorage.setItem=async()=>{};
  await assert.rejects(ta.setLanguage('ta'),/not saved/);
  global.qaStorage.setItem=async(_,v)=>{
    if(v==='ta') await new Promise(resolve=>setTimeout(resolve,10));
    saved=v;
  };
  await Promise.all([ta.setLanguage('ta'),ta.setLanguage('en')]);
  assert.equal(saved,'en');
  delete global.qaStorage;
});

test('provider rapid focus changes isolate subscriptions while teardown is pending', async t => {
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
  const channels = new Map();
  const removed = [];
  const client = {
    channel(topic) {
      if (channels.has(topic)) return channels.get(topic);
      const channel = {
        on(event, options, reload) {
          assert.equal(event, 'postgres_changes');
          assert.equal(options.filter, 'store_id=eq.store-1');
          assert.ok(!this.subscribed, 'Supabase rejects listeners added after subscribe');
          this.reload = reload;
          return this;
        },
        subscribe(status) {
          this.subscribed = true;
          this.status = status;
          return this;
        },
      };
      channels.set(topic, channel);
      return channel;
    },
    // Model an asynchronous leave. A topic can still be found during the next focus.
    removeChannel(channel) { removed.push(channel); },
  };
  const source = file('provider/src/lib/useLiveList.js').replace(/^import .*;$/gm,'');
  const { makeHook } = await load(
    'export function makeHook(supabase, useFocusEffect, useCallback) {\n' +
    source.replace('export function useLiveList', 'function useLiveList') +
    '\nreturn useLiveList;\n}'
  );
  let onFocus;
  const useLiveList = makeHook(client, fn => { onFocus = fn; }, fn => fn);
  function focus(refresh) {
    useLiveList('orders','store_id','store-1',refresh);
    return onFocus();
  }
  let oldReads = 0, currentReads = 0;
  const blur = focus(() => oldReads++);
  blur();
  const close = focus(() => currentReads++);
  assert.equal(channels.size,2);
  const [before,after] = channels.values();
  before.status('SUBSCRIBED');
  before.reload();
  after.status('SUBSCRIBED');
  after.reload();
  t.mock.timers.tick(351);
  assert.equal(oldReads,1);
  assert.equal(currentReads,2);
  close();
  t.mock.timers.tick(61000);
  assert.equal(currentReads,2);
  assert.deepEqual(removed,[before,after]);
});
