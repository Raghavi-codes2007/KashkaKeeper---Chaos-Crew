// Centralized client-side UI state for KakshaKeeper

export const DEFAULT_AI_GREETING = {
  role: "assistant",
  content:
    "Hello! I am the KakshaKeeper AI Assistant. Ask me about available classrooms, today's bookings, or open maintenance issues.",
};

export const state = {
  user: null,
  currentRoute: "dashboard",
  globalSearch: "",
  classroomFilters: {
    building: "",
    floor: "",
    min_capacity: "",
    status: "",
    amenity: "",
    search: "",
  },
  maintenanceFilters: {
    status: "",
    priority: "",
    search: "",
  },
  notifications: [],
  unreadCount: 0,
  notifDropdownOpen: false,
  aiDrawerOpen: false,
  aiMessages: [{ ...DEFAULT_AI_GREETING }],
  speechOutputEnabled: true,
  voiceListening: false,
  voiceStatusText: "",
  publicConfig: {
    app_name: "KakshaKeeper",
    google_maps_api_key: "",
    campus_center_lat: 12.9716,
    campus_center_lng: 77.5946,
    campus_name: "KakshaKeeper Main Campus",
  },
  selectedPeerId: null,
  preselectedClassroomId: null,
};
