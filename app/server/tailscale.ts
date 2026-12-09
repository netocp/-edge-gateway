export interface RawTailscalePeer {
  ID?: string;
  HostName?: string;
  DNSName?: string;
  OS?: string;
  TailscaleIPs?: string[];
  Online?: boolean;
  Active?: boolean;
  CurAddr?: string;
  Relay?: string;
  LastSeen?: string;
  ExitNode?: boolean;
  ExitNodeOption?: boolean;
  Tags?: string[];
  RxBytes?: number;
  TxBytes?: number;
}

export interface RawTailscaleStatus {
  BackendState?: string;
  MagicDNSSuffix?: string;
  CurrentTailnet?: {
    Name?: string;
    MagicDNSSuffix?: string;
    MagicDNSEnabled?: boolean;
  };
  Self?: RawTailscalePeer;
  Peer?: Record<string, RawTailscalePeer> | null;
}

export interface TailscaleDevice {
  id: string;
  hostname: string;
  dnsName: string;
  shortDnsName: string;
  ipv4: string | null;
  ipv6: string | null;
  ips: string[];
  os: string;
  online: boolean;
  active: boolean;
  isSelf: boolean;
  exitNode: boolean;
  exitNodeOption: boolean;
  curAddr: string | null;
  relay: string | null;
  lastSeen: string | null;
  tags: string[];
  rxBytes: number;
  txBytes: number;
}

export interface TailnetResponse {
  backendState: string;
  tailnet: string;
  magicDnsSuffix: string;
  magicDnsEnabled: boolean;
  fetchedAt: string;
  onlineCount: number;
  totalCount: number;
  devices: TailscaleDevice[];
}

export class TailscaleError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 503
  ) {
    super(message);
    this.name = 'TailscaleError';
  }
}

export function stripTrailingDot(value?: string | null): string {
  if (!value) return '';
  return value.trim().replace(/\.+$/, '');
}

export function extractShortDnsName(dnsName: string, fallbackHost: string): string {
  if (!dnsName) return fallbackHost;
  const firstLabel = dnsName.split('.')[0];
  return firstLabel || fallbackHost;
}

export function extractIpPair(rawIps?: string[] | null): {
  ipv4: string | null;
  ipv6: string | null;
  ips: string[];
} {
  const ips = (rawIps ?? []).map((ip) => ip.trim()).filter(Boolean);
  const ipv4 = ips.find((ip) => !ip.includes(':')) ?? null;
  const ipv6 = ips.find((ip) => ip.includes(':')) ?? null;
  return { ipv4, ipv6, ips };
}

function normalizeLastSeen(raw?: string): string | null {
  if (!raw || raw.startsWith('0001-01-01')) return null;
  return raw;
}

function normalizeNode(peer: RawTailscalePeer, isSelf: boolean, fallbackId: string): TailscaleDevice {
  const hostname = (peer.HostName ?? '').trim() || 'unknown-node';
  const dnsName = stripTrailingDot(peer.DNSName);
  const shortDnsName = extractShortDnsName(dnsName, hostname);
  const { ipv4, ipv6, ips } = extractIpPair(peer.TailscaleIPs);

  return {
    id: peer.ID || fallbackId,
    hostname,
    dnsName,
    shortDnsName,
    ipv4,
    ipv6,
    ips,
    os: (peer.OS ?? 'unknown').trim() || 'unknown',
    online: Boolean(peer.Online),
    active: Boolean(peer.Active),
    isSelf,
    exitNode: Boolean(peer.ExitNode),
    exitNodeOption: Boolean(peer.ExitNodeOption),
    curAddr: peer.CurAddr?.trim() || null,
    relay: peer.Relay?.trim() || null,
    lastSeen: normalizeLastSeen(peer.LastSeen),
    tags: Array.isArray(peer.Tags) ? peer.Tags : [],
    rxBytes: typeof peer.RxBytes === 'number' ? peer.RxBytes : 0,
    txBytes: typeof peer.TxBytes === 'number' ? peer.TxBytes : 0
  };
}

