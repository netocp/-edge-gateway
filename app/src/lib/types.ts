export type CommandViewId = 'portals' | 'tailnet' | 'jellyfin' | 'qbit';

export type ServiceCategory = 'streaming' | 'automation' | 'subtitles' | 'downloads';

export interface PortalConfig {
  hostIp: string;
  nasIp: string;
  tailscaleDomain: string;
}

export interface ServiceNode {
  id: string;
  name: string;
  category: ServiceCategory;
  tag: string;
  description: string;
  keywords: string;
  primaryHref?: string;
  port: number;
  hostOverride?: 'nas' | 'host';
  accent: 'primary' | 'red';
  iconClass: string;
  iconPath: string;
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

export interface MediaTrackOption {
  index: number;
  label: string;
  language: string;
  codec: string;
}

export interface JellyfinNowPlaying {
  itemId: string;
  title: string;
  subtitle: string;
  mediaType: string;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  positionTicks: number;
  runTimeTicks: number;
  isPaused: boolean;
  isMuted: boolean;
  volumeLevel: number;
  canSeek: boolean;
  playMethod: string;
  videoBadge: string | null;
  audioBadge: string | null;
  audioStreams: MediaTrackOption[];
  subtitleStreams: MediaTrackOption[];
  activeAudioIndex: number | null;
  activeSubtitleIndex: number | null;
}

export interface JellyfinSession {
  id: string;
  deviceId: string;
  deviceName: string;
  client: string;
  userName: string;
  supportsRemoteControl: boolean;
  supportedCommands: string[];
  isActive: boolean;
  nowPlaying: JellyfinNowPlaying | null;
}

export interface JellyfinCarouselItem {
  id: string;
  title: string;
  subtitle: string;
  mediaType: string;
  year: number | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  resumeTicks: number;
  runTimeTicks: number;
  progressPct: number;
}

export interface JellyfinStateResponse {
  configured: boolean;
  connected: boolean;
  serverUrl: string;
  error?: string;
  fetchedAt: string;
  sessions: JellyfinSession[];
  carousels: {
    continueWatching: JellyfinCarouselItem[];
    nextUp: JellyfinCarouselItem[];
    recentlyAdded: JellyfinCarouselItem[];
  };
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
