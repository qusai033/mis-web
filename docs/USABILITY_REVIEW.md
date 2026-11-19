# Website keyboard and small-screen review

## Browser regression suite

The pull request checks now run Chromium against the repository app at **360 × 640**, **768 × 1024**, and **1366 × 900**. They render the guest dashboard and the owner settings, history, pairing form and assistant using synthetic accounts and API responses. Checks cover page width, labels, readable claim feedback, keyboard focus including Escape, focus during polling, and input/send controls in a shortened **360 × 350** viewport. They do not contact AWS or perform real ownership changes.

The workflow saves the screenshots as the `usability-screenshots` artifact, with Chromium version, dimensions and tested Git revision in the job log. Capture includes only synthetic data and blank claim fields. To run locally:

```bash
npm ci
npx playwright install chromium
npm run test:browser
```

Set `MIS_BROWSER_SCREENSHOTS=1` to save local screenshots to `test-results/`. The shortened viewport checks layout, but it does not show a real operating system keyboard or exercise a screen reader. The signed-in real-phone keyboard and assistive-technology checks below are still required.

## November 18 follow-up — public dashboard

Production dashboard checked signed out in desktop Chrome at 1363 × 936 CSS pixels. The source baseline for this review was main commit `4cd95b0c30f4f2930bf0efbdd9d430a8b0fc6525`; the hosted UI showed the public dashboard from PR #42. The exact deployed build SHA was not read from Amplify.

| Check | Result |
| --- | --- |
| Guest readings and horizontal overflow | Both public cards showed measurement time and a stale label. Document width was 1348px in the 1363px viewport. |
| Assistant keyboard navigation, signed out | Enter opened the assistant and focused the sign-in link. Escape closed it and restored keyboard-visible focus to the dashboard button. No chat request was submitted. |
| Dashboard focus during a pending refresh | This follow-up replaces native toolbar disabling with an accessible busy restriction so the buttons stay in the tab order. The DOM regression test keeps focus on the refresh control while rejecting repeat activation. |
| 360px, tablet, signed-in controls and claim form, and on-screen keyboard | Rendered phone/tablet acceptance and sanitized screenshots are still pending. The hosted browser was desktop-width; the local browser could not navigate to the responsive fixture. |

To finish #35, use the table below at 360px, 768px and desktop widths, then use an actual phone with a signed-in account. With the assistant open, type in the question field without sending and check that both the input and send button remain reachable above the keyboard. On the owner account, open the threshold and claim forms and tab through their labeled inputs without making changes. Record browser, device/viewport, Amplify commit and any clipped elements. Capture the public dashboard and these forms with blank claim/account fields and no private information in view.

## October 28 baseline

Reviewed October 28, 2026 (America/Phoenix), using hosted source baseline `300cd080b8c9084c6acd2f6988fbf7314a17c31a`. This change is frontend-only. It needs an Amplify build after merge into the hosted branch; no CloudFormation deployment or ownership change is required.

## Changes

- Assistant responses and errors no longer refocus the question input after an asynchronous request. Moving focus to another page control dismisses the non-modal panel without moving focus back. Escape and the close button still return focus to the opener, or the launcher if that opener was removed during navigation.
- Prompt/send buttons are disabled during a request, with an accessible busy state on the form. The close button and question input remain usable. Account changes still abort/discard old answers and clear the conversation.
- The conversation and bounded panel can receive keyboard focus for scrolling. The panel scrolls instead of clipping its contents when available height is small. Message text is 14px, input text 16px, and supporting text at least 12px; close/send/prompt buttons have a minimum 44px height.
- History, recovery and system-capability tables have named, focusable scroll regions. History also points touch/keyboard users to the readings table as an alternative to hovering chart points. Selects, summaries and focusable regions receive an explicit focus outline.
- Selecting the already-current route from the navigation now moves focus to main content after closing the menu. That case does not produce a hash-change event and previously could leave focus inside hidden mobile navigation.

## Verification completed

The existing deployed site was inspected while signed out in the available desktop browser at a 1363 × 936 CSS-pixel viewport. Overview and System document width was 1348px, within the viewport. Route navigation focused main content. Opening the assistant focused its input; Escape closed it and restored its launcher. Opening and dismissing the simulator settings dialog with Escape restored the settings button. No device command or settings change was submitted.

The deployed System table wrappers were observed with `tabIndex: -1` and no accessible region label. The new source gives them keyboard focus targets and names. The deployed browser was inspecting the baseline, **not this unmerged change**.

Local checks for the changed source:

- `npm test`: 20 tests passed.
- `npm run lint` and `npm run build`: passed.
- Eight DOM scripts, including the new assistant keyboard regression script: passed. These exercise assistant focus/close behavior while responses/errors are pending, busy controls, logout/route-opener removal, focusable table regions, and existing account/dashboard/history/recovery behavior.

DOM tests use jsdom and mocked API responses. They do not measure rendered layout, emulate a phone keyboard, validate real assistive technology or establish WCAG conformance. Backend behavior is unchanged.

## Visual acceptance still required after Amplify deploys

Viewport resizing was unavailable in the review browser; zoom shortcuts did not change its CSS viewport. No phone/tablet screenshot pass or signed-in visual pass is claimed. Use your browser's responsive device toolbar, or actual devices, for this short final review:

| View | Check |
| --- | --- |
| Phone, 360 × 640 | Open Menu and select the current page. Focus should move into main content. Overview, login, dashboard and System should fit the page without horizontal page scrolling. |
| Tablet, 768 × 1024 | Open/close the menu, expand history and scroll table columns. Controls and labels should remain visible. |
| Desktop, about 1366 × 900 | Tab through navigation, selects, disclosure summaries and table regions. Every focused control should have a visible outline. |
| Short phone landscape, about 640 × 360 | Open the assistant. Scroll to reach its input, note and close control; nothing should be permanently clipped. |
| Actual phone with keyboard open | Tap the assistant question input, type a question, and verify the input/send controls remain reachable by scrolling. This cannot be established by desktop media-query checks alone. |

With your owner account signed in, check these four interactions:

1. Open the assistant, submit “Status of both nodes,” then close it or move focus to a dashboard control before the answer arrives. Focus must stay where you left it. Reopen to see the answer. This is one small billable model request.
2. Open it again and navigate with Tab/Shift+Tab. Escape should restore the opener. The panel is intentionally non-modal: focus may move back to the page, which dismisses it. Do not expect a dialog-style focus trap.
3. Expand history's readings table. Tab to its named scroll region and use arrow keys to scroll. Repeat for recovery uploads on System as the administrator. The table may scroll horizontally; the entire page should not.
4. Open the registration section and account form views. Check labels, password visibility buttons and focus outlines. Do not release/register a node or change credentials merely for this visual check.

Retain the viewport, route, deployed commit, result and screenshots for any clipping/overlap. If something fails, report that specific view rather than treating the local DOM tests as a visual pass.

## Run the local DOM checks

The existing repository uses jsdom via an optional `JSDOM_PATH`. Install it outside the project if it is not already available, then run:

```bash
JSDOM_PATH=/path/to/jsdom node tests/assistant-keyboard-dom.mjs
```

References: W3C [keyboard access to scrollable content](https://www.w3.org/WAI/standards-guidelines/act/rules/0ssw9k/) and MDN [overflow accessibility](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overflow#accessibility).
