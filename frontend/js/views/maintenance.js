// Maintenance View: Report issues, upload photos via Image Storage Service, filter, assign & resolve
import { api } from "../api.js";
import { state } from "../state.js";
import { attachSortableTable, escapeHtml, formatDateTime, renderIcons, statusBadge } from "../utils.js";
import { openModal, showToast } from "../components/modal.js";

export async function renderMaintenanceView(root) {
  const filters = state.maintenanceFilters;
  const isStaff = ["Admin", "Staff", "Maintenance"].includes(state.user?.role);

  const loadAndRender = async () => {
    const querySearch = state.globalSearch ? state.globalSearch : filters.search;
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.priority) params.set("priority", filters.priority);
    if (querySearch) params.set("search", querySearch);

    const [roomsRes, issuesRes, staffRes] = await Promise.all([
      api.get("/classrooms"),
      api.get(`/maintenance?${params.toString()}`),
      isStaff ? api.get("/auth/users") : Promise.resolve({ users: [] }),
    ]);

    const rooms = roomsRes.classrooms || [];
    const issues = issuesRes.issues || [];
    const staffPool = (staffRes.users || []).filter((u) =>
      ["Maintenance", "Staff", "Admin"].includes(u.role)
    );

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Maintenance &amp; Infrastructure Issues</h1>
          <p>Report classroom faults with photo proof, assign technicians, and track resolution progress.</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 style="margin:0 0 14px;font-size:1.05rem;">Report a Maintenance Issue</h3>
          <form id="maint-create-form">
            <div class="form-row">
              <div class="form-group">
                <label for="mt-room">Classroom</label>
                <select class="form-control" id="mt-room" required>
                  ${rooms
                    .map(
                      (r) =>
                        `<option value="${escapeHtml(r.id)}">${escapeHtml(r.building)} · ${escapeHtml(r.room_number)} (${escapeHtml(r.name)})</option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="form-group">
                <label for="mt-priority">Priority</label>
                <select class="form-control" id="mt-priority">
                  ${["Low", "Medium", "High", "Critical"].map((p) => `<option value="${p}" ${p === "Medium" ? "selected" : ""}>${p}</option>`).join("")}
                </select>
              </div>
            </div>
            <div class="form-group">
              <label for="mt-title">Issue Summary</label>
              <input class="form-control" id="mt-title" placeholder="e.g. Smart Board touch calibration unresponsive" required />
            </div>
            <div class="form-group">
              <label for="mt-desc">Detailed Description</label>
              <textarea class="form-control" id="mt-desc" rows="3" placeholder="Describe symptoms, error lights, or safety impact..." required></textarea>
            </div>
            <div class="form-group">
              <label for="mt-photo">Photo Attachment (JPEG, PNG, WebP · max 5 MB via Supabase Storage)</label>
              <input class="form-control" type="file" id="mt-photo" accept="image/jpeg,image/png,image/webp" />
            </div>
            <button type="submit" class="btn btn-primary" id="mt-submit-btn" style="width:100%;">
              <i data-lucide="wrench"></i>
              <span>Submit Maintenance Report</span>
            </button>
          </form>
        </div>

        <div class="card plain">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">Filter Active Issues</h3>
          <div class="form-group">
            <label>Search</label>
            <input type="search" class="form-control" id="mt-f-search" placeholder="Search title, room, building..." value="${escapeHtml(querySearch)}" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Status</label>
              <select class="form-control" id="mt-f-status">
                <option value="">All Statuses</option>
                ${["Open", "In Progress", "Resolved"].map((s) => `<option value="${s}" ${filters.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Priority</label>
              <select class="form-control" id="mt-f-priority">
                <option value="">All Priorities</option>
                ${["Critical", "High", "Medium", "Low"].map((p) => `<option value="${p}" ${filters.priority === p ? "selected" : ""}>${p}</option>`).join("")}
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="mt-apply-filters">Apply Filters</button>
            <button type="button" class="btn btn-outline btn-sm" id="mt-reset-filters">Reset</button>
          </div>
        </div>
      </div>

      <div class="card plain">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">Maintenance Queue (${issues.length})</h3>
        <div class="table-wrap">
          <table id="maintenance-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th data-sort="text">Issue &amp; Classroom</th>
                <th data-sort="text">Priority</th>
                <th data-sort="text">Status</th>
                <th data-sort="text">Assigned Staff</th>
                <th data-sort="text">Reported</th>
                ${isStaff ? `<th>Workflow</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${
                issues.length
                  ? issues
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
                            <div style="font-size:0.78rem;color:var(--text-secondary);">${escapeHtml(m.building)} · ${escapeHtml(m.room_number)}</div>
                            <div style="font-size:0.76rem;color:var(--text-secondary);margin-top:2px;">${escapeHtml(m.description)}</div>
                          </td>
                          <td>${statusBadge(m.priority)}</td>
                          <td>${statusBadge(m.status)}</td>
                          <td>${escapeHtml(m.assigned_staff_name || "Unassigned")}</td>
                          <td style="font-size:0.78rem;color:var(--text-secondary);">${escapeHtml(m.reporter_name)}<br>${formatDateTime(m.created_at)}</td>
                          ${
                            isStaff
                              ? `<td>
                                  <div style="display:flex;flex-direction:column;gap:6px;min-width:150px;">
                                    <select class="form-control mt-status-sel" data-id="${escapeHtml(m.id)}" data-prev="${escapeHtml(m.status)}" style="padding:5px 8px;font-size:0.78rem;">
                                      ${["Open", "In Progress", "Resolved"].map((s) => `<option value="${s}" ${m.status === s ? "selected" : ""}>${s}</option>`).join("")}
                                    </select>
                                    <select class="form-control mt-staff-sel" data-id="${escapeHtml(m.id)}" data-prev="${escapeHtml(m.assigned_staff_id || "")}" style="padding:5px 8px;font-size:0.78rem;">
                                      <option value="">Assign Staff...</option>
                                      ${staffPool
                                        .map(
                                          (u) =>
                                            `<option value="${escapeHtml(u.id)}" ${m.assigned_staff_id === u.id ? "selected" : ""}>${escapeHtml(u.name)} (${escapeHtml(u.role)})</option>`
                                        )
                                        .join("")}
                                    </select>
                                  </div>
                                </td>`
                              : ""
                          }
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="${isStaff ? 7 : 6}" style="text-align:center;color:var(--text-secondary);">No maintenance issues match your filter.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    renderIcons();
    attachSortableTable(document.getElementById("maintenance-table"));

    document.getElementById("mt-apply-filters")?.addEventListener("click", () => {
      Object.assign(filters, {
        search: document.getElementById("mt-f-search").value.trim(),
        status: document.getElementById("mt-f-status").value,
        priority: document.getElementById("mt-f-priority").value,
      });
      loadAndRender();
    });

    document.getElementById("mt-reset-filters")?.addEventListener("click", () => {
      Object.assign(filters, { status: "", priority: "", search: "" });
      state.globalSearch = "";
      loadAndRender();
    });

    document.getElementById("maint-create-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("mt-submit-btn");
      btn.disabled = true;

      try {
        let imageUrl = null;
        const fileInput = document.getElementById("mt-photo");
        if (fileInput?.files?.length) {
          const fd = new FormData();
          fd.append("file", fileInput.files[0]);
          const uploadRes = await api.post("/maintenance/upload-image", fd);
          imageUrl = uploadRes.image_url;
        }

        await api.post("/maintenance", {
          classroom_id: document.getElementById("mt-room").value,
          priority: document.getElementById("mt-priority").value,
          title: document.getElementById("mt-title").value.trim(),
          description: document.getElementById("mt-desc").value.trim(),
          image_url: imageUrl,
        });

        showToast("Maintenance issue submitted!", "success");
        loadAndRender();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });

    root.querySelectorAll(".mt-status-sel").forEach((sel) => {
      sel.addEventListener("change", async () => {
        try {
          await api.patch(`/maintenance/${sel.dataset.id}`, { status: sel.value });
          showToast(`Status updated to ${sel.value}`, "success");
          loadAndRender();
        } catch (err) {
          sel.value = sel.dataset.prev || "Open";
          showToast(err.message, "error");
        }
      });
    });

    root.querySelectorAll(".mt-staff-sel").forEach((sel) => {
      sel.addEventListener("change", async () => {
        if (!sel.value) return;
        try {
          await api.post("/staff/assign", {
            issue_id: sel.dataset.id,
            staff_id: sel.value,
            notes: "Assigned from Maintenance Queue",
          });
          showToast("Staff technician assigned!", "success");
          loadAndRender();
        } catch (err) {
          sel.value = sel.dataset.prev || "";
          showToast(err.message, "error");
        }
      });
    });

    root.querySelectorAll("img[data-preview]").forEach((img) => {
      img.addEventListener("click", () => {
        openModal({
          title: "Maintenance Issue Photo",
          bodyHtml: `<img src="${escapeHtml(img.dataset.preview)}" alt="Issue photo" style="width:100%;border-radius:12px;" />`,
        });
      });
    });
  };

  await loadAndRender();
}
