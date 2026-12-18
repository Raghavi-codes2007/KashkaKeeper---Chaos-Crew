// Persistent Global Voice Bar attached to the main shell across all authenticated dashboards
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons } from "../utils.js";
import { openModal, closeModal, showToast } from "./modal.js";

let activeRecognition = null;

export function speakText(text) {
  if (!state.speechOutputEnabled || !text || typeof window.speechSynthesis === "undefined") {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn("Speech synthesis unavailable:", err);
  }
}

export function renderVoiceStatusBanner() {
  const bannerRoot = document.getElementById("voice-status-root");
  if (!bannerRoot) return;
  if (!state.voiceStatusText) {
    bannerRoot.innerHTML = "";
    return;
  }
  bannerRoot.innerHTML = `
    <div class="voice-status-banner">
      <div>
        <strong>KakshaKeeper Voice (${escapeHtml(state.currentRoute)}):</strong>
        <span>${escapeHtml(state.voiceStatusText)}</span>
      </div>
      <button type="button" class="btn btn-sm btn-outline" id="clear-voice-banner">Dismiss</button>
    </div>
  `;
  document.getElementById("clear-voice-banner")?.addEventListener("click", () => {
    state.voiceStatusText = "";
    renderVoiceStatusBanner();
  });
}

async function submitVoiceTranscript(transcript, onNavigate, onSyncAi) {
  const cleaned = (transcript || "").trim();
  if (!cleaned) return;
  state.voiceStatusText = `Heard: "${cleaned}" — querying KakshaKeeper AI...`;
  renderVoiceStatusBanner();

  try {
    const res = await api.post("/ai/voice", {
      transcript: cleaned,
      active_page: state.currentRoute,
    });
    state.voiceStatusText = res.spoken_text || res.reply;
    renderVoiceStatusBanner();

    // Sync into KakshaKeeper AI Sidebar history
    state.aiMessages.push({ role: "user", content: `[Voice · ${state.currentRoute}] ${cleaned}` });
    state.aiMessages.push({ role: "assistant", content: res.reply });
    if (typeof onSyncAi === "function") onSyncAi();

    speakText(res.spoken_text || res.reply);

    if (res.suggested_route && typeof onNavigate === "function") {
      showToast(res.action_label || `Switched to ${res.suggested_route}`, "success");
      onNavigate(res.suggested_route);
    }
  } catch (err) {
    state.voiceStatusText = `Voice error: ${err.message}`;
    renderVoiceStatusBanner();
    showToast(err.message, "error");
  }
}

export function renderVoiceBarHtml() {
  return `
    <div class="voice-bar" title="Global Voice Bar — passes active page context to /api/v1/ai/voice">
      <button type="button" class="voice-mic-btn ${state.voiceListening ? "listening" : ""}" id="global-voice-mic-btn">
        <i data-lucide="${state.voiceListening ? "mic-off" : "mic"}"></i>
        <span>${state.voiceListening ? "Listening..." : "Voice"}</span>
      </button>
      <button type="button" class="voice-speech-toggle ${state.speechOutputEnabled ? "" : "off"}" id="global-voice-tts-btn" title="Toggle Speech Output">
        <i data-lucide="${state.speechOutputEnabled ? "volume-2" : "volume-x"}"></i>
        <span>${state.speechOutputEnabled ? "TTS On" : "Muted"}</span>
      </button>
      <span class="voice-context-pill">${escapeHtml(state.currentRoute)}</span>
    </div>
  `;
}

export function bindVoiceBarEvents(onNavigate, onSyncAi, onRerenderTopbar) {
  const micBtn = document.getElementById("global-voice-mic-btn");
  const ttsBtn = document.getElementById("global-voice-tts-btn");

  ttsBtn?.addEventListener("click", () => {
    state.speechOutputEnabled = !state.speechOutputEnabled;
    if (!state.speechOutputEnabled && typeof window.speechSynthesis !== "undefined") {
      window.speechSynthesis.cancel();
    }
    onRerenderTopbar();
  });

  micBtn?.addEventListener("click", () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      // Graceful interactive voice prompt modal when browser lacks Web Speech API
      openModal({
        title: `Global Voice Command (${state.currentRoute})`,
        bodyHtml: `
          <p style="font-size:0.86rem;color:var(--text-secondary);margin-top:0;">
            Your browser does not expose live Web Speech recognition. Enter a voice command below to route through <code>/api/v1/ai/voice</code> with speech output.
          </p>
          <form id="voice-fallback-form">
            <div class="form-group">
              <label>Spoken Command</label>
              <input class="form-control" id="voice-fallback-input" placeholder="e.g. Which classrooms are available right now?" required />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn btn-outline" id="voice-fallback-cancel">Cancel</button>
              <button type="submit" class="btn btn-secondary">Send Voice Command</button>
            </div>
          </form>
        `,
        onMount: () => {
          document.getElementById("voice-fallback-cancel")?.addEventListener("click", closeModal);
          document.getElementById("voice-fallback-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const text = document.getElementById("voice-fallback-input")?.value || "";
            closeModal();
            await submitVoiceTranscript(text, onNavigate, onSyncAi);
          });
        },
      });
      return;
    }

    if (state.voiceListening && activeRecognition) {
      activeRecognition.stop();
      return;
    }

    const recognition = new SpeechRec();
    activeRecognition = recognition;
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    state.voiceListening = true;
    onRerenderTopbar();

    recognition.onresult = async (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      state.voiceListening = false;
      onRerenderTopbar();
      await submitVoiceTranscript(transcript, onNavigate, onSyncAi);
    };

    recognition.onerror = (event) => {
      state.voiceListening = false;
      onRerenderTopbar();
      showToast(`Microphone status: ${event.error}. You can also type in the AI Sidebar.`, "info");
    };

    recognition.onend = () => {
      if (state.voiceListening) {
        state.voiceListening = false;
        onRerenderTopbar();
      }
    };

    try {
      recognition.start();
    } catch (err) {
      state.voiceListening = false;
      onRerenderTopbar();
      showToast("Unable to start microphone capture.", "error");
    }
  });
}
