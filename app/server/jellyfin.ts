export const JELLYFIN_TICKS_PER_SECOND = 10_000_000;

export interface RawMediaStream {
  Type?: string;
  Index?: number;
  Codec?: string;
  Language?: string;
  DisplayTitle?: string;
  Title?: string;
  Width?: number;
  Height?: number;
  VideoRange?: string;
  VideoRangeType?: string;
  Channels?: number;
  ChannelLayout?: string;
  Profile?: string;
  IsDefault?: boolean;
}

export interface RawJellyfinItem {
  Id?: string;
  Name?: string;
  Type?: string;
  SeriesName?: string;
  SeriesId?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  ProductionYear?: number;
  Overview?: string;
  RunTimeTicks?: number;
  MediaStreams?: RawMediaStream[];
  ImageTags?: { Primary?: string; Backdrop?: string };
  BackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  ParentBackdropImageTags?: string[];
  UserData?: {
    PlaybackPositionTicks?: number;
    PlayedPercentage?: number;
  };
}

export interface RawJellyfinSession {
  Id?: string;
  DeviceId?: string;
  DeviceName?: string;
  Client?: string;
  UserName?: string;
  UserId?: string;
  SupportsRemoteControl?: boolean;
  SupportedCommands?: string[];
  IsActive?: boolean;
  NowPlayingItem?: RawJellyfinItem;
  PlayState?: {
    PositionTicks?: number;
    CanSeek?: boolean;
    IsPaused?: boolean;
    IsMuted?: boolean;
    VolumeLevel?: number;
    AudioStreamIndex?: number;
    SubtitleStreamIndex?: number;
    PlayMethod?: string;
  };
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

export class JellyfinError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 502
  ) {
    super(message);
    this.name = 'JellyfinError';
  }
}

export function getJellyfinConfig() {
  const nasIp = process.env.NAS_IP || '192.168.1.212';
  const baseUrl = (process.env.JELLYFIN_URL || `http://${nasIp}:8096`).replace(/\/+$/, '');
  const apiKey = (process.env.JELLYFIN_API_KEY || '').trim();
  const userHint = (process.env.JELLYFIN_USER_ID || '').trim();
  return { baseUrl, apiKey, userHint };
}

function buildImageProxyUrl(itemId: string | undefined, type: 'Primary' | 'Backdrop'): string | null {
  if (!itemId) return null;
  return `/_cc/api/jellyfin/image/${encodeURIComponent(itemId)}/${type}`;
}

function formatEpisodeSubtitle(item: RawJellyfinItem): string {
  if (item.Type === 'Episode' && item.SeriesName) {
    const s = item.ParentIndexNumber != null ? `S${String(item.ParentIndexNumber).padStart(2, '0')}` : '';
    const e = item.IndexNumber != null ? `E${String(item.IndexNumber).padStart(2, '0')}` : '';
    const code = `${s}${e}`;
    return code ? `${item.SeriesName} • ${code}` : item.SeriesName;
  }
  if (item.ProductionYear) return String(item.ProductionYear);
  return item.Type ?? 'Media';
}

export function formatVideoBadge(streams?: RawMediaStream[]): string | null {
  const video = streams?.find((s) => s.Type === 'Video');
  if (!video) return null;
  const w = video.Width ?? 0;
  const h = video.Height ?? 0;
  let res = '';
  if (w >= 3800 || h >= 2100) res = '4K';
  else if (w >= 1900 || h >= 1060) res = '1080p';
  else if (w >= 1260 || h >= 700) res = '720p';
  else if (h > 0) res = `${h}p`;

  const range = video.VideoRangeType || video.VideoRange;
  const hdr = range && range.toUpperCase() !== 'SDR' ? range.toUpperCase() : '';
  return [res, hdr].filter(Boolean).join(' ') || null;
}

