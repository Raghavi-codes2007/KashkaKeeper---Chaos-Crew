// KakshaKeeper Main Frontend Application Controller
import { api, getToken, setToken } from "./api.js";
import { DEFAULT_AI_GREETING, state } from "./state.js";
import { renderSidebar } from "./components/sidebar.js";
import { renderTopbar } from "./components/topbar.js";
import { renderAiDrawer } from "./components/aiDrawer.js";
import {
  startNotificationListeners,
  stopNotificationListeners,
  updateNotificationBellUi,
} from "./components/notifications.js";
import { showToast } from "./components/modal.js";

import { renderAuthView } from "./views/auth.js";
import { renderDashboardView } from "./views/dashboard.js";
import { renderClassroomsView } from "./views/classrooms.js";
import { renderBookingsView } from "./views/bookings.js";
import { renderMaintenanceView } from "./views/maintenance.js";
import { renderStaffView } from "./views/staff.js";
import { renderMessagesView } from "./views/messages.js";
import { renderExplorerView } from "./views/explorer.js";
import { renderReportsView } from "./views/reports.js";
import { renderSettingsView } from "./views/settings.js";

function renderShellChrome() {
  renderSidebar(navigateTo, handleLogout);
  renderTopbar({
    onNavigate: navigateTo,
    onSearch: () => renderActiveView(),
    onToggleAi: () => {
      state.aiDrawerOpen = !state.aiDrawerOpen;
      renderAiDrawer(navigateTo);
    },
    onSyncAi: () => renderAiDrawer(navigateTo),
  });
  renderAiDrawer(navigateTo);
}

async function renderActiveView() {
  const viewRoot = document.getElementById("view-root");
  if (!viewRoot || !state.user) return;

  const routeHandlers = {
    dashboard: () =>
      renderDashboardView(viewRoot, {
        onNavigate: navigateTo,
        onOpenAi: () => {
          state.aiDrawerOpen = true;
          renderAiDrawer(navigateTo);
        },
      }),
    classrooms: () => renderClassroomsView(viewRoot, { onNavigate: navigateTo }),
    bookings: () => renderBookingsView(viewRoot),
    maintenance: () => renderMaintenanceView(viewRoot),
    staff: () => renderStaffView(viewRoot),
    messages: () => renderMessagesView(viewRoot),
    explorer: () => renderExplorerView(viewRoot, { onNavigate: navigateTo }),
    reports: () => renderReportsView(viewRoot),
    settings: () =>
      renderSettingsView(viewRoot, {
        onProfileUpdated: () => renderShellChrome(),
      }),
  };

  const handler = routeHandlers[state.currentRoute] || routeHandlers.dashboard;
  try {
    await handler();
  } catch (err) {
    viewRoot.innerHTML = `<div class="card"><p style="color:#991B1B;margin:0;">Error rendering view: ${err.message}</p></div>`;
  }
}

function navigateTo(route) {
  state.currentRoute = route;
  state.notifDropdownOpen = false;
  renderShellChrome();
  renderActiveView();
}

function resetSessionState() {
  state.user = null;
  state.currentRoute = "dashboard";
  state.globalSearch = "";
  state.classroomFilters = { building: "", floor: "", min_capacity: "", status: "", amenity: "", search: "" };
  state.maintenanceFilters = { status: "", priority: "", search: "" };
  state.notifications = [];
  state.unreadCount = 0;
  state.notifDropdownOpen = false;
  state.aiDrawerOpen = false;
  state.aiMessages = [{ ...DEFAULT_AI_GREETING }];
  state.voiceListening = false;
  state.voiceStatusText = "";
  state.selectedPeerId = null;
  state.preselectedClassroomId = null;
  document.getElementById("ai-drawer-root")?.classList.remove("open");
  const voiceBanner = document.getElementById("voice-status-root");
  if (voiceBanner) voiceBanner.innerHTML = "";
}

function handleLogout() {
  stopNotificationListeners();
  setToken("");
  resetSessionState();
  showToast("Signed out of KakshaKeeper.", "info");
  renderAuthView(enterAuthenticatedApp);
}

async function enterAuthenticatedApp() {
  const authRoot = document.getElementById("auth-root");
  const shell = document.getElementById("app-shell");
  if (authRoot) {
    authRoot.classList.add("hidden");
    authRoot.innerHTML = "";
  }
  shell?.classList.remove("hidden");

  try {
    state.publicConfig = await api.get("/config/public");
  } catch (_) {}

  if (state.user?.notification_prefs?.voice_readout === false) {
    state.speechOutputEnabled = false;
  }

  state.currentRoute = "dashboard";
  renderShellChrome();
  await renderActiveView();
  startNotificationListeners(() => updateNotificationBellUi());
}

document.addEventListener("click", () => {
  if (state.notifDropdownOpen) {
    state.notifDropdownOpen = false;
    updateNotificationBellUi();
  }
});

window.addEventListener("kakshakeeper:unauthorized", () => {
  stopNotificationListeners();
  resetSessionState();
  renderAuthView(enterAuthenticatedApp);
});

async function bootstrap() {
  const token = getToken();
  if (token) {
    try {
      const res = await api.get("/auth/me");
      state.user = res.user;
      await enterAuthenticatedApp();
      return;
    } catch (_) {
      setToken("");
    }
  }
  renderAuthView(enterAuthenticatedApp);
}

bootstrap();
