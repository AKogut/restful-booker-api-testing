# BUG-013: Booking summary needs no authentication

| Field         | Value                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Severity      | Minor                                                                                                                   |
| Priority      | Medium                                                                                                                  |
| Status        | Open                                                                                                                    |
| Service       | booking                                                                                                                 |
| Endpoint      | `GET /api/booking/summary?roomid={id}`                                                                                  |
| Environment   | https://automationintesting.online (live), 2026-12-08                                                                   |
| Covering test | `tests/negative/authorization.test.ts` → `guardsDefect('BUG-013', 'protects the booking summary from anonymous reads')` |

## Summary

The booking summary answers anyone. A request without a `token` cookie gets `200` and the check-in and check-out dates of every booking in the room, the same answer a request with the admin token gets. From at least 2026-07-20 until its October 2026 outage, live refused that request with `401`. Since the hosted platform came back on 2026-11-27, it asks for no token at all.

This replaces [BUG-008](BUG-008-summary-accepts-any-token.md), which recorded the endpoint requiring a token to be present and accepting any value.

## Steps to Reproduce

1. `GET /api/booking/summary?roomid=1` with no `Cookie` header
2. Repeat with `Cookie: token=` and with `Cookie: token=garbage-not-a-real-token`

## Expected Result

Every request is refused with a `4xx`, as the booking service's other reads are: `GET /api/booking?roomid={id}` and `GET /api/booking/{id}` answer `403` on live without a token.

## Actual Result

Every request returns `200` with the room's booking dates.

## Evidence

Checked against live on 2026-12-08 with the framework's own `BookingService` and `ReportService`:

| Request                         | Token sent                 | Status | Body                                                                               |
| ------------------------------- | -------------------------- | ------ | ---------------------------------------------------------------------------------- |
| `GET /booking/summary?roomid=1` | _(no cookie)_              | `200`  | `{"bookings":[{"bookingDates":{"checkin":"2026-02-01","checkout":"2026-02-05"}}]}` |
| `GET /booking/summary?roomid=1` | `token=` (empty)           | `200`  | identical                                                                          |
| `GET /booking/summary?roomid=1` | `garbage-not-a-real-token` | `200`  | identical                                                                          |
| `GET /booking/summary?roomid=1` | `x`                        | `200`  | identical                                                                          |
| `GET /booking/summary?roomid=1` | _(valid admin token)_      | `200`  | identical                                                                          |
| `GET /report/room/1`            | _(no cookie)_              | `200`  | `{"report":[{"end":"2026-02-05","start":"2026-02-01","title":"Unavailable"}]}`     |

What the summary discloses was checked with a booking made for the purpose: a new room and one booking in it, under a known guest name, email and phone. For that room:

| Request                         | Token sent    | Status | What came back                                                      |
| ------------------------------- | ------------- | ------ | ------------------------------------------------------------------- |
| `GET /booking/summary?roomid=…` | _(no cookie)_ | `200`  | The stay's check-in and check-out dates, nothing else               |
| `GET /report/room/…`            | _(no cookie)_ | `200`  | The same two dates, as `Unavailable`                                |
| `GET /booking?roomid=…`         | _(no cookie)_ | `403`  | Empty body                                                          |
| `GET /booking?roomid=…`         | _(admin)_     | `200`  | The booking with its id, the guest's first and last name, the dates |
| `GET /booking/{id}`             | _(no cookie)_ | `403`  | Empty body                                                          |

The summary carried no name, email, phone or booking id. The room and the booking were deleted afterwards. A room id that does not exist answers `200` with `{"bookings":[]}`, as the deleted room did.

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  'https://automationintesting.online/api/booking/summary?roomid=1'
# 200
```

The exchange log of [CI run 45964499966](https://github.com/AKogut/restful-booker-api-testing/actions/runs/45964499966) has the endpoint answering `200` to a request without a token on 2026-11-27, the day the platform came back.

## Impact

The data disclosed is low. An anonymous caller learns when each room is booked, and `GET /api/report/room/{id}` publishes the same dates without a token by design.

The defect is the missing control:

- **Live dropped a check it used to enforce.** From at least 2026-07-20 until the outage the summary refused a caller without a token. Since 2026-11-27 it serves everyone, and nothing in the response says the rule changed.
- **The booking service no longer has one rule for reads.** The listing and the single booking refuse a caller without a token, while the summary of the same bookings does not, so no client or reviewer can tell from the service which of its reads are protected.
- **Tokens no longer matter here at all.** Logging out, expiring or revoking a token changes nothing for this endpoint.

Severity **Minor**. As a control this is worse than BUG-008, since no token is needed at all. What it opens is anonymized dates the platform publishes anyway, and BUG-008's reasons for Major, the misleading `401` and a presence-only check that could be copied elsewhere, went with the check. The same missing check in front of guest details would be Major, as [BUG-004](BUG-004-message-inbox-public.md) is.

## Discovery

Found on 2026-12-08 while rechecking BUG-008 against live. Its guard sent an invalid token and passed on a `200` that no longer came from a presence-only check, because there was no check left ([BUG-008, rechecked on 2026-12-08](BUG-008-summary-accepts-any-token.md#rechecked-on-2026-12-08)).

## Related

- [BUG-008](BUG-008-summary-accepts-any-token.md) — superseded by this report: before the outage the endpoint required a token to be present and accepted any value
- [BUG-004](BUG-004-message-inbox-public.md) — the message inbox is readable without authentication, guest details included

## Notes

Guarded by a `guardsDefect` test that sends no token and counts any `4xx` as the fix, so a fix answering live's current `403` for a missing token is noticed as well as one answering `401`. Like every guard it runs only where `defects.documented` holds, on live. It is not gated on `authz.bookingSummary`: that capability says where the summary requires a token, which is the fix this guard waits for.

The published images have never asked for a token on this endpoint ([target-differences.md](../target-differences.md#why-the-defect-guards-are-live-only)), so the open-source platform may mean the summary to be public. This report records that live stopped enforcing a check it had enforced, and the guard keeps that visible until the platform either brings the check back or says the endpoint is public.

When the guard reports a fix, send an invalid token too before closing this report. If the platform has brought back only a presence check, an invalid token still gets `200`: that is BUG-008 again, and BUG-008 is reopened with a guard of its own.
