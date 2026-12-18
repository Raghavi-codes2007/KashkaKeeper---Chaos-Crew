// Dashboard View: Live KPIs, Floor-wise Availability Chart, Quick Actions, Recent Bookings & Maintenance Issues
import { api } from "../api.js";
import { state } from "../state.js";
import { attachSortableTable, escapeHtml, renderIcons, statusBadge } from "../utils.js";
import { openModal } from "../components/modal.js";

export async function renderDashboardView(root, { onNavigate, onOpenAi }) {
  root.innerHTML = `<div class="card"><p style="margin:0;color:var(--text-secondary);">Loading live KakshaKeeper dashboard analytics...</p></div>`;

  let data;
  try {
    data = await api.get("/dashboard/summary");
  } catch (err) {
    root.innerHTML = `<div class="card"><p style="color:#991B1B;margin:0;">Failed to load dashboard: ${escapeHtml(err.message)}</p></div>`;
    return;
  }

  const { kpis, floor_availability, recent_bookings, maintenance_issues } = data;
  const q = (state.globalSearch || "").toLowerCase().trim();

  const filteredBookings = q
    ? recent_bookings.filter((b) =>
        `${b.title} ${b.building} ${b.room_number} ${b.booked_by}`.toLowerCase().includes(q)
      )
    : recent_bookings;

  const filteredIssues = q
    ? maintenance_issues.filter((i) =>
        `${i.title} ${i.building} ${i.room_number} ${i.priority} ${i.assigned_staff_name || ""}`
          .toLowerCase()
          .includes(q)
      )
    : maintenance_issues;

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Campus Operations Dashboard</h1>
        <p>Real-time classroom availability, conflict-free bookings, and maintenance status across KakshaKeeper.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="dash-book-btn">
          <i data-lucide="calendar-plus"></i>
          <span>Book Classroom</span>
        </button>
        <button type="button" class="btn btn-secondary" id="dash-issue-btn">
          <i data-lucide="alert-triangle"></i>
          <span>Report Issue</span>
        </button>
      </div>
    </div>

    <!-- KPI Cards -->
    <section class="kpi-grid">
      <div class="card kpi-card">
        <div>
          <div class="kpi-label">Total Classrooms</div>
          <div class="kpi-value">${kpis.total_classrooms}</div>
          <div class="kpi-sub">${kpis.active_users} active campus users</div>
        </div>
        <div class="kpi-icon"><i data-lucide="building-2"></i></div>
      </div>

      <div class="card kpi-card">
        <div>
          <div class="kpi-label">Available Classrooms</div>
          <div class="kpi-value">${kpis.available_classrooms}</div>
          <div class="kpi-sub">Ready for instant reservation</div>
        </div>
        <div class="kpi-icon"><i data-lucide="check-circle-2"></i></div>
      </div>

      <div class="card kpi-card highlight">
        <div>
          <div class="kpi-label">Occupied Classrooms</div>
          <div class="kpi-value">${kpis.occupied_classrooms}</div>
          <div class="kpi-sub">Currently in active session</div>
        </div>
        <div class="kpi-icon"><i data-lucide="users"></i></div>
      </div>

      <div class="card kpi-card highlight">
        <div>
          <div class="kpi-label">Maintenance Issues</div>
          <div class="kpi-value">${kpis.open_issues}</div>
          <div class="kpi-sub">${kpis.critical_issues} high/critical open</div>
        </div>
        <div class="kpi-icon"><i data-lucide="wrench"></i></div>
      </div>
    </section>

    <!-- Floor-wise Chart + Quick Actions -->
    <section class="grid-2">
      <div class="card plain">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3 style="margin:0;font-size:1.05rem;">Floor-wise Classroom Availability</h3>
          <span class="badge badge-success">Live DB</span>
        </div>
        <div class="chart-bars">
          ${
            floor_availability.length
              ? floor_availability
                  .map((f) => {
                    const tot = Math.max(f.total, 1);
                    const pAvail = (f.available / tot) * 100;
                    const pOcc = (f.occupied / tot) * 100;
                    const pMaint = (f.maintenance / tot) * 100;
                    return `
                      <div>
                        <div class="chart-row-label">
                          <span>Floor ${f.floor}</span>
                          <span style="color:var(--text-secondary);">${f.available} Avail · ${f.occupied} Occ · ${f.maintenance} Maint (${f.total} total)</span>
                        </div>
                        <div class="stacked-bar" title="Available: ${f.available}, Occupied: ${f.occupied}, Maintenance: ${f.maintenance}">
                          <div class="seg-avail" style="width:${pAvail}%"></div>
                          <div class="seg-occ" style="width:${pOcc}%"></div>
                          <div class="seg-maint" style="width:${pMaint}%"></div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
              : `<p style="color:var(--text-secondary);margin:0;">No classrooms registered yet.</p>`
          }
        </div>
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:#085A4C;"></i>Available</span>
          <span><i class="legend-dot" style="background:#8776F8;"></i>Occupied</span>
          <span><i class="legend-dot" style="background:#F59E0B;"></i>Maintenance</span>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 14px;font-size:1.05rem;">Quick Actions</h3>
        <div class="quick-actions-grid">
          <button type="button" class="quick-action-tile" data-qa="bookings">
            <i data-lucide="calendar-check-2" style="color:var(--teal-deep);"></i>
            <strong>Book a Classroom</strong>
            <small>Live conflict prevention</small>
          </button>
          <button type="button" class="quick-action-tile" data-qa="maintenance">
            <i data-lucide="camera" style="color:#B45309;"></i>
            <strong>Report Issue</strong>
            <small>Attach photo &amp; priority</small>
          </button>
          <button type="button" class="quick-action-tile" data-qa="messages">
            <i data-lucide="message-square-text" style="color:var(--lavender);"></i>
            <strong>Message Staff</strong>
            <small>Direct student–staff chat</small>
          </button>
          <button type="button" class="quick-action-tile" id="qa-open-ai">
            <i data-lucide="sparkles" style="color:var(--lavender);"></i>
            <strong>Open AI Assistant</strong>
            <small>Voice &amp; Gemini campus Q&amp;A</small>
          </button>
        </div>
      </div>
    </section>

    <!-- Recent Bookings & Maintenance Issues -->
    <section class="grid-even">
      <div class="card plain">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:1.02rem;">Recent Bookings</h3>
          <button type="button" class="btn btn-sm btn-outline" id="view-all-bookings-btn">View All</button>
        </div>
        <div class="table-wrap">
          <table id="dash-bookings-table">
            <thead>
              <tr>
                <th data-sort="text">Event / Class</th>
                <th data-sort="text">Room</th>
                <th data-sort="text">Schedule</th>
                <th data-sort="text">Status</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredBookings.length
                  ? filteredBookings
                      .map(
                        (b) => `
                        <tr>
                          <td>
                            <strong>${escapeHtml(b.title)}</strong>
                            <div style="font-size:0.74rem;color:var(--text-secondary);">${escapeHtml(b.booked_by)} (${escapeHtml(b.booked_by_role)})</div>
                          </td>
                          <td>${escapeHtml(b.building)}<br><small style="color:var(--text-secondary);">${escapeHtml(b.room_number)}</small></td>
                          <td>${escapeHtml(b.booking_date)}<br><small style="color:var(--text-secondary);">${escapeHtml(b.start_time.slice(0, 5))}–${escapeHtml(b.end_time.slice(0, 5))}</small></td>
                          <td>
                            ${statusBadge(b.status)}
                            <div style="margin-top:4px;"><span class="badge badge-success" style="font-size:0.66rem;">Conflict-Free</span></div>
                          </td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);">No matching bookings found.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card plain">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:1.02rem;">Maintenance Issues</h3>
          <button type="button" class="btn btn-sm btn-outline" id="view-all-issues-btn">View All</button>
        </div>
        <div class="table-wrap">
          <table id="dash-issues-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th data-sort="text">Issue</th>
                <th data-sort="text">Priority</th>
                <th data-sort="text">Status</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredIssues.length
                  ? filteredIssues
                      .map(
                        (m) => `
                        <tr>
                          <td>
                            ${
                              m.image_url
                                ? `<img src="${escapeHtml(m.image_url)}" alt="Issue photo" class="issue-thumb" data-preview="${escapeHtml(m.image_url)}" />`
                                : `<div class="issue-thumb" style="display:flex;align-items:center;justify-content:center;background:var(--mint-soft);color:var(--teal-deep);"><i data-lucide="image"></i></div>`
                            }
                          </td>
                          <td>
                            <strong>${escapeHtml(m.title)}</strong>
                            <div style="font-size:0.74rem;color:var(--text-secondary);">${escapeHtml(m.building)} ${escapeHtml(m.room_number)} · ${escapeHtml(m.assigned_staff_name || "Unassigned")}</div>
                          </td>
                          <td>${statusBadge(m.priority)}</td>
                          <td>${statusBadge(m.status)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="4" style="text-align:center;color:var(--text-secondary);">No maintenance issues found.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `;

  renderIcons();
  attachSortableTable(document.getElementById("dash-bookings-table"));
  attachSortableTable(document.getElementById("dash-issues-table"));

  document.getElementById("dash-book-btn")?.addEventListener("click", () => onNavigate("bookings"));
  document.getElementById("dash-issue-btn")?.addEventListener("click", () => onNavigate("maintenance"));
  document.getElementById("view-all-bookings-btn")?.addEventListener("click", () => onNavigate("bookings"));
  document.getElementById("view-all-issues-btn")?.addEventListener("click", () => onNavigate("maintenance"));
  document.getElementById("qa-open-ai")?.addEventListener("click", onOpenAi);

  root.querySelectorAll(".quick-action-tile[data-qa]").forEach((btn) => {
    btn.addEventListener("click", () => onNavigate(btn.dataset.qa));
  });

  root.querySelectorAll("img[data-preview]").forEach((img) => {
    img.addEventListener("click", () => {
      openModal({
        title: "Maintenance Issue Photo",
        bodyHtml: `<img src="${escapeHtml(img.dataset.preview)}" alt="Maintenance issue attachment" style="width:100%;border-radius:12px;" />`,
      });
    });
  });
}
