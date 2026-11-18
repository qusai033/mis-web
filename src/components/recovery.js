import { calendarFields, readCalendar } from './date-range.js';
const escape = (value) =>
  String(value ?? "Unavailable").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const date = (value) =>
  Number.isFinite(value) &&
  value > 0 &&
  !Number.isNaN(new Date(value).getTime())
    ? new Date(value).toLocaleString()
    : "Unavailable";

export function recoveryRows(records) {
  return records
    .map(
      (r) =>
        `<tr><td>${escape(r.batchId)}<br><small>Part ${escape(r.part)} of ${escape(r.parts)}</small></td><td>${escape(r.gatewayId)}${r.gatewayId === "gw-mock" ? "<br><small>Test source</small>" : ""}</td><td>${escape(date(r.outageStart))}<br>to ${escape(date(r.outageEnd))}</td><td>${escape(r.accepted)}</td><td>${escape(r.recordedRejections)}${r.rejectionsMayBeTruncated ? "+" : ""}</td><td>${escape(r.droppedCount)}</td><td>${escape(date(r.uploadedAt))}</td><td>${escape(date(r.processedAt))}</td></tr>`,
    )
    .join("");
}

const partNumber = value => Number.isSafeInteger(value) && value > 0;
const recordFields = ['part','parts','outageStart','outageEnd','accepted','recordedRejections',
  'rejectionsMayBeTruncated','droppedCount','uploadedAt','processedAt'];

export function groupRecovery(records) {
  const groups = new Map();
  for (const row of records) {
    const identified = !!(row.gatewayId && row.batchId);
    const key = JSON.stringify(identified ? [row.gatewayId,row.batchId] : ['unidentified',groups.size]);
    if (!groups.has(key)) groups.set(key,{key,identified,gatewayId:row.gatewayId,batchId:row.batchId,entries:new Map()});
    const signature=JSON.stringify(recordFields.map(field=>row[field]));
    groups.get(key).entries.set(signature,row);
  }
  return [...groups.values()].map(({entries,...group})=>{
    const rows=[...entries.values()].sort((a,b)=>(a.part ?? Infinity)-(b.part ?? Infinity) ||
      (b.processedAt ?? 0)-(a.processedAt ?? 0));
    const observed=new Set(rows.map(r=>r.part).filter(partNumber));
    const declarations=new Set(rows.map(r=>r.parts));
    const declared=rows[0].parts;
    const expected=partNumber(declared) && declarations.size===1 ? declared : null;
    const partConflict=rows.length!==observed.size || (expected!==null && [...observed].some(p=>p>expected));
    const intervalKnown=rows.every(r=>date(r.outageStart)!=='Unavailable' && date(r.outageEnd)!=='Unavailable' && r.outageStart<=r.outageEnd);
    const intervalConflict=new Set(rows.map(r=>JSON.stringify([r.outageStart,r.outageEnd]))).size>1;
    const accepted=rows.reduce((sum,r)=>sum+(Number.isSafeInteger(r.accepted) && r.accepted>=0 ? r.accepted : NaN),0);
    return {...group,rows,observed:observed.size,expected,partConflict,intervalConflict,
      outage:intervalKnown && !intervalConflict ? [rows[0].outageStart,rows[0].outageEnd] : null,
      accepted: !partConflict && Number.isSafeInteger(accepted) ? accepted : null,
      lastProcessed:Math.max(...rows.map(r=>r.processedAt || 0))};
  }).sort((a,b)=>b.lastProcessed-a.lastProcessed);
}

function renderBatch(batch, open) {
  const {observed,expected,partConflict,intervalConflict,outage,identified}=batch;
  const status=!identified ? 'Batch or gateway ID unavailable.' :
    expected===null || partConflict || intervalConflict ? 'Inconsistent or incomplete metadata; completeness unknown.' :
    observed===expected ? 'All declared parts observed.' :
    `${expected-observed} not seen in loaded results.`;
  const interval=outage ? `${date(outage[0])} to ${date(outage[1])}` :
    intervalConflict ? 'Inconsistent outage intervals' : 'Outage interval unavailable';
  const partLabel=`${observed} of ${expected ?? 'unknown'} parts observed`;
  const title=`${batch.gatewayId || 'Unknown gateway'} · ${batch.batchId || 'Unknown batch'}`;
  return `<details class="recovery-batch" data-batch="${escape(batch.key)}" ${open?'open':''}>
    <summary><strong>${escape(title)}</strong><span class="recovery-part-count">${escape(partLabel)}</span>
      <span class="recovery-batch-info">${escape(interval)} · ${batch.accepted ?? 'Unavailable'} accepted in observed parts. ${escape(status)}${batch.gatewayId==='gw-mock'?' Test source.':''}</span></summary>
    <div class="table-container" tabindex="0" role="region" aria-label="Recovery parts for ${escape(title)}; scroll to view all columns">
      <table class="recovery-table"><caption>Processed recovery parts</caption><thead><tr><th scope="col">Batch / part</th><th scope="col">Gateway</th><th scope="col">Outage interval</th><th scope="col">Accepted</th><th scope="col">Recorded rejections</th><th scope="col">Reported dropped</th><th scope="col">Uploaded</th><th scope="col">Processed</th></tr></thead><tbody>${recoveryRows(batch.rows)}</tbody></table>
    </div></details>`;
}

