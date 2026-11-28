// HTTP layer of the MCP connector: OAuth discovery, bearer-token checks and the
// Streamable HTTP transport. Supabase Auth is the OAuth 2.1 authorization server;
// this endpoint is the protected resource (RFC 9728) that Claude connects to.
import { createClient } from '@supabase/supabase-js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createAdrafteoServer } from './server.js'

export const mcpPath = '/mcp'

export function readConfig(env = process.env) {
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const supabaseKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
  if (!supabaseUrl || !supabaseKey) throw new Error('Supabase environment variables are missing.')
  return { supabaseUrl, supabaseKey, publicUrl: (env.ADRAFTEO_PUBLIC_URL || '').replace(/\/+$/, '') }
}

// The public origin Claude sees (https://adrafteo.com), not the internal function URL.
function publicOrigin(request, config) {
  if (config.publicUrl) return config.publicUrl
  const url = new URL(request.url)
  const host = request.headers.get('x-forwarded-host') || url.host
  const protocol = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '')
  return `${protocol}://${host}`
}

const metadataUrl = (origin) => `${origin}/.well-known/oauth-protected-resource${mcpPath}`

export function protectedResourceMetadata(request, config = readConfig()) {
  const origin = publicOrigin(request, config)
  return Response.json(
    {
      resource: `${origin}${mcpPath}`,
      authorization_servers: [`${config.supabaseUrl}/auth/v1`],
      bearer_methods_supported: ['header'],
      scopes_supported: ['openid', 'email', 'profile'],
      resource_name: 'Adrafteo',
      resource_documentation: `${origin}/faq`,
    },
    { headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } },
  )
}

function unauthorized(request, config, error) {
  const challenge = [`Bearer resource_metadata="${metadataUrl(publicOrigin(request, config))}"`]
  if (error) challenge.push(`error="invalid_token", error_description="${error}"`)
  return Response.json(
    { error: error ? 'invalid_token' : 'unauthorized', error_description: error || 'Sign in to Adrafteo to use this connector.' },
    { status: 401, headers: { 'WWW-Authenticate': challenge.join(', ') } },
  )
}

function decodeClaims(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  } catch {
    return {}
  }
}

export async function handleMcpRequest(request, { config = readConfig(), makeClient = createClient } = {}) {
  const header = request.headers.get('authorization') || ''
  const token = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim()
  if (!token) return unauthorized(request, config)

  // Every query runs as the seller: Row Level Security applies exactly as in the app.
  const db = makeClient(config.supabaseUrl, config.supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data?.user) return unauthorized(request, config, 'The access token is invalid or has expired.')

  const claims = decodeClaims(token)
  const server = createAdrafteoServer(db, data.user.id)
  // Stateless: each request is independent, which suits serverless functions.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(request, {
    authInfo: {
      token,
      clientId: claims.client_id || 'adrafteo',
      scopes: typeof claims.scope === 'string' ? claims.scope.split(' ').filter(Boolean) : [],
      expiresAt: claims.exp,
      extra: { userId: data.user.id },
    },
  })
}
