import test from 'node:test'
import assert from 'node:assert/strict'
import { toUserMessage, genericErrorMessage } from '../src/lib/errors.js'

test('business rules raised by our SQL functions are shown as written', () => {
  assert.equal(
    toUserMessage({ code: 'P0001', message: 'Lot changed. Reload before editing.' }),
    'Lot changed. Reload before editing.',
  )
})

test('database constraint codes become plain sentences', () => {
  assert.match(toUserMessage({ code: '23514', message: 'new row violates check constraint "x"' }), /zero or positive/)
  assert.match(toUserMessage({ code: '23505', message: 'duplicate key value' }), /already exists/)
  assert.match(toUserMessage({ code: '42501', message: 'new row violates row-level security policy' }), /permission/)
})

test('session and network failures explain what to do', () => {
  assert.match(toUserMessage({ message: 'JWT expired' }), /sign in again/)
  assert.match(toUserMessage(new TypeError('Failed to fetch')), /internet connection/)
})

test('unknown technical errors are hidden behind a generic message', () => {
  const original = console.error
  console.error = () => {}
  try {
    assert.equal(toUserMessage({ code: 'XX000', message: 'relation "public.x" does not exist' }), genericErrorMessage)
    assert.equal(toUserMessage({ code: 'PGRST202', message: 'Could not find the function' }), 'This feature is temporarily unavailable. Please try again later.')
    assert.equal(toUserMessage(new Error('boom'), 'Google sign-in is unavailable.'), 'Google sign-in is unavailable.')
  } finally {
    console.error = original
  }
})

test('authentication messages from Supabase stay readable', () => {
  assert.equal(
    toUserMessage({ name: 'AuthApiError', __isAuthError: true, message: 'Invalid login credentials' }),
    'Invalid login credentials',
  )
  assert.equal(toUserMessage(null), '')
})
