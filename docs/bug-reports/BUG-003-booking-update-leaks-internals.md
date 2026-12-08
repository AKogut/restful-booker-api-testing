# BUG-003: Booking update validation errors leak internal implementation details

| Field         | Value                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Severity      | Major (information disclosure)                                                                          |
| Priority      | High                                                                                                    |
| Status        | Open                                                                                                    |
| Service       | booking                                                                                                 |
| Endpoint      | `PUT /api/booking/{bookingid}`                                                                          |
| Environment   | https://automationintesting.online (live), 2026-07-16                                                   |
| Covering test | `tests/smoke/bookings.test.ts` → `guardsDefect('BUG-003', 'returns clean validation errors on update')` |

## Summary

When an update payload fails validation, the error response exposes internal implementation details: the full Spring controller method signature, framework class names, declared `java.sql.SQLException`, and bean-validation code lists. The create endpoint validates the same fields cleanly, so the platform already has a proper error format — the update path bypasses it.

## Steps to Reproduce

1. Authenticate and create a booking
2. `PUT /api/booking/{bookingid}` with an invalid field, e.g. `"firstname": "X"` (shorter than the 3-character minimum), valid token

## Expected Result

`400` with a clean validation message, consistent with the create endpoint:

```json
{ "errors": ["size must be between 3 and 18"] }
```

## Actual Result

`400` exposing internals:

```json
{
  "error": "BAD_REQUEST",
  "errorCode": 400,
  "errorMessage": "Validation failed for argument [0] in public org.springframework.http.ResponseEntity<com.automationintesting.model.db.CreatedBooking> com.automationintesting.api.BookingController.updateBooking(com.automationintesting.model.db.Booking,int,java.lang.String) throws java.sql.SQLException with 2 errors: [Field error in object 'booking' on field 'firstname': rejected value [X]; codes [Size.booking.firstname,Size.firstname,Size.java.lang.String,Size]; ..."
}
```

## Impact

- Discloses framework, package structure, controller and model class names, and persistence details (`java.sql.SQLException`) — reconnaissance material for an attacker (OWASP API8, Security Misconfiguration)
- Error contract is inconsistent between create (`{"errors":[...]}`) and update (`{"error","errorCode","errorMessage"}`), complicating client-side handling

## Related

The same internal leak occurs on `PUT /api/branding` when the payload fails validation — the identical Spring controller signature is exposed via `BrandingController.updateBranding`. This looks like a platform-wide default error handler rather than an endpoint-specific issue.

## Notes

Guarded by a `guardsDefect` test — the suite will flag the moment the defect is fixed so the marker can be removed.

## Rechecked on 2026-12-08

Still reproduces on live: the update above answers `400` with an `errorMessage` that names `BookingController.updateBooking` and `java.sql.SQLException`.

It is no longer confined to the update path. Since 2026-11-27, when the hosted platform came back answering like the published images, every validation error on live carries the same internals, as the images always did ([target-differences.md](../target-differences.md#why-the-defect-guards-are-live-only)). On 2026-12-08 `POST /api/booking`, `POST /api/room`, `POST /api/message` and `PUT /api/branding` each answered an invalid field with `400`, an `errorMessage` naming its controller method and `java.sql.SQLException`, and a `fieldErrors` list. The clean `{"errors":[...]}` answer from the create endpoint, which this report compares against, no longer exists on live.

The guard still checks the update path only, and it passes because the update leaks, which is this report's defect. The wider leak is why `errors.sanitized` is off on both targets.
