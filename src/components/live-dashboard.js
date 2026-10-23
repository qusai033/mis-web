const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = (value,unit) => typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}${unit}` : 'Unavailable';
export function readingCard(device, result) {
  if (result.error) return `<article class="card"><h2>${escape(device.deviceId)}</h2><p role="status">${escape(result.error)}</p></article>`;
  const sample = result.sample;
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
    <p class="meta">Measured: ${escape(time)} (your local time)</p><p class="meta">Read-only · Device controls are not connected yet.</p></article>`;
}
export function mountLiveDashboard(root, api) {
  let disposed=false, busy=false, controller, timer;
  root.innerHTML=`<div class="container dashboard-container"><div class="page-header"><p class="eyebrow dark-eyebrow">YOUR ASSIGNED DEVICES</p><h1>Device dashboard</h1><p>Readings retrieved from AWS. Source and measurement time are shown for each device.</p></div><div class="live-toolbar"><button class="button button-primary" id="reload-live">Refresh readings</button><a href="#/demo">Open simulator ↗</a></div><p id="live-status" role="status" aria-live="polite"></p><div id="live-cards" class="live-grid"></div><p class="meta">Checks for updates every 15 seconds while this page is visible. The floating assistant still uses demo data.</p></div>`;
  const cards=root.querySelector('#live-cards'), status=root.querySelector('#live-status'), button=root.querySelector('#reload-live');
  async function load() {
    if (disposed || busy) return;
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
      cards.innerHTML=devices.map((d,i)=>readingCard(d,results[i])).join('');
      status.textContent=devices.length ? `Checked AWS at ${new Date().toLocaleTimeString()}. Measurement times are shown below.` : 'No devices are assigned to this account yet.';
    } catch(e) {
      if(disposed || e.name==='AbortError')return;
      cards.replaceChildren();
      status.textContent=e.message === 'Failed to fetch' ? 'Could not reach the API. Check your connection or the allowed website origin (CORS).' : e.message;
      if([401,403].includes(e.status)) {
        const link=document.createElement('a');link.href='#/login';link.textContent=' Sign in';status.append(link);
      }
    } finally {
      if(!disposed){busy=false;button.disabled=false;timer=setTimeout(()=>{if(!document.hidden)load();else schedule();},15000);}
    }
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(()=>{if(!document.hidden)load();else schedule();},15000);}
  function reload(){clearTimeout(timer);load();}
  button.addEventListener('click',reload);
  load();
  return ()=>{disposed=true;clearTimeout(timer);controller?.abort();};
}
