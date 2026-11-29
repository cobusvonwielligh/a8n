Minimal NestJS + Prisma-shaped fixture for A8N native integration tests.
Type-only stubs under types/ replace @nestjs/common, @nestjs/testing,
@prisma/client and Jest globals, so tests need no network installs. The
stubs model only the declarations this fixture uses; they are not the real
packages. src/orders/orders.module.ts is deliberately unevenly formatted and
commented. Tests copy this directory into a temporary Git repository first.
