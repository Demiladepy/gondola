import { setKeys } from './storage';
import { navigate } from './router';

export async function api<T>(path: string, body?: unknown, method = body ? 'POST' : 'GET', headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${r.status})`);
  return data as T;
}

export async function startSample(mode: 'trade' | 'recipient', persona?: string) {
  const d = await api<{ ringId: string; hostToken: string; recipientToken?: string }>('/api/sample', { mode, persona });
  setKeys(d.ringId, { hostToken: d.hostToken, recipientToken: d.recipientToken });
  navigate(`/r/${d.ringId}`);
}
