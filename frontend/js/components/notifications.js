// Notification Bell, Polling + SSE Stream (/api/v1/notifications/stream)
import { api, getToken } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, formatDateTime, renderIcons } from "../utils.js";
import { showToast } from "./modal.js";

let pollTimer = null;
let sseAbortController = null;

export async function refreshNotifications(onUpdate) {
  if (!getToken()) return;
  try {
    const res = await api.get("/notifications");
    state.notifications = res.notifications || [];
    state.unreadCount = res.unread_count || 0;
    if (typeof onUpdate === "function") onUpdate();
  } catch (err) {
    console.debug("Notification refresh skipped:", err.message);
  }
}

export function startNotificationListeners(onUpdate) {
  stopNotificationListeners();
  refreshNotifications(onUpdate);
  pollTimer = setInterval(() => refreshNotifications(onUpdate), 12000);

  // SSE stream via fetch with Bearer token (no token in query params)
  const token = getToken();
  if (!token || typeof AbortController === "undefined") return;
  sseAbortController = new AbortController();

  (async () => {
    try {
      const resp = await fetch("/api/v1/notifications/stream", {
        headers: { Authorization: `Bearer ${token}` },
        signal: sseAbortController.signal,
      });
      if (!resp.ok || !resp.body) return;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";
        for (const chunk of events) {
          if (chunk.includes("event: notification")) {
            const dataLine = chunk.split("\n").find((l) => l.startsWith("data:"));
            if (dataLine) {
              try {
                const payload = JSON.parse(dataLine.slice(5).trim());
                const alreadyUnread = state.notifications.some((n) => n.id === payload.id && !n.is_read);
                state.notifications = [payload, ...state.notifications.filter((n) => n.id !== payload.id)].slice(0, 40);
                if (!alreadyUnread && !payload.is_read) {
                  state.unreadCount += 1;
                }
                showToast(`${payload.title}: ${payload.message}`, "info");
                if (typeof onUpdate === "function") onUpdate();
              } catch (_) {}
            }
          }
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        console.debug("Notification SSE closed; polling remains active.");
      }
    }
  })();
}

export function stopNotificationListeners() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (sseAbortController) {
    sseAbortController.abort();
    sseAbortController = null;
  }
}

export function renderNotificationDropdownHtml() {
  if (!state.notifDropdownOpen) return "";
  const items = state.notifications.length
    ? state.notifications
        .map(
          (n) => `
          <div class="notif-item ${n.is_read ? "" : "unread"}" data-notif-id="${escapeHtml(n.id)}">
            <h5>${escapeHtml(n.title)}</h5>
            <p>${escapeHtml(n.message)}</p>
            <time>${formatDateTime(n.created_at)}</time>
          </div>`
        )
        .join("")
    : `<div style="padding:20px;text-align:center;color:var(--text-secondary);font-size:0.84rem;">No notifications yet.</div>`;

  return `
    <div class="notif-dropdown" id="notif-dropdown-panel">
      <div class="notif-dropdown-header">
        <strong style="font-size:0.88rem;">Notifications (${state.unreadCount} unread)</strong>
        <button type="button" class="btn btn-sm btn-outline" id="mark-all-notifs-btn">Mark all read</button>
      </div>
      <div class="notif-list">${items}</div>
    </div>
  `;
}

export function renderNotificationBellHtml() {
  return `
    <button type="button" class="icon-btn" id="notif-bell-btn" aria-label="Notifications">
      <i data-lucide="bell"></i>
      ${state.unreadCount > 0 ? `<span class="notif-count">${state.unreadCount}</span>` : ""}
    </button>
    ${renderNotificationDropdownHtml()}
  `;
}

export function updateNotificationBellUi() {
  const wrapper = document.getElementById("notif-wrapper");
  if (!wrapper) return;
  wrapper.innerHTML = renderNotificationBellHtml();
  renderIcons();
  bindNotificationEvents(updateNotificationBellUi);
}

export function bindNotificationEvents(onUpdate = updateNotificationBellUi) {
  document.getElementById("notif-bell-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    state.notifDropdownOpen = !state.notifDropdownOpen;
    onUpdate();
  });

  document.getElementById("mark-all-notifs-btn")?.addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      await api.post("/notifications/read-all", {});
      await refreshNotifications(onUpdate);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.querySelectorAll(".notif-item[data-notif-id]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = el.dataset.notifId;
      try {
        await api.patch(`/notifications/${id}/read`, {});
        await refreshNotifications(onUpdate);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}