export function formatAudioBadge(
  streams?: RawMediaStream[],
  activeIndex?: number | null
): string | null {
  const audioStreams = (streams ?? []).filter((s) => s.Type === 'Audio');
  if (audioStreams.length === 0) return null;
  const active =
    (activeIndex != null ? audioStreams.find((s) => s.Index === activeIndex) : undefined) ??
    audioStreams.find((s) => s.IsDefault) ??
    audioStreams[0];
  if (!active) return null;

  const title = active.DisplayTitle ?? active.Title ?? '';
  if (/atmos/i.test(title)) return 'DOLBY ATMOS';
  const codec = (active.Codec ?? '').toUpperCase();
  const layout =
    active.ChannelLayout ||
    (active.Channels === 8 ? '7.1' : active.Channels === 6 ? '5.1' : active.Channels === 2 ? '2.0' : '');
  return [codec, layout].filter(Boolean).join(' ') || title || null;
}

function extractStreams(streams: RawMediaStream[] | undefined, type: 'Audio' | 'Subtitle'): MediaTrackOption[] {
  return (streams ?? [])
    .filter((s) => s.Type === type && typeof s.Index === 'number')
    .map((s) => ({
      index: s.Index as number,
      label: s.DisplayTitle || s.Title || `${s.Language ?? 'Unknown'} (${s.Codec ?? type})`,
      language: s.Language ?? '',
      codec: (s.Codec ?? '').toUpperCase()
    }));
}

export function normalizeJellyfinSessions(rawSessions: RawJellyfinSession[]): JellyfinSession[] {
  return rawSessions
    .filter((s) => Boolean(s.Id && (s.DeviceName || s.Client)))
    .map((s): JellyfinSession => {
      const item = s.NowPlayingItem;
      const play = s.PlayState;
      let nowPlaying: JellyfinNowPlaying | null = null;

      if (item && item.Id) {
        const posterSource = item.Type === 'Episode' && !item.ImageTags?.Primary && item.SeriesId ? item.SeriesId : item.Id;
        const backdropSource =
          (item.BackdropImageTags?.length ? item.Id : undefined) ??
          item.ParentBackdropItemId ??
          item.SeriesId ??
          item.Id;

        const audioIndex = play?.AudioStreamIndex ?? null;
        nowPlaying = {
          itemId: item.Id,
          title: item.Name ?? 'Unknown Title',
          subtitle: formatEpisodeSubtitle(item),
          mediaType: item.Type ?? 'Video',
          year: item.ProductionYear ?? null,
          posterUrl: buildImageProxyUrl(posterSource, 'Primary'),
          backdropUrl: buildImageProxyUrl(backdropSource, 'Backdrop'),
          positionTicks: play?.PositionTicks ?? 0,
          runTimeTicks: item.RunTimeTicks ?? 0,
          isPaused: Boolean(play?.IsPaused),
          isMuted: Boolean(play?.IsMuted),
          volumeLevel: typeof play?.VolumeLevel === 'number' ? play.VolumeLevel : 100,
          canSeek: play?.CanSeek ?? true,
          playMethod: play?.PlayMethod ?? 'DirectPlay',
          videoBadge: formatVideoBadge(item.MediaStreams),
          audioBadge: formatAudioBadge(item.MediaStreams, audioIndex),
          audioStreams: extractStreams(item.MediaStreams, 'Audio'),
          subtitleStreams: extractStreams(item.MediaStreams, 'Subtitle'),
          activeAudioIndex: audioIndex,
          activeSubtitleIndex: play?.SubtitleStreamIndex ?? -1
        };
      }

      return {
        id: s.Id as string,
        deviceId: s.DeviceId ?? (s.Id as string),
        deviceName: s.DeviceName ?? s.Client ?? 'Jellyfin Client',
        client: s.Client ?? 'Unknown',
        userName: s.UserName ?? '',
        supportsRemoteControl: Boolean(s.SupportsRemoteControl),
        supportedCommands: Array.isArray(s.SupportedCommands) ? s.SupportedCommands : [],
        isActive: Boolean(s.IsActive || nowPlaying),
        nowPlaying
      };
    })
    .sort((a, b) => {
      if (Boolean(a.nowPlaying) !== Boolean(b.nowPlaying)) return a.nowPlaying ? -1 : 1;
      if (a.supportsRemoteControl !== b.supportsRemoteControl) return a.supportsRemoteControl ? -1 : 1;
      return a.deviceName.localeCompare(b.deviceName, undefined, { sensitivity: 'base' });
    });
}

