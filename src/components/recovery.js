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

export function mountRecovery(root, api) {
  root.innerHTML = `<h2>Recovery uploads</h2><p>Administrator-only records from AWS. Each row is one processed upload part, including test batches.</p>
    <fieldset data-recovery-calendar><legend>Filter by processing date · local time</legend>${calendarFields}
    <label>Gateway<select data-recovery-gateway><option value="">All gateways</option><option>gw-01</option><option>gw-mock</option></select></label></fieldset>
    <div class="recovery-actions"><button type="button" class="button button-subtle" data-refresh>Refresh logs</button><button type="button" class="button button-subtle" data-clear-calendar>Clear filters</button><button type="button" class="button button-subtle" data-more hidden>Load more</button></div>
    <p role="status" aria-live="polite"></p><p class="recovery-note">Calendar results are ordered newest first by processing time. Without a date filter, only loaded pages are sorted. A log row does not prove all parts arrived or that the five-minute hardware test passed. Recorded rejections may be capped at 50; reported dropped counts can repeat across parts and must not be summed.</p>
    <div class="table-container" tabindex="0" role="region" aria-label="Recovery uploads; scroll to view all columns"><table class="recovery-table"><caption>Processed recovery parts</caption><thead><tr><th scope="col">Batch / part</th><th scope="col">Gateway</th><th scope="col">Outage interval</th><th scope="col">Accepted</th><th scope="col">Recorded rejections</th><th scope="col">Reported dropped</th><th scope="col">Uploaded</th><th scope="col">Processed</th></tr></thead><tbody></tbody></table></div>`;
  const refresh = root.querySelector("[data-refresh]"),
    more = root.querySelector("[data-more]");
  const status = root.querySelector('[role="status"]'),
    body = root.querySelector("tbody");
  let disposed = false,
    busy = false,
    generation = 0,
    controller,
    token = null,
    pages = 0, range;
  const records = new Map(),
    seenTokens = new Set();
  function clear() {
    generation++;
    controller?.abort();
    records.clear();
    seenTokens.clear();
    token = null;
    pages = 0;
    range = undefined;
    busy = false;
    body.replaceChildren();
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
      for (const row of result.records)
        records.set(JSON.stringify([row.batchId, row.part]), row);
      token = result.nextToken;
      pages++;
      if (token) seenTokens.add(token);
      body.innerHTML = recoveryRows(
        [...records.values()].sort(
          (a, b) => (b.processedAt || 0) - (a.processedAt || 0),
        ),
      );
      more.hidden = !token || pages >= 10;
      status.textContent =
        `${records.size} upload parts loaded. ` +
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

