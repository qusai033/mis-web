import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mountAssistant } from "../src/components/assistant.js";
const { JSDOM } = createRequire(import.meta.url)(
  process.env.JSDOM_PATH || "jsdom",
);
const dom = new JSDOM("<main></main>");
globalThis.document = dom.window.document;
const tick = () => new Promise((r) => setTimeout(r, 0));
let calls = 0,
  resolve,
  reject,
  signal;
mountAssistant({
  ask: (_question, s) => {
    calls++;
    signal = s;
    return new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
  },
});
const input = document.querySelector("#assistant-input");
const form = document.querySelector(".assistant-form");
const log = document.querySelector('[role="log"]');
const submit = () => {
  input.value = "Status of both nodes";
  form.dispatchEvent(new dom.window.Event("submit", { cancelable: true }));
};
submit();
submit();
assert.equal(calls, 1);
resolve({
  answer: "<img src=x onerror=alert(1)>",
  model: "Amazon Nova Micro",
  retrievedAt: 100000,
  sources: [
    {
      deviceId: "node-01",
      simulated: true,
      stale: true,
      reason: "old_reading",
      temperatureC: 23,
      humidityPct: 45,
      measuredAt: 90000,
    },
  ],
});
await tick();
assert.match(log.textContent, /<img/);
assert.equal(log.querySelector("img"), null);
assert.match(log.textContent, /node-01: Test source; STALE/);
assert.match(log.textContent, /23 °C/);
submit();
document.dispatchEvent(new dom.window.Event("accountchange"));
assert.equal(signal.aborted, true);
assert.equal(log.textContent, "");
resolve({ answer: "old account answer" });
await tick();
assert.equal(log.textContent, "");
submit();
reject(new Error("Model unavailable"));
await tick();
assert.match(log.textContent, /Model unavailable/);
assert.equal(log.textContent.includes("23 °C"), false);
assert.equal(log.textContent.includes("old account"), false);
console.log(
  "PASS assistant duplicate guard, plain-text rendering, source display, account-change abort and no fallback",
);