export function normalizeCarouselItems(rawItems: RawJellyfinItem[]): JellyfinCarouselItem[] {
  return rawItems
    .filter((item) => Boolean(item.Id && item.Name))
    .map((item) => {
      const resumeTicks = item.UserData?.PlaybackPositionTicks ?? 0;
      const runTimeTicks = item.RunTimeTicks ?? 0;
      const progressPct =
        item.UserData?.PlayedPercentage ??
        (runTimeTicks > 0 ? Math.min(100, Math.round((resumeTicks / runTimeTicks) * 100)) : 0);

      const posterId =
        item.ImageTags?.Primary ? item.Id : item.SeriesId || item.ParentBackdropItemId || item.Id;
      const backdropId =
        item.BackdropImageTags?.length ? item.Id : item.ParentBackdropItemId || item.SeriesId || item.Id;

      return {
        id: item.Id as string,
        title: item.Name as string,
        subtitle: formatEpisodeSubtitle(item),
        mediaType: item.Type ?? 'Video',
        year: item.ProductionYear ?? null,
        overview: (item.Overview ?? '').trim(),
        posterUrl: buildImageProxyUrl(posterId, 'Primary'),
        backdropUrl: buildImageProxyUrl(backdropId, 'Backdrop'),
        resumeTicks,
        runTimeTicks,
        progressPct
      };
    });
}

let cachedUser: { hint: string; baseUrl: string; userId: string; expiresAt: number } | null = null;

async function jellyfinFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { baseUrl, apiKey } = getJellyfinConfig();
  if (!apiKey) {
    throw new JellyfinError('JELLYFIN_API_KEY is not configured in .env', 503);
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `MediaBrowser Token="${apiKey}"`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(6000)
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new JellyfinError(
      `Jellyfin API ${path} failed (${res.status}): ${body || res.statusText}`,
      res.status >= 400 && res.status < 500 ? res.status : 502
    );
  }
  return res;
}

async function resolveJellyfinUserId(): Promise<string> {
  const { baseUrl, userHint } = getJellyfinConfig();
  if (cachedUser && cachedUser.baseUrl === baseUrl && cachedUser.hint === userHint && Date.now() < cachedUser.expiresAt) {
    return cachedUser.userId;
  }

  const res = await jellyfinFetch('/Users');
  const users = (await res.json()) as Array<{
    Id?: string;
    Name?: string;
    Policy?: { IsAdministrator?: boolean };
  }>;

  const matched =
    (userHint
      ? users.find(
          (u) =>
            u.Id === userHint || (u.Name && u.Name.toLowerCase() === userHint.toLowerCase())
        )
      : undefined) ??
    users.find((u) => u.Policy?.IsAdministrator) ??
    users[0];

  if (!matched?.Id) {
    throw new JellyfinError('No Jellyfin user found for JELLYFIN_USER_ID', 404);
  }

  cachedUser = {
    hint: userHint,
    baseUrl,
    userId: matched.Id,
    expiresAt: Date.now() + 5 * 60_000
  };
  return matched.Id;
}

