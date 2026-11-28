// Vercel Function behind two public URLs (see the rewrites in vercel.json):
//   /mcp                                   the Adrafteo MCP connector
//   /.well-known/oauth-protected-resource  OAuth discovery for that connector
import { handleMcpRequest, protectedResourceMetadata } from '../mcp/http.js'

export default {
  fetch(request) {
    const url = new URL(request.url)
    // The rewrite adds ?route=metadata; the path check covers local servers.
    if (url.searchParams.get('route') === 'metadata' || url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
      return request.method === 'GET' ? protectedResourceMetadata(request) : new Response(null, { status: 405 })
    }
    return handleMcpRequest(request)
  },
}
