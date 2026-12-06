import { MatchersV3 } from '@pact-foundation/pact'
import { describe, expect, it } from 'vitest'
import type { MessagePayload } from '@models/message'
import { expectedStatus } from '@profiles/target-profile'
import { assertValid } from '@schemas/assert'
import { messageListSchema, messageSchema, unreadCountSchema } from '@schemas/message.schema'
import { MessageService } from '@services/message-service'
import { CONTRACT_TARGET, PROVIDER, clientFor, contractWith } from './support/contract'
import { PROVIDER_STATE } from './support/provider-states'

const { boolean, eachLike, fromProviderState, integer, like, string } = MatchersV3

const messagePayload: MessagePayload = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '01234567890',
  subject: 'A question from the contract suite',
  description: 'This message was sent by the contract suite to check the inbox.',
}

const messageTemplate = {
  messageid: integer(1),
  name: string('James Dean'),
  email: string('james@example.com'),
  phone: string('01402619211'),
  subject: string('Booking enquiry'),
  description: string('I would like to book a room for two nights in March.'),
}

const summaryTemplate = {
  id: integer(1),
  name: string('James Dean'),
  subject: string('Booking enquiry'),
  read: boolean(false),
}

const token = 'contract-session'
const sessionCookie = fromProviderState('token=${token}', `token=${token}`)
const messagePath = fromProviderState('/${messageid}', '/1')

describe('rbp-message contract', () => {
  it('accepts a contact message from a guest', async () => {
    const contract = contractWith(PROVIDER.message)
      .uponReceiving('a contact message from a guest')
      .withRequest({
        method: 'POST',
        path: '/',
        contentType: 'application/json',
        body: messagePayload,
      })
      .willRespondWith({ status: expectedStatus('resource.created', CONTRACT_TARGET) })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).create(messagePayload)

      expect(response.status).toBe(expectedStatus('resource.created', CONTRACT_TARGET))
    })
  })

  it('lists the inbox for an authenticated reader', async () => {
    const contract = contractWith(PROVIDER.message)
      .given(PROVIDER_STATE.messageExists)
      .uponReceiving('a request for every message')
      .withRequest({ method: 'GET', path: '/', headers: { Cookie: sessionCookie } })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: { messages: eachLike(summaryTemplate) },
      })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).list(token)

      expect(response.status).toBe(200)
      expect(assertValid(messageListSchema, response.data).messages).not.toHaveLength(0)
    })
  })

  it('returns a single message by its identifier', async () => {
    const contract = contractWith(PROVIDER.message)
      .given(PROVIDER_STATE.messageExists)
      .uponReceiving('a request for one message')
      .withRequest({ method: 'GET', path: messagePath, headers: { Cookie: sessionCookie } })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: like(messageTemplate),
      })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).getById(1, token)

      expect(response.status).toBe(200)
      expect(assertValid(messageSchema, response.data).messageid).toBe(1)
    })
  })

  it('counts the unread messages', async () => {
    const contract = contractWith(PROVIDER.message)
      .given(PROVIDER_STATE.messageExists)
      .uponReceiving('a request for the unread count')
      .withRequest({ method: 'GET', path: '/count', headers: { Cookie: sessionCookie } })
      .willRespondWith({
        status: 200,
        contentType: 'application/json',
        body: { count: integer(1) },
      })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).unreadCount(token)

      expect(response.status).toBe(200)
      expect(assertValid(unreadCountSchema, response.data).count).toBe(1)
    })
  })

  it('marks a message as read', async () => {
    const contract = contractWith(PROVIDER.message)
      .given(PROVIDER_STATE.messageExists)
      .uponReceiving('a request to mark one message as read')
      .withRequest({
        method: 'PUT',
        path: fromProviderState('/${messageid}/read', '/1/read'),
        headers: { Cookie: sessionCookie },
      })
      .willRespondWith({ status: 202 })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).markRead(1, token)

      expect(response.status).toBe(202)
    })
  })

  it('deletes a message', async () => {
    const contract = contractWith(PROVIDER.message)
      .given(PROVIDER_STATE.messageExists)
      .uponReceiving('a request to delete one message')
      .withRequest({ method: 'DELETE', path: messagePath, headers: { Cookie: sessionCookie } })
      .willRespondWith({ status: 202 })

    await contract.executeTest(async (server) => {
      const response = await new MessageService(clientFor(server)).delete(1, token)

      expect(response.status).toBe(202)
    })
  })
})
