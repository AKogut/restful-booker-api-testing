import { MatchersV3 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import type { Branding } from '@models/branding'
import { assertValid } from '@schemas/assert'
import { brandingSchema } from '@schemas/branding.schema'
import { BrandingService } from '@services/branding-service'
import { PROVIDER, clientFor, contractWith } from './support/contract'
import { PROVIDER_STATE } from './support/provider-states'

const { fromProviderState, like } = MatchersV3

const branding: Branding = {
  name: 'Shady Meadows B&B',
  description: 'A bed and breakfast in the hills, described by the contract suite.',
  directions: 'Take the first left after the bridge and follow the lane to the gate.',
  logoUrl: 'https://www.example.com/images/logo.png',
  map: { latitude: 52.6351204, longitude: 1.2733774 },
  contact: {
    name: 'Shady Meadows B&B',
    email: 'reception@example.com',
    phone: '012345678901',
  },
  address: {
    line1: 'Shady Meadows B&B',
    line2: 'Shadows Valley',
    postTown: 'Newingtonfordburyshire',
    county: 'Dilbery',
    postCode: 'N1 1AA',
  },
}

const token = 'contract-session'

describe('rbp-branding contract', () => {
  it('returns the public branding profile', async () => {
    const contract = contractWith(PROVIDER.branding)
      .uponReceiving('a request for the branding')
      .withRequest({ method: 'GET', path: '/' })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: like(branding),
      })

    await contract.executeTest(async (server) => {
      const response = await new BrandingService(clientFor(server)).get()

      expect(response.status).toBe(200)
      expect(assertValid(brandingSchema, response.data).name).toBe(branding.name)
    })
  })

  it('accepts a full, valid branding from an authenticated caller', async () => {
    const contract = contractWith(PROVIDER.branding)
      .given(PROVIDER_STATE.activeSession)
      .uponReceiving('a branding update from an authenticated caller')
      .withRequest({
        method: 'PUT',
        path: '/',
        contentType: 'application/json',
        headers: { Cookie: fromProviderState('token=${token}', `token=${token}`) },
        body: branding,
      })
      .willRespondWith({
        status: 202,
        contentType: 'application/json',
        body: like(branding),
      })

    await contract.executeTest(async (server) => {
      const response = await new BrandingService(clientFor(server)).update(branding, token)

      expect(response.status).toBe(202)
      expect(assertValid(brandingSchema, response.data).logoUrl).toBe(branding.logoUrl)
    })
  })
})
