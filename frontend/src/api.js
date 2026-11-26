const BASE = "http://localhost:5000/api";
export async function api(path, options = {}) {
  const token = localStorage.getItem("teamforge_token");
  const headers = { ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers };
  const response = await fetch(`${BASE}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}
export const json = data => JSON.stringify(data);
export const fileUrl = name => `http://localhost:5000/uploads/${encodeURIComponent(name)}`;
