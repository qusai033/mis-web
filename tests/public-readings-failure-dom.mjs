import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mountLiveDashboard } from '../src/components/live-dashboard.js';
import { mountPublicPreview } from '../src/components/public-preview.js';

const { JSDOM } = createRequire(import.meta.url)(process.env.JSDOM_PATH || 'jsdom');
const dom = new JSDOM('<main></main>');
globalThis.document = dom.window.document;
const root = document.querySelector('main');
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const ts = Date.now() - 2000;
const row = {deviceId:'node-01',gatewayId:'gw-01',stale:false,sample:{
  ts, gatewayId:'gw-01', source:'live', readings:{temperatureC:23.5,humidityPct:45}
}};
const stale = {...row, deviceId:'node-02', stale:true, sample:{...row.sample,ts:ts-120000}};

let response;
const api = {publicReadings: () => new Promise((resolve, reject) => {response = {resolve,reject};})};
const error = () => response.reject(new Error('Failed to fetch'));
const readings = (...rows) => response.resolve(rows);

const dispose = mountLiveDashboard(root, api, new Map(), false);
const status = root.querySelector('#live-status');
const summary = root.querySelector('#live-summary');
const refresh = root.querySelector('#reload-live');
const pause = root.querySelector('#pause-live');
assert.match(status.textContent,/Loading sensor readings/);
assert.equal(summary.textContent,'');
error(); await tick();
assert.match(status.textContent,/temporarily unavailable/);
assert.doesNotMatch(status.textContent,/No public sensor readings/);
assert.match(summary.textContent,/Unknown/);
assert.match(refresh.textContent,/Retry/);

refresh.click();
readings(row, stale); await tick();
const cards = root.querySelector('#live-cards');
assert.equal(cards.nextElementSibling,summary,'Readings precede the summary');
assert.match(cards.children[0].textContent,/RECENT READING/);
assert.match(cards.children[1].textContent,/STALE READING/);
assert.match(cards.querySelector('.reading-measured').textContent,/\ds ago/);
assert.equal(cards.querySelector('time').dateTime,new Date(ts).toISOString());
assert.match(cards.textContent,/Public · Read only/);
assert.doesNotMatch(root.textContent,/Open history/);
const firstCard = cards.children[0];

refresh.focus();
refresh.click();
const pendingRefresh = response;
assert.equal(refresh.getAttribute('aria-disabled'),'true');
assert.equal(refresh.disabled,false,'A pending refresh keeps the focused button tabbable');
assert.equal(pause.disabled,false);
refresh.click(); pause.click();
assert.equal(response,pendingRefresh,'Toolbar does not start a duplicate read while busy');
assert.equal(pause.getAttribute('aria-pressed'),'false');
error(); await tick();
assert.equal(document.activeElement,refresh);
assert.equal(refresh.hasAttribute('aria-disabled'),false);
assert.equal(cards.children[0],firstCard,'Refresh failure does not disconnect the existing card');
assert.match(cards.textContent,/LAST KNOWN/);
assert.match(cards.textContent,/23\.5 °C/);
assert.equal(cards.querySelector('time').dateTime,new Date(ts).toISOString());
assert.match(status.textContent,/Showing the last known readings/);
assert.match(summary.textContent,/Unknown/);

refresh.click(); readings(); await tick();
assert.equal(cards.children.length,0);
assert.match(status.textContent,/No public sensor readings are available yet/);
assert.match(summary.textContent,/0 nodes/);
refresh.click(); error(); await tick();
assert.doesNotMatch(status.textContent,/No public sensor readings/);
assert.match(summary.textContent,/Unknown/);
assert.equal(cards.children.length,0,'A successful empty result clears the previous cache');
refresh.click(); readings(row); await tick();
assert.match(cards.textContent,/RECENT READING/);
assert.match(refresh.textContent,/Refresh/);
dispose();

// Simulate a sign-in then sign-out remount while the public API is unavailable.
const stopOwner = mountLiveDashboard(root,{
  ...api, list:async()=>[row],
  state:async()=>({...row,sample:{...row.sample,state:{mode:'manual',output:'on'}}}),
});
readings(row); await tick();
assert.match(root.textContent,/Output: on/);
stopOwner();
const stopGuest = mountLiveDashboard(root,api,new Map(),false);
error(); await tick();
assert.equal(root.querySelector('.node-output, fieldset, [data-node]'),null);
assert.doesNotMatch(root.textContent,/Output: on|History is available/);
stopGuest();

// Trigger an automatic poll without waiting 15 seconds.
const originalTimeout = globalThis.setTimeout;
let poll;
globalThis.setTimeout = (fn, delay, ...args) => {
  if (delay === 15000) {poll=fn;return undefined;}
  return originalTimeout(fn,delay,...args);
};
try {
  const stop = mountPublicPreview(root,api);
  const detail = () => root.querySelector('[data-preview-rows]').textContent;
  const message = () => root.querySelector('[data-preview-status]').textContent;
  const retry = root.querySelector('[data-preview-retry]');
  error(); await tick();
  assert.match(message(),/temporarily unavailable/);
  assert.equal(retry.hidden,false);
  retry.click(); readings(row); await tick();
  assert.equal(retry.hidden,true);
  poll(); error(); await tick();
  assert.match(message(),/Showing the last known readings/);
  assert.match(detail(),/Last known/);
  assert.match(detail(),/23\.5 °C/);
  assert.equal(root.querySelector('time').dateTime,new Date(ts).toISOString());
  root.querySelector('[data-preview-retry]').click(); readings(); await tick();
  assert.match(message(),/No public sensor readings/);
  assert.equal(detail(),'');
  stop();
} finally {
  globalThis.setTimeout=originalTimeout;
}
console.log('PASS: public loading, empty, failure, last-known and retry states, layout order, and guest privacy');
