import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceApi } from '../src/device-api.js';
import { readingCard } from '../src/components/live-dashboard.js';
test('no session never sends a device request', async()=>{
  let called=false; const api=createDeviceApi(async()=>({}),async()=>{called=true;});
  await assert.rejects(api.list(),e=>e.status===401);assert.equal(called,false);
});
test('uses access token, follows pagination, and does not put token in URL',async()=>{
  const calls=[];const pages=[{devices:[{deviceId:'node-01'}],nextToken:'x+/='},{devices:[{deviceId:'node-02'}],nextToken:null}];
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access',idToken:'wrong'}}),async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>pages.shift()};});
  assert.equal((await api.list()).length,2);
  assert.match(calls[1].url,/nextToken=x%2B%2F%3D/);
  assert.equal(calls[0].opts.headers.Authorization,'Bearer access');
  assert.equal(calls[0].opts.cache,'no-store');assert.equal(calls[0].url.includes('access'),false);
});
test('API rejection is surfaced without falling back to demo values',async()=>{
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async()=>({ok:false,status:403}));
  await assert.rejects(api.state('node-01'),e=>e.status===403);
});
test('stale and invalid readings are explicit and untrusted values are escaped',()=>{
  const result={stale:true,reason:'old_reading',sample:{ts:1792625214962,readings:{temperatureC:23.6,humidityPct:null},state:{mode:'<script>'}}};
  const html=readingCard({deviceId:'node-01',gatewayId:'gw-mock'},result);
  assert.match(html,/STALE READING/);assert.match(html,/Test source/);assert.match(html,/23.6 °C/);assert.match(html,/Unavailable/);assert.equal(html.includes('<script>'),false);
  result.sample.sensorValid=false;assert.equal(readingCard({deviceId:'node-01'},result).includes('23.6'),false);
});
test('commands POST JSON with access token and caller request ID',async()=>{
  let sent;
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async(url,opts)=>{sent={url,opts};return {ok:true,json:async()=>({cmdId:'result',status:'published'})};});
  const body={requestId:'stable-id',action:'set_output',params:{output:'on'}};
  await api.command('node-01',body);
  assert.equal(sent.opts.method,'POST');assert.equal(sent.opts.headers['Content-Type'],'application/json');assert.deepEqual(JSON.parse(sent.opts.body),body);assert.match(sent.url,/node-01\/commands$/);
});

test('registration uses access token and JSON body rather than URL secrets',async()=>{
 let sent;
 const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async(url,opts)=>{sent={url,opts};return {ok:true,json:async()=>({device:{deviceId:'node-02'}})};});
 await api.register('node-02','a'.repeat(64));
 assert.match(sent.url,/\/devices\/register$/);assert.equal(sent.opts.method,'POST');assert.equal(sent.opts.headers.Authorization,'Bearer access');assert.equal(JSON.parse(sent.opts.body).claimCode,'a'.repeat(64));
});


test('assistant sends only question and access token with cancellation',async()=>{
 let sent;const controller=new AbortController();
 const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async(url,opts)=>{sent={url,opts};return {ok:true,json:async()=>({answer:'answer',sources:[]})};});
 await api.ask('Status of both nodes',controller.signal);
 assert.match(sent.url,/\/assistant$/);assert.equal(sent.opts.method,'POST');
 assert.equal(sent.opts.headers.Authorization,'Bearer access');assert.equal(sent.opts.signal,controller.signal);
 assert.deepEqual(JSON.parse(sent.opts.body),{question:'Status of both nodes'});
});
test('assistant errors and rate limits are surfaced',async()=>{
 for(const status of [503,429]){
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async()=>({ok:false,status,json:async()=>({error:'Assistant unavailable'})}));
  await assert.rejects(api.ask('status'),e=>e.status===status && (status===503 ? e.message==='Assistant unavailable' : /Wait a few seconds/.test(e.message)));
 }
});

test('admin recovery uses access token and encoded pagination cursor',async()=>{
 let sent;
 const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async(url,opts)=>{sent={url,opts};return {ok:true,json:async()=>({records:[],nextToken:null})};});
 await api.recovery('x+/=');assert.match(sent.url,/\/admin\/recovery\?nextToken=x%2B%2F%3D$/);
 assert.equal(sent.opts.method,'GET');assert.equal(sent.opts.headers.Authorization,'Bearer access');assert.equal(sent.opts.cache,'no-store');
});

test('assistant displays the daily reset time and retains generic gateway throttling',async()=>{
  let detail={code:'assistant_daily_limit',error:'Daily assistant limit reached. Try again at 2026-11-19 00:00 UTC.'};
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),
    async url=>url.endsWith('/public/readings')
      ? {ok:true,json:async()=>({devices:[{deviceId:'node-01'}]})}
      : {ok:false,status:429,json:async()=>detail});
  await assert.rejects(api.ask('Status'),{status:429,message:detail.error});
  assert.deepEqual(await api.publicReadings(),[{deviceId:'node-01'}]);
  await assert.rejects(api.list(),/Wait a few seconds/);
  detail={message:'Too Many Requests'};
  await assert.rejects(api.ask('Status'),/Wait a few seconds/);
});


test('public readings are fetched with no session lookup or bearer token', async()=>{
  const api=createDeviceApi(()=>{throw new Error('Unexpected auth lookup');},async (url,opts)=>{
    assert.match(url,/\/public\/readings$/);
    assert.equal(opts.method,'GET');
    assert.equal(opts.headers.Authorization,undefined);
    return {ok:true,json:async()=>({devices:[{deviceId:'node-01'}]})};
  });
  assert.deepEqual(await api.publicReadings(),[{deviceId:'node-01'}]);
});
