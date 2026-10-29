import "./styles.css";
import { account, getAuthSession } from "./auth.js";
import { createDemoStore } from "./demo.js";
import { mountAssistant } from "./components/assistant.js";
import { temperatureChart } from "./components/chart.js";

import { createDeviceApi } from './device-api.js';
import { mountRecovery } from './components/recovery.js';
import { mountLiveDashboard } from './components/live-dashboard.js';
const deviceApi = createDeviceApi(getAuthSession);
let disposeLive;
const commandTracking = new Map();
let accountWasSignedIn = false;
const store = createDemoStore();
const assistant = mountAssistant(deviceApi);
const main = document.querySelector("#main-content");
const navigation = document.querySelector("#main-navigation");
const menu = document.querySelector("#menu-button");
const dialog = document.querySelector("#settings-dialog");
let route = "/";
let toastTimer;
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const clock = (timestamp) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

menu.addEventListener("click", () => {
  const open = navigation.classList.toggle("open");
  menu.setAttribute("aria-expanded", String(open));
});
navigation.addEventListener("click", (event) => {
  // Close even when a user selects the route they are already viewing.
  const link = event.target.closest("a");
  if (!link) return;
  navigation.classList.remove("open");
  menu.setAttribute("aria-expanded", "false");
  // Selecting the current route emits no hashchange; do not leave keyboard
  // focus on a link inside the now-hidden mobile navigation.
  if (link.hash === location.hash) main.focus({ preventScroll: true });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("open")) {
    navigation.classList.remove("open");
    menu.setAttribute("aria-expanded", "false");
    menu.focus();
  }
});
document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener("hashchange", () => renderRoute(true));

function toast(message) {
  const target = document.querySelector("#toast");
  clearTimeout(toastTimer);
  target.textContent = message;
  target.hidden = false;
  toastTimer = setTimeout(() => {
    target.hidden = true;
  }, 4500);
}

