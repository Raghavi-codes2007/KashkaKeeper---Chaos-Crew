// Student-Staff Contact & Chat View: Threaded messaging, role badges, optional Booking/Issue tags, voice dictation/read-aloud
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, formatDateTime, renderIcons, roleBadge } from "../utils.js";
import { speakText } from "../components/voiceBar.js";
import { showToast } from "../components/modal.js";

export async function renderMessagesView(root) {
  const [contactsRes, bookingsRes, issuesRes] = await Promise.all([
    api.get("/messages/contacts"),
    api.get("/bookings"),
    api.get("/maintenance"),
  ]);

  const contacts = contactsRes.contacts || [];
  const bookings = bookingsRes.bookings || [];
  const issues = issuesRes.issues || [];

  if (!state.selectedPeerId && contacts.length) {
    state.selectedPeerId = contacts[0].id;
  }

  const loadConversation = async () => {
    let threadData = { peer: null, messages: [], thread_id: null };
    if (state.selectedPeerId) {
      threadData = await api.get(`/messages/thread/${state.selectedPeerId}`);
      const activeContact = contacts.find((c) => c.id === state.selectedPeerId);
      if (activeContact) activeContact.unread_count = 0;
    }

    const q = (state.globalSearch || "").toLowerCase().trim();
    const visibleContacts = q
      ? contacts.filter((c) => `${c.name} ${c.role} ${c.department}`.toLowerCase().includes(q))
      : contacts;

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Student–Staff Contact &amp; Chat</h1>
          <p>Direct threaded conversations with optional Booking or Maintenance Issue context links.</p>
        </div>
      </div>

      <div class="chat-layout">
        <div class="card plain">
          <h3 style="margin:0 0 12px;font-size:1rem;">Campus Directory</h3>
          <div class="contact-list">
            ${
              visibleContacts.length
                ? visibleContacts
                    .map(
                      (c) => `
                      <button type="button" class="contact-item ${c.id === state.selectedPeerId ? "active" : ""}" data-peer-id="${escapeHtml(c.id)}">
                        <div>
                          <div style="font-weight:700;font-size:0.88rem;">${escapeHtml(c.name)}</div>
                          <div style="font-size:0.74rem;color:var(--text-secondary);margin-top:2px;">${roleBadge(c.role)} · ${escapeHtml(c.department)}</div>
                        </div>
                        ${c.unread_count > 0 ? `<span class="badge badge-info">${c.unread_count}</span>` : ""}
                      </button>`
                    )
                    .join("")
                : `<p style="color:var(--text-secondary);font-size:0.85rem;">No contacts found.</p>`
            }
          </div>
        </div>

        <div class="card plain chat-panel">
          ${
            threadData.peer
              ? `
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:var(--border-slate);padding-bottom:10px;">
              <div>
                <strong style="font-size:1.02rem;">${escapeHtml(threadData.peer.name)}</strong>
                <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:2px;">
                  ${roleBadge(threadData.peer.role)} · ${escapeHtml(threadData.peer.department)} (${escapeHtml(threadData.peer.email)})
                </div>
              </div>
              <button type="button" class="btn btn-sm btn-outline" id="chat-read-aloud-btn" title="Read latest message aloud">
                <i data-lucide="volume-2"></i><span>Read Aloud</span>
              </button>
            </div>

            <div class="chat-messages" id="chat-messages-scroll">
              ${
                threadData.messages.length
                  ? threadData.messages
                      .map((m) => {
                        const mine = m.sender_id === state.user?.id;
                        const tags = [];
                        if (m.booking_title) tags.push(`Booking: ${m.booking_title}`);
                        if (m.issue_title) tags.push(`Issue: ${m.issue_title}`);
                        return `
                          <div class="msg-bubble ${mine ? "mine" : ""}">
                            ${
                              tags.length
                                ? `<div style="font-size:0.72rem;font-weight:700;margin-bottom:4px;opacity:0.9;">[${escapeHtml(tags.join(" · "))}]</div>`
                                : ""
                            }
                            <div>${escapeHtml(m.body)}</div>
                            <div class="msg-meta">${escapeHtml(m.sender_name)} (${escapeHtml(m.sender_role)}) · ${formatDateTime(m.created_at)}</div>
                          </div>`;
                      })
                      .join("")
                  : `<div style="text-align:center;color:var(--text-secondary);margin:auto;font-size:0.86rem;">Start a conversation with ${escapeHtml(threadData.peer.name)}.</div>`
              }
            </div>

            <form id="chat-send-form">
              <div class="form-row" style="margin-bottom:8px;">
                <select class="form-control" id="msg-link-booking" style="font-size:0.8rem;padding:7px 10px;">
                  <option value="">Optional: Link Booking...</option>
                  ${bookings.slice(0, 20).map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.title)} (${escapeHtml(b.room_number)})</option>`).join("")}
                </select>
                <select class="form-control" id="msg-link-issue" style="font-size:0.8rem;padding:7px 10px;">
                  <option value="">Optional: Link Maintenance Issue...</option>
                  ${issues.slice(0, 20).map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.title)} (${escapeHtml(i.room_number)})</option>`).join("")}
                </select>
              </div>
              <div style="display:flex;gap:8px;">
                <input class="form-control" id="msg-body-input" placeholder="Type message to ${escapeHtml(threadData.peer.name)}..." required />
                <button type="button" class="btn btn-outline" id="msg-dictate-btn" title="Voice Dictation">
                  <i data-lucide="mic"></i>
                </button>
                <button type="submit" class="btn btn-primary">
                  <i data-lucide="send"></i><span>Send</span>
                </button>
              </div>
            </form>`
              : `<p style="margin:auto;color:var(--text-secondary);">Select a campus contact on the left to start messaging.</p>`
          }
        </div>
      </div>
    `;

    renderIcons();

    const scrollEl = document.getElementById("chat-messages-scroll");
    if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;

    root.querySelectorAll(".contact-item[data-peer-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPeerId = btn.dataset.peerId;
        loadConversation();
      });
    });

    document.getElementById("chat-read-aloud-btn")?.addEventListener("click", () => {
      const last = threadData.messages[threadData.messages.length - 1];
      if (!last) {
        showToast("No messages in this thread yet.", "info");
        return;
      }
      speakText(`${last.sender_name} says: ${last.body}`);
    });

    document.getElementById("msg-dictate-btn")?.addEventListener("click", () => {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        showToast("Live microphone dictation is unavailable in this browser.", "info");
        return;
      }
      const rec = new SpeechRec();
      rec.lang = "en-IN";
      rec.onresult = (e) => {
        const text = e.results?.[0]?.[0]?.transcript || "";
        const input = document.getElementById("msg-body-input");
        if (input) input.value = (input.value ? input.value + " " : "") + text;
      };
      rec.onerror = (e) => {
        showToast(`Microphone status: ${e.error}`, "info");
      };
      try {
        rec.start();
      } catch (_) {
        showToast("Unable to start microphone dictation.", "error");
      }
    });

    document.getElementById("chat-send-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = document.getElementById("msg-body-input").value.trim();
      if (!body || !state.selectedPeerId) return;
      try {
        await api.post("/messages", {
          receiver_id: state.selectedPeerId,
          thread_id: threadData.thread_id,
          booking_id: document.getElementById("msg-link-booking").value || null,
          issue_id: document.getElementById("msg-link-issue").value || null,
          body,
        });
        await loadConversation();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  };

  await loadConversation();
}