export function mountRecovery(root, api) {
  root.innerHTML = `<h2>Recovery uploads</h2><p>Administrator-only records from AWS, grouped by gateway and outage batch.</p>
    <fieldset data-recovery-calendar><legend>Filter by processing date · local time</legend>${calendarFields}
    <label>Gateway<select data-recovery-gateway><option value="">All gateways</option><option>gw-01</option><option>gw-mock</option></select></label></fieldset>
    <div class="recovery-actions"><button type="button" class="button button-subtle" data-refresh>Refresh logs</button><button type="button" class="button button-subtle" data-clear-calendar>Clear filters</button><button type="button" class="button button-subtle" data-more hidden>Load more</button></div>
    <p role="status" aria-live="polite"></p><p class="recovery-note">Parts may be outside the selected dates, on another page, or still arriving. Observed parts do not prove a physical test passed. Rejection counts marked + may be capped. Dropped counts can repeat across parts and are shown per part only.</p>
    <div data-recovery-batches></div>`;
  const refresh = root.querySelector("[data-refresh]"),
    more = root.querySelector("[data-more]");
  const status = root.querySelector('[role="status"]'),
    batches = root.querySelector("[data-recovery-batches]");
  let disposed = false,
    busy = false,
    generation = 0,
    controller,
    token = null,
    pages = 0, range;
  const records = [],
    seenTokens = new Set();
  function clear() {
    generation++;
    controller?.abort();
    records.length=0;
    seenTokens.clear();
    token = null;
    pages = 0;
    range = undefined;
    busy = false;
    batches.replaceChildren();
    more.hidden = true;
    refresh.disabled = false;
    more.disabled = false;
  }
  const calendar = root.querySelector('[data-recovery-calendar]');
  async function load(reset) {
    if (disposed || (busy && !reset)) return;
    if (reset) {
      clear();
      const hasFilter=[...calendar.querySelectorAll('input,select')].some(el=>el.value);
      try { if(hasFilter) range={...readCalendar(calendar),gateway:calendar.querySelector('select').value}; }
      catch(error) { status.textContent=error.message;return; }
    }
    busy = true;
    refresh.disabled = true;
    more.disabled = true;
    const current = generation;
    controller = new AbortController();
    status.textContent = "Loading recovery records…";
    try {
      const result = await api.recovery(token, controller.signal, range);
      if (disposed || current !== generation) return;
      if (!Array.isArray(result.records))
        throw new Error("Invalid recovery response. Refresh to retry.");
      if (result.nextToken && seenTokens.has(result.nextToken))
        throw new Error(
          "Pagination stopped repeating results. Refresh to retry.",
        );
      records.push(...result.records);
      token = result.nextToken;
      pages++;
      if (token) seenTokens.add(token);
      const open=new Set([...batches.querySelectorAll('details[open]')].map(d=>d.dataset.batch));
      const groups=groupRecovery(records);
      batches.innerHTML=groups.map(group=>renderBatch(group,open.has(group.key))).join('');
      more.hidden = !token || pages >= 10;
      status.textContent =
        `${groups.length} outage batch(es) loaded. ` +
        (token
          ? pages >= 10
            ? "Display limit reached (10 pages). Results are partial."
            : "Partial results: load more to continue."
          : (range ? "Calendar read complete; new uploads may arrive after these reads." : "Scan finished; new uploads may arrive after these reads.")) +
        ` Last read: ${date(result.fetchedAt)}.`;
    } catch (error) {
      if (disposed || current !== generation) return;
      clear();
      status.textContent =
        error.status === 401
          ? "Sign in to view recovery logs."
          : error.status === 403
            ? "Administrator access required. Your account can still use its assigned-device dashboard."
            : [400,422].includes(error.status) ? error.message : "Unable to load recovery logs. Refresh to retry.";
    } finally {
      if (!disposed && current === generation) {
        busy = false;
        refresh.disabled = false;
        more.disabled = false;
      }
    }
  }
  const onAccount = (event) => {
    clear();
    if (event.detail?.signedIn) load(true);
    else status.textContent = "Sign in to view recovery logs.";
  };
  refresh.addEventListener("click", () => load(true));
  more.addEventListener("click", () => load(false));
  root.querySelector("[data-clear-calendar]").addEventListener("click", () => {
    calendar.querySelectorAll("input,select").forEach(el => { el.value = ""; });
    load(true);
  });
  document.addEventListener("accountchange", onAccount);
  load(true);
  return () => {
    disposed = true;
    clear();
    document.removeEventListener("accountchange", onAccount);
  };
}

