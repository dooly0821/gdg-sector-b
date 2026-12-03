# Isolated network and frame diagnostics

This is a measurement patch, not a gameplay or polling change. The Vercel production and preview servers never enable the collector; there is no upload, external reporting, per-player log, or new production API. The local QA server binds to loopback only and rejects a non-loopback Redis URL. Browser recording only works on a loopback origin with `?gdgQa=1`. The measurements disappear on restart or explicit reset.

## Repeat the comparison

Run `node scripts/check-qa-net-metrics.mjs` from the repository root (Node 22+). It launches a loopback-only game process and a Redis REST emulator with controlled 8–60 ms delays and periodic CAS conflicts. Each case uses two/four synthetic private-room clients as specified: 2 normal, 3 hell, 4 hell, 4 boss. Each case measures setup and four seconds of warm-up separately, then runs a wall-clock steady-state window (default 45 seconds, set `QA_SECONDS=1200` for 20 minutes). This is the real server API/serialization path with controlled Redis timing, but synthetic traffic and no rendering or internet RTT.

For browser metrics, run a loopback QA instance with `GDG_QA_METRICS=1`, connect from the local browser with `?gdgQa=1`, and inspect `gdgQaMetrics.snapshot()` in each browser tab; `gdgQaMetrics.reset()` clears the current measurements. Direct boss beta requires a local test profile with Hell unlocked and a local Redis fixture. For canonical browser and movement checks use `scripts/check-connected-browser.mjs`, `scripts/check-responsive-bhop.mjs`, and `scripts/check-sector-x-movement-sync.mjs`. The last is accelerated deterministic simulation, not a ten-minute wall-clock browser session.

## How to interpret this

- Separate aggregates for standard and boss. In browser results, request duration measures successful fetch-to-JSON wall time. Server duration measures request handling in a different process and clock domain; do not subtract absolute timestamps. Warm-up volume is excluded from the harness aggregates.
- Redis GET metrics cover sync cache misses/re-reads, not all Redis traffic. A missing GET series can indicate a warm room cache; it is not zero Redis latency. CAS, contention, retry count, queue depth and queue wait are separate.
- Network snapshot gaps are time between accepted playing snapshots; action timing ends at acknowledged input, not at confirmed parcel pickup. A large correction records an event above 1.2 m, not a coordinate or vector. Intentional lifecycle/impact changes are excluded where identifiable. Frame time is browser frame interval, not server processing; no frame samples are synthesized in the HTTP harness.
- Percentiles are inclusive bucket upper bounds, not exact values or guaranteed device FPS. Only fixed-category counts and percentiles are emitted (50,000 measurements per category, capped). IDs, room codes, names, coordinates, chat, tokens, raw events and payloads are not recorded in aggregates.
