# restful-booker-api-testing

[![CI](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/ci.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/ci.yml)
[![Report](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/report.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/report.yml)
[![Security Scan](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/security-scan.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/security-scan.yml)
[![Local Target](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/local-target.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/local-target.yml)
[![Performance](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/perf.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/perf.yml)
[![Mutation](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/mutation.yml/badge.svg)](https://github.com/AKogut/restful-booker-api-testing/actions/workflows/mutation.yml)
[![Allure report](https://img.shields.io/badge/Allure_report-live-brightgreen.svg)](https://akogut.github.io/restful-booker-api-testing/)
[![Flakemetry](https://img.shields.io/endpoint?url=https%3A%2F%2Fakogut.github.io%2Fflakemetry%2Fdemo%2Frestful-booker%2Fhealth.json)](https://akogut.github.io/flakemetry/demo/restful-booker/flaky.html)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-LTS-brightgreen.svg)](./.nvmrc)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](./tsconfig.json)

Production-grade API test automation framework for the [Restful Booker Platform](https://automationintesting.online/) — a Spring Boot **microservices** Bed & Breakfast booking system. Built to demonstrate a modular, maintainable, and CI-integrated approach to testing a multi-service API, including cross-service contract validation.

> **Status:** feature-complete. All eleven milestones (M0–M10) are closed; the [project board](https://github.com/users/AKogut/projects/15) records how it was built. Ongoing work is upkeep — Dependabot updates and the nightly monitoring jobs.
>
> **Hosted demo:** after its October 2026 outage ([#162](https://github.com/AKogut/restful-booker-api-testing/issues/162)), the hosted platform came back on 27 November 2026 answering like the published images. Both targets now share one set of expectations. The defect guards were skipped on both until 8 December 2026, when every report was rechecked against live: the guards run there again, BUG-001 and BUG-007, which no longer reproduce, are kept as regression tests, and BUG-008 is superseded by BUG-013, because the booking summary now asks for no token at all — see [docs/target-differences.md](docs/target-differences.md#since-27-november-2026).

## What it demonstrates

A single framework covering a microservices API from several angles, each earning its place:

- **Layered client** — typed `HttpClient` over Axios with a fluent request builder, a redacting exchange logger (the file log carries no bodies or headers; the opt-in console log redacts credentials), bounded retry on transient failures, and a readiness gate for the cold-starting shared demo.
- **Nine test layers** — unit, smoke, schema/contract, negative, data-driven, property-based (fast-check), security (OWASP-oriented), consumer contracts (Pact, verified against running providers), and performance (k6 with enforced budgets).
- **Two targets, one suite** — the hosted platform and a dockerized RBP that ran _different versions of the same API_ until November 2026; every difference is declared in one profile rather than papered over, and a nightly job watches the two for drift.
- **Defects as executable records** — fifteen platform bugs, each a written report, and all but one superseded report paired with a test: a `guardsDefect` guard that stays green while the bug exists and fails the moment it is fixed _or_ the request stops completing, and, once the platform fixes one, a `guardsFix` regression test that keeps it fixed.
- **CI that gates and CI that monitors** — pull requests are gated on static checks, unit, Pact and the full live suite with coverage thresholds; four staggered nightly jobs (live, drift, ZAP, k6) report against the moving target and publish artifacts.

The design decisions, and several corrected mistakes, are written up in [`docs/`](docs/).

## System Under Test

The Restful Booker Platform is composed of independent services, each owning a slice of the domain:

| Service  | Port | Responsibility                   |
| -------- | ---- | -------------------------------- |
| auth     | 3004 | Issue, validate, destroy tokens  |
| room     | 3001 | Manage bookable rooms            |
| booking  | 3000 | Manage bookings and availability |
| message  | 3006 | Guest contact messages           |
| branding | 3002 | Site identity / branding         |
| report   | 3005 | Collate rooms and bookings       |

Each service exposes Swagger UI and an `/actuator/health` endpoint. Mutating operations are protected by a token issued by the auth service (default credentials: `admin` / `password`).

## Tech Stack

| Concern                | Choice                                                 |
| ---------------------- | ------------------------------------------------------ |
| Language               | TypeScript (strict)                                    |
| HTTP client            | Axios (wrapped in a typed `HttpClient`)                |
| Test runner            | Vitest                                                 |
| Schema & contract      | Zod → JSON Schema                                      |
| Consumer contracts     | Pact (pact-js) + dockerized Pact Broker                |
| Property-based testing | fast-check                                             |
| Mutation testing       | Stryker (Vitest runner, TypeScript checker)            |
| Performance / load     | k6 (TypeScript, `@types/k6`)                           |
| Test data              | @faker-js/faker                                        |
| Deterministic target   | Dockerized RBP via docker-compose                      |
| Reporting              | Allure + Flakemetry + JUnit, published to GitHub Pages |
| CI/CD                  | GitHub Actions                                         |

## Architecture

A layered design keeps tests declarative and decoupled from transport and service topology:

```mermaid
flowchart TB
  suites["9 test layers · Vitest<br/>unit · smoke · contract · pact · negative<br/>data-driven · property · security · perf"]

  subgraph client["Layered client"]
    direction LR
    builder["Request builder"] --> http["HttpClient · Axios"] --> resilience["Bounded retry ·<br/>redacting logger ·<br/>readiness gate"]
  end

  svc["Service layer<br/>Auth · Room · Booking · Message · Branding · Report"]
  zod["Zod schemas →<br/>JSON Schema contracts"]

  suites --> client --> svc
  zod -. validate responses .-> svc
  svc --> live[("live target<br/>hosted platform")]
  svc --> local[("local target<br/>Docker RBP 2.2")]
```

The layout on disk:

```
src/
  config/      Typed, validated per-service configuration
  client/      HttpClient (Axios), request builder, token auth, error model
  models/      Domain types (Room, Booking, Message, Branding, Report, AuthToken)
  schemas/     Zod schemas, the source of the JSON Schema contracts
  services/    AuthService, RoomService, BookingService, MessageService,
               BrandingService, ReportService
  health/      Cross-service readiness gate on /actuator/health
  profiles/    Per-target expectations (live vs local)
  factories/   faker-based builders and fast-check arbitraries
  support/     session and provisioning helpers for suites
  diagnostics/ Exchange-log summariser behind diagnose:exchanges
tests/
  unit/        Hermetic framework tests (no network)
  smoke/       Behavioural happy paths per service
  contract/    Schema, drift & cross-service consistency
  pact/        Consumer-driven contracts (hermetic, no platform needed)
  negative/    Auth, authorization, boundary, malformed input
  data-driven/ JSON-dataset driven room, booking & message matrices
  property/    fast-check property-based suites
  security/    OWASP-oriented authz, token & injection checks
  data/        External test-case datasets
schemas/       JSON Schema contracts generated by schema:export
perf/          k6 smoke-load harness (TypeScript), thresholds, nightly CI
docs/          Architecture, test strategy, bug reports
```

## Coverage

- **Auth** — login, validate, logout; negative and authorization paths
- **Room** — full CRUD
- **Booking** — create, get/list (by room), availability summary, update, delete
- **Message** — contact, list, read, delete, unread count
- **Branding / Report** — read/update branding; report consistency vs room + booking
- **Health** — `/actuator/health` gate across all services
- **Contract** — every response validated against its schema; cross-service consistency
- **Consumer contracts** — Pact contracts for auth, room, booking, message, branding and report, verified against the running providers
- **Negative & data-driven** — authorization, boundary, malformed, table-driven, and property-based (incl. double-booking)
- **Security** — BFLA/IDOR authorization matrix, token tampering, injection and mass assignment on rooms and the contact form, header hygiene, secret non-leakage (OWASP API-oriented)
- **Performance** — k6 smoke load on the booking flow with enforced p95-latency and error-rate budgets ([perf/](perf/README.md))
- **Mutation testing** — Stryker mutates the HTTP client and support layers weekly and fails below a 75% mutation score, so the unit suite has to catch the changes it claims to cover ([details](docs/test-strategy.md#mutation-testing))

## Getting Started

```bash
nvm use
npm install
cp .env.example .env    # configure per-service URLs, credentials, TEST_MODE
npm test
```

## Scripts

**Running tests**

| Script                     | Purpose                                                        |
| -------------------------- | -------------------------------------------------------------- |
| `npm test`                 | Everything — unit, pact and every live suite                   |
| `npm run test:unit`        | Hermetic framework tests, no network                           |
| `npm run test:live`        | All six live suites against the platform                       |
| `npm run test:local`       | The same suites against the Docker stack, sequentially         |
| `npm run test:smoke`       | Behavioural happy paths per service                            |
| `npm run test:contract`    | Schema, drift and cross-service checks                         |
| `npm run test:negative`    | Credentials, authorization matrix, boundary, malformed         |
| `npm run test:data-driven` | Room, booking and message matrices from external JSON datasets |
| `npm run test:property`    | fast-check properties, including double-booking                |
| `npm run test:security`    | OWASP-oriented authorization, token and injection checks       |
| `npm run test:mutation`    | Stryker mutation testing of the client and support layers      |
| `npm run test:watch`       | Watch mode                                                     |
| `npm run coverage`         | Everything, with thresholds enforced                           |
| `npm run coverage:local`   | The same against the Docker stack                              |

**Consumer contracts** ([details](docs/contract-testing.md))

| Script                      | Purpose                                                    |
| --------------------------- | ---------------------------------------------------------- |
| `npm run test:pact`         | Generate the pacts — hermetic, nothing needs to be running |
| `npm run pact:broker:up`    | Start the ephemeral broker and its database                |
| `npm run pact:publish`      | Publish the pacts, versioned by git sha and branch         |
| `npm run pact:verify`       | Replay every pact against the running providers            |
| `npm run pact:can-i-deploy` | Refuse to proceed unless every result is present and green |
| `npm run pact:broker:down`  | Stop the broker and drop its volume                        |

**The dockerized platform**

| Script                | Purpose                    |
| --------------------- | -------------------------- |
| `npm run docker:up`   | Start the six RBP services |
| `npm run docker:down` | Stop them and drop volumes |
| `npm run docker:ps`   | Show container state       |
| `npm run docker:logs` | Follow the container logs  |

**Performance** ([details](perf/README.md))

| Script                   | Purpose                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `npm run perf:smoke`     | k6 smoke load against the local stack, thresholds enforced |
| `npm run perf:typecheck` | Type-check the k6 scripts against `@types/k6`              |

**Reporting and diagnostics**

| Script                       | Purpose                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npm run test:report`        | Full suite with Allure results                                                                                        |
| `npm run test:report:local`  | The same against the Docker stack                                                                                     |
| `npm run allure:generate`    | Render the Allure HTML report                                                                                         |
| `npm run allure:open`        | Open it locally                                                                                                       |
| `npm run diagnose:exchanges` | Summarise an `HTTP_LOG_FILE` exchange log — see [#67](https://github.com/AKogut/restful-booker-api-testing/issues/67) |
| `npm run schema:export`      | Render the Zod schemas to JSON Schema under `schemas/`                                                                |

**Quality gates**

| Script                 | Purpose                             |
| ---------------------- | ----------------------------------- |
| `npm run typecheck`    | TypeScript, `strict`                |
| `npm run lint`         | ESLint                              |
| `npm run lint:fix`     | ESLint with autofix                 |
| `npm run format`       | Prettier, write                     |
| `npm run format:check` | Prettier, check only — CI uses this |

## Contracts

Zod schemas in `src/schemas/` are the single source of truth for every service response. `npm run schema:export` renders them to language-agnostic JSON Schema files under `schemas/`, and the unit suite fails when those files no longer match what the schemas render. The `@contract` suite validates live responses against these schemas, detects drift (unexpected fields, malformed dates) via strict parsing, and asserts cross-service consistency (a booking surfaces in the room report).

On top of that, **Pact** contracts state what this framework's client layer requires of `auth`, `room`, `booking`, `message`, `branding` and `report`, and CI replays them against the running services before a merge. Schemas describe a response that arrived; a pact describes a request that must keep working. See [docs/contract-testing.md](docs/contract-testing.md).

## Resilience

The platform is a shared public demo that cold-starts, so the framework treats transient failure as an expected condition rather than a test result:

- **Readiness gate** — `globalSetup` polls `/actuator/health` across all six services until they are `UP` or `READINESS_TIMEOUT_MS` elapses, so a cold start no longer reds an otherwise healthy pipeline.
- **Retry with backoff** — idempotent requests retry on `408/425/429/502/503/504` and transport failures, with exponential backoff and jitter. `POST` never retries, and `500` is treated as a real defect.
- **Scheduled-reset recovery** — the live demo wipes each service's database every ten minutes. Every live file plants canaries, and a failed test runs once more, with its fixtures provisioned again, only when a canary proves a wipe. Without that proof the original failure stands ([details](docs/test-strategy.md#scheduled-database-resets)).
- **Observable** — every exchange log entry carries its `attempt`, so retried calls stay visible in the report.
- **Opt-out** — negative suites use `createServicesWithoutRetry()` so a failure assertion always observes the first response.

| Variable                | Default | Purpose                             |
| ----------------------- | ------- | ----------------------------------- |
| `RETRY_MAX_ATTEMPTS`    | `3`     | Attempts per idempotent request     |
| `RETRY_BASE_DELAY_MS`   | `300`   | First backoff delay                 |
| `RETRY_MAX_DELAY_MS`    | `3000`  | Backoff ceiling                     |
| `READINESS_TIMEOUT_MS`  | `90000` | Total wait for the platform to boot |
| `READINESS_INTERVAL_MS` | `3000`  | Interval between health polls       |

Set `RETRY_MAX_ATTEMPTS=1` and `READINESS_TIMEOUT_MS=0` to reproduce the pre-retry, fail-fast behaviour.

## Test Targets

The suite runs against two targets that implemented **different versions of the same API** until November 2026:

| Target  | Command              | What it is                                                    |
| ------- | -------------------- | ------------------------------------------------------------- |
| `live`  | `npm run test:live`  | The hosted platform at `automationintesting.online`           |
| `local` | `npm run test:local` | RBP `2.2` images via `docker compose`, offline and disposable |

```bash
cp .env.local.example .env.local
npm run docker:up      # start the six services
npm run test:local     # run every live suite against the container stack
npm run docker:down    # stop and remove volumes
```

The `local` target runs **nightly in CI**, and on pull requests and for the published report only while the hosted platform is down: 21 of the 171 tests skip against it, so a green run there is not evidence about the deployed platform. Its job is to catch the two targets drifting further apart — see [test-strategy.md](docs/test-strategy.md#the-local-target-runs-nightly-not-on-pull-requests).

The target is selected by `ENV_FILE`; each env file sets `TEST_MODE`, which drives the expectation profile.

### They are not the same API

Until its October 2026 outage, the hosted platform ran code that was not in the open-source project — verified against the `2.2` images, the `latest` images and upstream `trunk` source, all three of which agree with each other and disagreed with live. Since 27 November 2026 it answers like the images, so both columns of the profile hold the same values, except the two capabilities that run the defect guards and the regression tests of fixed defects on live only; the profile stays, so a difference that comes back is a one-line change. The suite never pretends one set of expectations fits both:

```ts
expect(response.status).toBe(expectedStatus('auth.rejected'))   // 403 on both since 27 Nov 2026; 401 live before
itWhenSupported('auth.tokenInBody')('returns the token in the body', …)
```

`src/profiles/target-profile.ts` holds every difference in one place. Full inventory, including why the defect guards are live-only, in [docs/target-differences.md](docs/target-differences.md).

## Writing a Test

Tests never touch HTTP. A service method returns a typed `ApiResponse<T>`, and a non-2xx is a value to assert rather than an exception to catch:

```ts
const { room } = createServices()

const response = await room.create(roomPayload(), token)

expect(response.status).toBe(expectedStatus('resource.created'))
```

Services are thin and declarative — the fluent builder carries the token, so a negative test is just the same call without one:

```ts
export class RoomService {
  async create(
    payload: RoomPayload,
    token?: string,
  ): Promise<ApiResponse<SuccessResponse | Room | ErrorsResponse>> {
    return this.client.request(RequestBuilder.post('').withBody(payload).withToken(token).build())
  }
}
```

`withToken(undefined)` omits the header entirely, which is why `room.create(payload)` reads as "create without authenticating" instead of needing a separate code path.

### A cross-service test

The most valuable assertions span services — a booking created through one service must surface in another's report:

```ts
it('a booking created via BookingService is reflected in the room report', async () => {
  const response = await report.getByRoom(testRoom.roomid, token)
  const validated = assertValid(reportSchema, response.data)

  expect(validated.report).toContainEqual({
    start: testBooking.bookingdates.checkin,
    end: testBooking.bookingdates.checkout,
    title: 'Unavailable',
  })
})
```

`assertValid()` parses the response through its Zod schema before the assertion runs, so a shape change fails as a contract violation with a precise path — not as a confusing `undefined` three lines later.

### Guarding a known defect

A platform bug is encoded as the behaviour that _should_ happen. The suite stays green while the defect exists and turns red the moment it is fixed:

```ts
guardsDefect('BUG-002', 'returns 404 for a deleted room', {
  reproduce: async () => {
    const created = await createRoom(roomPayload())
    const deletion = await room.delete(created.roomid, token)
    expect(deletion.status).toBe(202)
    createdRoomIds.forget(created.roomid)

    return room.getById(created.roomid)
  },
  expectCorrect: (response) => {
    expect(response.status).toBe(404)
  },
})
```

`guardsDefect` classifies the outcome rather than inverting it: a failed assertion in `expectCorrect` means the defect still reproduces, a clean pass means it is fixed (and names the report to close), and **a failed setup step, a timeout or any other error fails the test**. Its predecessor, `it.fails`, accepted any failure at all — so a request that never completed looked exactly like a defect still present. That cost three false greens before it was replaced ([why](docs/test-strategy.md#why-not-itfails)).

Each guard is paired with a written report in [docs/bug-reports/](docs/bug-reports/). When a guard reports a fix, the report is marked fixed and the guard becomes a `guardsFix` regression test with the same expectation. When a defect turns into a different one, a new report takes over the guard, and the old one is marked superseded and names it. Fifteen reports: twelve open with a guard each, two fixed with a regression test each, one superseded by the report that replaced it, and a unit test asserting that parity in every direction.

## Defects Found

Fifteen confirmed platform defects, each with reproduction steps and evidence, and the twelve open ones with a guarding test. BUG-001 and BUG-007 no longer reproduce on live since 27 November 2026, confirmed on 8 December 2026, and their guards are now regression tests. BUG-008 is superseded by BUG-013: since 27 November 2026 the booking summary asks for no token at all, so no check is left for any token to pass. BUG-015 was found on the dockerized platform and is guarded there, the others on the hosted one:

| ID                                                                       | Defect                                                       | Severity |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ | -------- |
| [BUG-001](docs/bug-reports/BUG-001-token-survives-logout.md)             | Auth token remains valid after logout                        | Major    |
| [BUG-002](docs/bug-reports/BUG-002-deleted-room-returns-500.md)          | Fetching a deleted room returns 500 instead of 404           | Minor    |
| [BUG-003](docs/bug-reports/BUG-003-booking-update-leaks-internals.md)    | Booking update errors leak internal implementation details   | Major    |
| [BUG-004](docs/bug-reports/BUG-004-message-inbox-public.md)              | Message inbox is readable without authentication             | Major    |
| [BUG-005](docs/bug-reports/BUG-005-booking-nonexistent-room.md)          | A booking can be created for a non-existent room             | Major    |
| [BUG-006](docs/bug-reports/BUG-006-branding-not-round-trippable.md)      | Branding cannot be round-tripped                             | Minor    |
| [BUG-007](docs/bug-reports/BUG-007-invalid-token-returns-500.md)         | An invalid token returns 500 instead of 401                  | Major    |
| [BUG-008](docs/bug-reports/BUG-008-summary-accepts-any-token.md)         | Booking summary accepts any non-empty token                  | Major    |
| [BUG-009](docs/bug-reports/BUG-009-report-stalls-on-invalid-token.md)    | Report stalls ~31 s before rejecting an invalid token        | Major    |
| [BUG-010](docs/bug-reports/BUG-010-infrastructure-headers-leak.md)       | Responses leak infrastructure details in headers             | Minor    |
| [BUG-011](docs/bug-reports/BUG-011-missing-security-headers.md)          | API responses carry no standard security headers             | Minor    |
| [BUG-012](docs/bug-reports/BUG-012-oversized-input-returns-500.md)       | Oversized string input returns 500 instead of 400            | Minor    |
| [BUG-013](docs/bug-reports/BUG-013-summary-needs-no-auth.md)             | Booking summary needs no authentication                      | Minor    |
| [BUG-014](docs/bug-reports/BUG-014-non-numeric-roomid-returns-500.md)    | Booking summary returns 500 for a non-numeric roomid         | Minor    |
| [BUG-015](docs/bug-reports/BUG-015-simultaneous-bookings-double-book.md) | Guests who book the same stay at the same moment both get it | Major    |

## Reporting

History across runs is public on [Flakemetry](https://akogut.github.io/flakemetry/demo/restful-booker/flaky.html): the hosted and the dockerized target scored apart, and the nights the readiness gate stopped a run shown as runs in which no test ran. It is rebuilt nightly from the JUnit and reporter files CI keeps for 90 days.

- **JUnit** XML is written on every CI run; `Tests & coverage` in the [CI workflow](.github/workflows/ci.yml), the [Report workflow](.github/workflows/report.yml) and the [Local Target workflow](.github/workflows/local-target.yml) publish it as an artifact.
- **Allure** results are generated with `npm run test:report`; `npm run allure:generate` renders the HTML report (`npm run allure:open` to view it locally).
- The [Report workflow](.github/workflows/report.yml) runs the full suite, builds the Allure report and publishes it to **[GitHub Pages](https://akogut.github.io/restful-booker-api-testing/)** on every `main` build and on a nightly schedule (03:00 UTC), so the live report always reflects the latest run. While the hosted platform is down, that run tests the dockerized platform, and the report's Environment section says so.
- The **[Flakemetry report](https://akogut.github.io/restful-booker-api-testing/flakemetry/)** is published beside it by the same workflow: one interactive page with every try of a failed or flaky test, its error and its steps, and how the test did in the last 14 runs against the same target. `Tests & coverage` keeps one for each pull request, without the history, as the artifact `flakemetry-report-<target>-<attempt>`.
- **Discord** gets one message about each nightly run of that workflow: the result, the failed tests grouped by error, the flaky ones, and links to the run and the history. It needs a webhook URL in the repository secret `FLAKEMETRY_DISCORD_WEBHOOK`; without it nothing is posted and the run is unaffected.

## Documentation

- [Architecture](docs/architecture.md) — layering, request flow, run lifecycle, retries
- [Test Strategy](docs/test-strategy.md) — scope, risk prioritisation, suite taxonomy, CI strategy
- [Target Differences](docs/target-differences.md) — live vs local, and why they are not the same API
- [Contract Testing](docs/contract-testing.md) — Pact consumer contracts, provider verification, and who the consumer is
- [Security Scan](docs/security-scan.md) — OWASP ZAP baseline in CI, and how it complements the security suite
- [Performance](perf/README.md) — k6 smoke-load harness, budgets, and why load is its own layer
- [Bug Reports](docs/bug-reports/) — fifteen defects with evidence and guarding tests, two of them fixed and one superseded

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the branching model, commit conventions, and workflow, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations.

## License

[MIT](LICENSE) © Andrii Kohut