export function normalizeTailscaleStatus(
  raw: RawTailscaleStatus,
  fetchedAt: string = new Date().toISOString()
): TailnetResponse {
  const devices: TailscaleDevice[] = [];

  if (raw.Self) {
    devices.push(normalizeNode(raw.Self, true, 'self'));
  }

  for (const [key, peer] of Object.entries(raw.Peer ?? {})) {
    if (!peer) continue;
    devices.push(normalizeNode(peer, false, key));
  }

  devices.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (a.online !== b.online) return a.online ? -1 : 1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.hostname.localeCompare(b.hostname, undefined, { sensitivity: 'base' });
  });

  const magicDnsSuffix = stripTrailingDot(
    raw.CurrentTailnet?.MagicDNSSuffix || raw.MagicDNSSuffix || ''
  );

  return {
    backendState: raw.BackendState ?? 'Unknown',
    tailnet: raw.CurrentTailnet?.Name ?? 'tailnet',
    magicDnsSuffix,
    magicDnsEnabled: raw.CurrentTailnet?.MagicDNSEnabled ?? Boolean(magicDnsSuffix),
    fetchedAt,
    onlineCount: devices.filter((d) => d.online).length,
    totalCount: devices.length,
    devices
  };
}

export function getMockTailscaleStatus(): RawTailscaleStatus {
  return {
    BackendState: 'Running',
    MagicDNSSuffix: 'tail5e7831.ts.net.',
    CurrentTailnet: {
      Name: 'netocp.github',
      MagicDNSSuffix: 'tail5e7831.ts.net.',
      MagicDNSEnabled: true
    },
    Self: {
      ID: 'node-self',
      HostName: 'netocp-macbookpro11-4',
      DNSName: 'netocp-macbookpro11-4.tail5e7831.ts.net.',
      OS: 'linux',
      TailscaleIPs: ['100.88.14.10', 'fd7a:115c:a1e0::10'],
      Online: true,
      Active: true,
      Tags: ['tag:server', 'tag:edge']
    },
    Peer: {
      'peer-nas': {
        ID: 'node-nas',
        HostName: 'synology-nas',
        DNSName: 'synology-nas.tail5e7831.ts.net.',
        OS: 'linux',
        TailscaleIPs: ['100.88.14.22', 'fd7a:115c:a1e0::22'],
        Online: true,
        Active: true,
        CurAddr: '192.168.1.212:41641',
        ExitNodeOption: true,
        RxBytes: 4281904,
        TxBytes: 9812031
      },
      'peer-ipad': {
        ID: 'node-ipad',
        HostName: 'cyberdeck-ipad',
        DNSName: 'cyberdeck-ipad.tail5e7831.ts.net.',
        OS: 'iOS',
        TailscaleIPs: ['100.88.14.45', 'fd7a:115c:a1e0::45'],
        Online: true,
        Active: false,
        Relay: 'nyc'
      },
      'peer-pi': {
        ID: 'node-pi',
        HostName: 'pihole-adguard',
        DNSName: 'pihole-adguard.tail5e7831.ts.net.',
        OS: 'linux',
        TailscaleIPs: ['100.88.14.3'],
        Online: false,
        Active: false,
        LastSeen: '2026-12-08T14:20:00Z'
      }
    }
  };
}

export interface FetchTailscaleOptions {
  socketPath?: string;
  mock?: boolean;
  timeoutMs?: number;
}

export async function fetchTailscaleStatus(
  options: FetchTailscaleOptions = {}
): Promise<TailnetResponse> {
  const socketPath = options.socketPath ?? process.env.TAILSCALE_SOCKET ?? '/var/run/tailscale/tailscaled.sock';
  const useMock = options.mock ?? process.env.TAILSCALE_MOCK === '1';
  const timeoutMs = options.timeoutMs ?? 4000;

  if (useMock) {
    return normalizeTailscaleStatus(getMockTailscaleStatus());
  }

  let response: Response;
  try {
    response = await fetch('http://local-tailscaled.sock/localapi/v0/status', {
      unix: socketPath,
      headers: { Host: 'local-tailscaled.sock' },
      signal: AbortSignal.timeout(timeoutMs)
    } as RequestInit & { unix: string });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new TailscaleError(
      `Unable to reach Tailscale daemon socket at ${socketPath}: ${detail}`,
      'SOCKET_UNREACHABLE',
      503
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new TailscaleError(
      `Tailscale LocalAPI returned ${response.status}: ${text || response.statusText}`,
      'LOCALAPI_ERROR',
      502
    );
  }

  const raw = (await response.json()) as RawTailscaleStatus;
  return normalizeTailscaleStatus(raw);
}
