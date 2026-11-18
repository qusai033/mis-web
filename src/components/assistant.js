export function mountAssistant(api, canAsk = () => true) {
  const shell = document.createElement("aside");
  shell.className = "assistant-shell";
  shell.setAttribute("aria-label", "Device assistant");
  shell.innerHTML = `
    <section class="assistant-panel" id="assistant-panel" aria-labelledby="assistant-title" tabindex="0" hidden>
      <header class="assistant-header"><span class="assistant-avatar" aria-hidden="true">✦</span>
        <div><h2 id="assistant-title">Smart Assistant</h2><p>Read-only · AWS device data</p></div>
        <button class="icon-button" id="assistant-close" aria-label="Close assistant">×</button></header>
      <div class="assistant-messages" role="log" aria-label="Conversation" aria-live="polite" tabindex="0"></div>
      <div class="assistant-prompts"><button type="button">Status of both nodes</button><button type="button">Temperature on node-01</button></div>
      <form class="assistant-form"><label class="sr-only" for="assistant-input">Ask about your devices</label>
        <input id="assistant-input" autocomplete="off" maxlength="500" placeholder="Ask about your devices…" required>
        <button type="submit" aria-label="Send question">↑</button></form>
      <p data-chat-login hidden><a href="#/login">Sign in or create an account to chat</a>.</p>
      <p class="assistant-note">Amazon Nova Micro · Sign-in required. Each question retrieves a new snapshot. Answers may be inaccurate; check the source readings.</p>
    </section>
    <button class="assistant-launcher" aria-controls="assistant-panel" aria-expanded="false"><span aria-hidden="true">✦</span> Ask Smart <span class="launcher-dot" aria-hidden="true"></span></button>`;
  document.body.append(shell);
  const panel = shell.querySelector("#assistant-panel");
  const launcher = shell.querySelector(".assistant-launcher");
  const input = shell.querySelector("input");
  const log = shell.querySelector('[role="log"]');
  const form = shell.querySelector("form");
  const requestButtons = shell.querySelectorAll('.assistant-prompts button, [type="submit"]');
  let previousFocus;
  function append(text, role) {
    const item = document.createElement("p");
    item.className = `chat-message chat-${role}`;
    item.textContent = text;
    log.append(item);
    // Bound memory while preserving the most recent conversation across routes.
    while (log.children.length > 60) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  append(
    "Hi, I’m your device guide. Ask about either node or compare both. I use current public readings and any nodes assigned to you. I cannot control devices.",
    "assistant",
  );
  function access(allowed) {
    form.hidden = !allowed;
    shell.querySelector(".assistant-prompts").hidden = !allowed;
    const signIn = shell.querySelector("[data-chat-login]");
    signIn.hidden = allowed;
    return allowed ? input : signIn.querySelector("a");
  }
  function open() {
    if (panel.hidden) previousFocus = document.activeElement;
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    access(canAsk()).focus();
  }
  function close(restoreFocus = true) {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    if (restoreFocus) (previousFocus?.isConnected ? previousFocus : launcher).focus();
  }
  launcher.addEventListener("click", () => (panel.hidden ? open() : close()));
  shell.querySelector("#assistant-close").addEventListener("click", () => close());
  // This is a non-modal panel: normal Tab navigation remains available to the page.
  // Dismiss without redirecting focus when the user moves back to page content.
  document.addEventListener("focusin", (event) => {
    if (!panel.hidden && !shell.contains(event.target)) close(false);
  });
  shell.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      close();
      event.stopPropagation();
    }
  });
  let busy = false,
    controller,
    generation = 0;
  function setBusy(value) {
    busy = value;
    form.setAttribute("aria-busy", String(value));
    requestButtons.forEach((button) => { button.disabled = value; });
  }
  function reset() {
    generation++;
    controller?.abort();
    setBusy(false);
    log.replaceChildren();
    input.value = "";
  }
  document.addEventListener("accountchange", event => {
    reset();
    access(event.detail?.signedIn ?? canAsk());
  });
  async function ask(question) {
    if (busy || !canAsk()) return;
    // Move off a prompt/send button before disabling it, but never steal focus
    // when a request finishes later or after the panel has been dismissed.
    if (!panel.hidden && [...requestButtons].includes(document.activeElement)) input.focus();
    setBusy(true);
    controller = new AbortController();
    const current = generation;
    append(question, "user");
    input.value = "";
    const pending = document.createElement("p");
    pending.className = "chat-message";
    pending.textContent = "Retrieving your device data and asking the model…";
    log.append(pending);
    try {
      const result = await api.ask(question, controller.signal);
      if (current !== generation) return;
      pending.remove();
      append(result.answer, "assistant");
      append(
        "Source snapshot retrieved " +
          new Date(result.retrievedAt).toLocaleString() +
          " · " +
          result.model +
          "\n" +
          result.sources
            .map(
              (s) =>
                s.deviceId +
                ": " +
                (s.simulated ? "Test source" : "gateway " + s.gatewayId) +
                "; " +
                (s.stale ? "STALE (" + s.reason + ")" : "recent") +
                "; temperature " +
                (s.temperatureC ?? "unavailable") +
                " °C; humidity " +
                (s.humidityPct ?? "unavailable") +
                "%; mode " +
                (s.mode ?? "unknown") +
                "; output " +
                (s.output ?? "unknown") +
                "; measured " +
                (s.measuredAt
                  ? new Date(s.measuredAt).toLocaleString()
                  : "unavailable"),
            )
            .join("\n"),
        "assistant",
      );
    } catch (e) {
      if (current === generation && e.name !== "AbortError") {
        pending.remove();
        append(e.message, "assistant");
      }
    } finally {
      if (current === generation) {
        setBusy(false);
      }
    }
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (input.value.trim()) ask(input.value.trim());
  });
  shell
    .querySelectorAll(".assistant-prompts button")
    .forEach((button) =>
      button.addEventListener("click", () => ask(button.textContent)),
    );
  return { open };
}

