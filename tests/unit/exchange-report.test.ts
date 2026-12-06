import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fileExchangeLogger, toDiagnostic } from '@client/request-logger'
import { buildReport, formatReport, parseExchanges } from '@diagnostics/exchange-report'

const exchange = (overrides: Partial<ReturnType<typeof toDiagnostic>> = {}) => ({
  correlationId: 'c1',
  method: 'GET',
  url: 'https://rbp.test/api/room',
  status: 200,
  durationMs: 100,
  ...overrides,
})

const failedExchange = (error: string, durationMs?: number) => ({
  correlationId: 'c1',
  method: 'GET',
  url: 'https://rbp.test/api/room',
  error,
  ...(durationMs === undefined ? {} : { durationMs }),
})

describe('toDiagnostic', () => {
  it('keeps only the fields needed to diagnose a run', () => {
    const diagnostic = toDiagnostic({
      correlationId: 'c1',
      method: 'POST',
      url: 'https://rbp.test/api/auth/login',
      status: 200,
      durationMs: 12.7,
      attempt: 1,
      requestHeaders: { cookie: '***' },
      requestBody: { username: 'admin', password: '***' },
      responseBody: { token: '***' },
    })

    expect(diagnostic).toEqual({
      correlationId: 'c1',
      method: 'POST',
      url: 'https://rbp.test/api/auth/login',
      status: 200,
      durationMs: 13,
      attempt: 1,
    })
  })

  it('keeps the transport error and its code for a failed exchange', () => {
    const diagnostic = toDiagnostic({
      correlationId: 'c1',
      method: 'GET',
      url: 'https://rbp.test/api/message',
      durationMs: 30,
      attempt: 1,
      error: 'Network failure: https://rbp.test/api/message',
      code: 'ECONNRESET',
    })

    expect(diagnostic).toMatchObject({
      error: 'Network failure: https://rbp.test/api/message',
      code: 'ECONNRESET',
    })
  })

  it('drops bodies and headers so no payload reaches the artifact', () => {
    const diagnostic = toDiagnostic({
      correlationId: 'c1',
      method: 'GET',
      url: 'https://rbp.test/api/message',
      status: 200,
      responseBody: { messages: [{ email: 'guest@example.com' }] },
    })

    expect(JSON.stringify(diagnostic)).not.toContain('guest@example.com')
  })

  it('records a transport failure with no status', () => {
    const diagnostic = toDiagnostic({
      correlationId: 'c1',
      method: 'GET',
      url: 'https://rbp.test/api/room',
      error: 'Request timed out',
      attempt: 3,
    })

    expect(diagnostic).toEqual({
      correlationId: 'c1',
      method: 'GET',
      url: 'https://rbp.test/api/room',
      error: 'Request timed out',
      attempt: 3,
    })
  })
})

describe('fileExchangeLogger', () => {
  let path: string

  beforeEach(() => {
    path = join(mkdtempSync(join(tmpdir(), 'exchange-log-')), 'exchanges.jsonl')
    writeFileSync(path, '')
  })

  afterEach(() => {
    delete process.env.HTTP_LOG_FILE
  })

  it('appends one line per exchange when a log file is configured', () => {
    process.env.HTTP_LOG_FILE = path

    fileExchangeLogger(exchange())
    fileExchangeLogger(exchange({ status: 500 }))

    expect(parseExchanges(readFileSync(path, 'utf8'))).toHaveLength(2)
  })

  it('is a no-op when no log file is configured', () => {
    expect(() => fileExchangeLogger(exchange())).not.toThrow()
    expect(readFileSync(path, 'utf8')).toBe('')
  })
})

describe('parseExchanges', () => {
  it('skips a truncated line rather than failing the report', () => {
    const contents = `${JSON.stringify(exchange())}\n{"method":"GET","ur\n${JSON.stringify(exchange())}\n`

    expect(parseExchanges(contents)).toHaveLength(2)
  })

  it('returns nothing for an empty log', () => {
    expect(parseExchanges('')).toEqual([])
  })
})