function renderRoute(focus = false) {
  disposeLive?.(); disposeLive = null;
  if (dialog.open) dialog.close();
  route = location.hash.slice(1) || "/";
  navigation.classList.remove("open");
  menu.setAttribute("aria-expanded", "false");
  document.querySelectorAll("[data-route]").forEach((link) => {
    if (link.dataset.route === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const pages = {
    "/": renderHome,
    "/dashboard": () => { disposeLive = mountLiveDashboard(main, deviceApi, commandTracking); },
    "/demo": renderDashboard,
    "/admin": renderSystem,
    "/references": renderResources,
    "/login": renderLogin,
    "/assistant": renderAssistantPage,
  };
  (pages[route] ?? renderNotFound)();
  const titles = {
    "/": "Overview",
    "/dashboard": "Dashboard",
    "/demo": "Simulator",
    "/admin": "System",
    "/references": "Resources",
    "/login": "Log in",
    "/assistant": "Assistant",
  };
  document.title = `${titles[route] ?? "Page not found"} · Make It Smart`;
  main
    .querySelectorAll("[data-open-assistant]")
    .forEach((button) => button.addEventListener("click", assistant.open));
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function renderHome() {
  main.innerHTML = `
    <section class="hero"><div class="hero-grid container">
      <div class="hero-copy"><p class="eyebrow"><span></span> SENSE. CONNECT. CONTROL.</p>
        <h1>Small sensors.<br>Big <span class="gradient-text">possibilities.</span></h1>
        <p class="hero-description">Bring the physical world into focus. Explore two sensor nodes, intelligent controls, and a clearer view of your connected environment.</p>
        <div class="hero-actions"><a class="button button-primary" href="#/dashboard">Explore the dashboard <span aria-hidden="true">↗</span></a><button class="button button-ghost" data-open-assistant>Meet your assistant <span aria-hidden="true">✦</span></button></div>
        <div class="hero-footnote"><span class="status-dot"></span> Try it now with simulated device data</div>
      </div>
      <div class="system-scene" aria-label="Illustration: two BLE sensor nodes connect to an ESP-WROOM-32 gateway and an AWS cloud destination. Connection is simulated.">
        <div class="scene-grid" aria-hidden="true"></div><div class="scene-orbit orbit-one" aria-hidden="true"></div><div class="scene-orbit orbit-two" aria-hidden="true"></div>
        <div class="scene-heading"><span>YOUR CONNECTED WORLD</span><span class="scene-tag">DEMO</span></div>
        <div class="scene-cloud"><span aria-hidden="true">☁</span><div>AWS Cloud<small>Planned connection</small></div></div>
        <div class="scene-link cloud-link" aria-hidden="true"></div>
        <div class="scene-gateway"><span class="chip-icon" aria-hidden="true">▦</span><strong>ESP-WROOM-32</strong><small>THE CONNECTION POINT</small><span class="gateway-pips" aria-hidden="true">● ● ●</span></div>
        <div class="scene-link node-link-one" aria-hidden="true"></div><div class="scene-link node-link-two" aria-hidden="true"></div>
        <div class="scene-node scene-node-one"><div><span class="status-dot"></span> NODE 01 <span>BLE</span></div><strong><span data-hero-temp="node-01">23.8</span><small>°C</small></strong><p>Temperature sensor</p><div class="mini-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
        <div class="scene-node scene-node-two"><div><span class="status-dot"></span> NODE 02 <span>BLE</span></div><strong><span data-hero-temp="node-02">27.2</span><small>°C</small></strong><p>Temperature sensor</p><div class="mini-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
        <span class="scene-caption">BLE → Wi-Fi → MQTT over TLS</span>
      </div>
    </div></section>
    <div class="project-strip"><div class="container strip-content"><span><b>02</b> sensor nodes</span><span><b>01</b> gateway</span><span><b>05 s</b> demo sampling</span><span><b>100%</b> plain HTML, CSS & JS</span></div></div>
    <section class="container section-space"><div class="section-header"><div><p class="eyebrow dark-eyebrow">FROM SIGNAL TO ACTION</p><h2>A little hardware.<br>A whole lot of connection.</h2></div><p>Follow a reading from the sensor to the screen. Each part has a purpose; every node stays individually addressable.</p></div>
      <div class="feature-grid">
        <article class="feature-card"><span class="feature-number">01 / SENSE</span><div class="feature-graphic sensor-graphic" aria-hidden="true">◉<span></span><span></span></div><h3>Know your environment.</h3><p>Two Nano 33 BLE nodes measure temperature and humidity, with independent output states.</p><a href="#/dashboard">Explore the readings <span aria-hidden="true">↗</span></a></article>
        <article class="feature-card"><span class="feature-number">02 / CONNECT</span><div class="feature-graphic connect-graphic" aria-hidden="true"><i></i><i></i><i></i><b>↗</b></div><h3>Keep the story connected.</h3><p>The planned gateway bridges BLE and Wi-Fi, with offline buffering to preserve original timestamps.</p><a href="#/admin">See the system <span aria-hidden="true">↗</span></a></article>
        <article class="feature-card"><span class="feature-number">03 / CONTROL</span><div class="feature-graphic control-graphic" aria-hidden="true"><span></span><span></span></div><h3>Make the right adjustment.</h3><p>Explore automatic thresholds and manual controls for each node in the interactive simulator.</p><a href="#/demo">Try the controls <span aria-hidden="true">↗</span></a></article>
      </div>
    </section>
    <section class="container"><div class="assistant-promo"><div><p class="eyebrow">A LITTLE HELP, ALWAYS CLOSE</p><h2>Your devices.<br>In plain language.</h2><p>Ask about either node, compare their readings, or check an output. Your read-only guide is one click away on every page.</p><button class="button button-light" data-open-assistant>Ask Smart Assistant <span aria-hidden="true">✦</span></button></div><div class="sample-conversation"><p class="sample-question">What’s happening with both nodes?</p><p class="sample-answer"><span aria-hidden="true">✦</span> Let’s look at their temperature, humidity, operating mode, and output.</p><small>Illustrative conversation · Sign in to ask about your AWS devices</small></div></div></section>
    <section class="container section-space"><div class="section-header"><div><p class="eyebrow dark-eyebrow">BUILT TOGETHER</p><h2>The people behind the signals.</h2></div><p>A University of Arizona student project connecting embedded systems, cloud services, and the web.</p></div>
      <div class="team-grid"><article><span>01</span><h3>Qusai Almustafa</h3><b>ECE 513 · Cloud & web application</b><p>AWS backend, interface development, and integration testing.</p></article><article><span>02</span><h3>Jerald Matthew Ocaya</h3><b>ECE 513</b><p>Specific contribution details will be added after team confirmation.</p></article><article><span>03</span><h3>Rocco A Pelano</h3><b>ECE 413</b><p>Specific contribution details will be added after team confirmation.</p></article></div>
    </section>`;
  updateReadings();
}

function pageHeader(kicker, title, description, actions = "") {
  return `<header class="page-header"><div><p class="eyebrow dark-eyebrow">${kicker}</p><h1>${title}</h1><p>${description}</p></div><div class="page-actions">${actions}</div></header>`;
}
function renderDashboard() {
  const { nodes } = store.snapshot();
  main.innerHTML = `<div class="container dashboard-container">${pageHeader("YOUR SENSOR WORKSPACE", "A clearer view of every node.", "Explore the simulator. Changes affect this browser session only.", '<button class="button button-subtle" id="pause-demo">Pause simulation</button><button class="button button-primary" id="refresh-devices">Refresh readings ↻</button>')}
    <div class="summary-grid"><div><span class="status-dot"></span><strong>2 nodes</strong><small>Simulated devices</small></div><div><span class="summary-symbol">◷</span><strong id="simulation-status">Every 5 seconds</strong><small>Demo sampling</small></div><div><span class="summary-symbol">▦</span><strong>gw-mock</strong><small>Simulated gateway</small></div><div><span class="summary-symbol">↗</span><strong>us-east-2</strong><small>Target AWS region</small></div></div>
    <div class="dashboard-section-heading"><h2>Device overview <span>02</span></h2><span class="meta">Current session · °C / % RH</span></div>
    <section class="device-grid" aria-label="Simulated devices">${nodes.map(deviceCard).join("")}</section>
    <div class="dashboard-bottom"><section class="card activity-card"><div class="dashboard-section-heading"><h2>Session activity</h2><span class="pill">LOCAL DEMO</span></div><ul id="activity-list"></ul></section><section class="insight-card"><span class="insight-icon" aria-hidden="true">✦</span><h2>Curious about a reading?</h2><p>The assistant reads your assigned nodes from AWS after sign-in. This local demo is separate from its source data.</p><button class="button button-subtle" data-open-assistant>Ask about your nodes ↗</button></section></div>
    <p class="workspace-note">This demo does not validate real hardware, AWS device connectivity or offline recovery.</p></div>`;
  main
    .querySelector("#pause-demo")
    .addEventListener("click", () => store.setPaused(!store.snapshot().paused));
  main.querySelector("#refresh-devices").addEventListener("click", () => {
    store.tick();
    toast("Simulated readings refreshed.");
  });
  main.querySelectorAll("[data-command]").forEach((button) =>
    button.addEventListener("click", async () => {
      const node = store
        .snapshot()
        .nodes.find((item) => item.deviceId === button.dataset.device);
      const action = button.dataset.command;
      const changes =
        action === "toggle"
          ? { output: node.output === "on" ? "off" : "on" }
          : { mode: action };
      try {
        await store.command(node.deviceId, changes);
        toast(`${node.deviceId}: simulated command acknowledged.`);
      } catch (error) {
        toast(error.message);
      }
    }),
  );
  main
    .querySelectorAll("[data-settings]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        openSettings(button.dataset.settings),
      ),
    );
  updateReadings();
}

function deviceCard(node) {
  return `<article class="device-card" data-node="${node.deviceId}"><header><div class="device-title"><span class="device-icon" aria-hidden="true">◉</span><div><h2>${node.name}</h2><p>${node.deviceId} <span>· Nano 33 BLE</span></p></div></div><button class="icon-button settings-button" data-settings="${node.deviceId}" aria-label="Settings for ${node.deviceId}">⚙</button></header>
    <div class="device-status"><span class="pill"><span class="status-dot"></span>SIMULATED</span><span class="node-output"></span></div>
    <div class="metrics"><div><span class="metric-label">Temperature</span><strong><span class="temperature"></span><small>°C</small></strong><span class="metric-caption">Ambient temperature</span></div><div><span class="metric-label">Humidity</span><strong><span class="humidity"></span><small>%</small></strong><span class="metric-caption">Relative humidity</span></div></div>
    <div class="chart-title"><span>TEMPERATURE TREND</span><span>Last 30 samples</span></div><div class="chart-container"></div>
    <div class="node-control"><div><strong>Operating mode</strong><p>Automatic follows your thresholds</p></div><div class="segmented-control" role="group" aria-label="Mode for ${node.deviceId}"><button data-command="auto" data-device="${node.deviceId}">Auto</button><button data-command="manual" data-device="${node.deviceId}">Manual</button></div></div>
    <div class="node-control"><div><strong>Output control</strong><p class="output-help">Available in manual mode</p></div><button class="output-toggle" data-command="toggle" data-device="${node.deviceId}" aria-label="Toggle output for ${node.deviceId}" role="switch" aria-checked="false"><span></span></button></div>
    <div class="threshold-summary"></div><p class="command-status" role="status" aria-live="polite"></p><footer class="node-footer"><span>Session sample</span><time class="sample-time"></time></footer></article>`;
}

function updateReadings() {
  const { nodes, paused, activity } = store.snapshot();
  for (const node of nodes) {
    const hero = main.querySelector(`[data-hero-temp="${node.deviceId}"]`);
    if (hero) hero.textContent = node.temperatureC.toFixed(1);
    const card = main.querySelector(`[data-node="${node.deviceId}"]`);
    if (!card) continue;
    card.querySelector(".temperature").textContent =
      node.temperatureC.toFixed(1);
    card.querySelector(".humidity").textContent = node.humidityPct.toFixed(1);
    card.querySelector(".node-output").textContent =
      `Output ${node.output.toUpperCase()}`;
    card
      .querySelector(".node-output")
      .classList.toggle("is-on", node.output === "on");
    card.querySelector(".chart-container").innerHTML = temperatureChart(
      node.history,
    );
    card.querySelector(".threshold-summary").textContent =
      `Auto threshold: ≥ ${node.tempThresholdC}°C or ≥ ${node.humidityThresholdPct}% RH`;
    const time = card.querySelector(".sample-time");
    time.textContent = clock(node.updatedAt);
    time.dateTime = new Date(node.updatedAt).toISOString();
    const status = card.querySelector(".command-status");
    const statusText = node.pending
      ? "Waiting for simulated acknowledgment…"
      : "Simulated state acknowledged";
    if (status.textContent !== statusText) status.textContent = statusText;
    card.querySelector("[data-settings]").disabled = node.pending;
    card.querySelectorAll("[data-command]").forEach((button) => {
      const action = button.dataset.command;
      button.disabled =
        node.pending || (action === "toggle" && node.mode !== "manual");
      if (action === "toggle")
        button.setAttribute("aria-checked", String(node.output === "on"));
      else button.setAttribute("aria-pressed", String(node.mode === action));
    });
    card.querySelector(".output-help").textContent =
      node.mode === "manual"
        ? "Change this node only"
        : "Switch to manual to control";
  }
  const pause = main.querySelector("#pause-demo");
  if (pause) {
    pause.textContent = paused ? "Resume simulation" : "Pause simulation";
    pause.setAttribute("aria-pressed", String(paused));
  }
  const refresh = main.querySelector("#refresh-devices");
  if (refresh) refresh.disabled = paused;
  const status = main.querySelector("#simulation-status");
  if (status) status.textContent = paused ? "Paused" : "Every 5 seconds";
  const list = main.querySelector("#activity-list");
  if (list)
    list.innerHTML = activity
      .map(
        (item) =>
          `<li><span class="activity-dot"></span><p>${escapeHtml(item.message)}</p><time>${clock(item.ts)}</time></li>`,
      )
      .join("");
}

function openSettings(id) {
  const node = store.snapshot().nodes.find((item) => item.deviceId === id);
  dialog.innerHTML = `<form id="settings-form"><header><div><p class="eyebrow dark-eyebrow">${id}</p><h2 id="settings-title">Automatic control settings</h2></div><button type="button" class="icon-button" id="close-settings" aria-label="Close settings">×</button></header><p>In automatic mode, the output turns on when either threshold is reached.</p>
    <label for="temperature-threshold">Temperature threshold (°C)</label><input id="temperature-threshold" type="number" min="10" max="40" step="0.1" value="${node.tempThresholdC}" required><small>10–40°C</small>
    <label for="humidity-threshold">Humidity threshold (% RH)</label><input id="humidity-threshold" type="number" min="10" max="95" step="0.1" value="${node.humidityThresholdPct}" required><small>10–95% RH</small>
    <p id="settings-error" role="status"></p><footer><button type="button" class="button button-subtle" id="cancel-settings">Cancel</button><button type="submit" class="button button-primary">Save demo settings</button></footer></form>`;
  dialog
    .querySelector("#close-settings")
    .addEventListener("click", () => dialog.close());
  dialog
    .querySelector("#cancel-settings")
    .addEventListener("click", () => dialog.close());
  dialog.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submittedForm = event.currentTarget;
    const submit = event.submitter;
    submit.disabled = true;
    try {
      await store.command(id, {
        tempThresholdC: Number(
          dialog.querySelector("#temperature-threshold").value,
        ),
        humidityThresholdPct: Number(
          dialog.querySelector("#humidity-threshold").value,
        ),
      });
      if (submittedForm.isConnected) dialog.close();
      toast(`${id}: demo thresholds updated.`);
    } catch (error) {
      if (submittedForm.isConnected) {
        submittedForm.querySelector("#settings-error").textContent = error.message;
      }
    } finally {
      submit.disabled = false;
    }
  });
  dialog.showModal();
}

function renderSystem() {
  main.innerHTML = `<div class="container section-space">${pageHeader("HOW IT FITS TOGETHER", "One system. Independent nodes.", "Architecture and integration status for the Make It Smart project.")}
    <section class="card"><h2>From sensor to screen</h2><div class="architecture-grid"><article><span>01</span><h3>Sensor nodes</h3><p>2 × Nano 33 BLE<br>Temperature · Humidity · LED</p><b>BLE</b></article><article><span>02</span><h3>Gateway</h3><p>ESP32-S3 required<br>Physical integration pending</p><b>MQTT over TLS</b></article><article><span>03</span><h3>AWS backend</h3><p>IoT Core · DynamoDB<br>Lambda · API Gateway</p><b>HTTPS</b></article><article><span>04</span><h3>Web application</h3><p>Cognito authentication<br>Dashboard · Read-only LLM</p><b>Target architecture</b></article></div></section>
    <section class="card integration-card"><h2>What this version connects</h2><div class="table-container" tabindex="0" role="region" aria-label="System capabilities; scroll to view all columns"><table><thead><tr><th>Capability</th><th>This website</th></tr></thead><tbody><tr><td>Device readings</td><td>AWS dashboard; source and freshness shown</td></tr><tr><td>Device controls</td><td><span class="pill">Authenticated commands; gateway acknowledgment</span></td></tr><tr><td>Account access</td><td>Cognito sign-in connected</td></tr><tr><td>Device ownership</td><td>Enforced by API; private claim-code registration</td></tr><tr><td>AWS commands</td><td>Commands enabled after API stack update</td></tr><tr><td>Five-minute offline recovery</td><td>Requires gateway and AWS verification</td></tr><tr><td>Assistant</td><td>Bedrock assistant implemented; live answer validation pending</td></tr></tbody></table></div></section>
    <section class="card integration-card" id="recovery-panel"></section></div>`;
  disposeLive = mountRecovery(main.querySelector("#recovery-panel"), deviceApi);
}
function renderLogin() {
  main.innerHTML = `<div class="container login-layout"><section class="login-intro"><p class="eyebrow dark-eyebrow">YOUR CONNECTED WORKSPACE</p><h1>Smart starts<br>with a connection.</h1><p>Sign in or create your project account. View your assigned device readings after signing in.</p><div class="login-orbit" aria-hidden="true">✦</div></section><section class="card login-card" id="account-panel"></section></div>`;
  account.mount(document.querySelector('#account-panel'));
}
function renderResources() {
  const resources = [
    [
      "Web platform",
      "MDN Web Docs",
      "https://developer.mozilla.org/",
      "HTML, CSS, JavaScript, accessibility, and browser APIs.",
    ],
    [
      "Build tools",
      "Vite",
      "https://vite.dev/",
      "Local development and production bundling.",
    ],
    [
      "Design inspiration",
      "React Bits",
      "https://reactbits.dev/",
      "Visual inspiration for motion. No React Bits components or code included.",
    ],
    [
      "Cloud services",
      "AWS IoT Core",
      "https://docs.aws.amazon.com/iot/",
      "Planned MQTT connection, rules, and gateway identities.",
    ],
    [
      "Data & API",
      "AWS documentation",
      "https://docs.aws.amazon.com/",
      "DynamoDB, Lambda, and API Gateway integration.",
    ],
    [
      "Accounts",
      "Amazon Cognito",
      "https://docs.aws.amazon.com/cognito/",
      "Account registration and login, with access tokens and server-side device ownership checks.",
    ],
  ];
  main.innerHTML = `<div class="container section-space">${pageHeader("THE BUILDING BLOCKS", "Resources & acknowledgments.", "The tools, documentation, and design references behind this project.")}
    <section class="resource-grid">${resources.map(([category, name, url, desc]) => `<a class="resource-card" href="${url}" target="_blank" rel="noreferrer"><span class="eyebrow dark-eyebrow">${category}</span><h2>${name} ↗</h2><p>${desc}</p></a>`).join("")}</section>
    <section class="card integration-card"><p><a href="https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.html" target="_blank" rel="noreferrer">Amazon Nova documentation</a> · <a href="https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html" target="_blank" rel="noreferrer">Amazon Bedrock Converse API</a></p><h2>AI usage disclosure</h2><p>ChatGPT/Codex assisted with planning, code generation, troubleshooting, automated tests, AWS deployment instructions, and documentation across the web and cloud components. The team performs deployment, integration testing, hardware assembly, and final review, and must be able to explain the submitted code.</p><p>The read-only assistant uses Amazon Nova Micro through Amazon Bedrock. Its backend retrieves the signed-in user’s authorized latest device records before each question. The model receives no login token or claim code and has no tools or device-control permissions. It does not retrieve history or predict future measurements. Generated answers should be checked against the displayed source snapshot.</p><p>Typography uses system fonts. Interface illustrations and charts are CSS and SVG; no stock imagery or external font service is required.</p></section></div>`;
}
function renderAssistantPage() {
  main.innerHTML = `<div class="container section-space">${pageHeader("YOUR READ-ONLY DEVICE GUIDE", "A little clarity, on demand.", "Sign in and ask about the latest AWS temperature, humidity, mode, or output of your assigned nodes.")}<section class="assistant-promo"><div><h2>Always within reach.</h2><p>The assistant retrieves a fresh snapshot for each independent question. Sign-in changes clear the conversation. Try “Status of both nodes.”</p><button class="button button-light" data-open-assistant>Open Smart Assistant ✦</button></div><div class="assistant-promo-symbol" aria-hidden="true">✦</div></section></div>`;
}
function renderNotFound() {
  main.innerHTML = `<div class="container section-space"><section class="card"><p class="eyebrow dark-eyebrow">404</p><h1>This signal went off course.</h1><p>The requested page does not exist.</p><a class="button button-primary" href="#/">Back to overview ↗</a></section></div>`;
}
store.subscribe(updateReadings);
setInterval(() => {
  if (!document.hidden) store.tick();
}, 5000);
renderRoute();

document.addEventListener('accountchange', (event) => {
  document.querySelector('.nav-login').textContent = event.detail.signedIn ? 'My account ↗' : 'Log in ↗';
  if (!event.detail.signedIn) commandTracking.clear();
  if (route === '/dashboard' && accountWasSignedIn !== event.detail.signedIn) renderRoute();
  accountWasSignedIn = event.detail.signedIn;
});
window.addEventListener('focus', () => account.checkSession());
account.checkSession();


