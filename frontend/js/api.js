// Centralized KakshaKeeper API Gateway Client (/api/v1/*)

const TOKEN_KEY = "kakshakeeper_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  });

  if (resp.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
    setToken("");
    window.dispatchEvent(new CustomEvent("kakshakeeper:unauthorized"));
  }

  const contentType = resp.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await resp.json() : await resp.text();

  if (!resp.ok) {
    const message = (data && data.detail) ? data.detail : `Request failed (${resp.status})`;
    throw new Error(message);
  }
  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: "GET" }),
  post: (path, body) =>
    apiRequest(path, {
      method: "POST",
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  patch: (path, body) =>
    apiRequest(path, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  del: (path) => apiRequest(path, { method: "DELETE" }),
  async downloadCsv(reportType) {
    const token = getToken();
    const resp = await fetch(`/api/v1/reports/export?report_type=${encodeURIComponent(reportType)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resp.ok) {
      throw new Error(`Export failed (${resp.status})`);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kakshakeeper_${reportType}_report.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
