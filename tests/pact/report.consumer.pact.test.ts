import { MatchersV3 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import { assertValid } from '@schemas/assert'
import { reportSchema } from '@schemas/report.schema'
import { ReportService } from '@services/report-service'
import { PROVIDER, clientFor, contractWith } from './support/contract'
import { PROVIDER_STATE } from './support/provider-states'

const { date, eachLike, fromProviderState, string } = MatchersV3

const entryTemplate = {
  start: date('yyyy-MM-dd', '2026-02-01'),
  end: date('yyyy-MM-dd', '2026-02-05'),
  title: string('Unavailable'),
}

const token = 'contract-session'
const sessionCookie = fromProviderState('token=${token}', `token=${token}`)

describe('rbp-report contract', () => {
  it('reports the bookings of every room', async () => {
    const contract = contractWith(PROVIDER.report)
      .given(PROVIDER_STATE.bookedRoom)
      .uponReceiving('a request for the report of every room')
      .withRequest({ method: 'GET', path: '/', headers: { Cookie: sessionCookie } })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: { report: eachLike(entryTemplate) },
      })

    await contract.executeTest(async (server) => {
      const response = await new ReportService(clientFor(server)).get(token)

      expect(response.status).toBe(200)
      expect(assertValid(reportSchema, response.data).report).not.toHaveLength(0)
    })
  })

  it('reports the bookings of one room', async () => {
    const contract = contractWith(PROVIDER.report)
      .given(PROVIDER_STATE.bookedRoom)
      .uponReceiving('a request for the report of one room')
      .withRequest({
        method: 'GET',
        path: fromProviderState('/room/${roomid}', '/room/1'),
        headers: { Cookie: sessionCookie },
      })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: { report: eachLike(entryTemplate) },
      })

    await contract.executeTest(async (server) => {
      const response = await new ReportService(clientFor(server)).getByRoom(1, token)

      expect(response.status).toBe(200)
      expect(assertValid(reportSchema, response.data).report).not.toHaveLength(0)
    })
  })
})
