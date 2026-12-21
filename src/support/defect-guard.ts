export const DEFECT_REPORTS = [
  'BUG-001',
  'BUG-002',
  'BUG-003',
  'BUG-004',
  'BUG-005',
  'BUG-006',
  'BUG-007',
  'BUG-008',
  'BUG-009',
  'BUG-010',
  'BUG-011',
  'BUG-012',
  'BUG-013',
  'BUG-014',
  'BUG-015',
] as const

export type DefectReport = (typeof DEFECT_REPORTS)[number]

export const FIXED_DEFECT_REPORTS = [
  'BUG-001',
  'BUG-007',
] as const satisfies readonly DefectReport[]

export type FixedDefectReport = (typeof FIXED_DEFECT_REPORTS)[number]

export const SUPERSEDED_DEFECT_REPORTS = {
  'BUG-008': 'BUG-013',
} as const satisfies Partial<Record<DefectReport, DefectReport>>

export type SupersededDefectReport = keyof typeof SUPERSEDED_DEFECT_REPORTS

export const LOCAL_DEFECT_REPORTS = ['BUG-015'] as const satisfies readonly DefectReport[]

export const reproducesOnlyLocally = (report: DefectReport): boolean =>
  (LOCAL_DEFECT_REPORTS as readonly DefectReport[]).includes(report)

export type OpenDefectReport = Exclude<DefectReport, FixedDefectReport | SupersededDefectReport>

export type DefectVerdict = 'present' | 'fixed'

const isAssertionFailure = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AssertionError'

export interface DefectReproduction<Observation> {
  reproduce: () => Promise<Observation>
  expectCorrect: (observation: Observation) => void
}

export const observeDefect = async <Observation>({
  reproduce,
  expectCorrect,
}: DefectReproduction<Observation>): Promise<DefectVerdict> => {
  const observation = await reproduce()
  try {
    expectCorrect(observation)
  } catch (error) {
    if (isAssertionFailure(error)) {
      return 'present'
    }
    throw error
  }
  return 'fixed'
}

export const defectFixedMessage = (report: DefectReport): string =>
  `${report} no longer reproduces — the expectation in this test now holds. Retire the guard and close the report.`
