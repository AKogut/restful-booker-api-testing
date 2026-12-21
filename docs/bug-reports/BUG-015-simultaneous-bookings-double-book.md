# BUG-015: Guests who book the same stay at the same moment both get it

| Field         | Value                                                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Severity      | Major (a room is sold twice)                                                                                           |
| Priority      | High                                                                                                                   |
| Status        | Open                                                                                                                   |
| Service       | booking                                                                                                                |
| Endpoint      | `POST /booking/`                                                                                                       |
| Environment   | the published `2.2` images in Docker (local), 2026-12-21                                                               |
| Covering test | `tests/smoke/bookings.test.ts` → `guardsDefect('BUG-015', 'sells a stay once when guests book it at the same moment')` |

## Summary

A second booking for a stay that is already taken is refused with `409`, as long as it arrives after the first one has been answered. When several requests for the same room and dates arrive together, more than one of them can be accepted. Each accepted request gets `201`, a booking id of its own, and is stored.

## Steps to Reproduce

With the dockerized platform running (`npm run docker:up`), ten guests ask for the same three days at once, on twenty different dates:

```bash
book() {
  curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/booking/ \
    -H 'Content-Type: application/json' \
    -d "{\"roomid\":1,\"firstname\":\"Race\",\"lastname\":\"Guest\",\"depositpaid\":true,\"email\":\"race@example.com\",\"phone\":\"01234567890\",\"bookingdates\":{\"checkin\":\"$1-03-01\",\"checkout\":\"$1-03-03\"}}"
}
for year in $(seq 2030 2049); do
  for guest in $(seq 10); do book "$year" & done | sort | uniq -c | tr '\n' ' '
  echo
done
```

The outcome depends on timing, so not every date shows it. One run sold three of the twenty dates more than once.

## Expected Result

Exactly one `201` per date and nine `409`, however close together the requests arrive.

## Actual Result

Most dates answer as expected. Some are sold two or three times:

```text
   1 201    9 409
   3 201    7 409
   2 201    8 409
```

## Evidence

Measured on 2026-12-21 with a script that sends the requests of one race over open connections. A race counts as double-booked when more than one request got `201`.

| Platform                                                                  | Guests per race | Double-booked |
| ------------------------------------------------------------------------- | --------------- | ------------- |
| Images just started, emulated on Apple silicon                            | 2               | 36 of 40      |
|                                                                           | 5               | 35 of 40      |
|                                                                           | 10              | 35 of 40      |
| The same images after 400 requests                                        | 2               | 29 of 100     |
|                                                                           | 10              | 15 of 100     |
|                                                                           | 25              | 25 of 100     |
|                                                                           | 50              | 69 of 100     |
| The booking service's jar on a native JVM with 4 CPUs, after 400 requests | 2               | 30 of 100     |
|                                                                           | 10              | 38 of 100     |
|                                                                           | 25              | 44 of 100     |
|                                                                           | 50              | 53 of 100     |

In 150 more races of ten, 39 were double-booked, and in every race the room's listing held exactly as many bookings for the stay as had been accepted. The `201` is not a wrong status on a refused booking: the bookings are there.

The pattern fits a check for a conflict followed by a separate insert, with nothing that holds the stay in between. The service's source was not read to confirm it.

## Impact

- **Two guests hold one room for one night**, each with a confirmation. Nothing in the API reports the conflict afterwards, so it surfaces at check-in.
- **The sequential check gives false confidence.** The overlap tests in the `smoke` and `property` suites pass, because they wait for the first answer before they send the second request.

Severity **Major**: the one rule a booking service exists to keep is broken by ordinary traffic, with no malformed input and no special access.

## Not reproduced on live

Ten pairs of simultaneous requests to the hosted platform on 2026-12-21 each gave one `201` and one `409`. That is too few to say the defect is absent there: a race is won or lost on timing, and the hosted platform answers like the published images. It was not pushed harder, because it is a public demo that other people use.

## Notes

Guarded by a `guardsDefect` test that lets ten guests race for a stay, up to 200 times, and stops at the first stay sold twice. A single race proves nothing either way. At the lowest rate measured, 15 in 100, a run of 200 races without a double booking is not a matter of luck, so when the guard reports a fix the platform has changed. With the defect present it usually takes a handful of races, and without it all 200 take about two seconds.

Unlike the other guards it runs only on the `local` target, where the defect was observed: the report is listed in `LOCAL_DEFECT_REPORTS`, and `defects.documentedLocally` switches it on.