describe('buildReport', () => {
  it('counts exchanges by status and flags transport errors separately', () => {
    const report = buildReport([
      exchange(),
      exchange({ status: 500 }),
      failedExchange('Request timed out'),
    ])

    expect(report.total).toBe(3)
    expect(report.byStatus['200']).toBe(1)
    expect(report.byStatus['500']).toBe(1)
    expect(report.byStatus['transport-error']).toBe(1)
    expect(report.failures).toHaveLength(1)
  })

  it('counts transient infrastructure responses but not expected 4xx', () => {
    const report = buildReport([
      exchange({ status: 429 }),
      exchange({ status: 503 }),
      exchange({ status: 403 }),
      exchange({ status: 401 }),
    ])

    expect(report.transient.map((entry) => entry.status)).toEqual([429, 503])
  })

  it('separates hosts so loopback stubs do not distort live timings', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/api/room', durationMs: 900 }),
      exchange({ url: 'http://127.0.0.1:5000/forbidden', durationMs: 2 }),
    ])

    expect(Object.keys(report.byHost).sort()).toEqual(['127.0.0.1:5000', 'rbp.test'])
    expect(report.byHost['rbp.test']?.count).toBe(1)
  })

  it('names the transport error code of a failed exchange', () => {
    const report = buildReport([
      { ...failedExchange('Network failure: https://rbp.test/api/room', 40), code: 'ECONNRESET' },
    ])

    expect(formatReport(report)).toContain(
      'Network failure: https://rbp.test/api/room [ECONNRESET] after 40ms',
    )
  })

  it('counts requests replayed after a session renewal', () => {
    const report = buildReport([
      exchange({ status: 403 }),
      exchange({ status: 201, sessionRenewed: true }),
      exchange(),
    ])

    expect(report.sessionRenewals).toBe(1)
    expect(formatReport(report)).toContain('Requests replayed after a session renewal: 1')
  })

  it('counts every exchange per host, including those that never got a response', () => {
    const report = buildReport([
      exchange({ durationMs: 120 }),
      failedExchange('Network failure: https://rbp.test/api/room'),
    ])

    expect(report.byHost['rbp.test']).toEqual({ count: 2, p95: 120 })
  })

  it('groups the hosted and the local address of a service together', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/api/room/12' }),
      exchange({ url: 'http://localhost:3001/room/12' }),
    ])

    expect(report.byService).toEqual({ room: { count: 2, p95: 100, errors: 0 } })
    expect(report.byRoute).toEqual({ 'GET room/:id': { count: 2, p95: 100, errors: 0 } })
  })

  it('counts an unknown first segment and a malformed url under other', () => {
    const report = buildReport([
      exchange({ url: 'http://127.0.0.1:5000/forbidden' }),
      exchange({ url: 'not a url' }),
    ])

    expect(report.byService).toEqual({ other: { count: 2, p95: 100, errors: 0 } })
    expect(Object.keys(report.byRoute).sort()).toEqual(['GET forbidden', 'GET other'])
  })

  it('counts a url with no service in its path under other', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/' }),
      exchange({ url: 'https://rbp.test/api' }),
    ])

    expect(report.byService.other?.count).toBe(2)
    expect(report.byRoute['GET /']?.count).toBe(2)
  })

  it('folds ids, query strings and trailing slashes into one route', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/api/room/1' }),
      exchange({ url: 'https://rbp.test/api/room/2' }),
      exchange({ url: 'https://rbp.test/api/room/3?checkin=2026-01-01' }),
      exchange({ url: 'http://localhost:3001/room/4/' }),
      exchange({ url: 'https://rbp.test/api/message/7/read', method: 'PUT' }),
      exchange({ url: 'https://rbp.test/api/report/room/7' }),
    ])

    expect(Object.keys(report.byRoute).sort()).toEqual([
      'GET report/room/:id',
      'GET room/:id',
      'PUT message/:id/read',
    ])
    expect(report.byRoute['GET room/:id']?.count).toBe(4)
  })

  it('keeps a named segment and separates routes by method', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/api/booking/summary?roomid=1' }),
      exchange(),
      exchange({ method: 'POST' }),
    ])

    expect(Object.keys(report.byRoute).sort()).toEqual([
      'GET booking/summary',
      'GET room',
      'POST room',
    ])
  })

  it('counts a 5xx and an exchange with no status as errors, but not a refusal', () => {
    const report = buildReport([
      exchange({ status: 500 }),
      exchange({ status: 403 }),
      exchange(),
      failedExchange('Request timed out'),
    ])

    expect(report.byService.room).toEqual({ count: 4, p95: 100, errors: 2 })
  })

  it('takes the p95 of a service from its own durations only', () => {
    const report = buildReport([
      exchange({ durationMs: 900 }),
      exchange({ url: 'https://rbp.test/api/booking/1', durationMs: 20 }),
      exchange({ url: 'https://rbp.test/api/booking/2', durationMs: 40 }),
    ])

    expect(report.byService.room?.p95).toBe(900)
    expect(report.byService.booking?.p95).toBe(40)
  })

  it('reports auth exchanges separately', () => {
    const report = buildReport([
      exchange({ url: 'https://rbp.test/api/auth/login', method: 'POST' }),
    ])

    expect(report.authExchanges).toHaveLength(1)
  })

  it('reports duration percentiles and the slowest exchanges first', () => {
    const report = buildReport(
      [10, 20, 30, 40, 50].map((durationMs) => exchange({ durationMs })),
      2,
    )

    expect(report.durations.max).toBe(50)
    expect(report.durations.p50).toBe(30)
    expect(report.slowest.map((entry) => entry.durationMs)).toEqual([50, 40])
  })

  it('counts retried attempts', () => {
    const report = buildReport([exchange(), exchange({ attempt: 2 }), exchange({ attempt: 3 })])

    expect(report.retried).toBe(2)
  })
})

