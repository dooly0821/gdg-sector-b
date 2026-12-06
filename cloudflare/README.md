# Isolated Cloudflare QA

Not a production migration. Deploy only as gdg-multiplayer on Workers Free. No Redis access or production routing changes. GET /health verifies the binding; /api/room stays offline. POST /test/room requires a private QA_ACCESS_TOKEN secret (32+ characters), configured in Cloudflare, never committed. Existing Sector B engine is reused with in-memory test rooms (maximum two, five-minute idle expiry); eviction may end sessions. Boss, profile migration, WebSocket transport, CPU/latency and browser tests are outstanding. Do not connect production until all release gates pass.

## Initial deployment check

After connecting the dedicated branch, verify the first build in Cloudflare and GET `/health`. Expect `qaBinding: true`, `mode: isolated-qa`, and `online: false` until production release gates are passed. Do not route production traffic to this worker.
