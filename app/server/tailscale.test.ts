import { describe, expect, it } from 'bun:test';
import {
  extractIpPair,
  extractShortDnsName,
  fetchTailscaleStatus,
  getMockTailscaleStatus,
  normalizeTailscaleStatus,
  stripTrailingDot,
  TailscaleError
} from './tailscale';

describe('tailscale status normalization', () => {
  it('strips trailing dots from MagicDNS FQDNs and extracts short hostnames', () => {
    const clean = stripTrailingDot('netocp-macbookpro11-4.tail5e7831.ts.net.');
    expect(clean).toBe('netocp-macbookpro11-4.tail5e7831.ts.net');
    expect(extractShortDnsName(clean, 'fallback')).toBe('netocp-macbookpro11-4');
    expect(extractShortDnsName('', 'fallback')).toBe('fallback');
  });

  it('separates IPv4 and IPv6 addresses cleanly', () => {
    const pair = extractIpPair(['100.88.14.10', 'fd7a:115c:a1e0::10']);
    expect(pair.ipv4).toBe('100.88.14.10');
    expect(pair.ipv6).toBe('fd7a:115c:a1e0::10');
    expect(pair.ips).toEqual(['100.88.14.10', 'fd7a:115c:a1e0::10']);
  });

  it('sorts Self first, then Online peers, then Offline peers alphabetically', () => {
    const normalized = normalizeTailscaleStatus({
      BackendState: 'Running',
      CurrentTailnet: {
        Name: 'test-tailnet',
        MagicDNSSuffix: 'tail1234.ts.net.',
        MagicDNSEnabled: true
      },
      Self: {
        ID: 'self-1',
        HostName: 'zeta-host',
        DNSName: 'zeta-host.tail1234.ts.net.',
        OS: 'linux',
        TailscaleIPs: ['100.64.0.1'],
        Online: true
      },
      Peer: {
        p1: {
          ID: 'p1',
          HostName: 'bravo-offline',
          DNSName: 'bravo-offline.tail1234.ts.net.',
          Online: false,
          LastSeen: '0001-01-01T00:00:00Z'
        },
        p2: {
          ID: 'p2',
          HostName: 'delta-online',
          DNSName: 'delta-online.tail1234.ts.net.',
          Online: true
        },
        p3: {
          ID: 'p3',
          HostName: 'alpha-online',
          DNSName: 'alpha-online.tail1234.ts.net.',
          Online: true
        }
      }
    });

    expect(normalized.magicDnsSuffix).toBe('tail1234.ts.net');
    expect(normalized.onlineCount).toBe(3);
    expect(normalized.totalCount).toBe(4);
    expect(normalized.devices.map((d) => d.hostname)).toEqual([
      'zeta-host',
      'alpha-online',
      'delta-online',
      'bravo-offline'
    ]);
    expect(normalized.devices[0].isSelf).toBe(true);
    expect(normalized.devices[3].lastSeen).toBeNull();
  });

  it('supports mock mode for local/offline verification', async () => {
    const mockData = await fetchTailscaleStatus({ mock: true });
    expect(mockData.backendState).toBe('Running');
    expect(mockData.devices.length).toBe(4);
    expect(mockData.devices[0].dnsName).toBe('netocp-macbookpro11-4.tail5e7831.ts.net');
  });

  it('throws a TailscaleError when socket path does not exist', async () => {
    let caught: unknown;
    try {
      await fetchTailscaleStatus({
        socketPath: '/tmp/nonexistent-tailscale-socket.sock',
        mock: false,
        timeoutMs: 500
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TailscaleError);
    expect((caught as TailscaleError).code).toBe('SOCKET_UNREACHABLE');
    expect((caught as TailscaleError).statusCode).toBe(503);
  });

  it('handles empty Peer map gracefully', () => {
    const mock = getMockTailscaleStatus();
    const res = normalizeTailscaleStatus({ ...mock, Peer: null });
    expect(res.totalCount).toBe(1);
    expect(res.devices[0].isSelf).toBe(true);
  });
});
