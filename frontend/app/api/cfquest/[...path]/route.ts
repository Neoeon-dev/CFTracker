import { NextRequest, NextResponse } from 'next/server'

// Server-side only: the backend URL never reaches the browser.
const BACKEND_URL = (process.env.CFQUEST_BACKEND_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const FORWARD_HEADERS = ['content-type', 'authorization', 'x-request-id']

type RouteContext = { params: Promise<{ path: string[] }> }

async function proxy(request: NextRequest, context: RouteContext) {
  const { path } = await context.params
  // Only the backend's /api surface is reachable through the proxy.
  if (path[0] !== 'api' || path.some(s => s === '..' || s === '.')) {
    return NextResponse.json({ detail: 'Not found', code: 'not_found' }, { status: 404 })
  }
  const upstreamUrl = `${BACKEND_URL}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`

  const headers = new Headers()
  for (const name of FORWARD_HEADERS) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer()

  try {
    const response = await fetch(upstreamUrl, { method: request.method, headers, body, cache: 'no-store', signal: AbortSignal.timeout(90_000) })
    const out = new Headers()
    for (const name of ['content-type', 'retry-after', 'x-request-id']) {
      const value = response.headers.get(name)
      if (value) out.set(name, value)
    }
    const hasBody = response.status !== 204 && response.status !== 304
    return new NextResponse(hasBody ? await response.arrayBuffer() : null, { status: response.status, headers: out })
  } catch (error) {
    console.error('CF//QUEST backend proxy error:', error)
    return NextResponse.json(
      { detail: 'The CF//QUEST server is unavailable right now. Please try again in a moment.', code: 'backend_unavailable' },
      { status: 502 },
    )
  }
}

export const GET = proxy
export const POST = proxy
export const DELETE = proxy
export const PUT = proxy
export const PATCH = proxy
