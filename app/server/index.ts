import { existsSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { fetchTailscaleStatus, TailscaleError } from './tailscale';

const PORT = Number(process.env.PORT ?? 3000);
const DIST_DIR = resolve(process.env.DIST_DIR ?? join(import.meta.dir, '..', 'dist'));
const TAILSCALE_SOCKET = process.env.TAILSCALE_SOCKET ?? '/var/run/tailscale/tailscaled.sock';
const START_TIME = Date.now();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function getMimeType(filePath: string): string {
  const dot = filePath.lastIndexOf('.');
  if (dot === -1) return 'application/octet-stream';
  return MIME_TYPES[filePath.slice(dot).toLowerCase()] ?? 'application/octet-stream';
}

function getCacheControl(urlPath: string): string {
  if (urlPath.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  if (urlPath === '/sw.js' || urlPath === '/manifest.webmanifest' || urlPath === '/') {
    return 'no-cache';
  }
  return 'public, max-age=3600';
}

function resolveDistFile(pathname: string): string | null {
  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  const candidate = resolve(DIST_DIR, normalize('.' + cleanPath));
  if (!candidate.startsWith(DIST_DIR)) {
    return null;
  }
  return candidate;
}

async function serveStatic(pathname: string): Promise<Response> {
  const resolved = resolveDistFile(pathname);
  if (resolved) {
    const file = Bun.file(resolved);
    if (await file.exists()) {
      return new Response(file, {
        headers: {
          'Content-Type': getMimeType(resolved),
          'Cache-Control': getCacheControl(pathname)
        }
      });
    }
  }

  // SPA fallback only for non-API, non-asset navigation routes
  if (!pathname.startsWith('/_cc/api/')) {
    const indexPath = join(DIST_DIR, 'index.html');
    const indexFile = Bun.file(indexPath);
    if (await indexFile.exists()) {
      return new Response(indexFile, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache'
        }
      });
    }
  }

  return Response.json({ error: 'Not found' }, { status: 404 });
}

export async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;

  if (pathname === '/_cc/api/health') {
    return Response.json({
      ok: true,
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      tailscaleSocketPresent: existsSync(TAILSCALE_SOCKET),
      mockMode: process.env.TAILSCALE_MOCK === '1'
    });
  }

  if (pathname === '/_cc/api/config') {
    return Response.json({
      hostIp: process.env.HOST_IP || '192.168.1.247',
      nasIp: process.env.NAS_IP || '192.168.1.212',
      tailscaleDomain: process.env.TAILSCALE_DOMAIN || 'netocp-macbookpro11-4.tail5e7831.ts.net'
    });
  }

  if (pathname === '/_cc/api/tailscale/devices') {
    try {
      const data = await fetchTailscaleStatus({ socketPath: TAILSCALE_SOCKET });
      return Response.json(data, {
        headers: { 'Cache-Control': 'no-store' }
      });
    } catch (err) {
      if (err instanceof TailscaleError) {
        return Response.json(
          { error: err.message, code: err.code, socketPath: TAILSCALE_SOCKET },
          { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      const message = err instanceof Error ? err.message : 'Unknown error';
      return Response.json(
        { error: message, code: 'INTERNAL_ERROR' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  if (pathname.startsWith('/_cc/api/')) {
    return Response.json({ error: 'API endpoint not found' }, { status: 404 });
  }

  return serveStatic(pathname);
}

if (import.meta.main) {
  const server = Bun.serve({
    port: PORT,
    fetch: handleRequest
  });
  console.log(`[command-center] listening on http://0.0.0.0:${server.port}`);

  const shutdown = () => {
    server.stop(true);
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
