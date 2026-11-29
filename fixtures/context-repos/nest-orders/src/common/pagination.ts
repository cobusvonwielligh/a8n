export interface Page<T> { items: T[]; total: number; cursor?: string }

export function paginate<T>(items: T[], size: number, cursor?: string): Page<T> {
  const start = cursor ? Number(cursor) : 0;
  return { items: items.slice(start, start + size), total: items.length, cursor: String(start + size) };
}
