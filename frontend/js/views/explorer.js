// Campus Explorer View: Client-side Google Maps Platform SDK + Interactive Building/Maintenance Directory
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons, statusBadge } from "../utils.js";

function loadGoogleMapsSdk(apiKey) {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.maps) {
      resolve(window.google.maps);
      return;
    }
    const existing = document.getElementById("google-maps-sdk-script");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google?.maps));
      existing.addEventListener("error", reject);
      return;
    }
    const script = document.createElement("script");
    script.id = "google-maps-sdk-script";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google?.maps);
    script.onerror = () => reject(new Error("Failed to load Google Maps JS SDK."));
    document.head.appendChild(script);
  });
}

export async function renderExplorerView(root, { onNavigate }) {
  const [roomsRes, issuesRes] = await Promise.all([api.get("/classrooms"), api.get("/maintenance")]);
  const classrooms = roomsRes.classrooms || [];
  const openIssues = (issuesRes.issues || []).filter((i) => i.status !== "Resolved");

  // Group rooms by building
  const buildingMap = new Map();
  classrooms.forEach((c) => {
    if (!buildingMap.has(c.building)) {
      buildingMap.set(c.building, {
        name: c.building,
        lat: c.latitude ?? state.publicConfig.campus_center_lat,
        lng: c.longitude ?? state.publicConfig.campus_center_lng,
        rooms: [],
        issues: [],
      });
    }
    buildingMap.get(c.building).rooms.push(c);
  });
  openIssues.forEach((i) => {
    if (buildingMap.has(i.building)) {
      buildingMap.get(i.building).issues.push(i);
    }
  });
  const buildings = Array.from(buildingMap.values());
  const mapsKey = state.publicConfig.google_maps_api_key || "";
  const hasRealKey = mapsKey && !mapsKey.startsWith("your-");

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Campus Explorer</h1>
        <p>Interactive campus map showing building locations, classroom availability, and active maintenance pins.</p>
      </div>
      <span class="badge ${hasRealKey ? "badge-success" : "badge-info"}">
        ${hasRealKey ? "Google Maps SDK Active" : "Interactive Campus Schematic"}
      </span>
    </div>

    ${
      !hasRealKey
        ? `<div class="card highlight" style="margin-bottom:16px;padding:14px 18px;">
            <strong>Google Maps Platform Key Optional Setup:</strong> Add your HTTP-referrer-restricted <code>GOOGLE_MAPS_API_KEY</code> in <code>.env</code> to render live Google Maps satellite/street tiles here. Below is your live PostgreSQL-backed campus pin board.
          </div>`
        : ""
    }

    <div class="grid-2">
      <div class="card plain">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">${escapeHtml(state.publicConfig.campus_name || "KakshaKeeper Campus Map")}</h3>
        <div id="campus-map-canvas" class="map-canvas"></div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">Building Pins &amp; Live Status</h3>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:420px;overflow-y:auto;">
          ${buildings
            .map((b) => {
              const avail = b.rooms.filter((r) => r.status === "Available").length;
              const maint = b.rooms.filter((r) => r.status === "Maintenance").length;
              return `
                <div class="card plain" style="padding:14px;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div>
                      <strong>${escapeHtml(b.name)}</strong>
                      <div style="font-size:0.76rem;color:var(--text-secondary);">Coords: ${Number(b.lat).toFixed(4)}, ${Number(b.lng).toFixed(4)}</div>
                    </div>
                    <span class="badge ${b.issues.length ? "badge-warn" : "badge-success"}">${b.issues.length} open issues</span>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;">
                    <span class="badge badge-success">${avail} Available</span>
                    <span class="badge badge-neutral">${b.rooms.length} Total Rooms</span>
                    ${maint ? `<span class="badge badge-danger">${maint} Maintenance</span>` : ""}
                  </div>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="btn btn-sm btn-outline exp-rooms-btn">View Rooms</button>
                    <button type="button" class="btn btn-sm btn-secondary exp-maint-btn">Issues (${b.issues.length})</button>
                  </div>
                </div>`;
            })
            .join("")}
        </div>
      </div>
    </div>
  `;

  renderIcons();
  root.querySelectorAll(".exp-rooms-btn").forEach((b) => b.addEventListener("click", () => onNavigate("classrooms")));
  root.querySelectorAll(".exp-maint-btn").forEach((b) => b.addEventListener("click", () => onNavigate("maintenance")));

  const mapEl = document.getElementById("campus-map-canvas");
  if (!mapEl) return;

  if (hasRealKey) {
    try {
      const maps = await loadGoogleMapsSdk(mapsKey);
      const center = {
        lat: Number(state.publicConfig.campus_center_lat) || 12.9716,
        lng: Number(state.publicConfig.campus_center_lng) || 77.5946,
      };
      const map = new maps.Map(mapEl, {
        center,
        zoom: 17,
        mapTypeControl: true,
        streetViewControl: false,
      });

      const infoWin = new maps.InfoWindow();
      buildings.forEach((b) => {
        const marker = new maps.Marker({
          position: { lat: Number(b.lat), lng: Number(b.lng) },
          map,
          title: b.name,
        });
        marker.addListener("click", () => {
          const avail = b.rooms.filter((r) => r.status === "Available").length;
          infoWin.setContent(
            `<div style="font-family:Inter,sans-serif;padding:4px;">
              <strong>${escapeHtml(b.name)}</strong><br/>
              Available Rooms: ${avail}/${b.rooms.length}<br/>
              Open Maintenance Issues: ${b.issues.length}
            </div>`
          );
          infoWin.open(map, marker);
        });
      });
      return;
    } catch (err) {
      console.warn("Google Maps fallback activated:", err.message);
    }
  }

  // Clean Interactive SVG Campus Schematic when Google Maps API Key isn't configured
  mapEl.innerHTML = `
    <svg viewBox="0 0 800 440" width="100%" height="100%" style="background:linear-gradient(145deg,#E8F5EF 0%,#ECF1F4 100%);">
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#DCF0E7" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="800" height="440" fill="url(#grid)" />
      <path d="M 80 220 Q 400 170 720 220" stroke="#085A4C" stroke-opacity="0.22" stroke-width="18" fill="none" stroke-linecap="round"/>
      <path d="M 400 60 L 400 390" stroke="#8776F8" stroke-opacity="0.18" stroke-width="14" fill="none" stroke-linecap="round"/>
      ${buildings
        .slice(0, 6)
        .map((b, idx) => {
          const coords = [
            [180, 125],
            [590, 125],
            [190, 315],
            [590, 315],
            [400, 95],
            [400, 345],
          ][idx];
          const [cx, cy] = coords;
          const pinColor = b.issues.length ? "#8776F8" : "#085A4C";
          return `
            <g transform="translate(${cx},${cy})" style="cursor:pointer;">
              <rect x="-105" y="-34" width="210" height="68" rx="14" fill="#FFFFFF" stroke="${pinColor}" stroke-width="2"/>
              <circle cx="-80" cy="0" r="11" fill="${pinColor}"/>
              <text x="-60" y="-4" font-family="Plus Jakarta Sans,sans-serif" font-size="12" font-weight="700" fill="#17252B">${escapeHtml(b.name.slice(0, 22))}</text>
              <text x="-60" y="14" font-family="Inter,sans-serif" font-size="11" fill="#627078">${b.rooms.filter((r) => r.status === "Available").length}/${b.rooms.length} avail · ${b.issues.length} issues</text>
            </g>
          `;
        })
        .join("")}
    </svg>
  `;
}
