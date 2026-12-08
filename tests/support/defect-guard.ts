import { it } from 'vitest'
import { supports } from '@profiles/target-profile'
import {
  defectFixedMessage,
  observeDefect,
  type DefectReproduction,
  type FixedDefectReport,
  type OpenDefectReport,
} from '@support/defect-guard'

export const guardsDefect = <Observation>(
  report: OpenDefectReport,
  name: string,
  reproduction: DefectReproduction<Observation>,
  timeoutMs?: number,
): void => {
  it.skipIf(!supports('defects.documented'))(
    `${name} (${report})`,
    async () => {
      if ((await observeDefect(reproduction)) === 'fixed') {
        throw new Error(defectFixedMessage(report))
      }
    },
    timeoutMs,
  )
}

export const guardsFix = (
  report: FixedDefectReport,
  name: string,
  test: () => Promise<void>,
  timeoutMs?: number,
): void => {
  it.skipIf(!supports('defects.fixed'))(`${name} (${report}, fixed)`, test, timeoutMs)
}
