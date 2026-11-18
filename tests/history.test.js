import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHistory, historyChart, historyCsv } from '../src/components/history.js';
import { createDeviceApi } from '../src/device-api.js';
const point=(ts,source='live')=>({ts,source,gatewayId:'gw-mock',readings:{temperatureC:24,humidityPct:45}});
test('history request includes token and selected range',async()=>{
  let sent;
  const api=createDeviceApi(async()=>({tokens:{accessToken:'access'}}),async(url,opts)=>{sent={url,opts};return {ok:true,json:async()=>({points:[]})};});
  await api.history('node-01',6);
  assert.match(sent.url,/node-01\/history\?hours=6$/);assert.equal(sent.opts.headers.Authorization,'Bearer access');
});
test('history displays source counts, partial warning and escaped provenance',()=>{
  const p=point(1000,'recovery');p.gatewayId='<script>';
  const html=renderHistory({points:[point(2000),p],start:0,end:4000,truncated:true});
  assert.match(html,/Live: 1/);assert.match(html,/Recovered: 1/);assert.match(html,/Partial history/);assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/<rect/);assert.match(html,/<table/);
});
test('invalid sensor values are not plotted and gaps are not joined',()=>{
  const bad=point(2000);bad.sensorValid=false;bad.readings.temperatureC=999;
  const html=historyChart([point(1000),bad,point(50000)],'temperatureC','Temperature','°C',0,60000);
  assert.ok(!html.includes('999'));assert.equal((html.match(/<line /g)||[]).length,1);assert.equal((html.match(/<circle /g)||[]).length,2);
});
test('empty history and absent values do not invent readings',()=>{
  assert.match(renderHistory({points:[]}),/No historical readings/);
  const p=point(1000);p.readings.temperatureC=null;
  assert.match(historyChart([p],'temperatureC','Temperature','°C',0,2000),/No valid temperature/);
});
test('CSV quotes provenance and neutralizes spreadsheet formulas in text cells',()=>{
  const p=point(1000,'  =1+1');p.gatewayId='gw,"other"';
  assert.match(historyCsv('node-01',{points:[p]}),/24\.00,45\.00,"'  =1\+1","gw,""other"""/);
});
