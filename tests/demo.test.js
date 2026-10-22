import test from "node:test";
import assert from "node:assert/strict";
import { createDemoStore, answerDemoQuestion } from "../src/demo.js";

test("commands wait for acknowledgment and affect only the addressed node", async () => {
  const store = createDemoStore({ now: () => 1000, random: () => 0.5 });
  const before = store.snapshot().nodes;
  let acknowledge;
  const pending = store.command(
    "node-01",
    { mode: "manual", output: "on" },
    () =>
      new Promise((resolve) => {
        acknowledge = resolve;
      }),
  );
  const waiting = store.snapshot().nodes;
  assert.equal(waiting[0].pending, true);
  assert.equal(waiting[0].mode, "auto");
  assert.equal(waiting[0].output, "off");
  assert.deepEqual(waiting[1], before[1]);
  await assert.rejects(store.command("node-01", { mode: "manual" }), /pending/);
  acknowledge();
  await pending;
  assert.equal(store.snapshot().nodes[0].output, "on");
  assert.equal(store.snapshot().nodes[0].pending, false);
  assert.deepEqual(store.snapshot().nodes[1], before[1]);
});

test("invalid commands cannot alter a device", async () => {
  const store = createDemoStore();
  for (const [id, changes] of [
    ["node-03", { mode: "manual" }],
    ["node-01", { output: "on" }],
    ["node-01", { mode: "bad" }],
    ["node-01", { tempThresholdC: NaN }],
    ["node-01", { humidityThresholdPct: 101 }],
    ["node-01", { deviceId: "node-02" }],
  ]) {
    await assert.rejects(store.command(id, changes));
  }
  assert.equal(store.snapshot().nodes[0].output, "off");
});

test("automatic mode evaluates thresholds; manual output survives sample updates", async () => {
  const store = createDemoStore({ random: () => 0.5 });
  await store.command("node-01", { tempThresholdC: 20 }, async () => {});
  assert.equal(store.snapshot().nodes[0].output, "on");
  await store.command(
    "node-01",
    { mode: "manual", output: "off" },
    async () => {},
  );
  store.tick();
  assert.equal(store.snapshot().nodes[0].output, "off");
  await store.command("node-01", { mode: "auto" }, async () => {});
  assert.equal(store.snapshot().nodes[0].output, "on");
});

test("sample history is real session history, bounded, paused, and immutable to callers", () => {
  const store = createDemoStore({ random: () => 0.5 });
  assert.equal(store.snapshot().nodes[0].history.length, 1);
  for (let i = 0; i < 40; i++) store.tick();
  assert.equal(store.snapshot().nodes[0].history.length, 30);
  store.setPaused(true);
  const before = store.snapshot().nodes;
  store.tick();
  assert.deepEqual(store.snapshot().nodes, before);
  before[0].temperatureC = 999;
  assert.notEqual(store.snapshot().nodes[0].temperatureC, 999);
});

test("assistant answers for both nodes but refuses controls and unsupported questions", () => {
  const store = createDemoStore();
  const before = store.snapshot();
  const response = answerDemoQuestion("Status of both nodes", before.nodes);
  assert.match(response, /node-01/);
  assert.match(response, /node-02/);
  assert.match(response, /Simulated/);
  assert.match(
    answerDemoQuestion("Turn node-01 output on", before.nodes),
    /No command was sent/,
  );
  assert.match(
    answerDemoQuestion("What is the battery of node-01?", before.nodes),
    /cannot answer/,
  );
  assert.match(
    answerDemoQuestion("Predict the temperature tomorrow", before.nodes),
    /cannot answer/,
  );
  assert.match(
    answerDemoQuestion("Status of node-99", before.nodes),
    /not present/,
  );
  assert.deepEqual(store.snapshot(), before);
});

test("failed simulated delivery clears pending without changing reported state", async () => {
  const store = createDemoStore();
  await assert.rejects(
    store.command("node-01", { mode: "manual" }, async () => {
      throw new Error("delivery failed");
    }),
  );
  assert.equal(store.snapshot().nodes[0].pending, false);
  assert.equal(store.snapshot().nodes[0].mode, "auto");
});
