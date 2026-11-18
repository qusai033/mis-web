import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mountHistory } from '../src/components/history.js';

const {JSDOM}=createRequire(import.meta.url)(process.env.JSDOM_PATH || 'jsdom');
const dom=new JSDOM('<main></main>');
globalThis.document=dom.window.document;
const root=document.querySelector('main'), tick=()=>new Promise(r=>setTimeout(r,0));
const requests=[], downloaded=[], blobs=[];
const api={history:(device,range,signal)=>new Promise(resolve=>requests.push({device,range,signal,resolve}))};
const dispose=mountHistory(root,api,[{deviceId:'node-01'},{deviceId:'node-02'}]);
const button=root.querySelector('[data-history-csv]'), select=root.querySelector('[data-history-device]');
const hours=root.querySelector('[data-history-hours]');
const older=root.querySelector('[data-history-older]');
const set=(field,value)=>{field.value=value;field.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
const now=Date.UTC(2026,10,18,10);
const point=(ts,source,readings,sensorValid=true)=>({ts,source,gatewayId:'gw-01',readings,sensorValid});
const reply=(points,before=null)=>requests.at(-1).resolve({
  points,start:now-60_000,end:now+60_000,before,truncated:before!==null
});
const makeUrl=URL.createObjectURL, revokeUrl=URL.revokeObjectURL;
URL.createObjectURL=blob=>{blobs.push(blob);return 'blob:test-'+blobs.length;};
URL.revokeObjectURL=()=>{};
dom.window.HTMLAnchorElement.prototype.click=function(){downloaded.push(this.download);};
try{
  assert.equal(button.parentElement.hidden,true);
  set(hours,'calendar');
  set(root.querySelector('[data-range-first]'),'2026-11-18');
  reply([point(now+1000,'live',{temperatureC:-1.5,humidityPct:0}),
    point(now,'recovery',{temperatureC:20.529,humidityPct:48}),
    point(now-1000,'live',{temperatureC:123,humidityPct:99},false)],now-1000);
  await tick();
  assert.match(root.textContent,/Partial history/);
  assert.match(button.parentElement.textContent,/only the loaded page/);
  assert.equal(button.parentElement.hidden,false);
  button.click();
  assert.equal(requests.length,2,'Export uses only the loaded page; no extra requests');
  assert.deepEqual(downloaded,['node-01-history-page.csv']);
  const text=await blobs[0].text();
  const [columns,invalid,recovery,live]=text.trimEnd().split('\r\n');
  assert.equal(columns,'Device ID,Measured (UTC),Temperature (°C),Humidity (% RH),Source,Gateway');
  assert.equal(invalid,'"node-01",2026-11-18T09:59:59.000Z,,,"live","gw-01"');
  assert.equal(recovery,'"node-01",2026-11-18T10:00:00.000Z,20.53,48.00,"recovery","gw-01"');
  assert.equal(live,'"node-01",2026-11-18T10:00:01.000Z,-1.50,0.00,"live","gw-01"');
  assert.equal(root.querySelectorAll('tbody tr').length,3);

  older.click();
  assert.equal(requests.at(-1).range.before,now-1000);
  assert.equal(button.parentElement.hidden,true);
  button.click();
  assert.equal(downloaded.length,1);
  reply([point(now-2000,'recovery',{temperatureC:20})]); await tick();
  button.click();
  const earlier=await blobs[1].text();
  assert.match(earlier,/2026-11-18T09:59:58\.000Z,20\.00,,"recovery"/);
  assert.doesNotMatch(earlier,/10:00:01/);

  set(select,'node-02');reply([]);await tick();
  assert.equal(button.parentElement.hidden,true);
  assert.match(root.textContent,/No historical readings/);
  button.click();
  assert.equal(downloaded.length,2);
  root.querySelector('[data-history-refresh]').click();
  reply([point(now,'live',{temperatureC:22})]);await tick();
  assert.equal(button.parentElement.hidden,false);
  dispose();
  assert.equal(root.querySelector('[data-history-csv]'),null);
  button.click();
  assert.equal(downloaded.length,2,'Detached controls cannot export a disposed account page');
}finally{
  dispose();
  URL.createObjectURL=makeUrl;
  URL.revokeObjectURL=revokeUrl;
}
console.log('PASS: loaded-page CSV, recovery and blank values, older-page export, empty range, account teardown');
