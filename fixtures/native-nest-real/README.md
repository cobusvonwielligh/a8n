Real-runtime NestJS fixture: the same app as fixtures/native-nest, but with exact
pinned @nestjs/*, reflect-metadata, rxjs, Jest, ts-jest and TypeScript 5.8.3 and a
committed package-lock.json. Prisma is a hand-written class. Used only by
test/native-real-runtime.test.mjs when A8N_REAL_RUNTIME=1 (network install).
