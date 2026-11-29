import { Redis } from 'ioredis';

export class RedisCache {
  constructor(private readonly redis: Redis) {}

  async remember<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    const hit = await this.redis.get(key);
    if (hit) return JSON.parse(hit) as T;
    const value = await load();
    await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return value;
  }

  async invalidate(prefix: string): Promise<void> {
    const keys = await this.redis.keys(prefix + '*');
    if (keys.length) await this.redis.del(...keys);
  }
}
