import { mountRegistration } from './registration.js';
import { mountHistory } from './history.js';
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (value,unit) => typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}${unit}` : 'Unavailable';
export function readingCard(device, result, pending) {
  if (result.error) return `<article class="card"><h2>${escape(device.deviceId)}</h2><p role="status">${escape(result.error)}</p></article>`;
  const sample = result.sample;
  const waiting = pending && !['applied','rejected','unconfirmed','failed'].includes(pending.status);
  const disabled = result.stale || !sample || waiting ? 'disabled' : '';
  const labels = {sending:'Sending command…',pending:'Command recorded; waiting for acknowledgment.',published:'Published; waiting for the node to acknowledge.',delivery_unknown:'Delivery uncertain; checking for acknowledgment.',applied:'Applied — confirmed by the node.',rejected:'Rejected by the node.',unconfirmed:'No acknowledgment received before expiry. Execution is unconfirmed; inspect reported state before another command.',failed:'Command request failed.'};
  const controls = `<section class="device-controls" data-control-device="${escape(device.deviceId)}"><h3>Device controls</h3><p class="control-result" role="status">${escape(pending?.error || labels[pending?.status] || 'Choose a command. Reported state changes only after telemetry arrives.')}</p>${pending?.retry ? '<button type="button" class="button button-subtle" data-retry>Check/retry same request</button>' : ''}<fieldset ${disabled}><legend>Mode and output</legend><div class="control-buttons"><button type="button" data-action="set_mode" data-value="auto">Auto</button><button type="button" data-action="set_mode" data-value="manual">Manual</button><button type="button" data-action="set_output" data-value="on">Output on</button><button type="button" data-action="set_output" data-value="off">Output off</button></div><p class="meta">Output commands also select manual mode.</p><form class="threshold-form"><label>Temperature threshold (°C)<input name="temp" type="number" min="10" max="40" step="0.01" value="${escape(sample?.state?.settings?.tempThresholdC ?? 26)}" required></label><label>Humidity threshold (%)<input name="humidity" type="number" min="10" max="95" step="0.01" value="${escape(sample?.state?.settings?.humidityThresholdPct ?? 60)}" required></label><button type="submit">Save thresholds</button></form></fieldset>${result.stale ? '<p class="meta">Controls require recent readings from the assigned gateway.</p>' : ''}</section>`;
  const invalid = sample?.sensorValid === false;
  const reasons = {old_reading:'No recent reading. Check the gateway or EC2 mock.',no_reading:'No readings have arrived yet.',gateway_mismatch:'Reading belongs to a previous gateway.',invalid_timestamp:'Reading timestamp could not be verified.',not_live:'The latest record is not a live reading.'};
  const status = !sample ? 'NO DATA' : result.stale ? 'STALE READING' : invalid ? 'SENSOR ERROR' : 'RECENT READING';
  const time = typeof sample?.ts === 'number' && Number.isFinite(sample.ts) ? new Date(sample.ts).toLocaleString() : 'Unavailable';
  return `<article class="card live-device"><div class="dashboard-section-heading"><h2>${escape(device.deviceId)}</h2><span class="pill">${status}</span></div>
    <p>${escape(device.gatewayId || 'Gateway not assigned')}${device.gatewayId === 'gw-mock' ? ' · EC2 mock source' : ''}</p>
    ${result.stale ? `<p class="live-warning">${escape(reasons[result.reason] || 'Data freshness could not be verified.')}</p>` : ''}
    ${invalid ? '<p class="live-warning">The sensor reported an invalid reading.</p>' : ''}
    <dl class="live-values"><div><dt>Temperature</dt><dd>${invalid ? 'Unavailable' : number(sample?.readings?.temperatureC,' °C')}</dd></div><div><dt>Humidity</dt><dd>${invalid ? 'Unavailable' : number(sample?.readings?.humidityPct,' %')}</dd></div></dl>
    <p>Reported mode: <strong>${escape(sample?.state?.mode || 'Unavailable')}</strong> · Output: <strong>${escape(sample?.state?.output || 'Unavailable')}</strong></p>
    <p class="meta">Measured: ${escape(time)} (your local time)</p><p class="meta">${device.gatewayId === 'gw-mock' ? 'Commands control the EC2 mock, not physical hardware.' : 'Commands target the assigned gateway.'}</p>${controls}</article>`;
}
export function mountLiveDashboard(root, api, pending = new Map()) {
  let disposed=false, busy=false, controller, timer;
  let submitting = false, historyCleanup, historyKey='';
  root.innerHTML=`<div class="container dashboard-container"><div class="page-header"><p class="eyebrow dark-eyebrow">YOUR ASSIGNED DEVICES</p><h1>Device dashboard</h1><p>Readings retrieved from AWS. Source and measurement time are shown for each device.</p></div><div class="live-toolbar"><button class="button button-primary" id="reload-live">Refresh readings</button><a href="#/demo">Open simulator ↗</a></div><p id="live-status" role="status" aria-live="polite"></p><div id="node-registration"></div><div id="live-cards" class="live-grid"></div><div id="live-history"></div><p class="meta">Checks readings every 15 seconds and pending commands more frequently while visible. The assistant retrieves your authorized AWS readings when you ask a question.</p></div>`;
  const cards=root.querySelector('#live-cards'), status=root.querySelector('#live-status'), button=root.querySelector('#reload-live');
  const cleanupRegistration=mountRegistration(root.querySelector('#node-registration'),api,()=>load());
  async function load() {
    if (disposed || busy || submitting) return;
    busy=true;button.disabled=true;status.textContent='Loading your device readings…';
    // Do not leave previous readings looking fresh during a failed refresh.
    cards.replaceChildren();controller=new AbortController();
    try {
      const devices=await api.list(controller.signal);
      const results=[];
      // Bounded concurrency for the small project API throttle limits.
      for (const device of devices) {
        try { results.push(await api.state(device.deviceId,controller.signal)); }
        catch(e) { if (e.name==='AbortError' || [401,403].includes(e.status)) throw e; results.push({error:e.message}); }
      }
      if(disposed)return;
      for (const device of devices) {
        const p=pending.get(device.deviceId);
        if (!p || ['applied','rejected','unconfirmed','failed'].includes(p.status)) continue;
        if (p.cmdId) {
          try { Object.assign(p,await api.commandStatus(device.deviceId,p.cmdId,controller.signal),{retry:false,error:null}); }
          catch(e) { if ([401,403].includes(e.status) || e.name==='AbortError') throw e; p.error='Unable to check acknowledgment. Execution remains unconfirmed.'; }
        }
        if (!['applied','rejected'].includes(p.status) && Date.now() >= p.deadline) { p.status='unconfirmed';p.retry=false;p.error=null; }
      }
      for (const id of pending.keys()) if (!devices.some(d=>d.deviceId===id)) pending.delete(id);
      cards.innerHTML=devices.map((d,i)=>readingCard(d,results[i],pending.get(d.deviceId))).join('');
      bindControls();
      const key=JSON.stringify(devices.map(d=>[d.deviceId,d.gatewayId]));
      if(key!==historyKey){
        historyCleanup?.();historyCleanup=null;historyKey=key;
        if(devices.length && api.history)historyCleanup=mountHistory(root.querySelector('#live-history'),api,devices);
      }
      status.textContent=devices.length ? `Checked AWS at ${new Date().toLocaleTimeString()}. Measurement times are shown below.` : 'No devices are assigned to this account yet.';
    } catch(e) {
      if(disposed || e.name==='AbortError')return;
      cards.replaceChildren();historyCleanup?.();historyCleanup=null;historyKey='';
      status.textContent=e.message === 'Failed to fetch' ? 'Could not reach the API. Check your connection or the allowed website origin (CORS).' : e.message;
      if([401,403].includes(e.status)) {
        const link=document.createElement('a');link.href='#/login';link.textContent=' Sign in';status.append(link);
      }
    } finally {
      if(!disposed){busy=false;button.disabled=false;schedule();}
    }
  }
  function schedule(){
    clearTimeout(timer);
    const waiting=[...pending.values()].some(p=>!['applied','rejected','unconfirmed','failed'].includes(p.status));
    timer=setTimeout(()=>{if(!document.hidden && (waiting || !cards.contains(document.activeElement))) load();else schedule();},waiting?2500:15000);
  }
  async function send(deviceId,action,params,retry=false) {
    if (disposed || submitting || busy) return;
    clearTimeout(timer);submitting=true;
    let p=pending.get(deviceId);
    if (!retry) { p={body:{requestId:crypto.randomUUID(),action,params},status:'sending',deadline:Date.now()+75000};pending.set(deviceId,p); }
    cards.querySelectorAll('fieldset,button').forEach(el=>el.disabled=true);
    status.textContent='Sending command; waiting for node confirmation.';
    try { Object.assign(p,await api.command(deviceId,p.body,controller.signal),{retry:false,error:null}); }
    catch(e) {
      if ([400,401,403,404,409].includes(e.status)) { p.status='failed';p.retry=false; }
      else { p.status='delivery_unknown';p.retry=true; }
      p.error=e.message + (p.retry ? ' Delivery may have occurred. Use the same-request retry to check safely.' : '');
    } finally { submitting=false;if(!disposed)load(); }
  }
  function bindControls() {
    cards.querySelectorAll('[data-control-device]').forEach(section=>{
      const deviceId=section.dataset.controlDevice;
      section.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>send(deviceId,b.dataset.action,b.dataset.action==='set_mode'?{mode:b.dataset.value}:{output:b.dataset.value})));
      section.querySelector('[data-retry]')?.addEventListener('click',()=>send(deviceId,null,null,true));
      section.querySelector('form')?.addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.currentTarget);send(deviceId,'set_settings',{tempThresholdC:Number(data.get('temp')),humidityThresholdPct:Number(data.get('humidity'))});});
    });
  }
  function reload(){clearTimeout(timer);load();}
  button.addEventListener('click',reload);
  load();
  return ()=>{disposed=true;clearTimeout(timer);controller?.abort();historyCleanup?.();cleanupRegistration();};
}


