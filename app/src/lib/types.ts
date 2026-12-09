export type CommandViewId = 'portals' | 'tailnet';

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
