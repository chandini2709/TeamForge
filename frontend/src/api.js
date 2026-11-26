const BASE = "https://teamforge-backend-9u0z.onrender.com/api";
export async function api(path, options = {}) {
  const token = localStorage.getItem("teamforge_token");
  const headers = { ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers };
  const response = await (`${BA"https://teamforge-backend-9u0z.onrender.com/api";SE}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}
export const json = data => JSON.stringify(data);
export const fileUrl = name => `https://teamforge-backend-9u0z.onrender.com/uploads/${encodeURIComponent(name)}`;