describe('formatReport', () => {
  it('names the totals, auth calls and slowest exchanges', () => {
    const output = formatReport(
      buildReport([
        failedExchange('Request timed out', 30_005),
        exchange({ url: 'https://rbp.test/api/auth/login', method: 'POST' }),
      ]),
    )

    expect(output).toContain('HTTP exchanges: 2')
    expect(output).toContain('Auth exchanges: 1')
    expect(output).toContain('Transport failures: 1')
    expect(output).toContain('Request timed out')
  })

  it('lists the services by name after the hosts', () => {
    const report = buildReport([
      exchange(),
      exchange({ url: 'https://rbp.test/api/booking/1', status: 500 }),
    ])
    const lines = formatReport(report).split('\n')
    const start = lines.indexOf('By service (count, p95 ms, errors):')

    expect(lines.indexOf('By host (count, p95 ms):')).toBeLessThan(start)
    expect(lines[start + 1]).toMatch(/^ {2}booking +1 +100 {2}1$/)
    expect(lines[start + 2]).toMatch(/^ {2}room +1 +100 {2}0$/)
    expect(lines[start + 3]).toBe('')
  })

  it('lists at most ten routes, the highest p95 first', () => {
    const exchanges = Array.from({ length: 12 }, (_, index) =>
      exchange({ url: `https://rbp.test/api/room/kind${index}`, durationMs: 100 + index }),
    )
    const lines = formatReport(buildReport(exchanges)).split('\n')
    const start = lines.indexOf('Slowest routes by p95 (count, p95 ms, errors):')

    expect(start).toBeGreaterThan(-1)
    expect(lines[start + 1]).toContain('GET room/kind11 ')
    expect(lines[start + 10]).toContain('GET room/kind2 ')
    expect(lines[start + 11]).toBe('')
  })

  it('breaks a tie between routes by name', () => {
    const report = buildReport([exchange({ method: 'POST' }), exchange()])
    const lines = formatReport(report).split('\n')
    const start = lines.indexOf('Slowest routes by p95 (count, p95 ms, errors):')

    expect(lines[start + 1]).toContain('GET room ')
    expect(lines[start + 2]).toContain('POST room ')
  })
})
