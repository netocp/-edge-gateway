import type { PortalConfig, ServiceCategory, ServiceNode } from './types';

export interface CategoryMeta {
  id: 'all' | ServiceCategory;
  label: string;
  sectionTitle?: string;
  sectionCode?: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'all', label: 'ALL_NODES' },
  {
    id: 'streaming',
    label: 'STREAMING',
    sectionTitle: 'STREAMING & CINEMA',
    sectionCode: '01_OPTICAL_NET'
  },
  {
    id: 'automation',
    label: 'AUTOMATION',
    sectionTitle: 'AUTOMATION & CATALOGING',
    sectionCode: '02_NET_AGENTS'
  },
  {
    id: 'subtitles',
    label: 'INDEX_SUBS',
    sectionTitle: 'INDEXERS & SUBTITLES',
    sectionCode: '03_TORZNAB_PROXY'
  },
  {
    id: 'downloads',
    label: 'VPN_DL',
    sectionTitle: 'DOWNLOAD CLIENT // VPN TUNNEL',
    sectionCode: '04_SEC_TUNNEL'
  }
];

export const SERVICE_NODES: ServiceNode[] = [
  {
    id: 'jellyfin',
    name: 'Jellyfin',
    category: 'streaming',
    tag: '// MEDIA_CORE • NAS',
    description:
      'Free Software Media System hosted on NAS (192.168.1.212). Direct streams movies, anime braindances, and audio transmissions.',
    keywords: 'jellyfin movies series anime streaming',
    primaryHref: '/jellyfin/',
    port: 8096,
    hostOverride: 'nas',
    accent: 'primary',
    iconClass: 'icon-jellyfin',
    iconPath:
      'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z'
  },
  {
    id: 'uchiyomi',
    name: 'Uchiyomi',
    category: 'streaming',
    tag: '// MANGA_VPN',
    description:
      'Self-hosted manga, manhwa, and webtoon server, reader, and automated downloader routed via Gluetun NordVPN.',
    keywords: 'uchiyomi manga manhwa webtoon reader downloader vpn',
    port: 8081,
    hostOverride: 'host',
    accent: 'red',
    iconClass: 'icon-uchiyomi',
    iconPath:
      'M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z'
  },
  {
    id: 'radarr',
    name: 'Radarr',
    category: 'automation',
    tag: '// CINEMA_RADAR',
    description:
      'Automated film acquisition agent. Monitors global feeds and dispatches grabber routines.',
    keywords: 'radarr movies automated download collection',
    primaryHref: '/radarr/',
    port: 7878,
    hostOverride: 'host',
    accent: 'primary',
    iconClass: 'icon-radarr',
    iconPath:
      'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z'
  },
  {
    id: 'sonarr',
    name: 'Sonarr',
    category: 'automation',
    tag: '// EPISODE_TRACKER',
    description:
      'Intelligent TV series tracker. Automates seasonal grabs, episode naming, and archive storage.',
    keywords: 'sonarr tv shows series automated tracker',
    primaryHref: '/sonarr/',
    port: 8989,
    hostOverride: 'host',
    accent: 'primary',
    iconClass: 'icon-sonarr',
    iconPath:
      'M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 1.99-.9 1.99-2L23 5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z'
  },
  {
    id: 'sonarr-anime',
    name: 'Sonarr Anime',
    category: 'automation',
    tag: '// DEDICATED_ANIME',
    description:
      'Independent anime instance with release group priority, absolute numbering, and dual-audio filters.',
    keywords: 'sonarr anime anime-only series tracker dedicated',
    primaryHref: '/anime/',
    port: 8990,
    hostOverride: 'host',
    accent: 'red',
    iconClass: 'icon-anime',
    iconPath:
      'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z'
  },
  {
    id: 'prowlarr',
    name: 'Prowlarr',
    category: 'subtitles',
    tag: '// INDEX_MATRIX',
    description:
      'Unified indexer proxy. Manages BitTorrent & Usenet trackers across all connected librarians.',
    keywords: 'prowlarr indexers usenet torrent sync torznab',
    primaryHref: '/prowlarr/',
    port: 9696,
    hostOverride: 'host',
    accent: 'primary',
    iconClass: 'icon-prowlarr',
    iconPath:
      'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z'
  },
  {
    id: 'bazarr',
    name: 'Bazarr',
    category: 'subtitles',
    tag: '// SUB_HARVESTER',
    description:
      'Automated subtitle downloader for movies and TV series synced with OpenSubtitles.',
    keywords: 'bazarr subtitles opensubtitles movies series',
    primaryHref: '/bazarr/',
    port: 6767,
    hostOverride: 'host',
    accent: 'primary',
    iconClass: 'icon-bazarr',
    iconPath:
      'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 3h2v2h-2V7zm0 4h2v2h-2v-2zm-4-4h2v2H7V7zm0 4h2v2H7v-2zm10 6H7v-2h10v2zm0-4h-2v-2h2v2zm0-4h-2V7h2v2z'
  },
  {
    id: 'bazarr-anime',
    name: 'Bazarr Anime',
    category: 'subtitles',
    tag: '// ANIME_SUBS',
    description:
      'Specialized subtitle extraction & downloader configured for anime releases and custom ASS/SRT formats.',
    keywords: 'bazarr anime subtitles anime-only dedicated',
    primaryHref: '/bazarr-anime/',
    port: 6768,
    hostOverride: 'host',
    accent: 'red',
    iconClass: 'icon-bazarr-anime',
    iconPath:
      'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 3h2v2h-2V7zm0 4h2v2h-2v-2zm-4-4h2v2H7V7zm0 4h2v2H7v-2zm10 6H7v-2h10v2zm0-4h-2v-2h2v2zm0-4h-2V7h2v2z'
  },
  {
    id: 'qbittorrent',
    name: 'qBittorrent',
    category: 'downloads',
    tag: '// NAS_TORRENTS • 192.168.1.212',
    description:
      'High-speed BitTorrent engine hosted on the NAS (192.168.1.212) sharing unified /data/torrents storage.',
    keywords: 'qbittorrent torrent nas 192.168.1.212 client',
    primaryHref: '/qbit/',
    port: 8080,
    hostOverride: 'nas',
    accent: 'primary',
    iconClass: 'icon-qbit',
    iconPath:
      'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z'
  }
];

export function resolveDirectUrl(
  node: ServiceNode,
  config: PortalConfig,
  browserHostname: string
): { url: string; label: string; title: string } {
  const targetHost =
    node.hostOverride === 'nas' ? config.nasIp : browserHostname || config.hostIp;
  const url = `http://${targetHost}:${node.port}`;
  const label = node.hostOverride === 'nas' ? `NAS :${node.port}` : `:${node.port}`;
  return {
    url,
    label,
    title: `Direct Port ${node.port} (${targetHost}:${node.port})`
  };
}