export async function getJellyfinState(): Promise<JellyfinStateResponse> {
  const { baseUrl, apiKey } = getJellyfinConfig();
  const fetchedAt = new Date().toISOString();

  if (!apiKey) {
    return {
      configured: false,
      connected: false,
      serverUrl: baseUrl,
      error: 'JELLYFIN_API_KEY is not set in .env',
      fetchedAt,
      sessions: [],
      carousels: { continueWatching: [], nextUp: [], recentlyAdded: [] }
    };
  }

  try {
    const userId = await resolveJellyfinUserId();
    const [sessionsRes, resumeRes, nextUpRes, latestRes] = await Promise.all([
      jellyfinFetch('/Sessions'),
      jellyfinFetch(
        `/Users/${userId}/Items/Resume?Limit=15&Recursive=true&Fields=PrimaryImageAspectRatio,Overview&MediaTypes=Video`
      ),
      jellyfinFetch(`/Shows/NextUp?UserId=${userId}&Limit=15&Fields=PrimaryImageAspectRatio,Overview`),
      jellyfinFetch(
        `/Users/${userId}/Items/Latest?Limit=15&Fields=PrimaryImageAspectRatio,Overview&IncludeItemTypes=Movie,Episode`
      )
    ]);

    const sessionsRaw = (await sessionsRes.json()) as RawJellyfinSession[];
    const resumeRaw = ((await resumeRes.json()) as { Items?: RawJellyfinItem[] }).Items ?? [];
    const nextUpRaw = ((await nextUpRes.json()) as { Items?: RawJellyfinItem[] }).Items ?? [];
    const latestJson = await latestRes.json();
    const latestRaw = Array.isArray(latestJson)
      ? (latestJson as RawJellyfinItem[])
      : ((latestJson as { Items?: RawJellyfinItem[] }).Items ?? []);

    return {
      configured: true,
      connected: true,
      serverUrl: baseUrl,
      fetchedAt,
      sessions: normalizeJellyfinSessions(sessionsRaw),
      carousels: {
        continueWatching: normalizeCarouselItems(resumeRaw),
        nextUp: normalizeCarouselItems(nextUpRaw),
        recentlyAdded: normalizeCarouselItems(latestRaw)
      }
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      serverUrl: baseUrl,
      error: err instanceof Error ? err.message : 'Unable to reach Jellyfin server',
      fetchedAt,
      sessions: [],
      carousels: { continueWatching: [], nextUp: [], recentlyAdded: [] }
    };
  }
}

export async function proxyJellyfinImage(
  itemId: string,
  imageType: 'Primary' | 'Backdrop'
): Promise<Response> {
  const maxWidth = imageType === 'Backdrop' ? 960 : 420;
  const upstream = await jellyfinFetch(
    `/Items/${encodeURIComponent(itemId)}/Images/${imageType}?maxWidth=${maxWidth}&quality=85`
  );
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': upstream.headers.get('Content-Type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=3600'
    }
  });
}

export async function sendJellyfinTransport(
  sessionId: string,
  action: 'playPause' | 'stop' | 'seek' | 'previous' | 'next',
  seekPositionTicks?: number
): Promise<void> {
  const encodedId = encodeURIComponent(sessionId);
  const commandMap: Record<typeof action, string> = {
    playPause: 'PlayPause',
    stop: 'Stop',
    seek: 'Seek',
    previous: 'PreviousTrack',
    next: 'NextTrack'
  };
  const cmd = commandMap[action];
  const query =
    action === 'seek' && typeof seekPositionTicks === 'number'
      ? `?SeekPositionTicks=${Math.max(0, Math.floor(seekPositionTicks))}`
      : '';
  await jellyfinFetch(`/Sessions/${encodedId}/Playing/${cmd}${query}`, { method: 'POST' });
}

export async function sendJellyfinCommand(
  sessionId: string,
  name: 'SetVolume' | 'ToggleMute' | 'SetAudioStreamIndex' | 'SetSubtitleStreamIndex',
  args: Record<string, string | number> = {}
): Promise<void> {
  const encodedId = encodeURIComponent(sessionId);
  const stringArgs: Record<string, string> = {};
  for (const [k, v] of Object.entries(args)) {
    stringArgs[k] = String(v);
  }
  await jellyfinFetch(`/Sessions/${encodedId}/Command`, {
    method: 'POST',
    body: JSON.stringify({ Name: name, Arguments: stringArgs })
  });
}

export async function castJellyfinItem(
  sessionId: string,
  itemId: string,
  startPositionTicks: number = 0
): Promise<void> {
  const encodedSession = encodeURIComponent(sessionId);
  const params = new URLSearchParams({
    ItemIds: itemId,
    PlayCommand: 'PlayNow',
    StartPositionTicks: String(Math.max(0, Math.floor(startPositionTicks)))
  });
  await jellyfinFetch(`/Sessions/${encodedSession}/Playing?${params.toString()}`, {
    method: 'POST'
  });
}
