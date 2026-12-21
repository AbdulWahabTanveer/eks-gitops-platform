// Server-side calls go straight to the API's ClusterIP Service (API_URL), never out through the ingress.
const API_URL = process.env.API_URL || 'http://localhost:8080';

export async function api(path) {
  const res = await fetch(`${API_URL}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${path} returned ${res.status}`);
  return res.json();
}

export const webRelease = {
  version: process.env.APP_VERSION || 'dev',
  commit: process.env.GIT_SHA || 'local',
  pod: process.env.POD_NAME || process.env.HOSTNAME || 'local',
};
