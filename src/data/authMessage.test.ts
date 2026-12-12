import { describe, it, expect } from 'vitest'
import { authMessage } from './cloudStore'

describe('authMessage', () => {
  it.each([
    ['Invalid login credentials', 'Wrong username or password.'],
    ['User already registered', 'That email already has an account. Sign in instead.'],
    ['Database error saving new user', 'That username is taken.'],
    ['Unable to validate email address: invalid format', 'Enter a valid email address.'],
    ['Email not confirmed', 'Confirm your email first, then sign in.'],
    ['Password should be at least 6 characters.', 'Password needs at least 6 characters.'],
    ['Email rate limit exceeded', 'Too many tries. Wait a minute and try again.'],
    ['Something odd', 'Something odd'],
  ])('%s', (raw, out) => expect(authMessage(raw)).toBe(out))
})

