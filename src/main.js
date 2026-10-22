import './styles.css';

const main = document.querySelector('#main-content');
const menuButton = document.querySelector('#menu-button');
const navigation = document.querySelector('#main-navigation');

const devices = {
  'node-01': {
    deviceId: 'node-01',
    gatewayId: 'gw-mock',
    temperatureC: 23.8,
    humidityPct: 41.2,
    mode: 'auto',
    output: 'off',
    tempThresholdC: 26,
    humidityThresholdPct: 60,
    updatedAt: Date.now(),
  },

  'node-02': {
    deviceId: 'node-02',
    gatewayId: 'gw-mock',
    temperatureC: 27.2,
    humidityPct: 54.5,
    mode: 'auto',
    output: 'on',
    tempThresholdC: 26,
    humidityThresholdPct: 60,
    updatedAt: Date.now(),
  },
};

let sensorTimer = null;

menuButton.addEventListener('click', () => {
  const isOpen = navigation.classList.toggle('open');

  menuButton.setAttribute(
    'aria-expanded',
    String(isOpen),
  );
});

window.addEventListener('hashchange', renderRoute);

window.addEventListener('DOMContentLoaded', renderRoute);

function currentRoute() {
  const hash = window.location.hash.replace('#', '');

  return hash || '/';
}

function setActiveNavigation(route) {
  document.querySelectorAll('[data-route]').forEach((link) => {
    link.classList.toggle(
      'active',
      link.dataset.route === route,
    );
  });

  navigation.classList.remove('open');
  menuButton.setAttribute('aria-expanded', 'false');
}

function stopSensorUpdates() {
  if (sensorTimer !== null) {
    window.clearInterval(sensorTimer);
    sensorTimer = null;
  }
}

function renderRoute() {
  stopSensorUpdates();

  const route = currentRoute();

  setActiveNavigation(route);

  switch (route) {
    case '/':
      renderHome();
      break;

    case '/dashboard':
      renderDashboard();
      break;

    case '/assistant':
      renderAssistant();
      break;

    case '/admin':
      renderAdmin();
      break;

    case '/references':
      renderReferences();
      break;

    case '/login':
      renderLogin();
      break;

    default:
      renderNotFound();
  }

  main.focus();
}

function renderHome() {
  main.innerHTML = `
    <section class="hero">
      <div class="hero-content">
        <h1>Make It Smart</h1>

        <p>
          A secure IoT system for sensing temperature and humidity,
          controlling individual outputs, recovering offline readings,
          and displaying device status through a responsive website.
        </p>
      </div>
    </section>

    <div class="container">
      <section class="grid" aria-label="Project features">
        <article class="card">
          <h2>Sense</h2>

          <p>
            Two Arduino Nano 33 BLE nodes collect temperature and
            humidity readings.
          </p>
        </article>

        <article class="card">
          <h2>Connect</h2>

          <p>
            An ESP32-S3 gateway receives BLE data and sends it to
            AWS IoT Core using MQTT over TLS.
          </p>
        </article>

        <article class="card">
          <h2>Control</h2>

          <p>
            Each node supports automatic behavior and isolated
            manual output commands.
          </p>
        </article>
      </section>

      <section class="card" style="margin-top: 1.25rem">
        <h2>System Architecture</h2>

        <div class="architecture-flow">
          <span class="architecture-item">Nano node-01</span>
          <span class="architecture-item">Nano node-02</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">BLE</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">ESP32-S3</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">MQTT/TLS</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">AWS IoT Core</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">DynamoDB</span>
          <span class="architecture-arrow">→</span>
          <span class="architecture-item">HTTPS Web App</span>
        </div>
      </section>

      <section style="margin-top: 2rem">
        <h2>Team Contributions</h2>

        <div class="grid">
          <article class="card">
            <h3>Cloud and Web</h3>

            <p>
              AWS IoT Core, DynamoDB, Lambda, API Gateway,
              Cognito, frontend, and integration testing.
            </p>
          </article>

          <article class="card">
            <h3>ESP32-S3 Gateway</h3>

            <p>
              BLE central, Wi-Fi, MQTT over TLS, command routing,
              and offline data buffering.
            </p>
          </article>

          <article class="card">
            <h3>Sensor Nodes</h3>

            <p>
              Sensor reading, BLE communication, automatic control,
              and LED output behavior.
            </p>
          </article>
        </div>
      </section>
    </div>
  `;
}

