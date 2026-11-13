# Live dashboard workspace

The authenticated dashboard adopts the former simulator layout: dynamic summary tiles, per-node temperature/humidity cards, temperature trends, Auto/Manual controls, a manual-mode output switch, threshold dialogs, session activity and the assistant entry point. Registration and persisted temperature/humidity history remain available below the cards.

## Data and control behavior

- All device lists, current readings, commands, acknowledgments and persisted history use the existing authenticated API. There is no simulation import in the application entry point and no fabricated home-page readings. The old `#/demo` route redirects to `#/dashboard`.
- Card trends contain at most 30 distinct measurement timestamps observed during this visit, not every sensor transmission. Polling remains 15 seconds; pending commands use the existing faster check. Stored history remains separately refreshable and distinguishes live and recovered readings. Time gaps over 30 seconds are not connected.
- Output switches reflect reported telemetry, not the last requested command. Switch to Manual before using the output switch. Auto/Manual and atomic threshold commands retain request IDs, same-request retry and acknowledgment tracking.
- Pause stops dashboard polling, not the hardware. Controls are disabled while paused. Refresh resumes polling. Open settings dialogs are not replaced by the automatic poll. A measurement-age guard also runs immediately before sending a command.
- Session activity records observations and requests during the current page visit; it is not a durable audit log. Account/API failures clear the cards, trends, summary and activity. Logout unmounts the workspace and clears command tracking.
- Legacy gateway identifiers in stored records remain unchanged. Legacy data is labeled “Test source” rather than being presented as physical measurements. No AWS data is deleted or relabeled in storage.

## Validation

Run `npm ci`, `npm test`, `npm run build`, and `npx oxlint src tests`.

DOM checks use jsdom 26 installed outside the application dependency tree:

```bash
npm install --prefix /tmp/mis-dom-tools jsdom@26 --no-save
for test in tests/*-dom.mjs; do
  JSDOM_PATH=/tmp/mis-dom-tools/node_modules/jsdom node "$test" || exit 1
done
```

These are local fixture/API-stub checks, not live AWS or physical hardware results. The browser preview was unreachable from the available browser, so actual desktop/mobile visual validation remains pending. jsdom tests stub native dialog open/close only; native focus trapping still needs the browser check below.

## Deployment and acceptance

Merge into the existing Amplify deployment branch `codex/cognito-account-access` and let Amplify rebuild. No backend stack or IoT policy update is required.

After deployment, sign in and check:

1. Both physical nodes show their gateway, actual measurement time and current readings. Trends grow only as new measurement timestamps arrive.
2. Settings opens, Tab stays within the native dialog, Escape closes it, and focus returns to its settings button. Save both thresholds and verify acknowledgment plus reported values.
3. Switch one node to Manual, change its output, and confirm only that physical node changes. An uncertain response must not be described as applied.
4. Pause disables controls; Refresh resumes. Stale or unavailable readings disable controls and remain explicitly labeled.
5. Check history, registration and assistant access. Sign out and verify readings disappear; an unassigned account sees no device data.
6. Inspect cards and settings at 390px, 768px and desktop widths for overflow and readable controls.

The simulated source modules/tests are retained as developer fixtures but are no longer imported or routed by the production application. Existing recovery history and source identifiers remain available for audit.
