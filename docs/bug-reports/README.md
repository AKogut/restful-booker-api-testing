# Bug Reports

Defects found in the Restful Booker Platform while building this framework. Each open report is backed by a `guardsDefect` test that keeps the defect visible: the suite passes while the bug exists and flags the test the moment the platform fixes it — or the moment the request stops completing at all. A fixed report keeps its expectation as a `guardsFix` regression test, so the fix stays checked. A report whose defect turned into a different one is marked superseded, names the report that replaced it, and keeps no test of its own: the new report's guard takes over.

| ID                                                      | Title                                                                 | Service       | Severity | Status                                       |
| ------------------------------------------------------- | --------------------------------------------------------------------- | ------------- | -------- | -------------------------------------------- |
| [BUG-001](BUG-001-token-survives-logout.md)             | Auth token remains valid after logout                                 | auth          | Major    | Fixed since 2026-11-27, confirmed 2026-12-08 |
| [BUG-002](BUG-002-deleted-room-returns-500.md)          | Fetching a deleted room returns 500 instead of 404                    | room          | Minor    | Open                                         |
| [BUG-003](BUG-003-booking-update-leaks-internals.md)    | Booking update validation errors leak internal implementation details | booking       | Major    | Open                                         |
| [BUG-004](BUG-004-message-inbox-public.md)              | Message inbox is readable without authentication                      | message       | Major    | Open                                         |
| [BUG-005](BUG-005-booking-nonexistent-room.md)          | A booking can be created for a non-existent room                      | booking       | Major    | Open                                         |
| [BUG-006](BUG-006-branding-not-round-trippable.md)      | Branding cannot be round-tripped (GET returns a logoUrl PUT rejects)  | branding      | Minor    | Open                                         |
| [BUG-007](BUG-007-invalid-token-returns-500.md)         | An invalid token returns 500 instead of 401                           | room, booking | Major    | Fixed since 2026-11-27, confirmed 2026-12-08 |
| [BUG-008](BUG-008-summary-accepts-any-token.md)         | Booking summary accepts any non-empty token                           | booking       | Major    | Superseded by BUG-013 on 2026-12-08          |
| [BUG-009](BUG-009-report-stalls-on-invalid-token.md)    | Report stalls ~31 s before rejecting an invalid token                 | report        | Major    | Open                                         |
| [BUG-010](BUG-010-infrastructure-headers-leak.md)       | Responses leak infrastructure details in headers                      | all           | Minor    | Open                                         |
| [BUG-011](BUG-011-missing-security-headers.md)          | API responses carry no standard security headers                      | all           | Minor    | Open                                         |
| [BUG-012](BUG-012-oversized-input-returns-500.md)       | Oversized string input returns 500 instead of 400                     | room          | Minor    | Open                                         |
| [BUG-013](BUG-013-summary-needs-no-auth.md)             | Booking summary needs no authentication                               | booking       | Minor    | Open                                         |
| [BUG-014](BUG-014-non-numeric-roomid-returns-500.md)    | Non-numeric roomid on the booking summary returns 500 instead of 400  | booking       | Minor    | Open                                         |
| [BUG-015](BUG-015-simultaneous-bookings-double-book.md) | Guests who book the same stay at the same moment both get it          | booking       | Major    | Open, on the published images                |

BUG-001 to BUG-014 were found on the hosted platform, and every one of them was rechecked there on 2026-12-08, after it came back from its October 2026 outage answering like the published images. Each report ends with a dated note on what live does now; [target-differences.md](../target-differences.md#since-27-november-2026) has the summary. BUG-013 was found that day: the booking summary BUG-008 describes now asks for no token at all. BUG-014 was found the same day, on the same endpoint: a `roomid` that is not a number gets `500`, while a missing one gets `400`.

BUG-015 was found on the published images on 2026-12-21 and is guarded there. It did not show on the hosted platform in the few requests sent to it.
