import { faker } from '@faker-js/faker'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { messagePayload } from '@factories/message-factory'
import type { MessagePayload } from '@models/message'
import { expectedStatus } from '@profiles/target-profile'
import { createServices } from '@services/service-factory'
import { validationMessages } from '@support/validation'
import messageCases from '../data/message-cases.json'
import { sharedToken } from '../support/session'
import { CreatedResources } from '@support/created-resources'

type MessageField = keyof MessagePayload

interface MessageCase {
  name: string
  overrides?: Partial<MessagePayload>
  lengths?: Partial<Record<MessageField, number>>
  expected: { status: number; errors?: string[] }
}

const { message } = createServices()
const cases = messageCases as MessageCase[]
const messageFields: MessageField[] = ['name', 'email', 'phone', 'subject', 'description']

let token: string
const createdMessageIds = new CreatedResources('message')

const valueOfLength = (field: MessageField, length: number): string =>
  field === 'phone' ? faker.string.numeric(length) : faker.string.alphanumeric(length)

const buildPayload = (testCase: MessageCase): MessagePayload => {
  const payload = messagePayload(testCase.overrides ?? {})

  for (const field of messageFields) {
    const length = testCase.lengths?.[field]
    if (length !== undefined) {
      payload[field] = valueOfLength(field, length)
    }
  }

  return payload
}

beforeAll(() => {
  token = sharedToken()
})

afterAll(async () => {
  for (const messageid of createdMessageIds.all()) {
    await message.delete(messageid, token)
  }
})

describe('message creation dataset @data-driven', () => {
  it.each(cases.map((testCase) => [testCase.name, testCase] as const))(
    'message case: %s',
    async (_name, testCase) => {
      const payload = buildPayload(testCase)

      const response = await message.create(payload)

      const expected =
        testCase.expected.status === 201
          ? expectedStatus('resource.created')
          : testCase.expected.status
      expect(response.status).toBe(expected)

      if (testCase.expected.errors !== undefined) {
        const messages = validationMessages(response.data)
        if (messages === undefined) {
          throw new Error(
            `Expected a validation error body, received ${JSON.stringify(response.data)}`,
          )
        }
        expect([...messages].sort()).toEqual([...testCase.expected.errors].sort())
        return
      }

      const listing = await message.list(token)
      const created = listing.data.messages.find((entry) => entry.subject === payload.subject)
      if (created === undefined) {
        throw new Error(`Created message "${payload.subject}" not found in the inbox`)
      }
      createdMessageIds.add(created.id)

      const stored = await message.getById(created.id, token)

      expect(stored.status).toBe(200)
      expect(stored.data).toMatchObject(payload)
    },
  )
})
