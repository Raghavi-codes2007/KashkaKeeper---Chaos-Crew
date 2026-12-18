// Left Sidebar Navigation (#085A4C -> #055548 gradient)
import { state } from "../state.js";
import { renderIcons } from "../utils.js";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: "layout-dashboard" },
  { id: "classrooms", label: "Classrooms", icon: "building-2" },
  { id: "bookings", label: "Bookings", icon: "calendar-check-2" },
  { id: "maintenance", label: "Maintenance", icon: "wrench" },
  { id: "staff", label: "Staff Allocation", icon: "users-round" },
  { id: "messages", label: "Messages", icon: "message-square-text" },
  { id: "explorer", label: "Campus Explorer", icon: "map-pinned" },
  { id: "reports", label: "Reports", icon: "bar-chart-3" },
  { id: "settings", label: "Settings", icon: "settings" },
];

export function renderSidebar(onNavigate, onLogout) {
  const root = document.getElementById("sidebar-root");
  if (!root) return;

  root.innerHTML = `
    <div class="sidebar-header">
      <div class="brand-lockup">
        <span class="brand-badge">KK</span>
        <div>
          <div style="line-height:1.1;">KakshaKeeper</div>
          <small style="font-size:0.68rem;opacity:0.78;font-weight:500;">Campus Command</small>
        </div>
      </div>
      <button type="button" class="mobile-menu-btn" id="sidebar-close-mobile" aria-label="Close Sidebar" style="background:rgba(255,255,255,0.12);color:#fff;border:none;">
        <i data-lucide="x"></i>
      </button>
    </div>

    <nav class="sidebar-nav">
      ${NAV_ITEMS.map(
        (item) => `
        <button type="button" class="nav-item ${state.currentRoute === item.id ? "active" : ""}" data-route="${item.id}">
          <i data-lucide="${item.icon}"></i>
          <span>${item.label}</span>
        </button>`
      ).join("")}
    </nav>

    <div class="sidebar-footer">
      <button type="button" class="nav-item logout-btn" id="sidebar-logout-btn">
        <i data-lucide="log-out"></i>
        <span>Logout</span>
      </button>
    </div>
  `;

  root.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      root.classList.remove("open");
      onNavigate(btn.dataset.route);
    });
  });

  document.getElementById("sidebar-close-mobile")?.addEventListener("click", () => {
    root.classList.remove("open");
  });

  document.getElementById("sidebar-logout-btn")?.addEventListener("click", onLogout);
  renderIcons();
}
