
// Campus Explorer: Leaflet + OpenStreetMap
import { api } from "../api.js";
import { state } from "../state.js";
import { escapeHtml, renderIcons } from "../utils.js";

export async function renderExplorerView(root, { onNavigate }) {
  const [roomsRes, issuesRes] = await Promise.all([
    api.get("/classrooms"),
    api.get("/maintenance"),
  ]);

  const classrooms = roomsRes.classrooms || [];
  const openIssues = (issuesRes.issues || []).filter(
    (issue) => issue.status !== "Resolved"
  );

  // Group classrooms by building.
  const buildingMap = new Map();

  classrooms.forEach((classroom) => {
    if (!buildingMap.has(classroom.building)) {
      buildingMap.set(classroom.building, {
        name: classroom.building,
        lat: classroom.latitude ?? state.publicConfig.campus_center_lat,
        lng: classroom.longitude ?? state.publicConfig.campus_center_lng,
        rooms: [],
        issues: [],
      });
    }

    buildingMap.get(classroom.building).rooms.push(classroom);
  });

  // Attach maintenance issues to their buildings.
  openIssues.forEach((issue) => {
    if (buildingMap.has(issue.building)) {
      buildingMap.get(issue.building).issues.push(issue);
    }
  });

  const buildings = Array.from(buildingMap.values());

  const center = {
    lat: Number(state.publicConfig.campus_center_lat) || 12.9716,
    lng: Number(state.publicConfig.campus_center_lng) || 77.5946,
  };

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Campus Explorer</h1>
        <p>
          Interactive campus map showing building locations,
          classroom availability, and active maintenance pins.
        </p>
      </div>

      <span class="badge badge-success">
        Leaflet + OpenStreetMap Active
      </span>
    </div>

    <div class="card highlight" style="margin-bottom:16px;padding:14px 18px;">
      <strong>OpenStreetMap:</strong>
      Explore campus buildings using free OpenStreetMap map tiles.
      No Google Maps API key is required.
    </div>

    <div class="grid-2">
      <div class="card plain">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">
          ${escapeHtml(
            state.publicConfig.campus_name || "KakshaKeeper Campus Map"
          )}
        </h3>

        <div id="campus-map-canvas" class="map-canvas"></div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 12px;font-size:1.05rem;">
          Building Pins &amp; Live Status
        </h3>

        <div style="
          display:flex;
          flex-direction:column;
          gap:10px;
          max-height:420px;
          overflow-y:auto;
        ">
          ${
            buildings.length
              ? buildings.map((building) => {
                  const available = building.rooms.filter(
                    (room) => room.status === "Available"
                  ).length;

                  const maintenance = building.rooms.filter(
                    (room) => room.status === "Maintenance"
                  ).length;

                  return `
                    <div class="card plain" style="padding:14px;">
                      <div style="
                        display:flex;
                        justify-content:space-between;
                        align-items:flex-start;
                        gap:8px;
                      ">
                        <div>
                          <strong>${escapeHtml(building.name)}</strong>
                          <div style="
                            font-size:0.76rem;
                            color:var(--text-secondary);
                          ">
                            Coords:
                            ${Number(building.lat).toFixed(4)},
                            ${Number(building.lng).toFixed(4)}
                          </div>
                        </div>

                        <span class="badge ${
                          building.issues.length
                            ? "badge-warn"
                            : "badge-success"
                        }">
                          ${building.issues.length} open issues
                        </span>
                      </div>

                      <div style="
                        display:flex;
                        gap:8px;
                        flex-wrap:wrap;
                        margin:10px 0;
                      ">
                        <span class="badge badge-success">
                          ${available} Available
                        </span>

                        <span class="badge badge-neutral">
                          ${building.rooms.length} Total Rooms
                        </span>

                        ${
                          maintenance
                            ? `<span class="badge badge-danger">
                                ${maintenance} Maintenance
                              </span>`
                            : ""
                        }
                      </div>

                      <div style="display:flex;gap:8px;">
                        <button
                          type="button"
                          class="btn btn-sm btn-outline exp-rooms-btn"
                        >
                          View Rooms
                        </button>

                        <button
                          type="button"
                          class="btn btn-sm btn-secondary exp-maint-btn"
                        >
                          Issues (${building.issues.length})
                        </button>
                      </div>
                    </div>
                  `;
                }).join("")
              : `<p class="text-secondary">
                  No campus buildings found yet.
                </p>`
          }
        </div>
      </div>
    </div>

    <div style="
      margin-top:12px;
      font-size:0.75rem;
      color:var(--text-secondary);
    ">
      Map data © OpenStreetMap contributors.
    </div>
  `;

  renderIcons();

  root.querySelectorAll(".exp-rooms-btn").forEach((button) => {
    button.addEventListener("click", () => onNavigate("classrooms"));
  });

  root.querySelectorAll(".exp-maint-btn").forEach((button) => {
    button.addEventListener("click", () => onNavigate("maintenance"));
  });

  // Initialize Leaflet map.
  const mapElement = root.querySelector("#campus-map-canvas");

  if (!mapElement) return;

  if (!window.L) {
    mapElement.innerHTML = `
      <p style="padding:20px;color:#B91C1C;">
        Leaflet could not load. Check your internet connection
        and the Leaflet scripts in index.html.
      </p>
    `;
    return;
  }

  const map = window.L.map(mapElement).setView(
    [center.lat, center.lng],
    17
  );

  // OpenStreetMap tile layer.
  window.L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }
  ).addTo(map);

  const markerLocations = [];

  // Add one marker for every building.
  buildings.forEach((building) => {
    const lat = Number(building.lat);
    const lng = Number(building.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return;
    }

    const available = building.rooms.filter(
      (room) => room.status === "Available"
    ).length;

    const markerColor = building.issues.length ? "#8776F8" : "#085A4C";

    const markerIcon = window.L.divIcon({
      className: "campus-building-marker",
      html: `
        <div style="
          width:30px;
          height:30px;
          border-radius:50% 50% 50% 0;
          transform:rotate(-45deg);
          background:${markerColor};
          border:3px solid white;
          box-shadow:0 2px 8px rgba(0,0,0,0.3);
        "></div>
      `,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
      popupAnchor: [0, -28],
    });

    const marker = window.L.marker([lat, lng], {
      icon: markerIcon,
      title: building.name,
    }).addTo(map);

    marker.bindPopup(`
      <div style="font-family:Inter,sans-serif;min-width:180px;">
        <strong>${escapeHtml(building.name)}</strong>

        <hr style="border:0;border-top:1px solid #ddd;margin:8px 0;">

        <div>
          Available Rooms:
          <strong>${available}/${building.rooms.length}</strong>
        </div>

        <div>
          Open Maintenance Issues:
          <strong>${building.issues.length}</strong>
        </div>
      </div>
    `);

    markerLocations.push([lat, lng]);
  });

  // Fit the map around the available building markers.
  if (markerLocations.length > 1) {
    map.fitBounds(markerLocations, {
      padding: [35, 35],
      maxZoom: 17,
    });
  } else if (markerLocations.length === 1) {
    map.setView(markerLocations[0], 17);
  }

  // Correct map sizing when the SPA view becomes visible.
  requestAnimationFrame(() => {
    map.invalidateSize();
  });
}
