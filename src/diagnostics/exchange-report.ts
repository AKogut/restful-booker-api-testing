import type { ExchangeDiagnostic } from '@client/request-logger'
import { isTransientStatus } from '@client/retry-policy'

export interface GroupStats {
  count: number
  p95: number
  errors: number
}

export interface ExchangeReport {
  total: number
  byStatus: Record<string, number>
  failures: ExchangeDiagnostic[]
  retried: number
  sessionRenewals: number
  transient: ExchangeDiagnostic[]
  byHost: Record<string, { count: number; p95: number }>
  byService: Record<string, GroupStats>
  byRoute: Record<string, GroupStats>
  authExchanges: ExchangeDiagnostic[]
  durations: { p50: number; p95: number; max: number }
  slowest: ExchangeDiagnostic[]
}

const isDiagnostic = (value: unknown): value is ExchangeDiagnostic =>
  typeof value === 'object' &&
  value !== null &&
  'method' in value &&
  'url' in value &&
  typeof (value as ExchangeDiagnostic).url === 'string'

export const parseExchanges = (contents: string): ExchangeDiagnostic[] =>
  contents
    .split('\n')
    .filter((line) => line.length > 0)
    .flatMap((line) => {
      try {
        const parsed: unknown = JSON.parse(line)
        return isDiagnostic(parsed) ? [parsed] : []
      } catch {
        return []
      }
    })

const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return 'unknown'
  }
}

const SERVICES = new Set(['auth', 'room', 'booking', 'message', 'branding', 'report'])

const pathSegments = (url: string): string[] | undefined => {
  try {
    const segments = new URL(url).pathname.split('/').filter((segment) => segment.length > 0)
    return segments[0] === 'api' ? segments.slice(1) : segments
  } catch {
    return undefined
  }
}

const serviceOf = (url: string): string => {
  const service = pathSegments(url)?.[0]
  return service !== undefined && SERVICES.has(service) ? service : 'other'
}

const routeOf = (method: string, url: string): string => {
  const segments = pathSegments(url)
  if (segments === undefined) {
    return `${method} other`
  }
  const path = segments.map((segment) => (/^\d+$/.test(segment) ? ':id' : segment)).join('/')
  return `${method} ${path.length === 0 ? '/' : path}`
}

const isError = (entry: ExchangeDiagnostic): boolean =>
  entry.status === undefined || entry.status >= 500

const percentile = (sorted: number[], fraction: number): number => {
  if (sorted.length === 0) {
    return 0
  }
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))
  return sorted[index] ?? 0
}

const groupStats = (
  exchanges: ExchangeDiagnostic[],
  keyOf: (entry: ExchangeDiagnostic) => string,
): Record<string, GroupStats> => {
  const grouped = new Map<string, ExchangeDiagnostic[]>()
  for (const entry of exchanges) {
    const key = keyOf(entry)
    grouped.set(key, [...(grouped.get(key) ?? []), entry])
  }
  return Object.fromEntries(
    [...grouped.entries()].map(([key, entries]) => [
      key,
      {
        count: entries.length,
        p95: percentile(
          entries
            .map((entry) => entry.durationMs)
            .filter((value): value is number => typeof value === 'number')
            .sort((a, b) => a - b),
          0.95,
        ),
        errors: entries.filter(isError).length,
      },
    ]),
  )
}

const hostStats = (
  exchanges: ExchangeDiagnostic[],
): Record<string, { count: number; p95: number }> => {
  const grouped = groupStats(exchanges, (entry) => hostOf(entry.url))
  return Object.fromEntries(
    Object.entries(grouped).map(([host, { count, p95 }]) => [host, { count, p95 }]),
  )
}

const slowestRoutes = (byRoute: Record<string, GroupStats>): [string, GroupStats][] =>
  Object.entries(byRoute)
    .sort(([a, left], [b, right]) => right.p95 - left.p95 || a.localeCompare(b))
    .slice(0, 10)

const statsLine = (name: string, stats: GroupStats): string =>
  `  ${name.padEnd(34)} ${String(stats.count).padStart(4)}  ${String(stats.p95).padStart(6)}  ${stats.errors}`

