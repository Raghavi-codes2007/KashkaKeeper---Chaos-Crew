// Classrooms View: Search, Filter, Add, and Edit Classrooms
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons, statusBadge } from "../utils.js";
import { closeModal, openModal, showToast } from "../components/modal.js";

export async function renderClassroomsView(root, { onNavigate }) {
  const filters = state.classroomFilters;

  const canManage = ["Admin", "Staff", "Faculty"].includes(state.user?.role);

  const loadAndRender = async () => {
    const querySearch = state.globalSearch ? state.globalSearch : filters.search;
    const params = new URLSearchParams();
    if (filters.building) params.set("building", filters.building);
    if (filters.floor !== "") params.set("floor", filters.floor);
    if (filters.min_capacity) params.set("min_capacity", filters.min_capacity);
    if (filters.status) params.set("status", filters.status);
    if (filters.amenity) params.set("amenity", filters.amenity);
    if (querySearch) params.set("search", querySearch);

    const res = await api.get(`/classrooms?${params.toString()}`);
    const classrooms = res.classrooms || [];
    const buildings = res.buildings || [];

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Campus Classrooms</h1>
          <p>Browse buildings, floors, seating capacities, AV amenities, and live availability.</p>
        </div>
        ${
          canManage
            ? `<button type="button" class="btn btn-primary" id="add-classroom-btn">
                <i data-lucide="plus"></i>
                <span>Add Classroom</span>
              </button>`
            : ""
        }
      </div>

      <div class="card plain" style="margin-bottom:18px;">
        <div class="filter-bar" style="margin-bottom:0;">
          <input type="search" class="form-control" id="cr-filter-search" placeholder="Search room or name..." value="${escapeHtml(querySearch)}" />
          <select class="form-control" id="cr-filter-building">
            <option value="">All Buildings</option>
            ${buildings.map((b) => `<option value="${escapeHtml(b)}" ${filters.building === b ? "selected" : ""}>${escapeHtml(b)}</option>`).join("")}
          </select>
          <input type="number" class="form-control" id="cr-filter-floor" placeholder="Floor" style="width:100px;" value="${escapeHtml(filters.floor)}" />
          <input type="number" class="form-control" id="cr-filter-cap" placeholder="Min Capacity" style="width:130px;" value="${escapeHtml(filters.min_capacity)}" />
          <input type="text" class="form-control" id="cr-filter-amenity" placeholder="Amenity (e.g. Projector)" value="${escapeHtml(filters.amenity)}" />
          <select class="form-control" id="cr-filter-status">
            <option value="">All Statuses</option>
            ${["Available", "Occupied", "Maintenance"].map((s) => `<option value="${s}" ${filters.status === s ? "selected" : ""}>${s}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="cr-apply-filters">Filter</button>
          <button type="button" class="btn btn-outline btn-sm" id="cr-reset-filters">Reset</button>
        </div>
      </div>

      <div class="grid-cards">
        ${
          classrooms.length
            ? classrooms
                .map(
                  (c) => `
                  <article class="card">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px;">
                      <div>
                        <span style="font-size:0.75rem;color:var(--text-secondary);font-weight:600;">${escapeHtml(c.building)} · Floor ${c.floor}</span>
                        <h3 style="margin:2px 0 0;font-size:1.04rem;">${escapeHtml(c.room_number)} — ${escapeHtml(c.name)}</h3>
                      </div>
                      ${statusBadge(c.status)}
                    </div>

                    <div style="font-size:0.84rem;color:var(--text-secondary);margin-bottom:10px;">
                      <strong style="color:var(--text-dark);">Capacity:</strong> ${c.capacity} seats
                    </div>

                    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
                      ${(c.amenities || []).map((a) => `<span class="badge badge-neutral">${escapeHtml(a)}</span>`).join("")}
                    </div>

                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-primary btn-sm cr-book-now" data-id="${escapeHtml(c.id)}" ${c.status === "Maintenance" ? "disabled" : ""}>
                        <i data-lucide="calendar-plus"></i><span>Book</span>
                      </button>
                      ${
                        canManage
                          ? `<button type="button" class="btn btn-outline btn-sm cr-edit-btn" data-id="${escapeHtml(c.id)}">
                              <i data-lucide="pencil"></i><span>Edit</span>
                            </button>`
                          : ""
                      }
                    </div>
                  </article>`
                )
                .join("")
            : `<div class="card plain" style="grid-column:1/-1;text-align:center;color:var(--text-secondary);">No classrooms match these filters.</div>`
        }
      </div>
    `;

    renderIcons();

    document.getElementById("cr-apply-filters")?.addEventListener("click", () => {
      Object.assign(filters, {
        search: document.getElementById("cr-filter-search").value.trim(),
        building: document.getElementById("cr-filter-building").value,
        floor: document.getElementById("cr-filter-floor").value.trim(),
        min_capacity: document.getElementById("cr-filter-cap").value.trim(),
        amenity: document.getElementById("cr-filter-amenity").value.trim(),
        status: document.getElementById("cr-filter-status").value,
      });
      loadAndRender();
    });

    document.getElementById("cr-reset-filters")?.addEventListener("click", () => {
      Object.assign(filters, { building: "", floor: "", min_capacity: "", status: "", amenity: "", search: "" });
      state.globalSearch = "";
      loadAndRender();
    });

    root.querySelectorAll(".cr-book-now").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.preselectedClassroomId = btn.dataset.id;
        onNavigate("bookings");
      });
    });

    const openClassroomModal = (existing = null) => {
      openModal({
        title: existing ? `Edit ${existing.room_number}` : "Add New Classroom",
        bodyHtml: `
          <form id="classroom-modal-form">
            <div class="form-row">
              <div class="form-group">
                <label>Building</label>
                <input class="form-control" id="cm-building" value="${escapeHtml(existing?.building || "")}" placeholder="Aryabhatta Academic Block" required />
              </div>
              <div class="form-group">
                <label>Floor</label>
                <input class="form-control" type="number" id="cm-floor" value="${existing?.floor ?? 1}" required />
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Room Number</label>
                <input class="form-control" id="cm-room" value="${escapeHtml(existing?.room_number || "")}" placeholder="AB-204" required />
              </div>
              <div class="form-group">
                <label>Capacity</label>
                <input class="form-control" type="number" min="1" id="cm-capacity" value="${existing?.capacity || 60}" required />
              </div>
            </div>
            <div class="form-group">
              <label>Room Name</label>
              <input class="form-control" id="cm-name" value="${escapeHtml(existing?.name || "")}" placeholder="Smart Lecture Hall" required />
            </div>
            <div class="form-row">
              <div class="form-group">
                <label>Status</label>
                <select class="form-control" id="cm-status">
                  ${["Available", "Occupied", "Maintenance"].map((s) => `<option value="${s}" ${existing?.status === s ? "selected" : ""}>${s}</option>`).join("")}
                </select>
              </div>
              <div class="form-group">
                <label>Amenities (comma-separated)</label>
                <input class="form-control" id="cm-amenities" value="${escapeHtml((existing?.amenities || []).join(", "))}" placeholder="4K Projector, AC, Smart Board" />
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
              <button type="button" class="btn btn-outline" id="cm-cancel">Cancel</button>
              <button type="submit" class="btn btn-primary">${existing ? "Save Changes" : "Create Classroom"}</button>
            </div>
          </form>
        `,
        onMount: () => {
          document.getElementById("cm-cancel")?.addEventListener("click", closeModal);
          document.getElementById("classroom-modal-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const payload = {
              building: document.getElementById("cm-building").value.trim(),
              floor: Number(document.getElementById("cm-floor").value),
              room_number: document.getElementById("cm-room").value.trim(),
              name: document.getElementById("cm-name").value.trim(),
              capacity: Number(document.getElementById("cm-capacity").value),
              status: document.getElementById("cm-status").value,
              amenities: document
                .getElementById("cm-amenities")
                .value.split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            };
            try {
              if (existing) {
                await api.patch(`/classrooms/${existing.id}`, payload);
                showToast("Classroom updated!", "success");
              } else {
                await api.post("/classrooms", payload);
                showToast("Classroom created!", "success");
              }
              closeModal();
              loadAndRender();
            } catch (err) {
              showToast(err.message, "error");
            }
          });
        },
      });
    };

    document.getElementById("add-classroom-btn")?.addEventListener("click", () => openClassroomModal(null));
    root.querySelectorAll(".cr-edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = classrooms.find((x) => x.id === btn.dataset.id);
        if (target) openClassroomModal(target);
      });
    });
  };

  await loadAndRender();
}
