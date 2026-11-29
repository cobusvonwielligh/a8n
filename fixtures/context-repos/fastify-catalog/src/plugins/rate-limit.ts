import type { FastifyInstance } from 'fastify';

export function registerRateLimit(app: FastifyInstance, perMinute: number): void {
  const hits = new Map<string, number>();
  app.addHook('onRequest', async (req, reply) => {
    const n = (hits.get(req.ip) ?? 0) + 1;
    hits.set(req.ip, n);
    if (n > perMinute) await reply.code(429).send();
  });
}
