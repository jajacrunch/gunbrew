import { describe, it, expect } from 'vitest'
import { authMessage, loginEmail } from './cloudStore'

describe('authMessage', () => {
  it.each([
    ['Invalid login credentials', 'Wrong username or password.'],
    ['User already registered', 'That username is taken.'],
    ['Email not confirmed', 'Sign-up is switched off right now. Ask the person who runs Gunbrew.'],
    ['Password should be at least 6 characters.', 'Password needs at least 6 characters.'],
    ['Email rate limit exceeded', 'Too many tries. Wait a minute and try again.'],
    ['Something odd', 'Something odd'],
  ])('%s', (raw, out) => expect(authMessage(raw)).toBe(out))
})

describe('loginEmail', () => {
  it('maps usernames to the placeholder address, case-insensitive', () => {
    expect(loginEmail(' Jaja_Crunch ')).toBe('jaja_crunch@players.gunbrew.netlify.app')
  })
  it('lets older email accounts still sign in', () => expect(loginEmail('Me@Gmail.com')).toBe('me@gmail.com'))
})
