import { faker } from '@faker-js/faker'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getConfig } from '@config/app-config'
import { messagePayload } from '@factories/message-factory'
import type { MessagePayload, MessageSummary } from '@models/message'
import { expectedStatus } from '@profiles/target-profile'
import { createServicesWithoutRetry } from '@services/service-factory'
import { CreatedResources } from '@support/created-resources'
import { INJECTION_PAYLOADS } from '../support/injection-payloads'
import { sharedToken } from '../support/session'

const { message } = createServicesWithoutRetry(getConfig())

const MARKUP_PAYLOAD = '<script>alert(1)</script>'

const asPayload = (value: Record<string, unknown>): MessagePayload =>
  value as unknown as MessagePayload

let token: string
const createdMessageIds = new CreatedResources('message')

const nextMarker = (): string => `msg${faker.string.numeric(12)}`

const send = async (marker: string, payload: MessagePayload) => {
  const response = await message.create(payload)
  const listing = await message.list(token)
  const created = listing.data.messages.find((entry) => entry.subject.includes(marker))
  if (created !== undefined) {
    createdMessageIds.add(created.id)
  }
  return { response, created }
}

const expectRefused = (status: number, created: MessageSummary | undefined): void => {
  expect(status).toBeGreaterThanOrEqual(400)
  expect(status).toBeLessThan(500)
  expect(created).toBeUndefined()
}

beforeAll(() => {
  token = sharedToken()
})

afterAll(async () => {
  for (const messageid of createdMessageIds.all()) {
    await message.delete(messageid, token)
  }
})

describe('injection is treated as data @security', () => {
  it.each([...INJECTION_PAYLOADS, MARKUP_PAYLOAD])(
    'stores %s unchanged in a message, or refuses it',
    async (payload) => {
      const marker = nextMarker()
      const subject = `${payload} ${marker}`
      const description = `${payload} ${marker}`

      const { response, created } = await send(marker, messagePayload({ subject, description }))

      if (response.status >= 400) {
        expectRefused(response.status, created)
        return
      }
      expect(response.status).toBe(expectedStatus('resource.created'))
      if (created === undefined) {
        throw new Error(`Message "${subject}" was accepted but is not in the inbox`)
      }

      const stored = await message.getById(created.id, token)

      expect(stored.status).toBe(200)
      expect(stored.data.subject).toBe(subject)
      expect(stored.data.description).toBe(description)
    },
  )

  it('keeps the inbox intact after an injection attempt', async () => {
    const listing = await message.list(token)

    expect(listing.status).toBe(200)
    expect(Array.isArray(listing.data.messages)).toBe(true)
  })
})

describe('mass assignment @security', () => {
  it('ignores a caller-supplied messageid and assigns its own', async () => {
    const marker = nextMarker()
    const payload = asPayload({ ...messagePayload({ subject: `MA ${marker}` }), messageid: 88_888 })

    const { response, created } = await send(marker, payload)

    if (response.status >= 400) {
      expectRefused(response.status, created)
      return
    }
    expect(created).toBeDefined()
    expect(created?.id).not.toBe(88_888)
  })

  it('ignores a caller-supplied read flag', async () => {
    const marker = nextMarker()
    const payload = asPayload({ ...messagePayload({ subject: `RD ${marker}` }), read: true })

    const { response, created } = await send(marker, payload)

    if (response.status >= 400) {
      expectRefused(response.status, created)
      return
    }
    expect(created).toBeDefined()
    expect(created?.read).toBe(false)
  })
})

describe('input type validation @security', () => {
  it.each<[string, Record<string, unknown>]>([
    ['an array as the description', { description: ['hostile', 'content'] }],
    ['an object as the name', { name: { first: 'hostile' } }],
  ])('rejects %s with a 4xx and stores nothing', async (_name, override) => {
    const marker = nextMarker()
    const payload = asPayload({ ...messagePayload({ subject: `TV ${marker}` }), ...override })

    const { response, created } = await send(marker, payload)

    expectRefused(response.status, created)
  })
})
