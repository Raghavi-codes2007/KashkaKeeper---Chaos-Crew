// Shared UI formatting, XSS escaping, Lucide rendering, and badge helpers

export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

export function statusBadge(status) {
  const map = {
    Available: "badge-success",
    Confirmed: "badge-success",
    Resolved: "badge-success",
    Completed: "badge-success",
    Occupied: "badge-info",
    "In Progress": "badge-info",
    Assigned: "badge-info",
    Pending: "badge-warn",
    Medium: "badge-warn",
    Maintenance: "badge-warn",
    Open: "badge-danger",
    High: "badge-danger",
    Critical: "badge-danger",
    Cancelled: "badge-neutral",
    Reassigned: "badge-neutral",
    Low: "badge-neutral",
  };
  const cls = map[status] || "badge-neutral";
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

export function roleBadge(role) {
  const map = {
    Admin: "badge-info",
    Staff: "badge-success",
    Maintenance: "badge-warn",
    Faculty: "badge-info",
    Student: "badge-neutral",
  };
  return `<span class="badge ${map[role] || "badge-neutral"}">${escapeHtml(role)}</span>`;
}

export function formatDateTime(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function localTodayIso() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function initials(name) {
  if (!name) return "KK";
  const parts = String(name).trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "KK";
}

export function attachSortableTable(tableEl) {
  if (!tableEl) return;
  const headers = tableEl.querySelectorAll("thead th[data-sort]");
  headers.forEach((th) => {
    const idx = th.cellIndex;
    th.addEventListener("click", () => {
      const tbody = tableEl.querySelector("tbody");
      if (!tbody) return;
      const rows = Array.from(tbody.querySelectorAll("tr"));
      const asc = th.dataset.dir !== "asc";
      th.dataset.dir = asc ? "asc" : "desc";
      rows.sort((a, b) => {
        const av = (a.children[idx]?.innerText || "").trim().toLowerCase();
        const bv = (b.children[idx]?.innerText || "").trim().toLowerCase();
        const an = Number(av);
        const bn = Number(bv);
        if (!Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== "") {
          return asc ? an - bn : bn - an;
        }
        return asc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
      rows.forEach((r) => tbody.appendChild(r));
    });
  });
}
