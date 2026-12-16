const API_BASE = import.meta.env.VITE_API_URL || "";

export function getStoredToken() {
  return localStorage.getItem("inventory_token");
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem("inventory_token", token);
  } else {
    localStorage.removeItem("inventory_token");
  }
}

export async function apiFetch(path, { method = "GET", body, token = getStoredToken() } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }

  return data;
}

export async function downloadCsvExport() {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/products/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    throw new Error("Failed to export inventory CSV");
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `inventory-products-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
