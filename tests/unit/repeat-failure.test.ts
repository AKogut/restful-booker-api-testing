import { describe, expect, it } from 'vitest'
import { repeatFailure } from '@support/repeat-failure'

const NOTE = 'Not retried: nothing was reset'

describe('repeatFailure', () => {
  it('repeats the failure and keeps the note as its cause', () => {
    const failure = {
      name: 'AssertionError',
      message: 'expected 500 to be 200',
      stack: 'AssertionError: expected 500 to be 200\n    at tests/smoke/bookings.test.ts:12:3',
    }

    const repeated = repeatFailure(failure, NOTE)

    expect(repeated).toBeInstanceOf(Error)
    expect(repeated.name).toBe(failure.name)
    expect(repeated.message).toBe(failure.message)
    expect(repeated.stack).toBe(failure.stack)
    expect(repeated.cause).toEqual(new Error(NOTE))
  })

  it('keeps the name and the stack of an error when the failure has none', () => {
    const repeated = repeatFailure({ message: 'socket hang up' }, NOTE)

    expect(repeated.name).toBe('Error')
    expect(repeated.message).toBe('socket hang up')
    expect(repeated.stack).toContain('socket hang up')
  })

  it('fails with the note when the first failure is unknown', () => {
    expect(repeatFailure(undefined, NOTE).message).toBe(NOTE)
  })
})
