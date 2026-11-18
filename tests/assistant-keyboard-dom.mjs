import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mountAssistant } from "../src/components/assistant.js";
import { renderHistory } from "../src/components/history.js";
import { mountRecovery } from "../src/components/recovery.js";

const { JSDOM } = createRequire(import.meta.url)(process.env.JSDOM_PATH || "jsdom");
const dom = new JSDOM('<main><button id="open">Open assistant</button><button id="other">Other page control</button><div id="history"></div><div id="recovery"></div></main>');
globalThis.document = dom.window.document;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
let resolve, reject, calls = 0;
const assistant = mountAssistant({ ask: () => {
  calls++;
  return new Promise((yes, no) => { resolve = yes; reject = no; });
} });
const opener = document.querySelector("#open");
const other = document.querySelector("#other");
const panel = document.querySelector("#assistant-panel");
const input = document.querySelector("#assistant-input");
const form = document.querySelector(".assistant-form");
const launcher = document.querySelector(".assistant-launcher");
const prompt = document.querySelector(".assistant-prompts button");
const send = form.querySelector("button");
const close = document.querySelector("#assistant-close");
const submit = () => {
  input.value = "Status of both nodes";
  form.dispatchEvent(new dom.window.Event("submit", { cancelable: true }));
};
const answer = { answer: "Sample response", model: "test", retrievedAt: 1000, sources: [] };

opener.focus(); assistant.open();
assert.equal(document.activeElement, input);
assert.equal(panel.hidden, false);
assert.equal(launcher.getAttribute("aria-expanded"), "true");
input.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
assert.equal(panel.hidden, true);
assert.equal(document.activeElement, opener);

assistant.open(); prompt.focus(); prompt.click();
assert.equal(document.activeElement, input);
assert.equal(form.getAttribute("aria-busy"), "true");
assert.equal(send.disabled, true);
assert.equal(prompt.disabled, true);
assert.equal(close.disabled, false);
submit();
assert.equal(calls, 1);
other.focus();
assert.equal(panel.hidden, true);
assert.equal(launcher.getAttribute("aria-expanded"), "false");
resolve(answer); await tick();
assert.equal(document.activeElement, other, "Late answer must not pull focus away from the page");
assert.equal(panel.hidden, true);
assert.equal(send.disabled, false);

opener.focus(); assistant.open(); submit();
close.focus(); close.click();
assert.equal(document.activeElement, opener);
reject(new Error("Unavailable")); await tick();
assert.equal(document.activeElement, opener, "Late error must not steal focus after close");

assistant.open(); submit();
close.focus(); resolve(answer); await tick();
assert.equal(document.activeElement, close, "Completion must not interrupt keyboard navigation inside the panel");
submit();
document.dispatchEvent(new dom.window.Event("accountchange"));
assert.equal(send.disabled, false);
assert.equal(form.getAttribute("aria-busy"), "false");
resolve(answer); await tick();
assert.equal(document.querySelector('[role="log"]').textContent, "");

opener.focus(); assistant.open(); opener.remove(); close.click();
assert.equal(document.activeElement, launcher, "Removed route opener falls back to the launcher");
assert.equal(document.querySelector('[role="log"]').tabIndex, 0);
assert.equal(panel.tabIndex, 0);

const history = document.querySelector("#history");
history.innerHTML = renderHistory({ points: [{ deviceId: "node-01", ts: 1000, source: "live", gatewayId: "gw-mock", readings: { temperatureC: 20, humidityPct: 45 } }], start: 0, end: 2000, truncated: false });
history.querySelector("details").open = true;
const historyScroll = history.querySelector('[role="region"]');
assert.equal(historyScroll.tabIndex, 0);
assert.match(historyScroll.getAttribute("aria-label"), /Historical readings/);
historyScroll.focus(); assert.equal(document.activeElement, historyScroll);
const dispose = mountRecovery(document.querySelector("#recovery"), { recovery: async () => ({ records: [
  { gatewayId:'gw-01',batchId:'test-batch',part:1,parts:1,processedAt:1000 }
], nextToken: null, fetchedAt: 2000 }) });
await tick();
document.querySelector('#recovery details').open=true;
const recoveryScroll = document.querySelector('#recovery [role="region"]');
assert.equal(recoveryScroll.tabIndex, 0);
assert.match(recoveryScroll.getAttribute("aria-label"), /Recovery parts for gw-01/);
recoveryScroll.focus(); assert.equal(document.activeElement, recoveryScroll);
dispose();
console.log("PASS assistant open/Escape/restore, async focus preservation, busy controls, account reset and keyboard-focusable tables");
