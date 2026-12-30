// Every request, including OAuth, is intercepted. Serve a local Expo web export only.
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const base='https://market-app-customer.vercel.app/',key='sb-tgsatlsjbxdvcgadaqgh-auth-token',root=path.resolve(__dirname,'../customer/dist');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 for(const scenario of ['email-otp','storage','cancel','signup-cancel','denied-server','legacy','return','rpc-error','existing','new','new-with-name','linked','conflict','failed','logout-failure']){
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  let target,errors=0,tokens=0,conflicts=0,logout=0,profiles=0,challenge=false,verified=false;
  const linked=scenario==='linked',id='00000000-0000-4000-8000-000000000001';
  const user={id,email:'oauth-fixture@example.invalid',role:'authenticated',app_metadata:{provider:linked?'email':'google',providers:linked?['email','google']:['google']},user_metadata:{},identities:[{provider:'google',user_id:id}]};
  const profile={...user,role:linked?'store_owner':'customer',name:scenario==='new'?'':'Test Shopper'};
  if(scenario==='email-otp'){
    user.app_metadata={provider:'email',providers:['email']};
    user.identities=[{provider:'email',user_id:id}];
  }
  page.setDefaultTimeout(12000);
  page.on('pageerror',()=>errors++);
  await page.routeWebSocket('**/*',()=>{});
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),name=u.pathname.split('/').pop();
   if(u.origin+'/'===base){
    let file=path.resolve(root,'.'+u.pathname);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())file=path.join(root,'index.html');
    return route.fulfill({path:file});
   }
   if(u.hostname!=='tgsatlsjbxdvcgadaqgh.supabase.co')return route.abort();
   if(name==='authorize'){
     challenge=u.searchParams.get('code_challenge_method')==='s256'&&!!u.searchParams.get('code_challenge');
     target=u.searchParams.get('redirect_to');
     const error=scenario==='denied-server'?'server_error':'access_denied';
     const denied=['cancel','signup-cancel','denied-server','legacy'].includes(scenario);
     const location=(scenario==='legacy'?base:target)+(denied?'?error='+error+'#error='+error:'?code=fixture-'+tokens);
     // A browser 302 chain can bypass route interception on the next hop.
     return route.fulfill({contentType:'text/html',body:'<script>location.replace('+JSON.stringify(location)+')</script>'});
   }
   if(name==='otp')return route.fulfill({json:{}});
   if(name==='token'||name==='verify'){
    tokens++;verified=!!req.postDataJSON()?.code_verifier;
    if(scenario==='failed')return route.fulfill({status:400,json:{error:'invalid_grant',error_description:'invalid grant'}});
    return route.fulfill({json:{user,access_token:'local-fixture',refresh_token:'local-fixture',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600}});
   }
   if(name==='logout'){logout++;return scenario==='logout-failure'?route.fulfill({status:400,json:{message:'offline'}}):route.fulfill({status:204})}
   if(name==='check_email_conflict'){conflicts++;
    if(scenario==='rpc-error')return route.fulfill({status:400,json:{message:'offline'}});
    return route.fulfill({json:scenario==='conflict'||linked?'Business account conflict':null})}
   if(name==='users')profiles++;
   let data=name==='users'?[profile]:name==='get_catalog_tree'?[{id:'shop',slug:'shop',name:'Shop',sections:[{id:'food',name:'Food'}]}]:name==='list_products'?{items:[],total_count:0,has_more:false}:name==='form_field_config'?[{field_label:'Name',field_name:'name',is_visible:true,field_type:'text',id:'x'}]:[];
   if(req.headers().accept?.includes('pgrst.object'))data=data[0]??null;
   return route.fulfill({json:data});
  });
  const session=()=>page.evaluate(k=>!!localStorage.getItem(k),key);
  const text=label=>page.getByText(label,{exact:true}).first();
  const signup=['signup-cancel','new','new-with-name'].includes(scenario);
  const entry=signup?'signup':'login';
  const home=()=>page.waitForFunction(()=>/Products|Categories|Deliver to/.test(document.body.innerText));
  async function login() {
    if(scenario==='return'){
      await page.goto(base+'profile');
      await text('Sign In').click();
    }else{
      await page.goto(base+'login');
      if(signup)await text('Create an account').click();
    }
    await text(signup?'Create your account':'Sign in to continue').waitFor();
    await Promise.all([
      page.waitForURL(url=>url.origin+'/'===base&&!!url.search,{waitUntil:'commit'}),
      text('Continue with Google').click(),
    ]);
    await page.waitForFunction(()=>!location.search&&!location.hash);
    assert.equal(target,base+'auth/callback');
    assert.ok(challenge);
  }
  try{
    if(scenario==='storage'){
      await page.addInitScript(()=>{
        const save=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){
          if(k.endsWith('-code-verifier'))throw Error('Storage disabled');
          return save.call(this,k,v);
        };
      });
      await page.goto(base+'login');
      await text('Continue with Google').click();
      await text('Google sign-in failed. Please try again.').waitFor();
      assert.equal(target,undefined);
    }else if(scenario==='email-otp'){
      await page.goto(base+'login');
      await page.getByLabel('Email Address').fill(user.email);
      await text('Send OTP').click();
      await text('Verify Email').waitFor();
      for(let i=1;i<=6;i++)await page.getByLabel('Digit '+i+' of 6').fill(String(i));
      await text('Verify').click();
      await home();
      assert.ok(await session());
      assert.equal(conflicts,2);
    }else await login();
    if(['storage','email-otp'].includes(scenario)){
      assert.equal(target,undefined);
    }else if(['cancel','signup-cancel','denied-server','legacy','failed'].includes(scenario)){
      const message=scenario==='failed'?'Could not complete Google sign-in. Try again on this device.':
        scenario==='denied-server'?'Google sign-in failed. Please try again.':'Sign-in cancelled.';
      await text(message).waitFor();
      await text('OK').click();
      await text(signup?'Create your account':'Sign in to continue').waitFor();
      assert.equal(page.url(),base+entry);
      assert.equal(await session(),false);
      assert.equal(tokens,scenario==='failed'?1:0);
      assert.ok(await page.getByRole('button',{name:/Continue with Google/}).isEnabled());
      if(scenario==='signup-cancel'){
        await text('Continue with Google').click();
        await text(message).waitFor();
        assert.equal(page.url(),base+entry);
      }
    }else if(linked||scenario==='conflict'){
      await text('Business account conflict').waitFor();
      assert.equal(await session(),false);
      assert.equal(profiles,0);
      assert.equal(conflicts,1);
      assert.equal(logout,1);
    }else if(scenario==='rpc-error'){
      await text('Could not load your account').waitFor();
      assert.equal(profiles,0);
    }else{
      if(scenario==='new')await text('Complete Your Profile').waitFor();
      else if(scenario==='return')await text('Log Out').waitFor();
      else await home();
      assert.equal(tokens,1);
      assert.ok(verified&&conflicts&&profiles&&await session());
      if(scenario==='existing'||scenario==='logout-failure'){
        await page.goto(base+'profile');
        await text('Log Out').waitFor();
        await page.reload();
        await text('Log Out').click();
        await page.getByText('Log Out',{exact:true}).last().click();
        await page.waitForFunction(k=>!localStorage.getItem(k),key);
        if(scenario==='existing'){
          await login();
          await home();
          assert.equal(tokens,2);
          assert.ok(await session());
        }else await text('Could not confirm sign-out on all devices.').waitFor();
        assert.equal(logout,1);
      }
    }
    assert.equal(errors,0);
    console.log('PASS',scenario);
  }catch(e){
    console.error('FAIL',scenario,e.message.slice(0,210),new URL(page.url()).pathname,{errors,tokens,conflicts,logout,profiles});
    process.exitCode=1;
  }
  await page.close();
 }
 }finally{await browser.close()}
})();
