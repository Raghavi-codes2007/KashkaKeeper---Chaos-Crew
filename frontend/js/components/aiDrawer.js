// Collapsible Right-Side KakshaKeeper AI Sidebar (/api/v1/ai/chat)
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons } from "../utils.js";
import { speakText } from "./voiceBar.js";
import { showToast } from "./modal.js";

export function renderAiDrawer(onNavigate) {
  const root = document.getElementById("ai-drawer-root");
  if (!root) return;

  root.classList.toggle("open", state.aiDrawerOpen);
  root.innerHTML = `
    <div class="ai-drawer-header">
      <div>
        <strong style="font-size:0.96rem;color:#2E1F92;">KakshaKeeper AI</strong>
        <div style="font-size:0.74rem;color:var(--text-secondary);">Context: ${escapeHtml(state.currentRoute)} · Synced with Voice Bar</div>
      </div>
      <button type="button" class="icon-btn" id="close-ai-drawer-btn" aria-label="Close AI Sidebar">
        <i data-lucide="x"></i>
      </button>
    </div>

    <div class="ai-drawer-messages" id="ai-drawer-messages">
      ${state.aiMessages
        .map(
          (m) => `
          <div class="ai-bubble ${m.role === "user" ? "user" : "assistant"}">${escapeHtml(m.content)}</div>`
        )
        .join("")}
    </div>

    <div style="padding:8px 14px;display:flex;flex-wrap:wrap;gap:6px;border-top:var(--border-slate);background:#fff;">
      <button type="button" class="demo-chip ai-prompt-chip" data-prompt="Which classrooms are currently available?">Available rooms</button>
      <button type="button" class="demo-chip ai-prompt-chip" data-prompt="Summarize open and critical maintenance issues.">Maintenance summary</button>
      <button type="button" class="demo-chip ai-prompt-chip" data-prompt="List upcoming classroom bookings.">Upcoming bookings</button>
    </div>

    <form class="ai-drawer-input" id="ai-drawer-form">
      <input type="text" class="form-control" id="ai-drawer-input" placeholder="Ask KakshaKeeper AI..." required />
      <button type="submit" class="btn btn-secondary" id="ai-drawer-send">
        <i data-lucide="send"></i>
      </button>
    </form>
  `;

  const listEl = document.getElementById("ai-drawer-messages");
  if (listEl) listEl.scrollTop = listEl.scrollHeight;
  renderIcons();

  document.getElementById("close-ai-drawer-btn")?.addEventListener("click", () => {
    state.aiDrawerOpen = false;
    root.classList.remove("open");
  });

  const sendMessage = async (text) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    const priorHistory = state.aiMessages.slice(-5);
    state.aiMessages.push({ role: "user", content: cleaned });
    renderAiDrawer(onNavigate);

    const inputEl = document.getElementById("ai-drawer-input");
    const sendBtn = document.getElementById("ai-drawer-send");
    if (inputEl) inputEl.disabled = true;
    if (sendBtn) sendBtn.disabled = true;

    try {
      const res = await api.post("/ai/chat", {
        message: cleaned,
        active_page: state.currentRoute,
        history: priorHistory,
      });
      state.aiMessages.push({ role: "assistant", content: res.reply });
      renderAiDrawer(onNavigate);
      if (state.speechOutputEnabled) {
        speakText(res.reply.slice(0, 320));
      }
      if (res.suggested_route && typeof onNavigate === "function") {
        onNavigate(res.suggested_route);
      }
    } catch (err) {
      state.aiMessages.push({ role: "assistant", content: `Error: ${err.message}` });
      renderAiDrawer(onNavigate);
      showToast(err.message, "error");
    } finally {
      const nextInput = document.getElementById("ai-drawer-input");
      const nextBtn = document.getElementById("ai-drawer-send");
      if (nextInput) nextInput.disabled = false;
      if (nextBtn) nextBtn.disabled = false;
    }
  };

  document.getElementById("ai-drawer-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("ai-drawer-input");
    const val = input?.value || "";
    if (input) input.value = "";
    sendMessage(val);
  });

  root.querySelectorAll(".ai-prompt-chip").forEach((btn) => {
    btn.addEventListener("click", () => sendMessage(btn.dataset.prompt || ""));
  });
}
