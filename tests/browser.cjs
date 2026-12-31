// Isolated browser fixtures. Never send test tokens or writes to a hosted project.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const sizes = [320,360,375,390,412,430,768,1024,1366,1920];
const id = '00000000-0000-4000-8000-000000000001';
const user = { id, email:'qa@example.invalid', role:'authenticated', app_metadata:{}, user_metadata:{} };
const session = { access_token:'fixture', refresh_token:'local', expires_at:Math.floor(Date.now()/1000)+3600,
  expires_in:3600, token_type:'bearer', user };
async function start(root) {
  const server = http.createServer((req,res) => {
    let file=path.resolve(root, '.'+new URL(req.url,'http://localhost').pathname);
    if(!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file=path.join(root,'index.html');
    res.setHeader('Content-Type', ({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.json':'application/json'})[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server, base:'http://127.0.0.1:'+server.address().port};
}
async function admin(page,base) {
  let role='super_admin', failed='', delay=0, profiles=0;
  const mails=Array.from({length:24},(_,i)=>({id:String(i),title:'Inbox '+i,body:'Message',is_read:false}));
  await page.route('https://*.supabase.co/**',async route=>{
    const req=route.request(), url=new URL(req.url()), name=url.pathname.split('/').pop();
    const json=(data,status=200)=>route.fulfill({status,json:data});
    if(name==='token')return json(session);
    if(name==='logout')return route.fulfill({status:204});
    if(name==='users' && req.method()==='GET'){
      profiles++;
      const payload=[{...user,role,name:'Test'}];
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      if(failed==='auth')return json({message:'Expired'},401);
      if(failed==='profile')return json({message:'Offline'},400);
      return json(payload);
    }
    if(name===failed)return json({message:'Offline'},400);
    if(name==='delivered_sales_summary')return json({total:1234.5,platform:1,delivery:2,earnings:0,sections:[]});
    if(name==='order_status_history')return json([{id,order_id:id,status:'delivered',
      created_at:'2026-12-25T09:07:00Z',notes:'Delivery recorded'}]);
    if(name==='service_requests')return json([{id,phone:'',status:'pending',category:{name:'Cleaning'},
      scheduled_at:'2028-02-28T18:40:00Z',created_at:'2028-02-01T08:00:00Z'}]);
    if(name==='notifications'){
      assert.equal(url.searchParams.get('user_id'),'eq.'+id);
      if(req.method()==='PATCH'){
        for(const item of mails)if(!url.searchParams.has('id')||url.searchParams.get('id')==='eq.'+item.id)item.is_read=true;
        return route.fulfill({status:204});
      }
      if(req.method()==='GET'){
        const offset=Number(url.searchParams.get('offset'));
        return json(mails.slice(offset,offset+21));
      }
    }
    if(req.method()==='HEAD')return route.fulfill({status:200,headers:{'access-control-expose-headers':'Content-Range','content-range':'*/'+(name==='notifications'?mails.filter(i=>!i.is_read).length:0)}});
    return json([]);
  });
  const bell=page.getByRole('button',{name:'Notifications',exact:true});
  async function login(){
    await page.fill('#login-email',user.email);
    await page.fill('#login-password','local-fixture');
    await page.locator('button[type=submit]').click();
    await bell.waitFor();
  }
  await page.goto(base+'/geography/pricing');
  await login();
  const sales=page.getByText('₹1,234.5',{exact:true});
  await sales.waitFor();
  const activity=page.getByText('Delivery recorded',{exact:true});
  await activity.waitFor();
  await activity.locator('../..').getByText(/^\d{2}:\d{2}$/).waitFor();
  for(let i=0;i<20;i++){
    const prev=profiles;
    delay=i===9?1000:0;
    await page.reload();
    await sales.waitFor();
    await page.getByText('Pricing Rules',{exact:true}).first().waitFor();
    assert.equal(profiles,prev+1);
  }
  console.log('PASS 20 admin reloads including slow profile and single profile read');
  for(const width of sizes){
    await page.setViewportSize({width,height:790});
    await bell.getByText('24',{exact:true}).waitFor();
    await bell.click();
    await page.getByText('Inbox 0',{exact:true}).waitFor();
    const box=await page.locator('[aria-label="Notification inbox"]').boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width);
    await page.keyboard.press('Escape');
  }
  await bell.click();
  await page.getByText('Inbox 0',{exact:true}).click();
  await bell.getByText('23').waitFor();
  await page.getByText('Older',{exact:true}).click();
  await page.getByText('Inbox 21',{exact:true}).waitFor();
  await page.getByText('Mark all as read',{exact:true}).click();
  await bell.getByText('23').waitFor({state:'hidden'});
  await page.mouse.click(25,40);
  await page.locator('[aria-label="Notification inbox"]').waitFor({state:'hidden'});
  await page.goto(base+'/orders/service-requests');
  await page.getByText('29/02/2028, 00:10 IST').waitFor();
  await page.goto(base+'/');
  failed='stores';
  await page.reload();
  await sales.waitFor();
  await page.getByRole('alert').first().waitFor();
  failed='delivered_sales_summary';
  await page.reload();
  await page.getByText('Unavailable',{exact:true}).first().waitFor();
  failed='';
  await page.getByText('Retry',{exact:true}).click();
  await sales.waitFor();
  failed='profile';
  await page.reload();
  await page.getByText('Retry',{exact:true}).waitFor();
  failed='';
  await page.getByText('Retry',{exact:true}).click();
  await sales.waitFor();
  await page.locator('[title="Sign out"]').click();
  await page.locator('#login-email').waitFor();
  role='telecalling';
  await login();
  await page.goto(base+'/geography/pricing');
  await page.getByText('Telecalling dashboard').waitFor();
  assert.equal(await page.getByText('Pricing Rules',{exact:true}).count(),0);
  delay=1200;
  const restoring=page.waitForRequest(req=>req.url().includes('/rest/v1/users?'));
  await page.reload();
  await restoring;
  await page.evaluate(()=>{
    const storageKey=Object.keys(localStorage).find(k=>k.endsWith('-auth-token'));
    const events=new BroadcastChannel(storageKey);
    events.postMessage({event:'SIGNED_OUT',session:null});
    events.close();
  });
  await page.locator('#login-email').waitFor();
  await page.waitForTimeout(1400);
  assert.equal(await bell.count(),0);
  console.log('PASS sign-out during stale profile fetch');
  delay=0;
  failed='auth';
  await page.reload();
  await page.locator('#login-email').waitFor();
  console.log('PASS admin permissions, session expiry, isolated failures, notification counts, navigation and dismissals at all widths');
}
(async()=>{
  const app=process.argv[2]||'admin';
  const root=path.resolve(process.argv[3]||path.join(__dirname,'../admin/dist'));
  const browser=await chromium.launch({channel:process.env.QA_BROWSER||'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1366,height:790}});
  const errors=[];
  let consoleErrors=0;
  page.on('console',message=>{
    if(message.type()==='error' && !message.text().includes('Failed to load resource')) {
      if(consoleErrors++===0) console.log('Console diagnostic',message.text().slice(0,120));
    }
  });
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message.slice(0,120)));
  const {server,base}=await start(root);
  try{
    await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
    await page.routeWebSocket('**/*',()=>{});
    if(app==='admin')await admin(page,base);
    else await mobile(page,base,app);
    console.log('Runtime console errors',app,consoleErrors);
    assert.deepEqual(errors,[]);
  }catch(e){
    console.log('Failed',e.message.slice(0,430),errors.slice(0,3),(await page.locator('body').innerText()).slice(0,390));
    process.exitCode=1;
  }finally{await browser.close();server.close()}
})();
async function mobile(page,base,app){
  if(app!=='customer'){
    await page.goto(base);
    await page.waitForTimeout(2500);
    for(const width of sizes){
      await page.setViewportSize({width,height:780});
      await page.waitForTimeout(120);
      const info=await page.evaluate(()=>[document.body.innerText.length,document.documentElement.scrollWidth]);
      assert.ok(info[0]>5 && info[1]<=width+1,app+' '+width+' '+info);
    }
    console.log(app,'entry screen PASS',sizes.length);
    if(app==='provider'){
      await page.addInitScript(session=>{
        localStorage.setItem('sb-tgsatlsjbxdvcgadaqgh-auth-token',JSON.stringify(session));
      },session);
      const storeId='00000000-0000-4000-8000-000000000002';
      const rows={
        users:[{...user,name:'Seller',role:'store_owner'}],
        stores:[{id:storeId,owner_id:id,status:'approved',fulfillment_mode:'self_fulfilled',name:'Seller store'}],
        seller_summary:[{commission:0,pending_count:1,confirmed_count:0,sales:0}],
        orders:[{id,store_id:storeId,status:'pending',payment_method:'cod',created_at:'2026-12-25T09:07:00Z',
          total:80,delivery_charge:0,platform_fee:0,order_items:[{}]}],
      };
      let reads=0;
      await page.route('https://*.supabase.co/**',async route=>{
        const req=route.request(), url=new URL(req.url()), name=url.pathname.split('/').pop();
        if(name==='orders'){
          assert.equal(url.searchParams.get('store_id'),'eq.'+storeId);
          reads++;
        }
        const data=rows[name]||[];
        await route.fulfill({json:req.headers().accept?.includes('pgrst.object') ? data[0]??null : data});
      });
      await page.reload();
      for(const width of sizes){
        await page.setViewportSize({width,height:800});
        await page.getByText('Seller dashboard',{exact:true}).waitFor();
        const previous=reads;
        await page.getByRole('tab',{name:/Orders/}).click();
        await page.getByText('Order #00000000',{exact:true}).waitFor();
        await page.waitForFunction(()=>!document.body.innerText.includes('Refreshing…'));
        assert.ok(reads>previous);
        await page.getByRole('tab',{name:/Dashboard/}).click();
      }
      await page.getByText('Seller dashboard',{exact:true}).waitFor();
      console.log('PASS dashboard and populated provider orders at all widths');
    }
    if(app==='delivery'){
      await page.addInitScript(session=>{
        localStorage.setItem('sb-tgsatlsjbxdvcgadaqgh-auth-token',JSON.stringify(session));
      },session);
      await page.route('https://*.supabase.co/**',async route=>{
        const req=route.request(), name=new URL(req.url()).pathname.split('/').pop();
        let data=name==='users'?[{...user,name:'Local QA',role:'delivery_partner'}]:
          name==='delivery_partners'?[{id,user_id:id,name:'Local QA',kyc_status:'approved',verified:true,is_online:false}]:[];
        if(req.headers().accept?.includes('pgrst.object'))data=data[0]??null;
        await route.fulfill({json:data});
      });
      await page.reload();
      const tabs=page.getByRole('tab');
      await tabs.first().waitFor();
      for(const width of sizes){
        await page.setViewportSize({width,height:800});
        for(let i=0;i<4;i++){
          const tab=tabs.nth(i);
          const label=tab.getByText(['Home','Orders','Earnings','Profile'][i],{exact:true});
          await tab.click();
          await page.waitForTimeout(240);
          const icon=await tab.locator('svg').first().boundingBox();
          const text=await label.boundingBox();
          const box=await tab.boundingBox();
          assert.ok(Math.abs(box.width-width/4)<3 && icon.y+icon.height <= text.y+1 && text.y+text.height<=801,
            JSON.stringify({width,i,box,icon,text}));
        }
      }
      console.log('PASS 40 delivery tab actions, equal width, icon and label clearance');
    }
    return;
  }
  let failZone=false;
  const customer={...user,name:'Customer',role:'customer',verification_status:'verified'};
  const category={id:'clean',name:'Cleaning',section_id:'svc',is_active:true,item_type:'service',parent_id:null};
  const child={...category,id:'leaf',name:'Bathroom Cleaning',parent_id:'clean'};
  const specialist={...child,id:'deep',name:'Home Deep Cleaning'};
  const offering={id:'specialist',category_id:'deep',name:'HouseService',is_active:true,section_id:'svc'};
  const original=base+'/uploads/rice.jpg', demo=base+'/products/demo/rice-1.webp', missing=base+'/uploads/broken.jpg';
  const requested=[];
  await page.route(base+'/{uploads,products/demo}/**',route=>{
    const url=route.request().url();
    requested.push(url);
    if(url!==original)return route.fulfill({status:404});
    return route.fulfill({path:path.resolve(__dirname,'../customer/assets/icon.png')});
  });
  const product={id:'item',name:'Rice',is_active:true,images:[demo,missing,original],section_id:'food',category:{item_type:'physical'},
    attributes:{catalog_photo:{image_url:original,author:'Test contributor',source:'https://world.openfoodfacts.org/product/0000000000000',license:'https://creativecommons.org/licenses/by-sa/3.0/'}},
    variants:[{id:'pack',price:80,is_active:true,is_default:true}],stock_quantity:8};
  const service={...product,id:'service',category:{item_type:'service'}};
  const rows={
    users:[customer],categories:[category,child,specialist],products:[product],
    get_catalog_tree:[{id:'shop',slug:'shop',name:'Shop',sections:[{id:'food',name:'Food'}]},
      {id:'services',slug:'services',name:'Services',sections:[{id:'svc',name:'Services'}]}],
    addresses:[{id:'location',is_default:true,label:'home',lat:11.35,lng:77.168,address_text:'Test street'}],
    cart_items:[product,service].map(p=>({id:p.id,product_id:p.id,variant_id:'pack',product:p,quantity:1,unit_price:80,section_id:'food'})),
    form_field_config:['phone','address','preferred_date','preferred_time'].map((name,i)=>({id:i,field_name:name,field_label:name,field_type:'text',is_visible:true})),
    reviews:[{id:'review',rating:4,comment:'Review content',product,created_at:'2026-01-03T00:00Z'}],
    app_settings:[{value:50}],check_delivery_zone:[{in_range:true,zone_name:'Zone',platform_fee_percent:12,delivery_charge:30}],
  };
  await page.addInitScript(session=>{
    localStorage.setItem('sb-tgsatlsjbxdvcgadaqgh-auth-token',JSON.stringify(session));
  },session);
  await page.route('https://*.supabase.co/**',async route=>{
    const req=route.request(),url=new URL(req.url()),name=url.pathname.split('/').pop();
    if(name==='check_email_conflict')return route.fulfill({json:null});
    if(name==='check_delivery_zone' && failZone) return route.fulfill({status:400,json:{message:'Offline'}});
    let data=rows[name]||[];
    if(name==='categories' && url.searchParams.has('id'))data=data.filter(row=>'eq.'+row.id===url.searchParams.get('id'));
    if(name==='products' && url.searchParams.get('section_id')?.includes('svc'))data=[offering];
    if(name==='list_products')data={items:[product,{...product,id:'second',name:'No photo',images:[demo],stock_quantity:0}],total_count:2,has_more:false};
    if(req.headers().accept?.includes('pgrst.object'))data=data[0]??null;
    await route.fulfill({json:data});
  });
  await page.goto(base+'/products');
  const card=page.getByLabel('View details for Rice',{exact:true}).filter({visible:true}).first();
  const textOnly=page.getByLabel('View details for No photo',{exact:true}).filter({visible:true}).first();
  await textOnly.getByText('Out of Stock',{exact:true}).waitFor();
  await card.locator('img').first().waitFor();
  await page.waitForFunction(url=>Array.from(document.images).some(i=>i.src===url&&i.naturalWidth>0),original);
  assert.equal(await textOnly.locator('img').count(),0);
  assert.equal(await textOnly.getByText('Add',{exact:true}).count(),0);
  assert.ok(requested.includes(missing)&&requested.includes(original));
  assert.ok(requested.every(url=>url===original||url===missing));
  console.log('PASS product originals, broken first photo, text-only stock badge and no demo requests');
  await page.goto(base+'/product/item');
  await page.getByText('Open Food Facts',{exact:true}).first().waitFor();
  await page.getByText('CC BY-SA 3.0',{exact:true}).first().waitFor();
  assert.ok(requested.every(url=>url===original||url===missing));
  console.log('PASS product source and license shown alongside the credited photo');
  async function checkButton(label,width){
    const element=page.getByText(label,{exact:true}).last();
    await element.waitFor();
    await element.click({trial:true,timeout:3000});
    const b=await element.boundingBox();
    assert.ok(b.x>=-1 && b.x+b.width<=width+1 && b.y+b.height<=page.viewportSize().height+1,label+' '+width+' '+JSON.stringify(b));
  }
  for(const [route,label] of [['cart','Proceed to Checkout'],['checkout','Place Order'],['services','Cleaning']]){
    failZone=route==='cart'||route==='checkout';
    await page.goto(base+'/'+route);
    if(failZone){
      const retry=page.getByText(/Could not check delivery fees/).first();
      await retry.waitFor();
      failZone=false;
      await retry.click();
      await page.getByText('₹119.6',{exact:true}).first().waitFor();
      await retry.waitFor({state:'hidden'});
    }
    for(const width of sizes){
      await page.setViewportSize({width,height:800});
      await page.waitForTimeout(200);
      await checkButton(label,width);
    }
    console.log('PASS',route,sizes.length);
    if(route==='checkout')await page.getByText('₹119.6',{exact:true}).first().waitFor();
  }
  await page.getByText('Cleaning',{exact:true}).last().click();
  await page.getByText('All Cleaning',{exact:true}).waitFor();
  await page.getByText('HouseService',{exact:true}).last().click();
  await page.getByText('Submit Request',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/services/request/deep');
  await page.goBack();
  await page.getByText('Bathroom Cleaning',{exact:true}).last().click();
  await page.getByText('Submit Request',{exact:true}).waitFor();
  await page.getByText('Date · DD/MM/YYYY',{exact:true}).click();
  const tomorrow=new Date(Date.now()+86400000);
  const label=tomorrow.toLocaleDateString('en-GB',{timeZone:'Asia/Kolkata'});
  if(label.startsWith('01/'))await page.getByText('Next ›').click();
  await page.getByLabel(label,{exact:true}).click();
  await page.getByText('Time · HH:mm IST',{exact:true}).click();
  await page.getByText('12',{exact:true}).first().click();
  await page.getByText('30',{exact:true}).last().click();
  await page.getByText('Time · 12:30 IST').waitFor();
  await page.goBack();
  await page.getByText('Home Deep Cleaning',{exact:true}).last().waitFor();
  await page.goBack();
  await page.getByText('Professional Home Services',{exact:true}).waitFor();
  await page.setViewportSize({width:375,height:800});
  await page.goto(base+'/');
  await page.getByRole('tab',{name:'Services',exact:true}).first().click();
  await page.getByText('Professional Home Services',{exact:true}).waitFor();
  await page.goBack();
  await page.getByRole('tab',{name:'Products',exact:true}).first().waitFor();
  await page.goto(base+'/profile');
  await page.getByText('Reviews',{exact:true}).first().click();
  await page.getByText('Review content').waitFor();
  await page.goto(base+'/language');
  await page.getByText('தமிழ்',{exact:true}).first().click();
  await page.getByText('மொழியைத் தேர்ந்தெடுக்கவும்',{exact:true}).first().waitFor();
  await page.goto(base+'/cart');
  await page.getByText('ஆர்டரைத் தொடரவும்').waitFor();
  await page.getByText('Rice',{exact:true}).first().waitFor();
  await page.goto(base+'/checkout');
  for(const width of sizes){
    await page.setViewportSize({width,height:740});
    await page.waitForTimeout(180);
    await checkButton('ஆர்டர் செய்',width);
  }
  console.log('PASS service navigation, My Reviews, persisted Tamil, unchanged product');
}
