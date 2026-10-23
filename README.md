# Make It Smart

University of Arizona student IoT project: two Nano 33 BLE sensor nodes, an ESP-WROOM-32 gateway, and a web interface. Target AWS region: **us-east-2 (Ohio)**.

## Current version

This is an interactive **browser-only demonstration**, built with plain HTML, CSS, JavaScript modules, and Vite. It contains no React or JSX.

- Responsive Arizona-inspired overview with CSS system illustration and motion.
- Two independently controlled simulated nodes, automatic thresholds, pending acknowledgment feedback, and settings dialogs.
- Temperature charts built from up to 30 samples collected during the current session; pause/resume and manual refresh.
- A floating, read-only assistant on every route; its conversation survives navigation but resets on reload. Responses are generated locally, not by an LLM.
- System status, team contributions, references, and an explicit account-integration placeholder.
- Keyboard navigation, native modal focus handling, and reduced-motion support.

**No AWS data, hardware commands, account registration, sign-in, admin operations, or recovery validation are performed by this version.** All controls are explicitly labeled as simulated. No credentials are collected. Missing team member names must be completed before submission.

## Run and check

Use a Node.js version supported by the existing Vite dependency (Node 22.12+ or a supported newer LTS).

```bash
npm ci
npm run dev
npm run test
npm run lint
npm run build
```

The build output is `dist/`. Keep the existing Amplify build setup and deploy this branch as a preview before merging it into the production branch. No new Amplify environment variables are required for the demo. Existing VITE_* settings are not read by this version.

Routes: `#/`, `#/dashboard`, `#/admin` (system overview), `#/assistant`, `#/references`, and `#/login` (integration notice). Hash routes work with static hosting.

## Code map

| File                          | Responsibility                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `src/main.js`                 | Routing, pages, event handlers, settings, incremental dashboard updates          |
| `src/styles.css`              | Responsive design, CSS illustrations, animations, reduced motion                 |
| `src/demo.js`                 | Isolated device simulation, validated commands, read-only demo answers           |
| `src/components/assistant.js` | Persistent non-modal assistant and conversation UI                               |
| `src/components/chart.js`     | Sample-derived SVG temperature charts                                            |
| `tests/demo.test.js`          | Command isolation, acknowledgment, validation, history, and assistant boundaries |

Simulation state is kept in memory. A reload starts a new session. Sampling pauses while the browser tab is hidden; this is not offline recovery. The mode and output only change when the simulated acknowledgment completes. Manual output commands are rejected in automatic mode. Threshold logic turns the output on if either threshold is reached.

## Remaining AWS integration

1. Connect the existing Cognito pool in us-east-2 for registration, confirmation, sign-in, sign-out, and password reset.
2. Implement authenticated API Gateway/Lambda endpoints with server-side ownership and administrator checks. The current demo does not supply these endpoints.
3. Replace the simulator with an API adapter reading actual device state. Command acceptance must remain distinct from reported device acknowledgment.
4. Retrieve history and recovery logs from DynamoDB; verify the five-minute gateway outage against both devices and original timestamps.
5. Retrieve authorized device context in a backend assistant endpoint, then call the chosen LLM. The assistant must remain unable to publish commands.
6. Complete team names, hardware documentation, end-to-end tests, and AI-use disclosure.

Never place gateway private keys, certificates, AWS secret keys, or LLM keys in frontend code, VITE_* variables, or the repository. Frontend environment variables are public build inputs.

## Sources and AI usage

See the Resources page for MDN, Vite, AWS documentation, and React Bits (visual inspiration only; no component code imported). CSS/SVG illustrations use no external image or font service. ChatGPT assisted with planning, troubleshooting, code, and tests. The October 22, 2026 UI update requires team review and adaptation before course submission.

## Hardware and AWS handoff

The `firmware/` folder contains DHT11 firmware for two Nano 33 BLE nodes and an ESP-WROOM-32 gateway. The `aws/` folder provides a read-only account audit, planned certificate provisioning, guarded gateway cutover, command smoke tests, and recovery evidence queries.

Start with [Hardware setup](docs/HARDWARE_SETUP.md), [AWS setup](docs/AWS_SETUP.md), and the [submission checklist](docs/SUBMISSION_CHECKLIST.md). This package preserves the deployed demo; Cognito, live API, and LLM integration remain separate work.
