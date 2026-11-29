Opt-in real-runtime fixture for generated Next.js App Router handlers. It uses
a real Next.js HTTP server and deterministic in-memory service doubles (no
external effects). Dependencies are pinned and locked. Run through
`A8N_REAL_RUNTIME=1 node --test test/native-web-real-runtime.test.mjs`.
