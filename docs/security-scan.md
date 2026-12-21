# Security Scan

An automated OWASP ZAP **baseline** scan runs against the dockerized platform. It complements — it does not replace — the `security` test suite.

## What each layer covers

| Layer                    | What it checks                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `npm run test:security`  | API semantics: BFLA/IDOR authorization, token tampering, injection, mass-assignment |
| ZAP baseline (this scan) | Transport and header hygiene: security headers, information disclosure, cookies     |

The suite understands the API's rules; ZAP understands HTTP. A baseline scan is **passive** — it inspects the traffic it observes and does not attack — so it independently surfaces the missing-security-header class this project documents as [BUG-011](bug-reports/BUG-011-missing-security-headers.md) (a real run flags `X-Content-Type-Options`, CSP, Permissions-Policy and CORP as warnings).

The infrastructure-header leak, [BUG-010](bug-reports/BUG-010-infrastructure-headers-leak.md), is a **live-only** finding: those `x-railway-*` / `x-hikari-*` headers come from the hosting platform, not the application, so they do not appear on the dockerized stack and the scan does not flag them. That gap is expected and is exactly the live-vs-local difference recorded in [target-differences.md](target-differences.md).

## Workflow

[`.github/workflows/security-scan.yml`](../.github/workflows/security-scan.yml):

1. Pulls the images with a bounded retry, so a transient registry error does not fail the scan before it starts, then brings the six services up with `docker compose`, waiting on each service's context-path health endpoint.
2. Runs `zap-baseline.py` against the room service from a container on the runner's host network (`--network host`), reaching it at `localhost:3001` exactly as the test suites do.
3. Uploads the HTML, Markdown and JSON reports as the `zap-baseline-report` artifact, and **fails if there is nothing to upload** — a scan that produces no report is a failed scan, not a green one.
4. Fails the run on **FAIL-level** alerts (ZAP exit `1`), on a **warning that is not a known issue** (exit `2`), and separately on any other non-zero exit, which means ZAP could not complete the scan. Known issues are recorded in the artifact but do not break the build.

The report directory is made world-writable before the scan. The ZAP container runs as its own user, so a directory created by the runner is not writable from inside it — on a Linux runner that produces `AccessDeniedException` and no report. Docker Desktop on macOS maps permissions loosely enough to hide this, so it only appears in CI.

It runs **daily** (04:00 UTC, an hour after the nightly report) and on demand via `workflow_dispatch`. It is deliberately not a pull-request gate: the scan is slow and, like every dockerized-target job, the container stack is not the deployed platform (see [target-differences.md](target-differences.md)), so it is a monitoring signal rather than a merge blocker.

## Triage

[`.zap/rules.tsv`](../.zap/rules.tsv) controls each alert's severity, and [`.zap/known-issues.json`](../.zap/known-issues.json) lists the alerts that already have a bug report. The policy:

- **IGNORE** — noise on a JSON API (timestamp disclosure, suspicious-comment false positives, non-storable content).
- **WARN** (default) — everything else. A warning fails the run unless `known-issues.json` lists its rule. The four missing-header rules are listed, each with a link to BUG-011. ZAP still reports them, as `WARN-IN_PROGRESS`, so a tracked finding stays visible instead of being suppressed.
- **FAIL** — reserved for a genuinely blocking alert. None is set today.

A green run therefore means "nothing beyond the known issues". Until 21 December 2026 the scan ran with `-I`, which ignores warnings, and nothing was set to FAIL, so no finding could turn it red. The four known rules are the only warnings the 30 nightly scans before that date raised, the same four every night.

An entry covers its rule wherever ZAP raises it, so a known header missing from one more URL is not new. A unit test fails when an entry links to a report that is not open, so the list cannot outlive the defect.

Suppressions carry their rationale inline in the rules file. An un-annotated suppression is a silent cap — the same anti-pattern this project avoids in its test coverage.

## Running it locally

```bash
npm run docker:up
docker run --network host -v "$PWD:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:2.17.0 \
  zap-baseline.py -t http://localhost:3001/room/ -c .zap/rules.tsv \
  -p .zap/known-issues.json -r zap-report/baseline.html
npm run docker:down
```

The report lands in `zap-report/` (gitignored). Host networking is a Linux feature: on Docker Desktop for macOS or Windows, replace `--network host` with `--network rbp_default` and target `http://rbp-room:3001/room/`.