function renderDashboard() {
  main.innerHTML = `
    <div class="container">
      <div class="dashboard-header">
        <div>
          <h1 class="page-heading">Device Dashboard</h1>

          <p class="page-description">
            Latest reported readings and states for each registered node.
          </p>
        </div>

        <button
          id="refresh-devices"
          class="button"
          type="button"
        >
          Refresh
        </button>
      </div>

      <div
        id="dashboard-message"
        role="status"
        aria-live="polite"
      ></div>

      <section
        id="device-grid"
        class="grid"
        aria-label="Registered devices"
      ></section>
    </div>
  `;

  document
    .querySelector('#refresh-devices')
    .addEventListener('click', () => {
      updateSensorValues();
      renderDeviceCards();
      showDashboardMessage('Device readings refreshed.');
    });

  renderDeviceCards();

  sensorTimer = window.setInterval(() => {
    updateSensorValues();
    renderDeviceCards();
  }, 5000);
}

function renderDeviceCards() {
  const grid = document.querySelector('#device-grid');

  if (!grid) {
    return;
  }

  grid.innerHTML = Object.values(devices)
    .map(deviceCardHtml)
    .join('');

  grid.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', handleDeviceAction);
  });
}

function deviceCardHtml(device) {
  return `
    <article class="card">
      <div class="dashboard-header">
        <div>
          <h2>${device.deviceId}</h2>
          <span class="meta">${device.gatewayId}</span>
        </div>

        <span class="badge badge-${device.output}">
          Output ${device.output}
        </span>
      </div>

      <div class="metrics">
        <div class="metric">
          <span class="metric-label">Temperature</span>

          <span class="metric-value">
            ${device.temperatureC.toFixed(1)}°C
          </span>
        </div>

        <div class="metric">
          <span class="metric-label">Humidity</span>

          <span class="metric-value">
            ${device.humidityPct.toFixed(1)}%
          </span>
        </div>
      </div>

      <div class="status-row">
        <span class="badge badge-${device.mode}">
          ${device.mode} mode
        </span>

        <span class="meta">
          Updated ${new Date(device.updatedAt).toLocaleTimeString()}
        </span>
      </div>

      <p class="meta">
        Thresholds:
        ${device.tempThresholdC}°C /
        ${device.humidityThresholdPct}%
      </p>

      <div class="button-row">
        <button
          class="button"
          type="button"
          data-device="${device.deviceId}"
          data-action="auto"
          ${device.mode === 'auto' ? 'disabled' : ''}
        >
          Automatic
        </button>

        <button
          class="button"
          type="button"
          data-device="${device.deviceId}"
          data-action="manual"
          ${device.mode === 'manual' ? 'disabled' : ''}
        >
          Manual
        </button>

        <button
          class="button button-primary"
          type="button"
          data-device="${device.deviceId}"
          data-action="toggle"
        >
          Turn ${device.output === 'on' ? 'Off' : 'On'}
        </button>
      </div>
    </article>
  `;
}

function handleDeviceAction(event) {
  const deviceId = event.currentTarget.dataset.device;
  const action = event.currentTarget.dataset.action;
  const device = devices[deviceId];

  if (!device) {
    showDashboardMessage(
      'The selected device was not found.',
      'error',
    );

    return;
  }

  if (action === 'auto') {
    device.mode = 'auto';
    applyAutomaticControl(device);
  }

  if (action === 'manual') {
    device.mode = 'manual';
  }

  if (action === 'toggle') {
    device.mode = 'manual';
    device.output = device.output === 'on' ? 'off' : 'on';
  }

  device.updatedAt = Date.now();

  renderDeviceCards();

  showDashboardMessage(
    `${deviceId} reported mode ${device.mode} and output ${device.output}.`,
    'success',
  );
}

