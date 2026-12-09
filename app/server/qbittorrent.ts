export interface RawQbitTransferInfo {
  connection_status?: string;
  dht_nodes?: number;
  dl_info_speed?: number;
  up_info_speed?: number;
  dl_rate_limit?: number;
  up_rate_limit?: number;
  last_external_address_v4?: string;
  last_external_address_v6?: string;
}

export interface RawQbitTorrent {
  hash?: string;
  name?: string;
  category?: string;
  progress?: number;
  dlspeed?: number;
  upspeed?: number;
  eta?: number;
  state?: string;
  size?: number;
  amount_left?: number;
  ratio?: number;
  added_on?: number;
}

export interface QbitVpnHealth {
  status: 'healthy' | 'warning' | 'disconnected';
  label: string;
  detail: string;
  externalIp: string | null;
  connectionStatus: string;
  dhtNodes: number;
}

export interface QbitTorrentItem {
  hash: string;
  name: string;
  category: string;
  progressPct: number;
  dlspeed: number;
  upspeed: number;
  etaSeconds: number;
  state: string;
  isPaused: boolean;
  isActive: boolean;
  sizeBytes: number;
}

export interface QbitStateResponse {
  connected: boolean;
  serverUrl: string;
  version: string;
  error?: string;
  fetchedAt: string;
  vpn: QbitVpnHealth;
  throttleEnabled: boolean;
  dlSpeed: number;
  upSpeed: number;
  altDlLimit: number;
  altUpLimit: number;
  categories: string[];
  torrents: QbitTorrentItem[];
}

export class QbitError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 502
  ) {
    super(message);
    this.name = 'QbitError';
  }
}

export function getQbitConfig() {
  const nasIp = process.env.NAS_IP || '192.168.1.212';
  const baseUrl = (process.env.QBIT_URL || `http://${nasIp}:8080`).replace(/\/+$/, '');
  const username = process.env.QBIT_USER || '';
  const password = process.env.QBIT_PASS || '';
  const gluetunUrl = (process.env.QBIT_GLUETUN_URL || '').trim().replace(/\/+$/, '');
  return { baseUrl, username, password, gluetunUrl };
}

export function isQbitV5OrNewer(version: string): boolean {
  const match = version.trim().match(/^v?(\d+)/i);
  if (!match) return true;
  return Number(match[1]) >= 5;
}

export function isTorrentPausedState(state: string): boolean {
  const s = state.toLowerCase();
  return s.startsWith('paused') || s.startsWith('stopped');
}

export function evaluateQbitVpnHealth(params: {
  transfer: RawQbitTransferInfo;
  boundInterface?: string;
  gluetunStatus?: { running: boolean; publicIp?: string | null } | null;
}): QbitVpnHealth {
  const { transfer, boundInterface, gluetunStatus } = params;
  const conn = (transfer.connection_status ?? 'disconnected').toLowerCase();
  const dhtNodes = typeof transfer.dht_nodes === 'number' ? transfer.dht_nodes : 0;
  const externalIp =
    gluetunStatus?.publicIp || transfer.last_external_address_v4?.trim() || null;

  if (gluetunStatus) {
    if (!gluetunStatus.running || conn === 'disconnected') {
      return {
        status: 'disconnected',
        label: 'VPN_DISCONNECTED',
        detail: gluetunStatus.running
          ? `qBit status: ${conn}`
          : 'Gluetun tunnel reported stopped',
        externalIp,
        connectionStatus: conn,
        dhtNodes
      };
    }
    return {
      status: 'healthy',
      label: 'GLUETUN_ACTIVE',
      detail: externalIp ? `EXIT IP ${externalIp}` : `DHT ${dhtNodes} nodes`,
      externalIp,
      connectionStatus: conn,
      dhtNodes
    };
  }

  if (conn === 'disconnected') {
    return {
      status: 'disconnected',
      label: 'TUNNEL_OFFLINE',
      detail: 'qBittorrent reports disconnected',
      externalIp,
      connectionStatus: conn,
      dhtNodes
    };
  }

  const ifaceText = boundInterface ? `IFACE ${boundInterface}` : '';
  const ipText = externalIp ? `EXIT ${externalIp}` : '';
  const dhtText = `DHT ${dhtNodes}`;
  const detail = [ipText, ifaceText, dhtText].filter(Boolean).join(' • ');

  if (conn === 'firewalled') {
    return {
      status: 'warning',
      label: 'VPN_FIREWALLED',
      detail,
      externalIp,
      connectionStatus: conn,
      dhtNodes
    };
  }

  return {
    status: 'healthy',
    label: 'VPN_CONNECTED',
    detail,
    externalIp,
    connectionStatus: conn,
    dhtNodes
  };
}