export const buildReport = (exchanges: ExchangeDiagnostic[], slowestCount = 10): ExchangeReport => {
  const durations = exchanges
    .map((entry) => entry.durationMs)
    .filter((value): value is number => typeof value === 'number')
    .sort((a, b) => a - b)

  const byStatus: Record<string, number> = {}
  for (const entry of exchanges) {
    const key = entry.status === undefined ? 'transport-error' : String(entry.status)
    byStatus[key] = (byStatus[key] ?? 0) + 1
  }

  return {
    total: exchanges.length,
    byStatus,
    failures: exchanges.filter((entry) => entry.error !== undefined),
    retried: exchanges.filter((entry) => (entry.attempt ?? 1) > 1).length,
    sessionRenewals: exchanges.filter((entry) => entry.sessionRenewed === true).length,
    transient: exchanges.filter(
      (entry) => entry.status !== undefined && isTransientStatus(entry.status),
    ),
    byHost: hostStats(exchanges),
    byService: groupStats(exchanges, (entry) => serviceOf(entry.url)),
    byRoute: groupStats(exchanges, (entry) => routeOf(entry.method, entry.url)),
    authExchanges: exchanges.filter((entry) => entry.url.includes('/auth/')),
    durations: {
      p50: percentile(durations, 0.5),
      p95: percentile(durations, 0.95),
      max: durations.at(-1) ?? 0,
    },
    slowest: [...exchanges]
      .filter((entry) => typeof entry.durationMs === 'number')
      .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0))
      .slice(0, slowestCount),
  }
}

export const formatReport = (report: ExchangeReport): string => {
  const lines: string[] = []
  const line = (text: string): number => lines.push(text)

  line(`HTTP exchanges: ${report.total}`)
  line(
    `Duration ms — p50 ${report.durations.p50}, p95 ${report.durations.p95}, max ${report.durations.max}`,
  )
  line(`Retried attempts: ${report.retried}`)
  line(`Requests replayed after a session renewal: ${report.sessionRenewals}`)
  line('')

  line('By status:')
  for (const [status, count] of Object.entries(report.byStatus).sort()) {
    line(`  ${status.padEnd(16)} ${count}`)
  }
  line('')

  line(`Auth exchanges: ${report.authExchanges.length}`)
  for (const entry of report.authExchanges) {
    line(`  ${entry.status ?? entry.error ?? '?'} ${entry.durationMs ?? '?'}ms ${entry.url}`)
  }
  line('')

  line('By host (count, p95 ms):')
  for (const [host, stats] of Object.entries(report.byHost).sort()) {
    line(`  ${host.padEnd(34)} ${String(stats.count).padStart(4)}  ${stats.p95}`)
  }
  line('')

  line('By service (count, p95 ms, errors):')
  for (const [service, stats] of Object.entries(report.byService).sort()) {
    line(statsLine(service, stats))
  }
  line('')

  line('Slowest routes by p95 (count, p95 ms, errors):')
  for (const [route, stats] of slowestRoutes(report.byRoute)) {
    line(statsLine(route, stats))
  }
  line('')

  if (report.transient.length > 0) {
    line(`Transient infrastructure responses (408/425/429/502/503/504): ${report.transient.length}`)
    for (const entry of report.transient) {
      line(`  ${entry.status} ${entry.method} ${entry.url}`)
    }
    line('')
  }

  if (report.failures.length > 0) {
    line(`Transport failures: ${report.failures.length}`)
    for (const entry of report.failures) {
      line(
        `  ${entry.error}${entry.code === undefined ? '' : ` [${entry.code}]`} after ${entry.durationMs ?? '?'}ms (attempt ${entry.attempt ?? 1})`,
      )
    }
    line('')
  }

  line('Slowest exchanges:')
  for (const entry of report.slowest) {
    line(
      `  ${String(entry.durationMs).padStart(7)}ms ${entry.status ?? 'ERR'} ${entry.method} ${entry.url}`,
    )
  }

  return lines.join('\n')
}
