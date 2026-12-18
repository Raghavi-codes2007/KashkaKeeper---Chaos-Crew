// Bookings View: Reserve classrooms with real-time conflict detection, edit & cancel
import { api } from "../api.js";
import { state } from "../state.js";
import { attachSortableTable, escapeHtml, localTodayIso, renderIcons, statusBadge } from "../utils.js";
import { closeModal, openModal, showToast } from "../components/modal.js";

export async function renderBookingsView(root) {
  const todayIso = localTodayIso();

  const loadAndRender = async () => {
    const [roomsRes, bookingsRes] = await Promise.all([api.get("/classrooms"), api.get("/bookings")]);
    const rooms = roomsRes.classrooms || [];
    const bookings = bookingsRes.bookings || [];
    const preselected = state.preselectedClassroomId || rooms[0]?.id || "";
    state.preselectedClassroomId = null;

    const q = (state.globalSearch || "").toLowerCase().trim();
    const visibleBookings = q
      ? bookings.filter((b) =>
          `${b.title} ${b.building} ${b.room_number} ${b.user_name}`.toLowerCase().includes(q)
        )
      : bookings;

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Classroom Bookings</h1>
          <p>Reserve rooms with real-time conflict prevention and instant notification alerts.</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 style="margin:0 0 14px;font-size:1.05rem;">Reserve a Classroom</h3>
          <form id="booking-create-form">
            <div class="form-group">
              <label for="bk-room">Classroom</label>
              <select class="form-control" id="bk-room" required>
                ${rooms
                  .map(
                    (r) =>
                      `<option value="${escapeHtml(r.id)}" ${r.id === preselected ? "selected" : ""}>${escapeHtml(r.building)} · ${escapeHtml(r.room_number)} (${escapeHtml(r.name)}, Cap ${r.capacity}) [${escapeHtml(r.status)}]</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="form-group">
              <label for="bk-title">Session / Event Title</label>
              <input class="form-control" id="bk-title" placeholder="e.g. CS402 Machine Learning Seminar" required />
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="bk-date">Date</label>
                <input class="form-control" type="date" id="bk-date" value="${todayIso}" required />
              </div>
              <div class="form-group">
                <label>Time Window</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                  <input class="form-control" type="time" id="bk-start" value="10:00" required />
                  <input class="form-control" type="time" id="bk-end" value="11:30" required />
                </div>
              </div>
            </div>

            <div id="conflict-banner" style="margin-bottom:14px;padding:10px 12px;border-radius:10px;font-size:0.84rem;background:var(--mint-soft);color:var(--teal-dark);">
              Checking slot availability...
            </div>

            <button type="submit" class="btn btn-primary" id="bk-submit-btn" style="width:100%;">
              <i data-lucide="calendar-check-2"></i>
              <span>Confirm Conflict-Free Booking</span>
            </button>
          </form>
        </div>

        <div class="card plain">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">Booking Policy &amp; Conflict Guard</h3>
          <ul style="margin:0;padding-left:18px;color:var(--text-secondary);font-size:0.88rem;line-height:1.7;">
            <li>Every reservation checks overlapping slots in Supabase PostgreSQL with row-level locking.</li>
            <li>Rooms marked <strong>Maintenance</strong> cannot be booked until resolved by facility staff.</li>
            <li>Confirmed and cancelled bookings automatically notify participants in the Notification Bell.</li>
            <li>You can reschedule or cancel your bookings anytime from the table below.</li>
          </ul>
        </div>
      </div>

      <div class="card plain">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:1.05rem;">All Reservations (${visibleBookings.length})</h3>
        </div>
        <div class="table-wrap">
          <table id="bookings-table">
            <thead>
              <tr>
                <th data-sort="text">Title</th>
                <th data-sort="text">Classroom</th>
                <th data-sort="text">Date</th>
                <th data-sort="text">Time</th>
                <th data-sort="text">Booked By</th>
                <th data-sort="text">Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${
                visibleBookings.length
                  ? visibleBookings
                      .map((b) => {
                        const canModify =
                          b.user_id === state.user?.id || ["Admin", "Staff"].includes(state.user?.role);
                        return `
                          <tr>
                            <td><strong>${escapeHtml(b.title)}</strong></td>
                            <td>${escapeHtml(b.building)} · ${escapeHtml(b.room_number)}</td>
                            <td>${escapeHtml(b.booking_date)}</td>
                            <td>${escapeHtml(b.start_time.slice(0, 5))} – ${escapeHtml(b.end_time.slice(0, 5))}</td>
                            <td>${escapeHtml(b.user_name)} <small style="color:var(--text-secondary);">(${escapeHtml(b.user_role)})</small></td>
                            <td>${statusBadge(b.status)}</td>
                            <td>
                              ${
                                canModify && b.status !== "Cancelled"
                                  ? `<div style="display:flex;gap:6px;">
                                      <button type="button" class="btn btn-outline btn-sm bk-edit-btn" data-id="${escapeHtml(b.id)}">Edit</button>
                                      <button type="button" class="btn btn-danger btn-sm bk-cancel-btn" data-id="${escapeHtml(b.id)}">Cancel</button>
                                    </div>`
                                  : `<span style="color:var(--text-secondary);font-size:0.78rem;">—</span>`
                              }
                            </td>
                          </tr>`;
                      })
                      .join("")
                  : `<tr><td colspan="7" style="text-align:center;color:var(--text-secondary);">No reservations found.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    renderIcons();
    attachSortableTable(document.getElementById("bookings-table"));

    const runConflictCheck = async () => {
      const classroomId = document.getElementById("bk-room")?.value;
      const bDate = document.getElementById("bk-date")?.value;
      const start = document.getElementById("bk-start")?.value;
      const end = document.getElementById("bk-end")?.value;
      const banner = document.getElementById("conflict-banner");
      const submitBtn = document.getElementById("bk-submit-btn");
      if (!classroomId || !bDate || !start || !end || !banner) return;

      try {
        const res = await api.get(
          `/bookings/check-conflict?classroom_id=${encodeURIComponent(classroomId)}&booking_date=${encodeURIComponent(bDate)}&start_time=${encodeURIComponent(start)}&end_time=${encodeURIComponent(end)}`
        );
        if (res.has_conflict) {
          const detail = res.conflicts?.[0]
            ? ` Conflict: "${res.conflicts[0].title}" (${res.conflicts[0].start_time.slice(0, 5)}–${res.conflicts[0].end_time.slice(0, 5)}).`
            : "";
          banner.style.background = "#FEE2E2";
          banner.style.color = "#991B1B";
          banner.textContent = `${res.reason}${detail}`;
          if (submitBtn) submitBtn.disabled = true;
        } else {
          banner.style.background = "var(--mint-soft)";
          banner.style.color = "var(--teal-dark)";
          banner.textContent = res.reason;
          if (submitBtn) submitBtn.disabled = false;
        }
      } catch (err) {
        banner.style.background = "#FEF3C7";
        banner.style.color = "#92400E";
        banner.textContent = err.message;
        if (submitBtn) submitBtn.disabled = false;
      }
    };

    ["bk-room", "bk-date", "bk-start", "bk-end"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", runConflictCheck);
    });
    runConflictCheck();

    document.getElementById("booking-create-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById("bk-submit-btn");
      if (submitBtn) submitBtn.disabled = true;
      try {
        await api.post("/bookings", {
          classroom_id: document.getElementById("bk-room").value,
          title: document.getElementById("bk-title").value.trim(),
          booking_date: document.getElementById("bk-date").value,
          start_time: document.getElementById("bk-start").value,
          end_time: document.getElementById("bk-end").value,
        });
        showToast("Classroom booked successfully!", "success");
        loadAndRender();
      } catch (err) {
        showToast(err.message, "error");
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    root.querySelectorAll(".bk-cancel-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api.patch(`/bookings/${btn.dataset.id}`, { status: "Cancelled" });
          showToast("Booking cancelled.", "info");
          loadAndRender();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    root.querySelectorAll(".bk-edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const b = bookings.find((x) => x.id === btn.dataset.id);
        if (!b) return;
        openModal({
          title: "Reschedule / Edit Booking",
          bodyHtml: `
            <form id="bk-edit-form">
              <div class="form-group">
                <label>Title</label>
                <input class="form-control" id="bke-title" value="${escapeHtml(b.title)}" required />
              </div>
              <div class="form-group">
                <label>Date</label>
                <input class="form-control" type="date" id="bke-date" value="${escapeHtml(b.booking_date)}" required />
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>Start Time</label>
                  <input class="form-control" type="time" id="bke-start" value="${escapeHtml(b.start_time.slice(0, 5))}" required />
                </div>
                <div class="form-group">
                  <label>End Time</label>
                  <input class="form-control" type="time" id="bke-end" value="${escapeHtml(b.end_time.slice(0, 5))}" required />
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;">
                <button type="button" class="btn btn-outline" id="bke-cancel">Close</button>
                <button type="submit" class="btn btn-primary">Save Update</button>
              </div>
            </form>
          `,
          onMount: () => {
            document.getElementById("bke-cancel")?.addEventListener("click", closeModal);
            document.getElementById("bk-edit-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              try {
                await api.patch(`/bookings/${b.id}`, {
                  title: document.getElementById("bke-title").value.trim(),
                  booking_date: document.getElementById("bke-date").value,
                  start_time: document.getElementById("bke-start").value,
                  end_time: document.getElementById("bke-end").value,
                });
                closeModal();
                showToast("Booking updated!", "success");
                loadAndRender();
              } catch (err) {
                showToast(err.message, "error");
              }
            });
          },
        });
      });
    });
  };

  await loadAndRender();
}