export function normalizeQbitTorrents(raw: RawQbitTorrent[]): QbitTorrentItem[] {
  return raw
    .filter((t) => Boolean(t.hash && t.name))
    .map((t) => {
      const state = t.state ?? 'unknown';
      const paused = isTorrentPausedState(state);
      const dlspeed = t.dlspeed ?? 0;
      const upspeed = t.upspeed ?? 0;
      return {
        hash: t.hash as string,
        name: t.name as string,
        category: (t.category ?? '').trim() || 'uncategorized',
        progressPct: Math.min(100, Math.max(0, Math.round((t.progress ?? 0) * 1000) / 10)),
        dlspeed,
        upspeed,
        etaSeconds: typeof t.eta === 'number' ? t.eta : 8640000,
        state,
        isPaused: paused,
        isActive: !paused && (dlspeed > 0 || upspeed > 0 || state.toLowerCase().includes('dl')),
        sizeBytes: t.size ?? 0
      };
    });
}

let cachedCookie: string | null = null;
let cachedVersion: string | null = null;
let inFlightLogin: Promise<string | null> | null = null;
let authCooldownUntil = 0;

export function resetQbitAuthCacheForTests() {
  cachedCookie = null;
  cachedVersion = null;
  inFlightLogin = null;
  authCooldownUntil = 0;
}

function extractSidCookie(headers: Headers): string | null {
  const cookieHeaders =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : [headers.get('set-cookie') || ''];
  for (const header of cookieHeaders) {
    // qBittorrent v5.1+ sets QBT_SID_<port>=..., older versions set SID=...
    const match = header.match(/(?:^|,\s*)((?:QBT_)?SID(?:_[^;=,\s]+)?=[^;,\s]+)/i);
    if (match) return match[1];
  }
  return null;
}

