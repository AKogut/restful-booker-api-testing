import { describe, expect, it } from 'vitest'
import { expectedStatus, supports } from '@profiles/target-profile'

describe('expectedStatus', () => {
  it('maps a created resource to the status each target returns', () => {
    expect(expectedStatus('resource.created', 'live')).toBe(201)
    expect(expectedStatus('resource.created', 'local')).toBe(201)
  })

  it('maps a rejected credential to the status each target returns', () => {
    expect(expectedStatus('auth.rejected', 'live')).toBe(403)
    expect(expectedStatus('auth.rejected', 'local')).toBe(403)
  })

  it('keeps a status that both targets agree on', () => {
    expect(expectedStatus('authz.forbidden', 'live')).toBe(403)
    expect(expectedStatus('authz.forbidden', 'local')).toBe(403)
  })
})

describe('supports', () => {
  it('reports the token-in-body contract as unsupported on both targets', () => {
    expect(supports('auth.tokenInBody', 'live')).toBe(false)
    expect(supports('auth.tokenInBody', 'local')).toBe(false)
  })

  it('guards the documented defects on live only', () => {
    expect(supports('defects.documented', 'live')).toBe(true)
    expect(supports('defects.documented', 'local')).toBe(false)
  })

  it('guards the defects seen only on the images on local only', () => {
    expect(supports('defects.documentedLocally', 'live')).toBe(false)
    expect(supports('defects.documentedLocally', 'local')).toBe(true)
  })

  it('checks the fixed defects on live only, where the fixes were confirmed', () => {
    expect(supports('defects.fixed', 'live')).toBe(true)
    expect(supports('defects.fixed', 'local')).toBe(false)
  })
})
