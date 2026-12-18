// Reports View: Booking utilization statistics, maintenance turnaround metrics & CSV export
import { api } from "../api.js";
import { attachSortableTable, escapeHtml, renderIcons, statusBadge } from "../utils.js";
import { showToast } from "../components/modal.js";

export async function renderReportsView(root) {
  const data = await api.get("/reports/overview");
  const util = data.building_utilization || [];
  const maint = data.maintenance_metrics || [];
  const topRooms = data.top_rooms || [];
  const maxHours = Math.max(...util.map((u) => u.booked_hours || 0), 1);

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Utilization &amp; Turnaround Reports</h1>
        <p>Live booking utilization by building, maintenance resolution SLAs, and CSV exports.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" data-export="bookings">
          <i data-lucide="download"></i><span>Export Bookings CSV</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-export="maintenance">
          <i data-lucide="download"></i><span>Export Maintenance CSV</span>
        </button>
        <button type="button" class="btn btn-outline btn-sm" data-export="classrooms">
          <i data-lucide="download"></i><span>Export Classrooms CSV</span>
        </button>
      </div>
    </div>

    <div class="grid-even">
      <div class="card">
        <h3 style="margin:0 0 14px;font-size:1.05rem;">Building Booking Utilization</h3>
        <div class="chart-bars">
          ${util
            .map((u) => {
              const pct = Math.min(100, Math.round(((u.booked_hours || 0) / maxHours) * 100));
              return `
                <div>
                  <div class="chart-row-label">
                    <span>${escapeHtml(u.building)} (${u.room_count} rooms)</span>
                    <span style="color:var(--teal-deep);">${u.total_bookings} bookings · ${u.booked_hours} hrs</span>
                  </div>
                  <div class="stacked-bar">
                    <div class="seg-avail" style="width:${pct}%"></div>
                  </div>
                </div>`;
            })
            .join("")}
        </div>
      </div>

      <div class="card plain">
        <h3 style="margin:0 0 14px;font-size:1.05rem;">Maintenance Turnaround by Priority</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Priority</th>
                <th>Total</th>
                <th>Open</th>
                <th>In Prog</th>
                <th>Resolved</th>
                <th>Avg SLA (hrs)</th>
              </tr>
            </thead>
            <tbody>
              ${
                maint.length
                  ? maint
                      .map(
                        (m) => `
                        <tr>
                          <td>${statusBadge(m.priority)}</td>
                          <td><strong>${m.total_count}</strong></td>
                          <td>${m.open_count}</td>
                          <td>${m.in_progress_count}</td>
                          <td>${m.resolved_count}</td>
                          <td>${m.avg_turnaround_hours} hrs</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);">No maintenance metrics yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="card plain">
      <h3 style="margin:0 0 12px;font-size:1.05rem;">Room Activity Breakdown</h3>
      <div class="table-wrap">
        <table id="reports-rooms-table">
          <thead>
            <tr>
              <th data-sort="text">Building</th>
              <th data-sort="text">Room</th>
              <th data-sort="num">Capacity</th>
              <th data-sort="num">Active Bookings</th>
              <th data-sort="num">Logged Issues</th>
            </tr>
          </thead>
          <tbody>
            ${topRooms
              .map(
                (r) => `
                <tr>
                  <td>${escapeHtml(r.building)}</td>
                  <td><strong>${escapeHtml(r.room_number)}</strong> — ${escapeHtml(r.classroom_name)}</td>
                  <td>${r.capacity}</td>
                  <td>${r.booking_count}</td>
                  <td>${r.issue_count}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderIcons();
  attachSortableTable(document.getElementById("reports-rooms-table"));

  root.querySelectorAll("button[data-export]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api.downloadCsv(btn.dataset.export);
        showToast(`Downloaded ${btn.dataset.export} report CSV.`, "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}
