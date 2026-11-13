// Browser-only simulator. These values never represent an AWS connection.
export function createDemoStore({ now = Date.now, random = Math.random } = {}) {
  const nodes = [
    {
      deviceId: "node-01",
      name: "Sensor node 01",
      temperatureC: 23.8,
      humidityPct: 41.2,
      output: "off",
    },
    {
      deviceId: "node-02",
      name: "Sensor node 02",
      temperatureC: 27.2,
      humidityPct: 54.5,
      output: "on",
    },
  ].map((node) => ({
    ...node,
    gatewayId: "gw-mock",
    mode: "auto",
    tempThresholdC: 26,
    humidityThresholdPct: 60,
    updatedAt: now(),
    history: [],
    pending: false,
  }));
  let paused = false;
  const listeners = new Set();
  const activity = [];
  const automatic = (node) => {
    if (node.mode === "auto")
      node.output =
        node.temperatureC >= node.tempThresholdC ||
        node.humidityPct >= node.humidityThresholdPct
          ? "on"
          : "off";
  };
  function sample(node) {
    node.history.push({ ts: node.updatedAt, value: node.temperatureC });
    if (node.history.length > 30) node.history.shift();
  }
  nodes.forEach(sample);
  const emit = () => listeners.forEach((fn) => fn());
  function log(message) {
    activity.unshift({ message, ts: now() });
    activity.splice(8);
  }
  log("Demo session started. Two simulated nodes available.");
  return {
    snapshot: () => structuredClone({ nodes, paused, activity }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    tick() {
      if (paused) return;
      nodes.forEach((node) => {
        node.temperatureC = Math.max(
          10,
          Math.min(40, node.temperatureC + (random() - 0.5) * 0.6),
        );
        node.humidityPct = Math.max(
          10,
          Math.min(95, node.humidityPct + (random() - 0.5) * 1.6),
        );
        node.updatedAt = now();
        automatic(node);
        sample(node);
      });
      emit();
    },
    setPaused(value) {
      paused = Boolean(value);
      log(paused ? "Simulation paused." : "Simulation resumed.");
      emit();
    },
    // Delayed acknowledgment lets the UI distinguish pending from reported state.
    async command(
      id,
      changes,
      wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ) {
      const node = nodes.find((item) => item.deviceId === id);
      if (!node) throw new Error("Unknown device.");
      if (node.pending)
        throw new Error("Wait for the pending command to finish.");
      const keys = Object.keys(changes);
      if (
        !keys.length ||
        keys.some(
          (key) =>
            ![
              "mode",
              "output",
              "tempThresholdC",
              "humidityThresholdPct",
            ].includes(key),
        )
      ) {
        throw new Error("Unsupported command.");
      }
      if (
        changes.mode !== undefined &&
        !["auto", "manual"].includes(changes.mode)
      )
        throw new Error("Invalid mode.");
      if (
        changes.output !== undefined &&
        !["on", "off"].includes(changes.output)
      )
        throw new Error("Invalid output.");
      for (const [key, min, max] of [
        ["tempThresholdC", 10, 40],
        ["humidityThresholdPct", 10, 95],
      ]) {
        if (
          changes[key] !== undefined &&
          (!Number.isFinite(changes[key]) ||
            changes[key] < min ||
            changes[key] > max)
        ) {
          throw new Error("Threshold is outside the supported range.");
        }
      }
      if (
        changes.output !== undefined &&
        (changes.mode ?? node.mode) !== "manual"
      ) {
        throw new Error("Switch to manual mode before changing the output.");
      }
      node.pending = true;
      emit();
      try {
        await wait(700);
        Object.assign(node, changes);
        automatic(node);
        node.updatedAt = now();
        log(
          `${id} acknowledged simulated command: ${node.mode}, output ${node.output}.`,
        );
      } finally {
        node.pending = false;
        emit();
      }
    },
  };
}

// Deliberately limited, read-only demo responder, not an LLM or a command parser.
export function answerDemoQuestion(question, nodes) {
  const text = question.toLowerCase();
  if (
    /\b(turn|toggle|switch|set|change|enable|disable|activate|deactivate|start|stop)\b/.test(
      text,
    )
  ) {
    return "I am read-only. Use the Dashboard controls to change a simulated device. No command was sent.";
  }
  if (
    /\b(tomorrow|yesterday|predict|forecast|why|cause|battery|voltage|weather|safe|safety|average)\b/.test(
      text,
    )
  ) {
    return "The available demo readings cannot answer that question. I only have the current temperature, humidity, mode, and output state.";
  }
  const ids = text.match(/node-\d+/g) ?? [];
  if (ids.some((id) => !nodes.some((node) => node.deviceId === id)))
    return "That device is not present in this demo.";
  if (
    !/\b(temperature|humidity|mode|output|state|status|led|hotter|warmer|both|devices|nodes|readings)\b/.test(
      text,
    )
  ) {
    return "I can summarize the demo temperature, humidity, mode, and output for node-01, node-02, or both. Other questions need data I do not have.";
  }
  const selected = ids.length
    ? nodes.filter((node) => ids.includes(node.deviceId))
    : nodes;
  return (
    "Simulated readings — not AWS data:\n" +
    selected
      .map(
        (node) =>
          `${node.deviceId}: ${node.temperatureC.toFixed(1)}°C, ${node.humidityPct.toFixed(1)}% humidity; ${node.mode} mode; output ${node.output}. Sampled ${new Date(node.updatedAt).toLocaleTimeString()}.`,
      )
      .join("\n")
  );
}
