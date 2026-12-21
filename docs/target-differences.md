# Target Differences

The suite runs against two targets that implemented **different versions of the same API** until November 2026:

| Target  | What it is                                                         |
| ------- | ------------------------------------------------------------------ |
| `live`  | The hosted platform at `automationintesting.online`                |
| `local` | The published RBP images (`2.2`) via `docker compose`, run locally |

They are not interchangeable. This document records every difference the suite encodes, and why the differences are modelled rather than papered over.

## Since 27 November 2026

The hosted platform came back from its [October outage](https://github.com/AKogut/restful-booker-api-testing/issues/162) answering exactly like the published images. Every status, and every capability that describes the API, now matches the `local` column on live, and BUG-001 no longer reproduces there. `src/profiles/target-profile.ts` therefore gives `live` the same values as `local` for all of them. The two capabilities that run the defect records, `defects.documented` and `defects.fixed`, are on for live only.

From 27 November to 8 December 2026 `defects.documented` was off on live as well, and every defect guard was skipped on both targets. On 8 December 2026 each report was checked against live again, and the guards run there once more:

| Report  | Live on 8 December 2026                                            | Test                                        |
| ------- | ------------------------------------------------------------------ | ------------------------------------------- |
| BUG-001 | Fixed: a logged-out token is refused with `403`                    | Regression test, gated on `defects.fixed`   |
| BUG-002 | Reproduces                                                         | Guard                                       |
| BUG-003 | Reproduces; every validation error now leaks, not only an update's | Guard                                       |
| BUG-004 | Reproduces                                                         | Guard, now accepting any `4xx`              |
| BUG-005 | Reproduces                                                         | Guard                                       |
| BUG-006 | Reproduces                                                         | Guard                                       |
| BUG-007 | Fixed: an invalid token gets `403`, as a missing one does          | Regression tests, gated on `defects.fixed`  |
| BUG-008 | Changed: the endpoint needs no token at all                        | Superseded by BUG-013; its guard is retired |
| BUG-009 | The `500` reproduces; the ~31 s stall does not                     | Guard, now accepting any `4xx`              |
| BUG-010 | Reproduces                                                         | Guard                                       |
| BUG-011 | Reproduces                                                         | Guard                                       |
| BUG-012 | Reproduces, in about 50 ms rather than up to 31 s                  | Guard                                       |
| BUG-013 | Found: the booking summary answers without a token                 | Guard, accepting any `4xx`                  |
| BUG-014 | Found: the booking summary answers `roomid=abc` with `500`         | Guard, accepting any `4xx`                  |

Each report ends with a dated note and its evidence. Two guards had turned into false greens. The BUG-007 guards expected `401`, live's old answer to a missing token, so they kept passing on the `403` that replaced the `500`. The BUG-008 guard passed on a `200` that no longer comes from a presence-only check, because the endpoint now has no check at all. That is a different defect, so it has a report of its own, BUG-013, whose guard sends no token, and BUG-008 is superseded by it. The guards that expected `401` for a refusal (BUG-004 and BUG-009) now accept any `4xx`, as BUG-013's does, so a fix that answers with live's new statuses is noticed.

Both capabilities stay off for `local`, which has a third one since 21 December 2026. `defects.documentedLocally` runs the guard of [BUG-015](bug-reports/BUG-015-simultaneous-bookings-double-book.md), a defect found on the images: guests who book the same stay at the same moment can both get it. BUG-010 and BUG-011 describe the deployment, and the images send none of live's infrastructure headers ([security-scan.md](security-scan.md)), so those guards would fail there. No other guard of a defect found on live, and neither fix, has been checked against the images.

The `live` columns below record how the hosted platform answered before the outage, which is what the bug reports describe. The three `defects.*` rows are the exception: they hold today's values. `defects.fixed` was added on 8 December 2026 and `defects.documentedLocally` on 21 December 2026. If live goes back to those answers, restore the other `live` values from these tables.

Live's room listing now also holds rooms without `image` or `description`: room `201` came right after the three seeded rooms, with neither field. `src/schemas/room.schema.ts` and the exported JSON Schemas therefore make both fields optional.

## Why they differ

The hosted platform runs code that is **not** in the open-source project. Checked three ways:

1. The `2.2` images differ from live.
2. The `latest` images behave identically to `2.2` — so it is not a stale-tag problem.
3. Upstream `trunk` source matches the **images**, not live. `AuthController.createToken` returns `ResponseEntity.ok().build()` with a `Cookie`, and `HttpStatus.FORBIDDEN` on bad credentials — exactly what the containers do, and not what live does.

A fourth check ruled out the missing gateway: the `restfulbookerplatform_proxy` image is a pure nginx router (`location /room/ { proxy_pass http://rbp-room:3001; }`) with no auth logic and no body rewriting, so it cannot account for any of the deltas below.

**Conclusion:** live is ahead of the public source. No published artifact reproduces it. A single suite asserting one set of expectations cannot pass on both.

## Status code differences

Encoded in `src/profiles/target-profile.ts` as `expectedStatus(key)`.

| Key                         | live  | local | Meaning                                 |
| --------------------------- | ----- | ----- | --------------------------------------- |
| `resource.created`          | `200` | `201` | Room or message created                 |
| `booking.created`           | `201` | `201` | Booking created — agreed, kept explicit |
| `auth.rejected`             | `401` | `403` | Bad credentials on login                |
| `authz.missingToken`        | `401` | `403` | Protected endpoint called with no token |
| `authz.missingToken.report` | `401` | `400` | Same, for report and branding update    |
| `authz.forbidden`           | `403` | `403` | Agreed — kept explicit, not hard-coded  |
| `auth.tokenInvalid`         | `403` | `403` | Malformed token on validate — agreed    |

`authz.forbidden` is in the table despite both targets agreeing: a key that is currently identical still documents _where_ the contract is being asserted, and gives one place to change if a target moves.

## Capability differences

Encoded as `supports(key)`; suites gate with `itWhenSupported(key)`.

| Key                         | live | local | Effect when unsupported                               |
| --------------------------- | ---- | ----- | ----------------------------------------------------- |
| `auth.tokenInBody`          | ✅   | ❌    | Body-shape assertion on login is skipped              |
| `auth.describesOutcome`     | ✅   | ❌    | Error/success body assertions are skipped             |
| `authz.bookingSummary`      | ✅   | ❌    | Booking-summary authorization tests are skipped       |
| `errors.sanitized`          | ✅   | ❌    | Clean-error assertion runs only where it holds        |
| `defects.documented`        | ✅   | ❌    | Every guard of a defect found on live is skipped      |
| `defects.documentedLocally` | ❌   | ✅    | The guard of BUG-015, found on the images, is skipped |
| `defects.fixed`             | ✅   | ❌    | Regression tests of fixed defects are skipped         |

### Why the defect guards are live-only

Every report in [`bug-reports/`](bug-reports/) except BUG-015 was found against live and describes live's behaviour. Running those guards against a different version would assert nothing meaningful — and worse, a guard that passes because _a different bug_ exists is a false green. They are scoped to the target they document. BUG-015 follows the same rule the other way round: it was found on the images, so its guard runs on `local` only.

Two of them are notably **not** reproducible locally, which is itself informative:

- [BUG-003](bug-reports/BUG-003-booking-update-leaks-internals.md) — live leaks internals only on booking update. **Locally every validation error leaks them**, including the full `org.springframework…` stack and `SQLException` text. Live has partially fixed what the public version does everywhere. This is exactly why `errors.sanitized` is a live-only capability: the security suite's "no internals in a validation error" assertion holds on live and would fail on local, so it runs only where it is true.
- [BUG-008](bug-reports/BUG-008-summary-accepts-any-token.md) — locally `booking.summary` has no authentication at all, so there is no presence-only check to defeat.

Since 27 November 2026 live does both of these the way the images do, checked again on 8 December 2026. Every validation error leaks the internals, which is why `errors.sanitized` is off on live too. `booking.summary` answers without any token, which [BUG-013](bug-reports/BUG-013-summary-needs-no-auth.md) records. An invalid token gets `200` there because nothing is checked, so the BUG-008 guard, which sent one, would pass on the false green described above. BUG-008 is superseded by BUG-013 and its guard is retired.

## Response shape differences

Shapes are adapted at the _acquisition_ boundary and asserted at the _contract_ boundary. Getting hold of a resource is plumbing; the exact body is the contract — so helpers normalize the first and capabilities gate the second.

| Response          | live                                    | local                                            | Adapter                          |
| ----------------- | --------------------------------------- | ------------------------------------------------ | -------------------------------- |
| `auth.login`      | `{"token":"…"}`                         | empty body + `Set-Cookie: token=…`               | `extractToken()`                 |
| `room.create`     | `{"success":true}`                      | the full created `Room`                          | gated by `auth.describesOutcome` |
| `booking.create`  | flat `Booking`                          | `{"bookingid":…,"booking":{…}}`                  | `createdBooking()`               |
| validation errors | `{"errors":["size must be between …"]}` | `{"error":…,"errorMessage":…,"fieldErrors":[…]}` | `validationMessages()`           |
| `auth.validate`   | `{"valid":true}`                        | empty body                                       | gated by `auth.describesOutcome` |
| `auth.logout`     | `{"success":true}`                      | empty body                                       | gated by `auth.describesOutcome` |

Two of the differences above are no longer only prose. The Pact contracts describe the dockerized provider, so replaying the `rbp-auth` pact against live failed twice before the outage: on the `auth.rejected` status (`403` expected, `401` returned) and on the `auth.login` shape (no `Set-Cookie`, because live returned the token in the body). One row from each table, checked by a machine rather than by a reader. See [contract-testing.md](contract-testing.md).

The validation envelopes differ but the **messages inside are identical** (`must be greater than or equal to 1`), which is what the dataset matrices assert. That is the useful part of the contract; the envelope is version trivia.

## Gotchas found along the way

- **Trailing slashes matter locally.** `POST http://localhost:3001/room` answers `302` to `/room/`, and following a `302` turns a `POST` into a `GET` — so a create silently became a list, and the "response" was the room listing. `.env.local` therefore ends every base URL with `/`. Live does not redirect, so its URLs have no trailing slash.
- **`'token' in response.data` throws** when the body is an empty string rather than an object. Live always returns JSON, so this latent bug in `adminToken()` could never fire there. The local target found it.
- **The exchange log doubled the slash on local paths — but the wire never did.** Because the local base URLs end with `/` and `RequestBuilder` paths start with one, the exchange logger, which built its URL by string-concatenating `baseURL + path`, recorded `http://localhost:3001/room//56`. That made 236 of 400 exchanges in a local run look wrong in the diagnostics. The **request itself was always correct**: axios resolves `baseURL + url` through its own `combineURLs`, which collapses the boundary slash, so the container received `/room/56` — verified against a raw echo server. The earlier worry that a stricter router would choke on `//` was therefore unfounded; nothing but our log ever saw it. Fixed in [#83](https://github.com/AKogut/restful-booker-api-testing/issues/83) by resolving the logged URL the same way axios resolves the request (`resolveUrl` in `http-client.ts`), so the log matches the wire. Live was never affected: its base URLs have no trailing slash.

## The local stack runs sequentially

`npm run test:local` passes `--no-file-parallelism`. The six containers share one small in-memory database, and running suites concurrently against it produced failures that moved between runs — a room's report showing another suite's booking, a round-trip finding the wrong record. Live tolerates parallel suites because each service has its own persistence and each suite provisions its own room.

This is a property of the target, not a workaround for a flaky test: the local run trades wall-clock for a single writer. Live keeps full parallelism.

## Adding a new difference

1. Add a key to `STATUS` or `CAPABILITIES` in `src/profiles/target-profile.ts`
2. Use `expectedStatus(key)` or `itWhenSupported(key)` in the suite
3. Add a row to the tables above
4. Verify **both** targets: `npm run test:live` and `npm run test:local`

Never hard-code a status that differs between targets, and never assert a target's _current wrong_ behaviour to make a suite pass — skip with a capability instead, so the gap stays visible.
