export interface RingKeys {
  playerToken?: string;
  hostToken?: string;
  recipientToken?: string;
  /** Live-ring host only: the recipient's link, kept to share. Never sent in hello, so the host is never treated as the recipient. */
  shareToken?: string;
}

const k = (id: string) => `gondola:ring:${id}`;

export function getKeys(id: string): RingKeys {
  try {
    return JSON.parse(localStorage.getItem(k(id)) ?? '{}');
  } catch {
    return {};
  }
}

export function setKeys(id: string, patch: RingKeys) {
  const next = { ...getKeys(id), ...patch };
  try {
    localStorage.setItem(k(id), JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}

export function clearKeys(id: string) {
  try {
    localStorage.removeItem(k(id));
  } catch {
    /* ignore */
  }
}

export const pref = {
  get muted() {
    return localStorage.getItem('gondola:muted') === '1';
  },
  set muted(v: boolean) {
    localStorage.setItem('gondola:muted', v ? '1' : '0');
  },
  get lastHandle() {
    return localStorage.getItem('gondola:handle') ?? '';
  },
  set lastHandle(v: string) {
    localStorage.setItem('gondola:handle', v);
  },
};
