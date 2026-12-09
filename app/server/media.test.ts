import { describe, expect, it } from 'bun:test';
import {
  formatAudioBadge,
  formatVideoBadge,
  normalizeCarouselItems,
  normalizeJellyfinSessions
} from './jellyfin';
import {
  evaluateQbitVpnHealth,
  isQbitV5OrNewer,
  isTorrentPausedState,
  normalizeQbitTorrents,
  qbitFetch,
  resetQbitAuthCacheForTests
} from './qbittorrent';

describe('jellyfin normalizers', () => {
  it('formats 4K HDR video and Dolby Atmos audio badges', () => {
    const streams = [
      { Type: 'Video', Width: 3840, Height: 2160, VideoRangeType: 'HDR10' },
      { Type: 'Audio', Index: 1, Codec: 'eac3', DisplayTitle: 'English - Dolby Atmos', IsDefault: true },
      { Type: 'Subtitle', Index: 2, Codec: 'srt', Language: 'eng', DisplayTitle: 'English SRT' }
    ];

    expect(formatVideoBadge(streams)).toBe('4K HDR10');
    expect(formatAudioBadge(streams, 1)).toBe('DOLBY ATMOS');
  });

  it('normalizes and prioritizes active playing Jellyfin sessions', () => {
    const sessions = normalizeJellyfinSessions([
      {
        Id: 's-idle',
        DeviceName: 'Bedroom Shield',
        Client: 'Android TV',
        SupportsRemoteControl: true
      },
      {
        Id: 's-playing',
        DeviceName: 'Living Room OLED',
        Client: 'Jellyfin Web',
        SupportsRemoteControl: true,
        NowPlayingItem: {
          Id: 'ep-1',
          Name: 'The Engineer',
          Type: 'Episode',
          SeriesName: 'Silo',
          ParentIndexNumber: 2,
          IndexNumber: 1,
          RunTimeTicks: 30_000_000_000,
          MediaStreams: [
            { Type: 'Video', Width: 1920, Height: 1080, VideoRange: 'SDR' },
            { Type: 'Audio', Index: 1, Codec: 'ac3', Channels: 6 }
          ]
        },
        PlayState: {
          PositionTicks: 6_000_000_000,
          IsPaused: false,
          VolumeLevel: 85,
          AudioStreamIndex: 1,
          SubtitleStreamIndex: -1,
          PlayMethod: 'DirectPlay'
        }
      }
    ]);

    expect(sessions[0].id).toBe('s-playing');
    expect(sessions[0].nowPlaying?.subtitle).toBe('Silo • S02E01');
    expect(sessions[0].nowPlaying?.videoBadge).toBe('1080p');
    expect(sessions[0].nowPlaying?.audioBadge).toBe('AC3 5.1');
  });

  it('normalizes carousel resume progress percentages', () => {
    const items = normalizeCarouselItems([
      {
        Id: 'mov-1',
        Name: 'Blade Runner 2049',
        Type: 'Movie',
        ProductionYear: 2017,
        RunTimeTicks: 1000,
        UserData: { PlaybackPositionTicks: 250 }
      }
    ]);

    expect(items[0].progressPct).toBe(25);
    expect(items[0].posterUrl).toBe('/_cc/api/jellyfin/image/mov-1/Primary');
  });
});

