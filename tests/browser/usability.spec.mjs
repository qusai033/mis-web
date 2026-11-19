import { expect, test } from '@playwright/test';

// Auth and device responses stay inside the browser test; production modules
// do not contain a test-login switch, and these tests never call AWS.
async function fixture(page, baseURL, owner) {
  const calls = {public:0, claim:0, chat:0};
  const unexpected=[];
  const mockAuth = `
    import { createAccountController } from '/src/components/account.js';
    export const getAuthSession = async () => (${owner ? '{tokens:{accessToken:"fixture-only"}}' : '{}'});
    export const account = createAccountController({
      fetchAuthSession:getAuthSession,
      getCurrentUser: async () => ({userId:'fixture-owner',username:'fixture-owner'}),
    });
  `;
  await page.route('**/*', async route=>{
    const request=route.request();
    const url=new URL(request.url());
    if(url.origin===baseURL) {
      if(url.pathname==='/src/auth.js') return route.fulfill({contentType:'text/javascript',body:mockAuth});
      return route.continue();
    }
    const reject=()=>{
      unexpected.push(`${request.method()} ${url.origin}${url.pathname}`);
      return route.abort();
    };
    if(url.hostname!=='7uq96w2gx0.execute-api.us-east-2.amazonaws.com')return reject();
    const json=(data,status=200)=>route.fulfill({status,json:data,headers:{'Access-Control-Allow-Origin':baseURL}});
    const ts=Date.now();
    const sample={ts,source:'live',gatewayId:'gw-01',readings:{temperatureC:24.5,humidityPct:42}};
    const nodes=['node-01','node-02'].map(deviceId=>({deviceId,gatewayId:'gw-01',stale:false,sample}));
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:{
      'Access-Control-Allow-Origin':baseURL,'Access-Control-Allow-Methods':'GET, POST',
      'Access-Control-Allow-Headers':'authorization, content-type',
    }});
    const authorization=await request.headerValue('authorization');
    if(url.pathname==='/public/readings'){
      calls.public++;
      if(request.method()!=='GET' || authorization) return reject();
      return json({devices:nodes});
    }
    if(!owner || authorization!=='Bearer fixture-only') return reject();
    if(request.method()==='GET'){
      if(url.pathname==='/devices') return json({devices:[nodes[0]]});
      if(url.pathname==='/devices/node-01/state') return json({stale:false,sample:{...sample,
        state:{mode:'manual',output:'off',settings:{tempThresholdC:26,humidityThresholdPct:60}}}});
      if(url.pathname==='/devices/node-01/history') return json({deviceId:'node-01',start:ts-60000,end:ts,
        points:[{...sample,deviceId:'node-01'}]});
    }
    if(request.method()==='POST'&&url.pathname==='/devices/register'){
      calls.claim++;
      return json({error:'Unable to register this node. Check the private code and node availability.'},409);
    }
    if(request.method()==='POST'&&url.pathname==='/assistant'){
      calls.chat++;
      return json({answer:'Fixture reply: node-01 currently reports 24.5 °C.',sources:[],
        retrievedAt:ts,model:'Test fixture'});
    }
    return reject();
  });
  return {calls,unexpected};
}

