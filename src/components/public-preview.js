import { publicReadingsUnavailable, readingTime } from './reading-time.js';

export function mountPublicPreview(root, api) {
  root.innerHTML = '<h2>Live sensor readings</h2><p data-preview-status role="status">Loading readings…</p><div class="summary-grid" data-preview-rows></div><button type="button" class="button button-subtle" data-preview-retry hidden>Retry readings</button>';
  const status=root.querySelector('[data-preview-status]'), rows=root.querySelector('[data-preview-rows]');
  const retry=root.querySelector('[data-preview-retry]');
  let disposed=false, controller, timer, busy=false, lastRows=[];
  const metric=(value,unit)=>Number.isFinite(value)?value.toFixed(1)+unit:'Unavailable';
  function paint(lastKnown) {
    rows.replaceChildren(...lastRows.map(({deviceId,sample,stale})=>{
      const tile=document.createElement('div'), heading=document.createElement('strong'), data=document.createElement('span'), detail=document.createElement('small');
      heading.textContent=deviceId;
      data.textContent=sample?.sensorValid === false ? 'Readings unavailable' :
        metric(sample?.readings?.temperatureC,' °C')+' · '+metric(sample?.readings?.humidityPct,' % RH');
      const stamp=readingTime(sample?.ts);
      if (stamp) {
        const time=document.createElement('time');
        time.dateTime=stamp.iso;time.textContent=stamp.local;
        detail.append(`${lastKnown || stale ? 'Last known' : sample.sensorValid === false ? 'Sensor error' : 'Measured'} · ${stamp.age} · `,time);
      } else detail.textContent='Waiting for a reading';
      tile.append(heading,data,detail);
      return tile;
    }));
  }
  async function refresh() {
    if(disposed || busy)return;
    busy=true;retry.disabled=true;clearTimeout(timer);
    controller=new AbortController();
    try {
      const devices=await api.publicReadings(controller.signal);
      if(disposed)return;
      lastRows=devices;
      paint(false);retry.hidden=true;
      const message=devices.length?'Public temperature and humidity. No account needed.':'No public sensor readings are available yet.';
      if(status.textContent!==message)status.textContent=message;
    } catch {
      if(disposed)return;
      paint(true);retry.hidden=false;
      const message=publicReadingsUnavailable(lastRows.some(r=>r.sample));
      if(status.textContent!==message)status.textContent=message;
    } finally {
      if(!disposed){busy=false;retry.disabled=false;timer=setTimeout(refresh,15000);}
    }
  }
  retry.addEventListener('click',refresh);
  refresh();
  return ()=>{disposed=true;controller?.abort();clearTimeout(timer);};
}
