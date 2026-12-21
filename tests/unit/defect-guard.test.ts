import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@client/api-error'
import {
  DEFECT_REPORTS,
  FIXED_DEFECT_REPORTS,
  SUPERSEDED_DEFECT_REPORTS,
  defectFixedMessage,
  observeDefect,
  reproducesOnlyLocally,
} from '@support/defect-guard'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const reportsDir = join(repoRoot, 'docs', 'bug-reports')
const testsDir = join(repoRoot, 'tests')

const reportIdsOnDisk = (): string[] =>
  readdirSync(reportsDir)
    .flatMap((name) => /^(BUG-\d{3})-/.exec(name)?.slice(1, 2) ?? [])
    .sort()

const recordedField = (id: string, field: string): string | undefined => {
  const file = readdirSync(reportsDir).find((name) => name.startsWith(`${id}-`))
  if (file === undefined) {
    return undefined
  }
  const row = new RegExp(`^\\| ${field}\\s*\\|\\s*(.+?)\\s*\\|$`, 'm')
  return row.exec(readFileSync(join(reportsDir, file), 'utf8'))?.[1]
}

const recordedStatusLine = (id: string): string | undefined => recordedField(id, 'Status')

const recordedStatus = (id: string): string | undefined =>
  /^\w+/.exec(recordedStatusLine(id) ?? '')?.[0]

const reportIdsCoveredBy = (helper: 'guardsDefect' | 'guardsFix'): string[] => {
  const sources = readdirSync(testsDir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.test.ts'))
    .map((name) => readFileSync(join(testsDir, name), 'utf8'))
    .join('\n')
  const call = new RegExp(`${helper}\\(\\s*'(BUG-\\d{3})'`, 'g')

  return [...new Set([...sources.matchAll(call)].map(([, id]) => id))]
    .filter((id): id is string => id !== undefined)
    .sort()
}

interface KnownScanIssue {
  id: string
  link: string
}

const knownScanIssues = (): KnownScanIssue[] => {
  const file = readFileSync(join(repoRoot, '.zap', 'known-issues.json'), 'utf8')
  return (JSON.parse(file) as { issues: KnownScanIssue[] }).issues
}

const isFixed = (id: string): boolean => (FIXED_DEFECT_REPORTS as readonly string[]).includes(id)

const supersededBy = (id: string): string | undefined =>
  (SUPERSEDED_DEFECT_REPORTS as Partial<Record<string, string>>)[id]

const isOpen = (id: string): boolean => !isFixed(id) && supersededBy(id) === undefined

const declaredStatus = (id: string): string =>
  isFixed(id) ? 'Fixed' : supersededBy(id) === undefined ? 'Open' : 'Superseded'

describe('observeDefect', () => {
  it('reports the defect as present when the correct behaviour is not observed', async () => {
    const verdict = await observeDefect({
      reproduce: () => Promise.resolve(500),
      expectCorrect: (status) => {
        expect(status).toBe(400)
      },
    })

    expect(verdict).toBe('present')
  })

  it('reports the defect as fixed when the correct behaviour is observed', async () => {
    const verdict = await observeDefect({
      reproduce: () => Promise.resolve(400),
      expectCorrect: (status) => {
        expect(status).toBe(400)
      },
    })

    expect(verdict).toBe('fixed')
  })

  it('rethrows a failed reproduction assertion instead of counting it as the defect', async () => {
    const expectCorrect = vi.fn()

    await expect(
      observeDefect({
        reproduce: () => {
          expect(403).toBe(201)
          return Promise.resolve(403)
        },
        expectCorrect,
      }),
    ).rejects.toThrow('expected 403 to be 201')
    expect(expectCorrect).not.toHaveBeenCalled()
  })

  it('rethrows a transport failure instead of counting it as the defect', async () => {
    const timeout = new ApiError('Request timed out: /room', { method: 'POST', url: '/room' })

    await expect(
      observeDefect({ reproduce: () => Promise.reject(timeout), expectCorrect: () => undefined }),
    ).rejects.toThrow('Request timed out: /room')
  })

  it('rethrows an unexpected runtime error instead of counting it as the defect', async () => {
    await expect(
      observeDefect({
        reproduce: () => Promise.resolve({}),
        expectCorrect: () => {
          throw new TypeError("Cannot use 'in' operator")
        },
      }),
    ).rejects.toThrow(TypeError)
  })

  it('names the report when a defect stops reproducing', () => {
    expect(defectFixedMessage('BUG-007')).toContain('BUG-007')
  })
})

describe('report-to-guard parity', () => {
  it('declares exactly the reports that exist on disk', () => {
    expect([...DEFECT_REPORTS].sort()).toEqual(reportIdsOnDisk())
  })

  it('guards every open report', () => {
    expect(reportIdsCoveredBy('guardsDefect')).toEqual(DEFECT_REPORTS.filter(isOpen).sort())
  })

  it('keeps a regression test for every fixed report', () => {
    expect(reportIdsCoveredBy('guardsFix')).toEqual([...FIXED_DEFECT_REPORTS].sort())
  })

  it('records the status each report is declared with', () => {
    for (const id of DEFECT_REPORTS) {
      expect(recordedStatus(id), id).toBe(declaredStatus(id))
    }
  })

  it('records the target each report was observed on', () => {
    for (const id of DEFECT_REPORTS) {
      const target = reproducesOnlyLocally(id) ? '(local)' : '(live)'
      expect(recordedField(id, 'Environment'), id).toContain(target)
    }
  })

  it('accepts a ZAP warning only while the report it links to is open', () => {
    const open = DEFECT_REPORTS.filter(isOpen) as readonly string[]
    for (const { id, link } of knownScanIssues()) {
      expect(open, `ZAP rule ${id}`).toContain(/BUG-\d{3}/.exec(link)?.[0])
    }
  })

  it('names, in each superseded report, the report that replaced it', () => {
    for (const [id, successor] of Object.entries(SUPERSEDED_DEFECT_REPORTS)) {
      expect(isFixed(id), id).toBe(false)
      expect(supersededBy(successor), successor).toBeUndefined()
      expect(recordedStatusLine(id), id).toContain(successor)
    }
  })
})
