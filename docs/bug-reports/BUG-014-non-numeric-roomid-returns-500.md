# BUG-014: Non-numeric roomid on the booking summary returns 500 instead of 400

| Field         | Value                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | Minor                                                                                                                                     |
| Priority      | Medium                                                                                                                                    |
| Status        | Open                                                                                                                                      |
| Service       | booking                                                                                                                                   |
| Endpoint      | `GET /api/booking/summary?roomid={id}`                                                                                                    |
| Environment   | https://automationintesting.online (live), 2026-12-08                                                                                     |
| Covering test | `tests/security/injection.security.test.ts` → `guardsDefect('BUG-014', 'rejects a non-numeric roomid on the booking summary with a 4xx')` |

## Summary

The booking summary takes a room id as a query parameter. A value that is not a number, such as `roomid=abc`, crashes the request with `500` instead of being rejected as a bad request. A request with no `roomid` at all gets a clean `400`, so the endpoint checks that the parameter is there but not that it is a number.

## Steps to Reproduce

```bash
summary() {
  curl -s -o /dev/null -w '%{http_code}\n' "https://automationintesting.online/api/booking/summary$1"
}
summary '?roomid=abc'   # 500 — crash
summary ''              # 400 — rejected
```

## Expected Result

`GET /api/booking/summary?roomid=abc` is rejected with a `4xx`, most naturally the `400` the endpoint already gives a request with no `roomid`. A value that cannot be a room id is the caller's mistake, as a missing one is.

## Actual Result

`500 Internal Server Error`, with Spring Boot's default error body, the same shape [BUG-002](BUG-002-deleted-room-returns-500.md) shows. Only the missing parameter is answered as a client error.

## Evidence

Checked against live on 2026-12-08 with the framework's own `HttpClient` and `RequestBuilder`, which `BookingService.summary` is built on, one request each and without a token:

| Request                                | Status | Body                                                                                                              |
| -------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `GET /booking/summary?roomid=abc`      | `500`  | `{"timestamp":"2026-12-08T12:31:26.328Z","status":500,"error":"Internal Server Error","path":"/booking/summary"}` |
| `GET /booking/summary` _(no `roomid`)_ | `400`  | `{"timestamp":"2026-12-08T12:31:26.466Z","status":400,"error":"Bad Request","path":"/booking/summary"}`           |

Both answered in under 150 ms, so the `500` is not a stall or a timeout: the request fails at once.

## Impact

- **Unhandled path reachable from a query string.** One `GET` with a malformed parameter drives a `500`. The summary asks for no token ([BUG-013](BUG-013-summary-needs-no-auth.md)), so anyone can send it, and each one is a server error in the platform's logs and error rate.
- **Consumers cannot tell a bad request from a server failure.** A client that sends a malformed id gets the answer an outage would give, and nothing tells it that the request is what needs fixing.
- **Inconsistent with the same endpoint.** A missing `roomid` is a `400` and a malformed one is a `500`: the parameter is validated for presence and not for type.

Severity **Minor**, as [BUG-002](BUG-002-deleted-room-returns-500.md) and [BUG-012](BUG-012-oversized-input-returns-500.md) are: no data is exposed and nothing is written. The cost is a wrong status for input the endpoint should validate.

## Discovery

Found on 2026-12-08 while the booking summary was checked for [BUG-013](BUG-013-summary-needs-no-auth.md), and confirmed the same day with the two requests above. Only `abc` was tried: this report records that one value, not which other malformed values fail the same way.

## Related

- [BUG-002](BUG-002-deleted-room-returns-500.md) — a room that does not exist answers `500` instead of `404`
- [BUG-012](BUG-012-oversized-input-returns-500.md) — an oversized room description answers `500` instead of `400`
- [BUG-013](BUG-013-summary-needs-no-auth.md) — the same endpoint needs no authentication, so no token is needed to reach this `500`

## Notes

Guarded by a `guardsDefect` test that sends `roomid=abc` and counts any `4xx` as the fix. Unlike the requests above, it sends the run's admin token. If the platform fixes BUG-013 and starts refusing anonymous callers, a request without a token would get a `4xx` for the missing token, and the guard would report this defect fixed while it is still there. With a valid token the request still reaches the parameter, and on 2026-12-08 the guard's request got `500` as well.

Like every guard it runs only where `defects.documented` holds, on live. It has not been checked against the published images.
