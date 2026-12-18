// Settings & System Health View
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons, roleBadge } from "../utils.js";
import { showToast } from "../components/modal.js";

export async function renderSettingsView(root, { onProfileUpdated }) {
  const user = state.user;
  const prefs = user?.notification_prefs || { email: true, in_app: true, voice_readout: true };

  let health = { status: "checking", database: { status: "checking" } };
  try {
    health = await api.get("/health");
  } catch (err) {
    health = { status: "error", database: { status: err.message } };
  }

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Account Settings &amp; Preferences</h1>
        <p>Manage your KakshaKeeper profile, notification channels, and voice readout preferences.</p>
      </div>
    </div>

    <div class="grid-even">
      <div class="card">
        <h3 style="margin:0 0 14px;font-size:1.05rem;">Profile &amp; Notifications</h3>
        <form id="settings-profile-form">
          <div class="form-group">
            <label for="st-name">Full Name</label>
            <input class="form-control" id="st-name" value="${escapeHtml(user?.name || "")}" required />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Email</label>
              <input class="form-control" value="${escapeHtml(user?.email || "")}" disabled />
            </div>
            <div class="form-group">
              <label>Assigned Role</label>
              <div style="padding-top:8px;">${roleBadge(user?.role || "Student")}</div>
            </div>
          </div>
          <div class="form-group">
            <label for="st-dept">Department</label>
            <input class="form-control" id="st-dept" value="${escapeHtml(user?.department || "")}" required />
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;margin:14px 0;">
            <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;cursor:pointer;">
              <input type="checkbox" id="pref-inapp" ${prefs.in_app !== false ? "checked" : ""} />
              In-app Notification Bell alerts
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;cursor:pointer;">
              <input type="checkbox" id="pref-email" ${prefs.email !== false ? "checked" : ""} />
              Email summaries for bookings &amp; maintenance updates
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;cursor:pointer;">
              <input type="checkbox" id="pref-voice" ${prefs.voice_readout !== false ? "checked" : ""} />
              Enable Global Voice Bar spoken responses
            </label>
          </div>

          <button type="submit" class="btn btn-primary">
            <i data-lucide="save"></i><span>Save Preferences</span>
          </button>
        </form>
      </div>

      <div class="card plain">
        <h3 style="margin:0 0 14px;font-size:1.05rem;">Connected Infrastructure</h3>
        <div style="display:flex;flex-direction:column;gap:12px;font-size:0.88rem;">
          <div style="padding:12px;border-radius:12px;background:var(--mint-soft);border:var(--border-mint);">
            <strong>Supabase PostgreSQL:</strong>
            <span class="badge ${health.database?.status === "connected" ? "badge-success" : "badge-danger"}" style="margin-left:8px;">
              ${escapeHtml(health.database?.status || "unknown")}
            </span>
            <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:4px;">
              Database: ${escapeHtml(health.database?.database || "postgres")} · SSL Enforced
            </div>
          </div>
          <div style="padding:12px;border-radius:12px;background:var(--bg-pale);">
            <strong>API Gateway:</strong> All frontend modules, AI Chat, and Global Voice Bar route through <code>/api/v1/*</code> with JWT RBAC, sliding-window rate limiting, and audit logging.
          </div>
        </div>
      </div>
    </div>
  `;

  renderIcons();

  document.getElementById("settings-profile-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const voiceEnabled = document.getElementById("pref-voice").checked;
      const res = await api.patch("/auth/profile", {
        name: document.getElementById("st-name").value.trim(),
        department: document.getElementById("st-dept").value.trim(),
        notification_prefs: {
          in_app: document.getElementById("pref-inapp").checked,
          email: document.getElementById("pref-email").checked,
          voice_readout: voiceEnabled,
        },
      });
      state.user = res.user;
      state.speechOutputEnabled = voiceEnabled;
      showToast("Settings saved!", "success");
      if (typeof onProfileUpdated === "function") onProfileUpdated();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
