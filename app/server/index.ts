import { existsSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import {
  JellyfinError,
  castJellyfinItem,
  getJellyfinState,
  proxyJellyfinImage,
  sendJellyfinCommand,
  sendJellyfinTransport
} from './jellyfin';
import {
  QbitError,
  addQbitTorrent,
  controlQbitTorrent,
  getQbitState,
  toggleQbitThrottle
} from './qbittorrent';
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
  if (urlPath.startsWith('/_cc_assets/') || urlPath.startsWith('/assets/')) {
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

function errorResponse(err: unknown): Response {
  if (err instanceof TailscaleError) {
    return Response.json(
      { error: err.message, code: err.code, socketPath: TAILSCALE_SOCKET },
      { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (err instanceof JellyfinError || err instanceof QbitError) {
    return Response.json(
      { error: err.message },
      { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  const message = err instanceof Error ? err.message : 'Unknown error';
  return Response.json(
    { error: message },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

async function parseJsonBody<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new QbitError('Invalid JSON request body', 400);
  }
}

export async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;
  const method = req.method.toUpperCase();

  if (pathname === '/_cc/api/health' && method === 'GET') {
    return Response.json({
      ok: true,
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      tailscaleSocketPresent: existsSync(TAILSCALE_SOCKET),
      mockMode: process.env.TAILSCALE_MOCK === '1'
    });
  }

  if (pathname === '/_cc/api/config' && method === 'GET') {
    return Response.json({
      hostIp: process.env.HOST_IP || '192.168.1.247',
      nasIp: process.env.NAS_IP || '192.168.1.212',
      tailscaleDomain: process.env.TAILSCALE_DOMAIN || 'netocp-macbookpro11-4.tail5e7831.ts.net'
    });
  }

  if (pathname === '/_cc/api/tailscale/devices' && method === 'GET') {
    try {
      const data = await fetchTailscaleStatus({ socketPath: TAILSCALE_SOCKET });
      return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
    } catch (err) {
      return errorResponse(err);
    }
  }

  // --- Jellyfin BFF Endpoints ---
  if (pathname === '/_cc/api/jellyfin/state' && method === 'GET') {
    const state = await getJellyfinState();
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } });
  }

  const imageMatch = pathname.match(/^\/_cc\/api\/jellyfin\/image\/([^/]+)\/(Primary|Backdrop)$/);
  if (imageMatch && method === 'GET') {
    try {
      const itemId = decodeURIComponent(imageMatch[1]);
      const imageType = imageMatch[2] as 'Primary' | 'Backdrop';
      return await proxyJellyfinImage(itemId, imageType);
    } catch (err) {
      return errorResponse(err);
    }
  }

  const transportMatch = pathname.match(/^\/_cc\/api\/jellyfin\/sessions\/([^/]+)\/transport$/);
  if (transportMatch && method === 'POST') {
    try {
      const sessionId = decodeURIComponent(transportMatch[1]);
      const body = await parseJsonBody<{
        action?: 'playPause' | 'stop' | 'seek' | 'previous' | 'next';
        seekPositionTicks?: number;
      }>(req);
      if (!body.action || !['playPause', 'stop', 'seek', 'previous', 'next'].includes(body.action)) {
        return Response.json({ error: 'Invalid transport action' }, { status: 400 });
      }
      await sendJellyfinTransport(sessionId, body.action, body.seekPositionTicks);
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  const cmdMatch = pathname.match(/^\/_cc\/api\/jellyfin\/sessions\/([^/]+)\/command$/);
  if (cmdMatch && method === 'POST') {
    try {
      const sessionId = decodeURIComponent(cmdMatch[1]);
      const body = await parseJsonBody<{
        name?: 'SetVolume' | 'ToggleMute' | 'SetAudioStreamIndex' | 'SetSubtitleStreamIndex';
        args?: Record<string, string | number>;
      }>(req);
      if (
        !body.name ||
        !['SetVolume', 'ToggleMute', 'SetAudioStreamIndex', 'SetSubtitleStreamIndex'].includes(
          body.name
        )
      ) {
        return Response.json({ error: 'Invalid session command' }, { status: 400 });
      }
      await sendJellyfinCommand(sessionId, body.name, body.args ?? {});
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  const castMatch = pathname.match(/^\/_cc\/api\/jellyfin\/sessions\/([^/]+)\/cast$/);
  if (castMatch && method === 'POST') {
    try {
      const sessionId = decodeURIComponent(castMatch[1]);
      const body = await parseJsonBody<{ itemId?: string; startPositionTicks?: number }>(req);
      if (!body.itemId) {
        return Response.json({ error: 'itemId is required' }, { status: 400 });
      }
      await castJellyfinItem(sessionId, body.itemId, body.startPositionTicks ?? 0);
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  // --- qBittorrent BFF Endpoints ---
  if (pathname === '/_cc/api/qbit/state' && method === 'GET') {
    const state = await getQbitState();
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (pathname === '/_cc/api/qbit/throttle' && method === 'POST') {
    try {
      await toggleQbitThrottle();
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  if (pathname === '/_cc/api/qbit/torrents/action' && method === 'POST') {
    try {
      const body = await parseJsonBody<{ hash?: string; action?: 'pause' | 'resume' }>(req);
      if (!body.hash || (body.action !== 'pause' && body.action !== 'resume')) {
        return Response.json({ error: 'hash and pause/resume action are required' }, { status: 400 });
      }
      await controlQbitTorrent(body.hash, body.action);
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  }

  if (pathname === '/_cc/api/qbit/torrents/add' && method === 'POST') {
    try {
      const formData = await req.formData();
      const urls = formData.get('urls');
      const category = formData.get('category');
      const file = formData.get('file');
      const torrentFile = file instanceof File && file.size > 0 ? file : null;
      const urlText = typeof urls === 'string' ? urls.trim() : '';

      if (!urlText && !torrentFile) {
        return Response.json(
          { error: 'Provide a magnet link or .torrent file' },
          { status: 400 }
        );
      }

      await addQbitTorrent({
        urls: urlText,
        category: typeof category === 'string' ? category : undefined,
        file: torrentFile
      });
      return Response.json({ ok: true });
    } catch (err) {
      return errorResponse(err);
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