function updateSensorValues() {
  Object.values(devices).forEach((device) => {
    device.temperatureC = limit(
      device.temperatureC + randomChange(0.3),
      10,
      40,
    );

    device.humidityPct = limit(
      device.humidityPct + randomChange(0.8),
      10,
      95,
    );

    applyAutomaticControl(device);
    device.updatedAt = Date.now();
  });
}

function applyAutomaticControl(device) {
  if (device.mode !== 'auto') {
    return;
  }

  const thresholdReached =
    device.temperatureC >= device.tempThresholdC ||
    device.humidityPct >= device.humidityThresholdPct;

  device.output = thresholdReached ? 'on' : 'off';
}

function randomChange(maximum) {
  return (Math.random() * maximum * 2) - maximum;
}

function limit(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function showDashboardMessage(message, type = 'info') {
  const target = document.querySelector('#dashboard-message');

  if (!target) {
    return;
  }

  target.className = `alert alert-${type}`;
  target.textContent = message;
}

function renderAssistant() {
  main.innerHTML = `
    <div class="container">
      <h1 class="page-heading">Device Assistant</h1>

      <p class="page-description">
        This interface is read-only. Device changes must be made
        from the authenticated Dashboard controls.
      </p>

      <section
        id="chat-window"
        class="card chat-window"
        aria-label="Assistant conversation"
        aria-live="polite"
      >
        <div class="chat-message chat-assistant">
          Ask about node-01 or node-02. For example:
          “What is the temperature on node-01?”
        </div>
      </section>

      <form id="assistant-form" class="chat-form">
        <div class="form-group">
          <label for="assistant-question">
            Question
          </label>

          <input
            id="assistant-question"
            class="form-control"
            type="text"
            maxlength="500"
            placeholder="Ask about node-01 or node-02"
            required
          >
        </div>

        <button class="button button-primary" type="submit">
          Ask
        </button>
      </form>
    </div>
  `;

  document
    .querySelector('#assistant-form')
    .addEventListener('submit', handleAssistantQuestion);
}

function handleAssistantQuestion(event) {
  event.preventDefault();

  const input = document.querySelector('#assistant-question');
  const question = input.value.trim();

  if (!question) {
    return;
  }

  addChatMessage(question, 'user');
  input.value = '';

  const answer = answerDeviceQuestion(question);

  window.setTimeout(() => {
    addChatMessage(answer, 'assistant');
  }, 400);
}

function answerDeviceQuestion(question) {
  const normalized = question.toLowerCase();

  const selectedDevice = Object.values(devices).find((device) =>
    normalized.includes(device.deviceId),
  );

  if (!selectedDevice) {
    return 'Please identify node-01 or node-02 in your question.';
  }

  const supportedQuestion =
    normalized.includes('temperature') ||
    normalized.includes('humidity') ||
    normalized.includes('mode') ||
    normalized.includes('output') ||
    normalized.includes('state') ||
    normalized.includes('status') ||
    normalized.includes('led');

  if (!supportedQuestion) {
    return `The available readings for ${selectedDevice.deviceId} do not support an answer to that question.`;
  }

  return `${selectedDevice.deviceId} reports ${selectedDevice.temperatureC.toFixed(1)}°C and ${selectedDevice.humidityPct.toFixed(1)}% humidity. It is in ${selectedDevice.mode} mode, and its output is ${selectedDevice.output}.`;
}

function addChatMessage(message, role) {
  const chatWindow = document.querySelector('#chat-window');
  const messageElement = document.createElement('div');

  messageElement.className =
    `chat-message chat-${role}`;

  messageElement.textContent = message;

  chatWindow.append(messageElement);
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

function renderAdmin() {
  main.innerHTML = `
    <div class="container">
      <h1 class="page-heading">Administration</h1>

      <p class="page-description">
        Device registration and offline recovery information.
      </p>

      <section class="card">
        <h2>Device Registry</h2>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Gateway</th>
                <th>Status</th>
                <th>Owner</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td>node-01</td>
                <td>gw-mock</td>
                <td>Claimed</td>
                <td>Current user</td>
              </tr>

              <tr>
                <td>node-02</td>
                <td>gw-mock</td>
                <td>Claimed</td>
                <td>Current user</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card" style="margin-top: 1.25rem">
        <h2>Offline Recovery Logs</h2>

        <div class="table-container">
          <table class="data-table">
            <thead>
              <tr>
                <th>Gateway</th>
                <th>Batch</th>
                <th>Accepted</th>
                <th>Dropped</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td>gw-mock</td>
                <td>Example</td>
                <td>24</td>
                <td>0</td>
                <td>Completed</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

function renderReferences() {
  main.innerHTML = `
    <div class="container">
      <h1 class="page-heading">References</h1>

      <p class="page-description">
        APIs, libraries, services, and external resources used by
        this project.
      </p>

      <section class="card">
        <h2>Project Resources</h2>

        <ul>
          <li>
            <a href="https://developer.mozilla.org/" target="_blank" rel="noreferrer">
              MDN Web Docs
            </a>
          </li>

          <li>
            <a href="https://vite.dev/" target="_blank" rel="noreferrer">
              Vite
            </a>
          </li>

          <li>
            <a href="https://docs.aws.amazon.com/iot/" target="_blank" rel="noreferrer">
              AWS IoT Core
            </a>
          </li>

          <li>
            <a href="https://docs.aws.amazon.com/dynamodb/" target="_blank" rel="noreferrer">
              Amazon DynamoDB
            </a>
          </li>

          <li>
            <a href="https://docs.aws.amazon.com/cognito/" target="_blank" rel="noreferrer">
              Amazon Cognito
            </a>
          </li>

          <li>
            <a href="https://docs.aws.amazon.com/lambda/" target="_blank" rel="noreferrer">
              AWS Lambda
            </a>
          </li>
        </ul>
      </section>

      <section class="card" style="margin-top: 1.25rem">
        <h2>AI Tool Usage</h2>

        <p>
          AI tools assisted with architecture planning, starter code,
          troubleshooting, and documentation. Team members reviewed,
          tested, and modified generated material before using it.
        </p>
      </section>
    </div>
  `;
}

function renderLogin() {
  main.innerHTML = `
    <div class="container">
      <section class="card form-card">
        <h1>Log in</h1>

        <div class="alert alert-info">
          The next step will connect this plain HTML form to the
          existing Amazon Cognito user pool.
        </div>

        <form id="login-form">
          <div class="form-group">
            <label for="email">Email address</label>

            <input
              id="email"
              class="form-control"
              type="email"
              autocomplete="username"
              required
            >
          </div>

          <div class="form-group" style="margin-top: 1rem">
            <label for="password">Password</label>

            <input
              id="password"
              class="form-control"
              type="password"
              autocomplete="current-password"
              required
            >
          </div>

          <button
            class="button button-primary"
            type="submit"
            style="margin-top: 1rem"
          >
            Log in
          </button>
        </form>
      </section>
    </div>
  `;

  document
    .querySelector('#login-form')
    .addEventListener('submit', (event) => {
      event.preventDefault();

      window.alert(
        'Cognito will be connected in the next step.',
      );
    });
}

function renderNotFound() {
  main.innerHTML = `
    <div class="container">
      <section class="card">
        <h1>Page not found</h1>

        <p>
          The requested page does not exist.
        </p>

        <a class="button button-primary" href="#/">
          Return home
        </a>
      </section>
    </div>
  `;
}
