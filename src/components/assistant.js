import { answerDemoQuestion } from "../demo.js";

export function mountAssistant(store) {
  const shell = document.createElement("aside");
  shell.className = "assistant-shell";
  shell.setAttribute("aria-label", "Device assistant");
  shell.innerHTML = `
    <section class="assistant-panel" id="assistant-panel" aria-labelledby="assistant-title" hidden>
      <header class="assistant-header"><span class="assistant-avatar" aria-hidden="true">✦</span>
        <div><h2 id="assistant-title">Smart Assistant</h2><p>Read-only · Demo responses</p></div>
        <button class="icon-button" id="assistant-close" aria-label="Close assistant">×</button></header>
      <div class="assistant-messages" role="log" aria-label="Conversation" aria-live="polite"></div>
      <div class="assistant-prompts"><button type="button">Status of both nodes</button><button type="button">Temperature on node-01</button></div>
      <form class="assistant-form"><label class="sr-only" for="assistant-input">Ask about your devices</label>
        <input id="assistant-input" autocomplete="off" maxlength="500" placeholder="Ask about your devices…" required>
        <button type="submit" aria-label="Send question">↑</button></form>
      <p class="assistant-note">Uses this session’s simulated data. LLM not connected.</p>
    </section>
    <button class="assistant-launcher" aria-controls="assistant-panel" aria-expanded="false"><span aria-hidden="true">✦</span> Ask Smart <span class="launcher-dot" aria-hidden="true"></span></button>`;
  document.body.append(shell);
  const panel = shell.querySelector("#assistant-panel");
  const launcher = shell.querySelector(".assistant-launcher");
  const input = shell.querySelector("input");
  const log = shell.querySelector('[role="log"]');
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
    "Hi, I’m your device guide. Ask about either node or compare both. These are demo responses; I cannot control devices.",
    "assistant",
  );
  function open() {
    if (panel.hidden) previousFocus = document.activeElement;
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    input.focus();
  }
  function close() {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    (previousFocus?.isConnected ? previousFocus : launcher).focus();
  }
  launcher.addEventListener("click", () => (panel.hidden ? open() : close()));
  shell.querySelector("#assistant-close").addEventListener("click", close);
  // This is a non-modal panel: normal Tab navigation remains available to the page.
  shell.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
      event.stopPropagation();
    }
  });
  function ask(question) {
    append(question, "user");
    append(answerDemoQuestion(question, store.snapshot().nodes), "assistant");
    input.value = "";
    input.focus();
  }
  shell.querySelector("form").addEventListener("submit", (event) => {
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
