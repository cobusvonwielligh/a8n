export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api' + path, init);
  if (!res.ok) throw new Error('Request failed ' + res.status);
  return (await res.json()) as T;
}