describe('qbittorrent normalizers & guardrails', () => {
  it('detects v5+ endpoints and paused/stopped states', () => {
    expect(isQbitV5OrNewer('v5.3.1')).toBe(true);
    expect(isQbitV5OrNewer('v4.6.7')).toBe(false);
    expect(isTorrentPausedState('stoppedDL')).toBe(true);
    expect(isTorrentPausedState('pausedUP')).toBe(true);
    expect(isTorrentPausedState('downloading')).toBe(false);
  });

  it('evaluates VPN health from Gluetun or qBit transfer info', () => {
    const viaTransfer = evaluateQbitVpnHealth({
      transfer: {
        connection_status: 'connected',
        dht_nodes: 356,
        last_external_address_v4: '187.14.52.104'
      }
    });
    expect(viaTransfer.status).toBe('healthy');
    expect(viaTransfer.detail).toContain('187.14.52.104');

    const viaGluetunDown = evaluateQbitVpnHealth({
      transfer: { connection_status: 'connected', dht_nodes: 0 },
      gluetunStatus: { running: false }
    });
    expect(viaGluetunDown.status).toBe('disconnected');
  });

  it('normalizes torrent items cleanly', () => {
    const list = normalizeQbitTorrents([
      {
        hash: 'abc123',
        name: 'Ubuntu 26.04 ISO',
        category: '',
        progress: 0.456,
        dlspeed: 1024000,
        upspeed: 0,
        eta: 120,
        state: 'downloading',
        size: 5000000
      }
    ]);

    expect(list[0].category).toBe('uncategorized');
    expect(list[0].progressPct).toBe(45.6);
    expect(list[0].isActive).toBe(true);
  });

  it('deduplicates concurrent qBittorrent login requests via single-flight lock', async () => {
    resetQbitAuthCacheForTests();
    const prevUser = process.env.QBIT_USER;
    const prevPass = process.env.QBIT_PASS;
    const prevUrl = process.env.QBIT_URL;
    const origFetch = globalThis.fetch;

    process.env.QBIT_USER = 'admin';
    process.env.QBIT_PASS = 'secret';
    process.env.QBIT_URL = 'http://qbit.local:8080';

    let loginCalls = 0;
    let sidIssued = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v2/auth/login')) {
        loginCalls += 1;
        sidIssued = true;
        return new Response('Ok.', {
          status: 200,
          headers: { 'set-cookie': 'SID=test-sid-123; Path=/' }
        });
      }
      const cookie = new Headers(init?.headers).get('Cookie');
      if (sidIssued && cookie === 'SID=test-sid-123') {
        return new Response('v5.3.1', { status: 200 });
      }
      return new Response('Forbidden', { status: 403 });
    }) as typeof fetch;

    try {
      const responses = await Promise.all([
        qbitFetch('/api/v2/app/version'),
        qbitFetch('/api/v2/transfer/info'),
        qbitFetch('/api/v2/torrents/categories')
      ]);
      expect(responses.every((r) => r.status === 200)).toBe(true);
      expect(loginCalls).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
      resetQbitAuthCacheForTests();
      if (prevUser === undefined) delete process.env.QBIT_USER;
      else process.env.QBIT_USER = prevUser;
      if (prevPass === undefined) delete process.env.QBIT_PASS;
      else process.env.QBIT_PASS = prevPass;
      if (prevUrl === undefined) delete process.env.QBIT_URL;
      else process.env.QBIT_URL = prevUrl;
    }
  });

  it('aborts retry and sets cooldown when qBittorrent returns an IP ban 403', async () => {
    resetQbitAuthCacheForTests();
    const prevUrl = process.env.QBIT_URL;
    const origFetch = globalThis.fetch;
    process.env.QBIT_URL = 'http://qbit.local:8080';

    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return new Response(
        'Your IP address has been banned after too many failed authentication attempts.',
        { status: 403 }
      );
    }) as unknown as typeof fetch;

    try {
      await expect(qbitFetch('/api/v2/transfer/info')).rejects.toThrow(/banned/i);
      expect(fetchCalls).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
      resetQbitAuthCacheForTests();
      if (prevUrl === undefined) delete process.env.QBIT_URL;
      else process.env.QBIT_URL = prevUrl;
    }
  });

  it('supports qBittorrent v5.1+ QBT_SID_<port> cookies and 204 login responses', async () => {
    resetQbitAuthCacheForTests();
    const prevUser = process.env.QBIT_USER;
    const prevPass = process.env.QBIT_PASS;
    const prevUrl = process.env.QBIT_URL;
    const origFetch = globalThis.fetch;

    process.env.QBIT_USER = 'admin';
    process.env.QBIT_PASS = 'secret';
    process.env.QBIT_URL = 'http://qbit.local:8080';

    let loginCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v2/auth/login')) {
        loginCalls += 1;
        return new Response(null, {
          status: 204,
          headers: {
            'set-cookie':
              'QBT_SID_8080=v5-cookie-xyz; HttpOnly; SameSite=Lax; expires=Wed, 09-Dec-2026 04:10:41 GMT; path=/'
          }
        });
      }
      const cookie = new Headers(init?.headers).get('Cookie');
      if (cookie === 'QBT_SID_8080=v5-cookie-xyz') {
        return new Response('v5.3.1', { status: 200 });
      }
      return new Response('Forbidden', { status: 403 });
    }) as typeof fetch;

    try {
      const res = await qbitFetch('/api/v2/app/version');
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('v5.3.1');
      expect(loginCalls).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
      resetQbitAuthCacheForTests();
      if (prevUser === undefined) delete process.env.QBIT_USER;
      else process.env.QBIT_USER = prevUser;
      if (prevPass === undefined) delete process.env.QBIT_PASS;
      else process.env.QBIT_PASS = prevPass;
      if (prevUrl === undefined) delete process.env.QBIT_URL;
      else process.env.QBIT_URL = prevUrl;
    }
  });
});
