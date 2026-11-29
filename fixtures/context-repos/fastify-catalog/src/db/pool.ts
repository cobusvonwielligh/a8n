import pg from 'pg';

export const pool = new pg.Pool({ max: 10 });

export async function query<T>(text: string, values: unknown[] = []): Promise<T[]> {
  const result = await pool.query(text, values);
  return result.rows as T[];
}