async function performQbitLogin(): Promise<string | null> {
  if (Date.now() < authCooldownUntil) {
    throw new QbitError(
      'qBittorrent authentication cooling down after recent 403/ban response (restart NAS qBittorrent or wait for ban expiry)',
      403
    );
  }

  const { baseUrl, username, password } = getQbitConfig();
  if (!username && !password) return null;

  const body = new URLSearchParams({ username, password });
  const res = await fetch(`${baseUrl}/api/v2/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: baseUrl,
      Referer: `${baseUrl}/`
    },
    body: body.toString(),
    signal: AbortSignal.timeout(5000)
  });

  if (!res.ok) {
    const errText = (await res.text().catch(() => '')).trim();
    if (res.status === 401 || res.status === 403) {
      authCooldownUntil = Date.now() + (/banned/i.test(errText) ? 60_000 : 30_000);
    }
    throw new QbitError(
      errText ? `qBittorrent login failed (${res.status}): ${errText}` : `qBittorrent login failed (${res.status})`,
      res.status === 403 ? 403 : 502
    );
  }

  const text = (await res.text()).trim();
  if (text && text !== 'Ok.') {
    authCooldownUntil = Date.now() + 30_000;
    throw new QbitError(`qBittorrent authentication rejected: ${text}`, 401);
  }

  authCooldownUntil = 0;
  cachedCookie = extractSidCookie(res.headers);
  return cachedCookie;
}

async function loginQbit(): Promise<string | null> {
  if (!inFlightLogin) {
    inFlightLogin = performQbitLogin().finally(() => {
      inFlightLogin = null;
    });
  }
  return inFlightLogin;
}

export async function qbitFetch(
  path: string,
  init: RequestInit = {},
  retried = false
): Promise<Response> {
  const { baseUrl } = getQbitConfig();
  const headers = new Headers(init.headers);
  headers.set('Origin', baseUrl);
  headers.set('Referer', `${baseUrl}/`);
  const sentCookie = cachedCookie;
  if (sentCookie) {
    headers.set('Cookie', sentCookie);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(6000)
  });

  if ((res.status === 401 || res.status === 403) && !retried) {
    const errBody = (await res.clone().text().catch(() => '')).trim();
    if (/banned/i.test(errBody)) {
      authCooldownUntil = Date.now() + 60_000;
      throw new QbitError(`qBittorrent ${path} failed (${res.status}): ${errBody}`, 403);
    }
    if (cachedCookie === sentCookie) {
      cachedCookie = null;
      await loginQbit();
    } else if (!cachedCookie) {
      await loginQbit();
    }
    return qbitFetch(path, init, true);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new QbitError(
      `qBittorrent ${path} failed (${res.status}): ${body || res.statusText}`,
      res.status >= 400 && res.status < 500 ? res.status : 502
    );
  }
  return res;
}

async function getQbitVersion(): Promise<string> {
  if (cachedVersion) return cachedVersion;
  const res = await qbitFetch('/api/v2/app/version');
  cachedVersion = (await res.text()).trim();
  return cachedVersion;
}

async function checkGluetunStatus(
  gluetunUrl: string
): Promise<{ running: boolean; publicIp?: string | null } | null> {
  if (!gluetunUrl) return null;
  try {
    const [statusRes, ipRes] = await Promise.all([
      fetch(`${gluetunUrl}/v1/vpn/status`, { signal: AbortSignal.timeout(2500) }),
      fetch(`${gluetunUrl}/v1/publicip/ip`, { signal: AbortSignal.timeout(2500) }).catch(() => null)
    ]);
    if (!statusRes.ok) return { running: false };
    const statusJson = (await statusRes.json()) as { status?: string };
    const ipJson = ipRes && ipRes.ok ? ((await ipRes.json()) as { public_ip?: string }) : null;
    return {
      running: (statusJson.status ?? '').toLowerCase() === 'running',
      publicIp: ipJson?.public_ip ?? null
    };
  } catch {
    return { running: false };
  }
}

export async function getQbitState(): Promise<QbitStateResponse> {
  const { baseUrl, username, password, gluetunUrl } = getQbitConfig();
  const fetchedAt = new Date().toISOString();

  try {
    if (!cachedCookie && (username || password)) {
      await loginQbit();
    }

    const [version, transferRes, modeRes, torrentsRes, categoriesRes, prefsRes, gluetunStatus] =
      await Promise.all([
        getQbitVersion(),
        qbitFetch('/api/v2/transfer/info'),
        qbitFetch('/api/v2/transfer/speedLimitsMode'),
        qbitFetch('/api/v2/torrents/info?sort=added_on&reverse=true'),
        qbitFetch('/api/v2/torrents/categories'),
        qbitFetch('/api/v2/app/preferences'),
        checkGluetunStatus(gluetunUrl)
      ]);

    const transfer = (await transferRes.json()) as RawQbitTransferInfo;
    const throttleEnabled = (await modeRes.text()).trim() === '1';
    const torrentsRaw = (await torrentsRes.json()) as RawQbitTorrent[];
    const categoriesMap = (await categoriesRes.json()) as Record<string, unknown>;
    const prefs = (await prefsRes.json()) as {
      current_network_interface?: string;
      alt_dl_limit?: number;
      alt_up_limit?: number;
    };

    const vpn = evaluateQbitVpnHealth({
      transfer,
      boundInterface: prefs.current_network_interface,
      gluetunStatus
    });

    return {
      connected: true,
      serverUrl: baseUrl,
      version,
      fetchedAt,
      vpn,
      throttleEnabled,
      dlSpeed: transfer.dl_info_speed ?? 0,
      upSpeed: transfer.up_info_speed ?? 0,
      altDlLimit: prefs.alt_dl_limit ?? 0,
      altUpLimit: prefs.alt_up_limit ?? 0,
      categories: Object.keys(categoriesMap).sort((a, b) => a.localeCompare(b)),
      torrents: normalizeQbitTorrents(torrentsRaw)
    };
  } catch (err) {
    return {
      connected: false,
      serverUrl: baseUrl,
      version: cachedVersion ?? '',
      error: err instanceof Error ? err.message : 'Unable to reach qBittorrent WebUI',
      fetchedAt,
      vpn: {
        status: 'disconnected',
        label: 'QBIT_UNREACHABLE',
        detail: err instanceof Error ? err.message : 'Connection failed',
        externalIp: null,
        connectionStatus: 'disconnected',
        dhtNodes: 0
      },
      throttleEnabled: false,
      dlSpeed: 0,
      upSpeed: 0,
      altDlLimit: 0,
      altUpLimit: 0,
      categories: [],
      torrents: []
    };
  }
}

export async function toggleQbitThrottle(): Promise<void> {
  await qbitFetch('/api/v2/transfer/toggleSpeedLimitsMode', { method: 'POST' });
}

export async function controlQbitTorrent(
  hash: string,
  action: 'pause' | 'resume'
): Promise<void> {
  const version = await getQbitVersion();
  const useV5 = isQbitV5OrNewer(version);
  const endpoint =
    action === 'pause'
      ? useV5
        ? '/api/v2/torrents/stop'
        : '/api/v2/torrents/pause'
      : useV5
        ? '/api/v2/torrents/start'
        : '/api/v2/torrents/resume';

  const body = new URLSearchParams({ hashes: hash });
  await qbitFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
}

export async function addQbitTorrent(input: {
  urls?: string;
  category?: string;
  file?: File | null;
}): Promise<void> {
  const form = new FormData();
  if (input.urls?.trim()) {
    form.set('urls', input.urls.trim());
  }
  if (input.file) {
    form.set('torrents', input.file, input.file.name);
  }
  if (input.category && input.category !== 'uncategorized') {
    form.set('category', input.category);
  }

  const res = await qbitFetch('/api/v2/torrents/add', {
    method: 'POST',
    body: form
  });

  const text = (await res.text()).trim();
  if (text && text !== 'Ok.') {
    throw new QbitError(`qBittorrent rejected torrent: ${text}`, 400);
  }
}
