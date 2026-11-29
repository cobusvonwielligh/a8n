// Type-only stub of the Express handler types used by this fixture.
export interface Request {
  body: unknown;
}
export interface Response {
  json(body: unknown): void;
}
export type NextFunction = (error?: unknown) => void;
