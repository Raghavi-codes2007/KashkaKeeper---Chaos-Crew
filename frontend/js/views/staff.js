// Staff Allocation View: Workload balance, SLA tracking, assign/reassign tasks
import { api } from "../api.js";
import { state } from "../state.js";
import { attachSortableTable, escapeHtml, formatDateTime, renderIcons, roleBadge, statusBadge } from "../utils.js";
import { showToast } from "../components/modal.js";

export async function renderStaffView(root) {
  const canAssign = ["Admin", "Staff", "Maintenance"].includes(state.user?.role);

  const loadAndRender = async () => {
    const [workloadRes, issuesRes] = await Promise.all([
      api.get("/staff/workload"),
      api.get("/maintenance"),
    ]);

    const staff = workloadRes.staff || [];
    const assignments = workloadRes.assignments || [];
    const openIssues = (issuesRes.issues || []).filter((i) => i.status !== "Resolved");

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Staff Allocation &amp; SLA Tracker</h1>
          <p>Monitor technician workload, assign maintenance tickets, and measure turnaround SLA.</p>
        </div>
      </div>

      <div class="grid-cards" style="margin-bottom:20px;">
        ${
          staff.length
            ? staff
                .map(
                  (s) => `
                  <article class="card">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px;">
                      <div>
                        <h3 style="margin:0;font-size:1rem;">${escapeHtml(s.name)}</h3>
                        <small style="color:var(--text-secondary);">${escapeHtml(s.department)}</small>
                      </div>
                      ${roleBadge(s.role)}
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;margin:12px 0;">
                      <div style="background:var(--white);padding:8px;border-radius:10px;border:var(--border-mint);">
                        <strong style="font-size:1.1rem;color:#991B1B;">${s.open_count}</strong>
                        <div style="font-size:0.7rem;color:var(--text-secondary);">Open</div>
                      </div>
                      <div style="background:var(--white);padding:8px;border-radius:10px;border:var(--border-mint);">
                        <strong style="font-size:1.1rem;color:#3B28A6;">${s.in_progress_count}</strong>
                        <div style="font-size:0.7rem;color:var(--text-secondary);">In Prog</div>
                      </div>
                      <div style="background:var(--white);padding:8px;border-radius:10px;border:var(--border-mint);">
                        <strong style="font-size:1.1rem;color:var(--teal-deep);">${s.resolved_count}</strong>
                        <div style="font-size:0.7rem;color:var(--text-secondary);">Resolved</div>
                      </div>
                    </div>
                    <div style="font-size:0.8rem;color:var(--text-secondary);">
                      Avg Resolution SLA: <strong style="color:var(--text-dark);">${s.avg_resolution_hours} hrs</strong>
                    </div>
                  </article>`
                )
                .join("")
            : `<div class="card plain"><p style="margin:0;color:var(--text-secondary);">No staff members registered.</p></div>`
        }
      </div>

      ${
        canAssign
          ? `
        <div class="card" style="margin-bottom:20px;">
          <h3 style="margin:0 0 14px;font-size:1.05rem;">Assign or Reassign Maintenance Ticket</h3>
          <form id="staff-assign-form">
            <div class="form-row">
              <div class="form-group">
                <label for="sa-issue">Open / In-Progress Issue</label>
                <select class="form-control" id="sa-issue" required>
                  ${
                    openIssues.length
                      ? openIssues
                          .map(
                            (i) =>
                              `<option value="${escapeHtml(i.id)}">[${escapeHtml(i.priority)}] ${escapeHtml(i.building)} ${escapeHtml(i.room_number)} — ${escapeHtml(i.title)}</option>`
                          )
                          .join("")
                      : `<option value="">No open maintenance issues</option>`
                  }
                </select>
              </div>
              <div class="form-group">
                <label for="sa-staff">Assign To Staff</label>
                <select class="form-control" id="sa-staff" required>
                  ${staff.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.role)} · ${s.active_load} active)</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="form-group">
              <label for="sa-notes">Dispatch Notes / Instructions</label>
              <input class="form-control" id="sa-notes" placeholder="e.g. Inspect breaker panel and bring spare HDMI coupler" />
            </div>
            <button type="submit" class="btn btn-primary" ${openIssues.length ? "" : "disabled"}>
              <i data-lucide="user-check"></i>
              <span>Assign Task</span>
            </button>
          </form>
        </div>`
          : ""
      }

      <div class="card plain">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">Assignment Log (${assignments.length})</h3>
        <div class="table-wrap">
          <table id="staff-assignments-table">
            <thead>
              <tr>
                <th data-sort="text">Staff Member</th>
                <th data-sort="text">Issue &amp; Room</th>
                <th data-sort="text">Priority</th>
                <th data-sort="text">Notes</th>
                <th data-sort="text">Status</th>
                <th data-sort="text">Assigned</th>
              </tr>
            </thead>
            <tbody>
              ${
                assignments.length
                  ? assignments
                      .map(
                        (a) => `
                        <tr>
                          <td><strong>${escapeHtml(a.staff_name)}</strong><br><small style="color:var(--text-secondary);">${escapeHtml(a.staff_role)}</small></td>
                          <td>${escapeHtml(a.issue_title)}<br><small style="color:var(--text-secondary);">${escapeHtml(a.building)} · ${escapeHtml(a.room_number)}</small></td>
                          <td>${statusBadge(a.issue_priority)}</td>
                          <td style="font-size:0.8rem;">${escapeHtml(a.notes || "—")}</td>
                          <td>
                            ${
                              canAssign
                                ? `<select class="form-control sa-status-sel" data-id="${escapeHtml(a.id)}" data-prev="${escapeHtml(a.status)}" style="padding:5px 8px;font-size:0.78rem;">
                                    ${["Assigned", "In Progress", "Completed", "Reassigned"].map((st) => `<option value="${st}" ${a.status === st ? "selected" : ""}>${st}</option>`).join("")}
                                  </select>`
                                : statusBadge(a.status)
                            }
                          </td>
                          <td style="font-size:0.78rem;color:var(--text-secondary);">${formatDateTime(a.assigned_at)}<br>by ${escapeHtml(a.assigned_by_name)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);">No assignments recorded yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    renderIcons();
    attachSortableTable(document.getElementById("staff-assignments-table"));

    document.getElementById("staff-assign-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api.post("/staff/assign", {
          issue_id: document.getElementById("sa-issue").value,
          staff_id: document.getElementById("sa-staff").value,
          notes: document.getElementById("sa-notes").value.trim(),
        });
        showToast("Staff task assigned!", "success");
        loadAndRender();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    root.querySelectorAll(".sa-status-sel").forEach((sel) => {
      sel.addEventListener("change", async () => {
        try {
          await api.patch(`/staff/assignments/${sel.dataset.id}`, { status: sel.value });
          showToast(`Assignment marked ${sel.value}`, "success");
          loadAndRender();
        } catch (err) {
          sel.value = sel.dataset.prev || "Assigned";
          showToast(err.message, "error");
        }
      });
    });
  };

  await loadAndRender();
}
