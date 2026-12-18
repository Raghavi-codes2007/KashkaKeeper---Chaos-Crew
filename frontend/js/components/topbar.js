// Persistent Top Header Bar (Welcome, Global Search, Global Voice Bar, Notifications, Profile, Date)
import { state } from "../state.js";
import { escapeHtml, initials, renderIcons } from "../utils.js";
import { bindVoiceBarEvents, renderVoiceBarHtml, renderVoiceStatusBanner } from "./voiceBar.js";
import { bindNotificationEvents, renderNotificationDropdownHtml } from "./notifications.js";

export function renderTopbar({ onNavigate, onSearch, onToggleAi, onSyncAi }) {
  const root = document.getElementById("topbar-root");
  if (!root || !state.user) return;

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  root.innerHTML = `
    <div class="topbar-left">
      <button type="button" class="mobile-menu-btn" id="open-mobile-sidebar" aria-label="Open Navigation">
        <i data-lucide="menu"></i>
      </button>
      <div class="welcome-block">
        <h2>Welcome, ${escapeHtml(state.user.name)}</h2>
        <span>${escapeHtml(state.user.role)} · ${escapeHtml(state.user.department)}</span>
      </div>
    </div>

    <div class="topbar-center">
      <div class="search-box">
        <i data-lucide="search"></i>
        <input type="search" id="global-search-input" placeholder="Search classrooms, bookings, issues, or people..." value="${escapeHtml(state.globalSearch)}" />
      </div>
      ${renderVoiceBarHtml()}
    </div>

    <div class="topbar-right">
      <span class="date-pill">${escapeHtml(todayLabel)}</span>

      <button type="button" class="btn btn-sm btn-secondary" id="toggle-ai-drawer-btn" title="Open KakshaKeeper AI Assistant">
        <i data-lucide="sparkles"></i>
        <span>AI</span>
      </button>

      <div class="notif-wrapper">
        <button type="button" class="icon-btn" id="notif-bell-btn" aria-label="Notifications">
          <i data-lucide="bell"></i>
          ${state.unreadCount > 0 ? `<span class="notif-count">${state.unreadCount}</span>` : ""}
        </button>
        ${renderNotificationDropdownHtml()}
      </div>

      <div class="profile-pill" id="topbar-profile-pill" title="Account & Settings">
        <span class="profile-avatar">${escapeHtml(initials(state.user.name))}</span>
        <div class="profile-meta">
          <strong>${escapeHtml(state.user.name.split(" ")[0])}</strong>
          <small>${escapeHtml(state.user.role)}</small>
        </div>
      </div>
    </div>
  `;

  renderVoiceStatusBanner();
  renderIcons();

  document.getElementById("open-mobile-sidebar")?.addEventListener("click", () => {
    document.getElementById("sidebar-root")?.classList.add("open");
  });

  const searchInput = document.getElementById("global-search-input");
  let debounce;
  searchInput?.addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.globalSearch = e.target.value;
      if (typeof onSearch === "function") onSearch(state.globalSearch);
    }, 240);
  });

  document.getElementById("toggle-ai-drawer-btn")?.addEventListener("click", onToggleAi);
  document.getElementById("topbar-profile-pill")?.addEventListener("click", () => onNavigate("settings"));

  const rerenderTopbar = () => renderTopbar({ onNavigate, onSearch, onToggleAi, onSyncAi });
  bindVoiceBarEvents(onNavigate, onSyncAi, rerenderTopbar);
  bindNotificationEvents(rerenderTopbar);
}
