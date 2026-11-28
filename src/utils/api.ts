export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const msg = typeof data === 'object' && data?.error ? data.error : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function formatKes(amount: number | string | null | undefined): string {
  const n = Number(amount || 0);
  return `KES ${n.toLocaleString('en-KE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-KE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDurationMinutes(mins: number): string {
  if (mins < 60) return `${mins} mins`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 8); // working day ~8-12h
    return `${hrs} working hrs (~${Math.max(1, days)} working day${days > 1 ? 's' : ''})`;
  }
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs} working hr${hrs > 1 ? 's' : ''}`;
}

export function pricingMethodLabel(method: string): string {
  const map: Record<string, string> = {
    fixed: 'fixed',
    per_page: 'per page',
    per_word: 'per word',
    per_hour: 'per hour',
    per_15min: 'per 15 min',
    per_item: 'per item',
    per_task: 'per task',
    per_quantity: 'per unit',
  };
  return map[method] || 'per task';
}
