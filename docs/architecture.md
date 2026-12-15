# Architecture

## System Under Test

The [Restful Booker Platform](https://automationintesting.online/) is a Spring Boot microservices Bed & Breakfast system. Each service owns a slice of the domain and is reachable behind a single gateway under `/api/*`:

```
                     ┌──────────────┐
                     │     auth     │  issues / validates / destroys tokens
                     └──────┬───────┘
                            │ token (Cookie: token=…)
        ┌───────────┬───────┴────┬────────────┬────────────┐
        ▼           ▼            ▼            ▼            ▼
   ┌────────┐  ┌─────────┐  ┌─────────┐  ┌──────────┐  ┌────────┐
   │  room  │  │ booking │  │ message │  │ branding │  │ report │
   └────┬───┘  └────┬────┘  └─────────┘  └──────────┘  └───┬────┘
        │           │                                      │
        └───────────┴──────────────────────────────────────┘
              report aggregates rooms + bookings
```

Every service exposes Swagger UI and `/actuator/health`. Mutating operations require a token issued by `auth`.

## Framework Layers

The framework is layered so that a test never touches HTTP concerns and a service never knows about assertions.

```
tests/                     specifications only
  unit/                    hermetic, no network
  smoke/                   behavioural happy paths + key negatives
  contract/                schema, drift and cross-service consistency
  pact/                    consumer-driven contracts, hermetic against a Pact mock
  negative/                auth, authorization, boundary, malformed
  data-driven/             JSON-dataset driven room, booking and message matrices
  property/                fast-check property-based suites
  security/                OWASP-oriented authz, token and injection checks
  data/                    external test-case datasets
  support/                 target gating and shared-token helpers

perf/                      k6 smoke-load harness (own concurrency engine, TypeScript)

src/
  config/                  env parsing + validation → typed AppConfig
  client/                  HttpClient (Axios), RequestBuilder, ApiError, redacting logger
  services/                AuthService, RoomService, BookingService,
                           MessageService, BrandingService, ReportService
  schemas/                 Zod schemas (source of truth) + assertValid + registry
  models/                  TypeScript domain types
  health/                  cross-service /actuator/health gate
  factories/               faker-based test data builders
  support/                 session, provisioning, adapters and the run registry
  profiles/                per-target expectations (live vs local)
  diagnostics/             exchange-log summary behind diagnose:exchanges
```

### Request flow

```
test → service method → RequestBuilder → HttpClient → Axios → RBP service
                                              │
                                              ├── request interceptor: correlation id + timing
                                              └── response interceptor: redacted structured log
                                                        │
test ← typed ApiResponse<T> ← normalized result ────────┘
                     │
                     └── ApiError on timeout / network failure
```

Key properties:

- **Non-2xx never throws.** `validateStatus: () => true` means negative cases are asserted, not caught. Only transport failures raise `ApiError`.
- **Secrets never leak.** Redaction runs before any logger sees the exchange, including JSON-serialized bodies.
- **One client per service.** `createServices()` builds an `HttpClient` per service base URL from config, so "which service" is resolved by construction rather than by string paths in tests.

## Contracts

Zod schemas in `src/schemas/` are the single source of truth for response shapes. They are:

1. asserted at runtime by the `@contract` suite via `assertValid()`,
2. exported to language-agnostic JSON Schema under `schemas/` with `npm run schema:export`. The unit suite fails when the export is stale: a committed file that differs from what the schemas render, or one with no schema behind it.

Schemas are built with `z.strictObject()`, so an unexpected field is a failure — that is what makes drift detection meaningful.

A third layer sits above them: **consumer-driven contracts**. The `pact` suite drives the real service classes against a Pact mock server and publishes what this framework requires of `auth`, `room`, `booking`, `message`, `branding` and `report`; `npm run pact:verify` replays those contracts against the running providers. Schemas validate a response that arrived, contracts assert that a request keeps working — and the pact examples are themselves validated by the schemas, so the two layers cannot drift apart. See [contract-testing.md](contract-testing.md).

## Environment readiness

`checkHealth()` probes `/actuator/health` on all six services in parallel and reports each as `UP`, `DOWN`, `UNREACHABLE` when nothing answered, or `HTTP <status>` when the service answered without a health report.

`waitForPlatformReady()` runs as a Vitest `globalSetup` gate whenever `HEALTHCHECK=1`. It polls that probe every `READINESS_INTERVAL_MS` until every service is `UP` or `READINESS_TIMEOUT_MS` elapses, printing the unhealthy set on each poll. The public demo cold-starts, so a single probe would fail an otherwise healthy pipeline; a bounded wait absorbs the cold start while still failing fast — and with a precise cause — when the platform is genuinely down:

```
Restful Booker Platform is not ready after 30 attempts within 90000 ms — auth=UNREACHABLE
```

Unit tests skip the gate entirely and stay hermetic.

## Retries

Transport-level retries are a property of the client, not of individual tests:

- **Idempotent methods only** — `GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`. A retried `POST` could create a duplicate booking, so it never retries.
- **Transient signals only** — `408`, `425`, `429`, `502`, `503`, `504`, plus timeouts and connection failures. `500` is excluded on purpose: on this platform it is a genuine application defect worth failing on, not infrastructure noise.
- **Exponential backoff with jitter** — `baseDelayMs · 2^(attempt-1)`, capped at `maxDelayMs`, randomized across the upper half so parallel suites do not resynchronize.
- **Observable** — every exchange log entry carries its `attempt`, so a passing-but-flaky endpoint is visible in the report rather than silently smoothed over.
- **Opt-out** — negative suites build their services through `createServicesWithoutRetry()`. A suite that asserts failure must observe the first response, not a masked one.

There is exactly one retry above the client, and it is not a flakiness allowance: a live test is run a second time only when a canary proves the platform wiped a database underneath it ([Surviving scheduled resets](#surviving-scheduled-resets)).

## Two targets, one suite

The suite runs against the hosted platform (`live`) and against the published RBP images in `docker compose` (`local`). These implemented **different versions of the same API** until the hosted platform's October 2026 outage — verified against the `2.2` images, the `latest` images and upstream `trunk` source, which agree with each other and disagreed with live. Since 27 November 2026 live answers like the images, so both targets hold the same values, except the two capabilities that run the defect guards and the regression tests of fixed defects on live only ([target-differences.md](target-differences.md#since-27-november-2026)).

Rather than maintain two suites or assert the lowest common denominator, differences are declared in one module:

```
src/profiles/target-profile.ts
  STATUS        expectedStatus('auth.rejected')   → 403 on both (401 live before Nov 2026)
  CAPABILITIES  supports('auth.tokenInBody')      → gates version-specific assertions
```

The layering rule that makes this cheap: **adapt at acquisition, assert at contract.** Obtaining a token or a created booking is plumbing, so helpers (`extractToken`, `createdBooking`, `validationMessages`) accept either shape. The exact response body _is_ the contract, so those assertions are gated by capability and skipped where they do not apply — visibly, as skips in the report, never silently softened.

Because `createServices()` already builds one client per service base URL, pointing at a different deployment costs a config file and no code:

```
live:  https://automationintesting.online/api/room
local: http://localhost:3001/room/
```

The full inventory of differences is in [target-differences.md](target-differences.md).

## Run lifecycle

`tests/global-setup.ts` owns everything that is true once per run rather than once per suite:

```
readiness gate  →  wait for all six services (see above)
token warm-up   →  one admin login, published via project.provide('adminToken')
run registry    →  a temp JSONL file whose path is exported as RUN_REGISTRY
                   ↓  (suites run)
teardown        →  sweep anything the suites left behind, then delete the file
```

Suites take the token synchronously with `sharedToken()` instead of logging in themselves, which took a full run from **21 logins to 14**. One is the global setup; the other thirteen are tests where logging in _is_ the subject — the auth suite, the login-negative matrix, the `AuthToken` contract check, the login injection case and the password non-leakage check.

### The registry is a crash net, not the cleanup path

Every suite still deletes what it created in `afterAll`; that is the fast path and it stays. The registry exists for the case `afterAll` never runs — a failed `beforeAll`, a timeout, a killed worker. `track()` appends to a file rather than an in-memory set precisely because the worker that created the resource may be the one that died, and the file survives it.

Every delete the platform confirms appends a release marker for that resource, so the registry holds only what is still outstanding. Teardown therefore sends a `DELETE` only for resources a suite failed to clean up — not a second one for everything the suites already removed — and deletes the run's temporary directory with the file.

The offline layers, `tests/unit` and `tests/pact`, run detached from the registry. Their ids come from fakes and mocks, so on the live platform the same number belongs to somebody else's resource, and the sweep must never see it.

Teardown is silent when the suites cleaned up after themselves, and reports only what it actually removed:

```
Swept 1 resource(s) left behind by an incomplete suite
```

Verified by deliberately running a suite that provisions a room and never cleans up: the run failed and the sweep removed the room. Untested cleanup infrastructure is worth very little, since it only ever runs on the paths nobody exercises.

### Surviving scheduled resets

The live demo wipes each service's database every ten minutes ([evidence](test-strategy.md#scheduled-database-resets)). Four pieces turn that from a random red into a proven, visible recovery:

| Piece                                                     | Role                                                                                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PlatformResetDetector` (`src/support/platform-reset.ts`) | Plants one room, one booking and one message, and later reports which of them dropped out of their collection listing. A listing that fails or answers anything but `200` counts as no evidence. |
| `tests/support/platform-reset.setup.ts`                   | A Vitest setup file. It arms a detector before each live file's fixtures and disarms it afterwards. On a retry it asks the detector for proof, and without proof fails the retry at once.        |
| `establishFixtures()` (`tests/support/fixtures.ts`)       | Replaces `beforeAll` in suites that provision data, so the gate can provision the fixtures again after a wipe.                                                                                   |
| `reset-retries` log                                       | Collects every granted retry across workers. Teardown prints the summary.                                                                                                                        |

`retry: 1` is enabled only for runs with `HEALTHCHECK=1`. Offline layers (`tests/unit`, `tests/pact`) are never re-run, because the gate rejects their retry before the test body starts.

## Test data and isolation

The platform is a shared public demo, so suites never assume ownership of seed data:

- `provisionRoom()` creates a dedicated room **per suite**, so no two suites book into the same date space.
- The booking factory hands out non-overlapping weekly windows by construction.
- Every suite tracks the ids it created and removes them in teardown.
- Assertions avoid globally shared counters (for example, message read state is verified per message rather than via the global unread count).

## Why Axios + Vitest

The portfolio already contains a Playwright-based UI framework. Building the API layer on Axios + Vitest demonstrates that the architecture — not a specific runner — carries the design: a typed transport wrapper, service objects, schema-driven contracts and CI reporting are all tool-agnostic concerns.
