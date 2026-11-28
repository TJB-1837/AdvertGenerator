// Turns Supabase, PostgREST and network failures into messages a seller can act on.
// Business rules raised by our own SQL functions (`raise exception`, code P0001) are
// already written for users, so they are shown as they are.
const knownCodes = {
  '23505': 'This entry already exists. Use a different name.',
  '23514': 'Some values are not valid. Amounts must be zero or positive.',
  '23503': 'A linked record no longer exists. Reload the page and try again.',
  '22P02': 'Some values are not in the expected format.',
  '42501': 'You do not have permission to change this data.',
  PGRST301: 'Your session has expired. Please sign in again.',
  PGRST116: 'This record no longer exists. Reload the page and try again.',
  // A database function is missing: a migration in supabase/ has not been run yet.
  PGRST202: 'This feature is temporarily unavailable. Please try again later.',
}

export const genericErrorMessage = 'Something went wrong. Please try again.'

export function toUserMessage(error, fallback = genericErrorMessage) {
  if (!error) return ''
  if (typeof error === 'string') return error
  const message = String(error.message || '')
  if (error.code === 'P0001' && message) return message
  if (knownCodes[error.code]) {
    if (error.code === 'PGRST202' && typeof console !== 'undefined') console.error(error)
    return knownCodes[error.code]
  }
  if (/jwt|session.*(expired|missing)|refresh token/i.test(message)) return knownCodes.PGRST301
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(message)) {
    return 'Connection lost. Check your internet connection and try again.'
  }
  if (error.name === 'AuthApiError' || error.__isAuthError) return message || fallback
  if (typeof console !== 'undefined') console.error(error)
  return fallback
}
