import "./styles.css";
import { account, getAuthSession } from "./auth.js";
import { mountAssistant } from "./components/assistant.js";

import { createDeviceApi } from './device-api.js';
import { mountRecovery } from './components/recovery.js';
import { mountPublicPreview } from './components/public-preview.js';
import { mountLiveDashboard } from './components/live-dashboard.js';
const deviceApi = createDeviceApi(getAuthSession);
let disposeLive;
const commandTracking = new Map();
let accountWasSignedIn = false;
const assistant = mountAssistant(deviceApi, () => accountWasSignedIn);
const main = document.querySelector("#main-content");
const navigation = document.querySelector("#main-navigation");
const menu = document.querySelector("#menu-button");
let route = "/";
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

function renderRoute(focus = false) {
  disposeLive?.(); disposeLive = null;
  route = location.hash.slice(1) || "/";
  navigation.classList.remove("open");
  menu.setAttribute("aria-expanded", "false");
  document.querySelectorAll("[data-route]").forEach((link) => {
    if (link.dataset.route === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const pages = {
    "/": renderHome,
    "/dashboard": () => { disposeLive = mountLiveDashboard(main, deviceApi, commandTracking, accountWasSignedIn); },
    "/demo": () => { location.replace("#/dashboard"); },
    "/admin": renderSystem,
    "/references": renderResources,
    "/login": renderLogin,
    "/assistant": renderAssistantPage,
  };
  (pages[route] ?? renderNotFound)();
  const titles = {
    "/": "Overview",
    "/dashboard": "Dashboard",
    "/demo": "Dashboard",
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
        <div class="hero-footnote"><span class="status-dot"></span> Live temperature and humidity are public</div>
      </div>
      <div class="system-scene" aria-label="Illustration: two BLE sensor nodes connect to an ESP-WROOM-32 gateway and an AWS cloud destination. Architecture illustration.">
        <div class="scene-grid" aria-hidden="true"></div><div class="scene-orbit orbit-one" aria-hidden="true"></div><div class="scene-orbit orbit-two" aria-hidden="true"></div>
        <div class="scene-heading"><span>YOUR CONNECTED WORLD</span><span class="scene-tag">SYSTEM</span></div>
        <div class="scene-cloud"><span aria-hidden="true">☁</span><div>AWS Cloud<small>IoT Core</small></div></div>
        <div class="scene-link cloud-link" aria-hidden="true"></div>
        <div class="scene-gateway"><span class="chip-icon" aria-hidden="true">▦</span><strong>ESP-WROOM-32</strong><small>THE CONNECTION POINT</small><span class="gateway-pips" aria-hidden="true">● ● ●</span></div>
        <div class="scene-link node-link-one" aria-hidden="true"></div><div class="scene-link node-link-two" aria-hidden="true"></div>
        <div class="scene-node scene-node-one"><div><span class="status-dot"></span> NODE 01 <span>BLE</span></div><strong><span>01</span></strong><p>Temperature sensor</p><div class="mini-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
        <div class="scene-node scene-node-two"><div><span class="status-dot"></span> NODE 02 <span>BLE</span></div><strong><span>02</span></strong><p>Temperature sensor</p><div class="mini-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
        <span class="scene-caption">BLE → Wi-Fi → MQTT over TLS</span>
      </div>
    </div></section>
    <div class="container section-space" id="public-preview"></div>
    <div class="project-strip"><div class="container strip-content"><span><b>02</b> sensor nodes</span><span><b>01</b> gateway</span><span><b>05 s</b> sensor sampling</span></div></div>
    <section class="container section-space"><div class="section-header"><div><p class="eyebrow dark-eyebrow">FROM SIGNAL TO ACTION</p><h2>A little hardware.<br>A whole lot of connection.</h2></div><p>Follow a reading from the sensor to the screen. Each part has a purpose; every node stays individually addressable.</p></div>
      <div class="feature-grid">
        <article class="feature-card"><span class="feature-number">01 / SENSE</span><div class="feature-graphic sensor-graphic" aria-hidden="true">◉<span></span><span></span></div><h3>Know your environment.</h3><p>Two Nano 33 BLE nodes measure temperature and humidity every five seconds. In automatic mode, each node turns on its onboard LED when a valid reading reaches either threshold: 26 °C or 60% relative humidity by default.</p><a href="#/dashboard">Explore the readings <span aria-hidden="true">↗</span></a></article>
        <article class="feature-card"><span class="feature-number">02 / CONNECT</span><div class="feature-graphic connect-graphic" aria-hidden="true"><i></i><i></i><i></i><b>↗</b></div><h3>Keep the story connected.</h3><p>The gateway bridges BLE and Wi-Fi, with offline buffering to preserve original timestamps.</p><a href="#/admin">See the system <span aria-hidden="true">↗</span></a></article>
        <article class="feature-card"><span class="feature-number">03 / CONTROL</span><div class="feature-graphic control-graphic" aria-hidden="true"><span></span><span></span></div><h3>Make the right adjustment.</h3><p>Set automatic thresholds and control each assigned node from your dashboard.</p><a href="#/dashboard">Open device controls <span aria-hidden="true">↗</span></a></article>
      </div>
    </section>
    <section class="container"><div class="assistant-promo"><div><p class="eyebrow">A LITTLE HELP, ALWAYS CLOSE</p><h2>Your devices.<br>In plain language.</h2><p>Ask about either node, compare their readings, or check an output. Your read-only guide is one click away on every page.</p><button class="button button-light" data-open-assistant>Ask Smart Assistant <span aria-hidden="true">✦</span></button></div><div class="sample-conversation"><p class="sample-question">What’s happening with both nodes?</p><p class="sample-answer"><span aria-hidden="true">✦</span> Let’s look at their temperature, humidity, operating mode, and output.</p><small>Illustrative conversation · Sign in to ask about your AWS devices</small></div></div></section>
    <section class="container section-space"><div class="section-header"><div><p class="eyebrow dark-eyebrow">BUILT TOGETHER</p><h2>The people behind the signals.</h2></div><p>A University of Arizona student project connecting embedded systems, cloud services, and the web.</p></div>
      <div class="team-grid"><article><span>01</span><h3>Qusai Almustafa</h3><b>ECE 513 · Cloud & web application</b><p>AWS backend, interface development, and integration testing.</p></article><article><span>02</span><h3>Jerald Matthew Ocaya</h3><b>ECE 513 · Hardware</b><p>Hardware implementation and integration, including sensor nodes and the ESP32 gateway.</p></article><article><span>03</span><h3>Rocco A Pelano</h3><b>ECE 413 · Design & documentation</b><p>UI graphics, visual design, and project documentation.</p></article></div>
    </section>`;
  disposeLive = mountPublicPreview(main.querySelector("#public-preview"), deviceApi);
}

function pageHeader(kicker, title, description, actions = "") {
  return `<header class="page-header"><div><p class="eyebrow dark-eyebrow">${kicker}</p><h1>${title}</h1><p>${description}</p></div><div class="page-actions">${actions}</div></header>`;
}
function renderSystem() {
  main.innerHTML = `<div class="container section-space">${pageHeader("HOW IT FITS TOGETHER", "One system. Independent nodes.", "Architecture and integration status for the Make It Smart project.")}
    <section class="card"><h2>From sensor to screen</h2><div class="architecture-grid"><article><span>01</span><h3>Sensor nodes</h3><p>2 × Nano 33 BLE<br>Temperature · Humidity · LED</p><b>BLE</b></article><article><span>02</span><h3>Gateway</h3><p>ESP-WROOM-32<br>Physical pipeline demonstrated by the team</p><b>MQTT over TLS</b></article><article><span>03</span><h3>AWS backend</h3><p>IoT Core · DynamoDB<br>Lambda · API Gateway</p><b>HTTPS</b></article><article><span>04</span><h3>Web application</h3><p>Cognito authentication<br>Dashboard · Read-only LLM</p><b>System architecture</b></article></div></section>
    <section class="card integration-card"><h2>What this version connects</h2><div class="table-container" tabindex="0" role="region" aria-label="System capabilities; scroll to view all columns"><table><thead><tr><th>Capability</th><th>This website</th></tr></thead><tbody><tr><td>Device readings</td><td>AWS dashboard; source and freshness shown</td></tr><tr><td>Device controls</td><td><span class="pill">Authenticated commands; gateway acknowledgment</span></td></tr><tr><td>Account access</td><td>Cognito sign-in connected</td></tr><tr><td>Device ownership</td><td>Enforced by API; private claim-code registration</td></tr><tr><td>AWS commands</td><td>Authenticated commands with node acknowledgment</td></tr><tr><td>Five-minute offline recovery</td><td>Requires gateway and AWS verification</td></tr><tr><td>Assistant</td><td>Read-only answers from authorized device snapshots</td></tr></tbody></table></div></section>
    <section class="card integration-card" id="recovery-panel"></section></div>`;
  disposeLive = mountRecovery(main.querySelector("#recovery-panel"), deviceApi);
}
function renderLogin() {
  main.innerHTML = `<div class="container login-layout"><section class="login-intro"><p class="eyebrow dark-eyebrow">YOUR CONNECTED WORKSPACE</p><h1>Smart starts<br>with a connection.</h1><p>Sign in or create your project account. Everyone can view live readings. Sign in to chat or manage assigned nodes.</p><div class="login-orbit" aria-hidden="true">✦</div></section><section class="card login-card" id="account-panel"></section></div>`;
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
      "MQTT connection, rules, and gateway identities.",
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
    <section class="card integration-card"><p><a href="https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.html" target="_blank" rel="noreferrer">Amazon Nova documentation</a> · <a href="https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html" target="_blank" rel="noreferrer">Amazon Bedrock Converse API</a></p><h2>AI usage disclosure</h2><p>AI tools supported development through coding assistance, troubleshooting, and documentation organization.</p><p>The read-only assistant uses Amazon Nova Micro through Amazon Bedrock. Its backend retrieves public readings and the signed-in user’s assigned node state before each question. The model receives no login token or claim code and has no tools or device-control permissions. It does not retrieve history or predict future measurements. Generated answers should be checked against the displayed source snapshot.</p><p>Typography uses system fonts. Interface illustrations and charts are CSS and SVG; no stock imagery or external font service is required.</p></section></div>`;
}
function renderAssistantPage() {
  main.innerHTML = `<div class="container section-space">${pageHeader("YOUR READ-ONLY DEVICE GUIDE", "A little clarity, on demand.", "Sign in to ask about the latest public temperature and humidity, or the state of your assigned nodes.")}<section class="assistant-promo"><div><h2>Always within reach.</h2><p>The assistant retrieves a fresh snapshot for each independent question. Sign-in changes clear the conversation. Try “Status of both nodes.”</p><button class="button button-light" data-open-assistant>Open Smart Assistant ✦</button></div><div class="assistant-promo-symbol" aria-hidden="true">✦</div></section></div>`;
}
function renderNotFound() {
  main.innerHTML = `<div class="container section-space"><section class="card"><p class="eyebrow dark-eyebrow">404</p><h1>This signal went off course.</h1><p>The requested page does not exist.</p><a class="button button-primary" href="#/">Back to overview ↗</a></section></div>`;
}
renderRoute();

document.addEventListener('accountchange', (event) => {
  document.querySelector('.nav-login').textContent = event.detail.signedIn ? 'My account ↗' : 'Log in ↗';
  const changed = accountWasSignedIn !== event.detail.signedIn || event.detail.identityChanged;
  if (changed) commandTracking.clear();
  accountWasSignedIn = event.detail.signedIn;
  if ((route === '/dashboard' || route === '/admin') && changed) renderRoute();
});
window.addEventListener('focus', () => account.checkSession());
account.checkSession();