async function noHorizontalOverflow(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-
    document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

async function visibleFocus(locator) {
  await expect(locator).toBeFocused();
  await expect.poll(()=>locator.evaluate(el=>{
    const style=getComputedStyle(el);
    return el.matches(':focus-visible') && style.outlineStyle!=='none' && parseFloat(style.outlineWidth)>0;
  })).toBe(true);
}

async function evidence(page, browser, info, name) {
  if(!process.env.CI && !process.env.MIS_BROWSER_SCREENSHOTS)return;
  const png=info.outputPath(`${name}.png`);
  await page.screenshot({path:png,animations:'disabled'});
  await info.attach(name,{path:png,contentType:'image/png'});
  console.log(JSON.stringify({scenario:name,browser:`Chromium ${browser.version()}`,
    viewport:page.viewportSize(),commit:process.env.MIS_BROWSER_REVISION??'local checkout'}));
}

test('guest sees public readings and can open and close the assistant with the keyboard', async ({ page, baseURL, browser },info)=>{
  const {unexpected}=await fixture(page,baseURL,false);
  await page.goto('/#/dashboard');
  await expect(page.locator('[data-access=public]')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Settings for node-01'})).toHaveCount(0);
  await expect(page.getByText('Add a node to your account')).toHaveCount(0);
  await noHorizontalOverflow(page);
  await evidence(page,browser,info,'guest-dashboard');

  const menu=page.getByRole('button',{name:'Menu'});
  if(await menu.isVisible()){
    await menu.press('Enter');
    await expect(menu).toHaveAttribute('aria-expanded','true');
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Dashboard'}).press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await expect(menu).toHaveAttribute('aria-expanded','false');
  }
  const launch=page.getByRole('button',{name:'Ask Smart',exact:true});
  await launch.press('Enter');
  await expect(page.getByRole('link',{name:'Sign in or create an account to chat'})).toBeFocused();
  await expect(page.getByRole('textbox',{name:'Ask about your devices'})).toBeHidden();
  await page.keyboard.press('Escape');
  await visibleFocus(launch);
  expect(unexpected).toEqual([]);
});

test('owner controls, claim form, history and chat fit and keep keyboard focus', async ({ page, baseURL, browser },info)=>{
  const {calls,unexpected}=await fixture(page,baseURL,true);
  await page.clock.install();
  await page.goto('/#/dashboard');
  const settings=page.getByRole('button',{name:'Settings for node-01'});
  await expect(settings).toBeEnabled();
  await expect(page.getByRole('button',{name:'Settings for node-02'})).toHaveCount(0);
  await noHorizontalOverflow(page);
  await settings.press('Enter');
  const dialog=page.getByRole('dialog',{name:'Settings for node-01'});
  await expect(dialog.getByLabel(/Temperature threshold/)).toBeVisible();
  await expect(dialog.getByLabel(/Humidity threshold/)).toBeVisible();
  await evidence(page,browser,info,'owner-settings');
  await page.keyboard.press('Escape');
  await visibleFocus(settings);

  await page.getByText(/View returned readings as a table/).press('Enter');
  const readings=page.getByRole('region',{name:/Historical readings; scroll/});
  await expect(readings).toBeVisible();
  await readings.press('End');
  await visibleFocus(readings);
  await noHorizontalOverflow(page);

  await page.getByText('Add a node to your account').press('Enter');
  await expect(page.locator('#node-registration').getByLabel('Device ID')).toBeVisible();
  const code=page.getByLabel('Claim or pairing code');
  await expect(code).toHaveAttribute('type','password');
  await noHorizontalOverflow(page);
  await evidence(page,browser,info,'owner-claim-form');
  await code.fill('mis1-'+'a'.repeat(64));
  await code.press('Enter');
  await expect(page.locator('#node-registration [role=status]')).toContainText('Unable to register this node.');
  expect(calls.claim).toBe(1);
  await code.clear();

  const publicReads=calls.public;
  await code.press('Tab');
  const showCode=page.getByRole('checkbox',{name:'Show code'});
  await visibleFocus(showCode);
  const before=await page.locator('#live-status').textContent();
  await page.clock.fastForward(16000);
  await expect.poll(()=>calls.public).toBeGreaterThan(publicReads);
  await expect(page.locator('#reload-live')).not.toHaveAttribute('aria-disabled','true');
  await visibleFocus(showCode);
  await expect(page.locator('#live-status')).toHaveText(before??'');

  const launch=page.getByRole('button',{name:'Ask Smart',exact:true});
  await launch.press('Enter');
  const question=page.getByRole('textbox',{name:'Ask about your devices'});
  await visibleFocus(question);
  await question.fill('Show the current temperature');
  await question.press('Enter');
  await expect(page.getByRole('log')).toContainText('Fixture reply');
  expect(calls.chat).toBe(1);
  if(info.project.name.startsWith('phone')) await page.setViewportSize({width:360,height:350});
  const send=page.getByRole('button',{name:'Send question'});
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport();
  await expect(question).toBeInViewport();
  await noHorizontalOverflow(page);
  await evidence(page,browser,info,'owner-assistant');
  await page.keyboard.press('Escape');
  await visibleFocus(launch);
  expect(unexpected).toEqual([]);
});
