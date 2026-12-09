<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    JellyfinCarouselItem,
    JellyfinSession,
    JellyfinStateResponse
  } from '../types';

  const TICKS_PER_SEC = 10_000_000;

  interface Props {
    stateData: JellyfinStateResponse | null;
    loading: boolean;
    onRefresh: () => Promise<void>;
    onToast: (msg: string) => void;
  }

  let { stateData, loading, onRefresh, onToast }: Props = $props();

  let selectedSessionId = $state<string | null>(null);
  let scrubbingTicks = $state<number | null>(null);
  let localPositionTicks = $state(0);
  let localVolume = $state(100);
  let draggingVolume = $state(false);
  let pendingCastItem = $state<JellyfinCarouselItem | null>(null);
  let busyAction = $state(false);

  let sessions = $derived(stateData?.sessions ?? []);

  // Keep selected device valid; auto-pick playing or first remote-controllable device
  $effect(() => {
    if (sessions.length === 0) {
      selectedSessionId = null;
      return;
    }
    const existing = sessions.find((s) => s.id === selectedSessionId);
    if (existing) return;
    const playing = sessions.find((s) => s.nowPlaying && s.supportsRemoteControl);
    const controllable = sessions.find((s) => s.supportsRemoteControl);
    selectedSessionId = (playing ?? controllable ?? sessions[0]).id;
  });

  let selectedSession = $derived<JellyfinSession | null>(
    sessions.find((s) => s.id === selectedSessionId) ?? null
  );

  // Show selected device's playback if playing, otherwise surface any active network playback
  let playbackSession = $derived<JellyfinSession | null>(
    selectedSession?.nowPlaying
      ? selectedSession
      : sessions.find((s) => s.nowPlaying) ?? null
  );

  let nowPlaying = $derived(playbackSession?.nowPlaying ?? null);

  $effect(() => {
    if (nowPlaying && scrubbingTicks === null) {
      localPositionTicks = nowPlaying.positionTicks;
    }
    if (nowPlaying && !draggingVolume) {
      localVolume = Math.round(nowPlaying.volumeLevel);
    }
  });

  onMount(() => {
    const timer = setInterval(() => {
      if (nowPlaying && !nowPlaying.isPaused && scrubbingTicks === null) {
        const next = localPositionTicks + TICKS_PER_SEC;
        localPositionTicks =
          nowPlaying.runTimeTicks > 0 ? Math.min(nowPlaying.runTimeTicks, next) : next;
      }
    }, 1000);
    return () => clearInterval(timer);
  });

  function formatTicks(ticks: number): string {
    const totalSec = Math.max(0, Math.floor(ticks / TICKS_PER_SEC));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  async function postTransport(
    sessionId: string,
    action: 'playPause' | 'stop' | 'seek' | 'previous' | 'next',
    seekPositionTicks?: number
  ) {
    busyAction = true;
    try {
      const res = await fetch(
        `/_cc/api/jellyfin/sessions/${encodeURIComponent(sessionId)}/transport`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, seekPositionTicks })
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Command failed (${res.status})`);
      } else {
        await onRefresh();
      }
    } finally {
      busyAction = false;
    }
  }

  async function postCommand(
    sessionId: string,
    name: 'SetVolume' | 'ToggleMute' | 'SetAudioStreamIndex' | 'SetSubtitleStreamIndex',
    args: Record<string, string | number> = {}
  ) {
    busyAction = true;
    try {
      const res = await fetch(
        `/_cc/api/jellyfin/sessions/${encodeURIComponent(sessionId)}/command`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, args })
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Command failed (${res.status})`);
      } else {
        await onRefresh();
      }
    } finally {
      busyAction = false;
    }
  }

  async function confirmCast(item: JellyfinCarouselItem, startTicks: number) {
    if (!selectedSession) {
      onToast('SELECT A TARGET JELLYFIN DEVICE FIRST');
      return;
    }
    busyAction = true;
    try {
      const res = await fetch(
        `/_cc/api/jellyfin/sessions/${encodeURIComponent(selectedSession.id)}/cast`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId: item.id, startPositionTicks: startTicks })
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Cast failed (${res.status})`);
      } else {
        onToast(`CASTING "${item.title}" -> ${selectedSession.deviceName}`);
        pendingCastItem = null;
        await onRefresh();
      }
    } finally {
      busyAction = false;
    }
  }

  function skipSeconds(deltaSeconds: number) {
    if (!playbackSession || !nowPlaying) return;
    const target = Math.max(
      0,
      Math.min(
        nowPlaying.runTimeTicks || Number.MAX_SAFE_INTEGER,
        localPositionTicks + deltaSeconds * TICKS_PER_SEC
      )
    );
    localPositionTicks = target;
    void postTransport(playbackSession.id, 'seek', target);
  }

  function handleSeekCommit() {
    if (!playbackSession || scrubbingTicks === null) return;
    const target = scrubbingTicks;
    localPositionTicks = target;
    scrubbingTicks = null;
    void postTransport(playbackSession.id, 'seek', target);
  }

  function handleVolumeCommit() {
    if (!playbackSession) return;
    draggingVolume = false;
    void postCommand(playbackSession.id, 'SetVolume', { Volume: localVolume });
  }

  let carousels = $derived([
    {
      id: 'resume',
      title: 'CONTINUE_WATCHING',
      items: stateData?.carousels.continueWatching ?? []
    },
    {
      id: 'nextup',
      title: 'NEXT_UP',
      items: stateData?.carousels.nextUp ?? []
    },
    {
      id: 'latest',
      title: 'RECENTLY_ADDED',
      items: stateData?.carousels.recentlyAdded ?? []
    }
  ]);
</script>

<section class="deck-panel">
  <header class="panel-head">
    <div>
      <span class="panel-kicker">// 01_OPTICAL_CAST</span>
      <h2>JELLYFIN REMOTE DECK</h2>
    </div>
    <span class="conn-pill" class:ok={stateData?.connected} class:bad={stateData && !stateData.connected}>
      {#if !stateData}
        CONNECTING...
      {:else if !stateData.configured}
        UNCONFIGURED
      {:else if stateData.connected}
        ONLINE // {sessions.length} SESSIONS
      {:else}
        OFFLINE
      {/if}
    </span>
  </header>

  {#if stateData && !stateData.connected}
    <div class="notice-box">
      <strong>JELLYFIN STATUS:</strong> {stateData.error || 'Unable to reach Jellyfin'}
    </div>
  {/if}

  <!-- Target Playback Device Picker -->
  <div class="sub-block">
    <div class="sub-label">TARGET PLAYBACK DEVICE</div>
    {#if loading && !stateData}
      <div class="muted-note">SCANNING NETWORK CLIENTS...</div>
    {:else if sessions.length === 0}
      <div class="muted-note">
        NO ACTIVE JELLYFIN CLIENT SESSIONS DETECTED. OPEN JELLYFIN ON A TV, CONSOLE, OR BROWSER.
      </div>
    {:else}
      <div class="device-picker">
        {#each sessions as session (session.id)}
          <button
            type="button"
            class="target-card"
            class:selected={selectedSessionId === session.id}
            class:playing={Boolean(session.nowPlaying)}
            onclick={() => (selectedSessionId = session.id)}
          >
            <div class="target-top">
              <span class="target-dot" class:live={Boolean(session.nowPlaying)}></span>
              <strong>{session.deviceName}</strong>
            </div>
            <div class="target-meta">
              <span>{session.client}</span>
              <span class="target-state">
                {#if session.nowPlaying}
                  {session.nowPlaying.isPaused ? 'PAUSED' : 'PLAYING'}
                {:else if session.supportsRemoteControl}
                  IDLE
                {:else}
                  VIEW_ONLY
                {/if}
              </span>
            </div>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <!-- Live "Now Playing" Control Deck -->
  {#if playbackSession && nowPlaying}
    {@const activeTicks = scrubbingTicks ?? localPositionTicks}
    {@const totalTicks = nowPlaying.runTimeTicks || 1}
    <div
      class="now-playing"
      style={nowPlaying.backdropUrl
        ? `--backdrop-url: url('${nowPlaying.backdropUrl}')`
        : undefined}
    >
      <div class="np-scrim">
        <div class="np-top">
          {#if nowPlaying.posterUrl}
            <img class="np-poster" src={nowPlaying.posterUrl} alt={nowPlaying.title} />
          {/if}
          <div class="np-info">
            <span class="np-device-tag">
              NOW PLAYING ON {playbackSession.deviceName.toUpperCase()}
            </span>
            <h3>{nowPlaying.title}</h3>
            <p class="np-subtitle">{nowPlaying.subtitle}</p>
            <div class="np-badges">
              {#if nowPlaying.videoBadge}
                <span class="np-badge yellow">{nowPlaying.videoBadge}</span>
              {/if}
              <span class="np-badge cyan">{nowPlaying.playMethod.toUpperCase()}</span>
              {#if nowPlaying.audioBadge}
                <span class="np-badge">{nowPlaying.audioBadge}</span>
              {/if}
            </div>
          </div>
        </div>

        <!-- Scrubbable Progress Bar -->
        <div class="scrub-wrap">
          <input
            type="range"
            class="scrub-slider"
            min="0"
            max={totalTicks}
            value={Math.min(activeTicks, totalTicks)}
            disabled={!nowPlaying.canSeek}
            aria-label="Playback position"
            oninput={(e) => (scrubbingTicks = Number((e.target as HTMLInputElement).value))}
            onchange={handleSeekCommit}
          />
          <div class="scrub-times">
            <span>{formatTicks(activeTicks)}</span>
            <span>{formatTicks(nowPlaying.runTimeTicks)}</span>
          </div>
        </div>

        <!-- Touch Transport Controls -->
        <div class="transport-row">
          <button
            type="button"
            class="t-btn"
            disabled={busyAction}
            onclick={() => postTransport(playbackSession.id, 'previous')}
            title="Previous"
          >
            ⏮
          </button>
          <button
            type="button"
            class="t-btn"
            disabled={busyAction || !nowPlaying.canSeek}
            onclick={() => skipSeconds(-30)}
          >
            -30S
          </button>
          <button
            type="button"
            class="t-btn primary"
            disabled={busyAction}
            onclick={() => postTransport(playbackSession.id, 'playPause')}
          >
            {nowPlaying.isPaused ? '▶ PLAY' : '⏸ PAUSE'}
          </button>
          <button
            type="button"
            class="t-btn danger"
            disabled={busyAction}
            onclick={() => postTransport(playbackSession.id, 'stop')}
          >
            ■ STOP
          </button>
          <button
            type="button"
            class="t-btn"
            disabled={busyAction || !nowPlaying.canSeek}
            onclick={() => skipSeconds(30)}
          >
            +30S
          </button>
          <button
            type="button"
            class="t-btn"
            disabled={busyAction}
            onclick={() => postTransport(playbackSession.id, 'next')}
            title="Next"
          >
            ⏭
          </button>
        </div>

        <!-- Volume & Track Switchers -->
        <div class="controls-lower">
          <div class="volume-box">
            <button
              type="button"
              class="mute-btn"
              class:muted={nowPlaying.isMuted}
              onclick={() => postCommand(playbackSession.id, 'ToggleMute')}
            >
              {nowPlaying.isMuted ? '🔇 MUTED' : `🔊 ${localVolume}%`}
            </button>
            <input
              type="range"
              class="vol-slider"
              min="0"
              max="100"
              value={localVolume}
              aria-label="Volume"
              oninput={(e) => {
                draggingVolume = true;
                localVolume = Number((e.target as HTMLInputElement).value);
              }}
              onchange={handleVolumeCommit}
            />
          </div>

          <div class="track-grid">
            <label class="track-select">
              <span>AUDIO_STREAM</span>
              <select
                value={nowPlaying.activeAudioIndex ?? ''}
                disabled={nowPlaying.audioStreams.length === 0}
                onchange={(e) =>
                  postCommand(playbackSession.id, 'SetAudioStreamIndex', {
                    Index: Number((e.target as HTMLSelectElement).value)
                  })}
              >
                {#if nowPlaying.audioStreams.length === 0}
                  <option value="">Default</option>
                {/if}
                {#each nowPlaying.audioStreams as stream}
                  <option value={stream.index}>{stream.label}</option>
                {/each}
              </select>
            </label>

            <label class="track-select">
              <span>SUBTITLES</span>
              <select
                value={nowPlaying.activeSubtitleIndex ?? -1}
                onchange={(e) =>
                  postCommand(playbackSession.id, 'SetSubtitleStreamIndex', {
                    Index: Number((e.target as HTMLSelectElement).value)
                  })}
              >
                <option value={-1}>Off</option>
                {#each nowPlaying.subtitleStreams as stream}
                  <option value={stream.index}>{stream.label}</option>
                {/each}
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- Quick-Launch Library Carousels -->
  <div class="carousels-stack">
    {#each carousels as row (row.id)}
      <div class="carousel-block">
        <div class="sub-label">{row.title}</div>
        {#if row.items.length === 0}
          <div class="muted-note">NO ITEMS AVAILABLE IN {row.title}.</div>
        {:else}
          <div class="carousel-track">
            {#each row.items as item (item.id)}
              <button
                type="button"
                class="media-card"
                onclick={() => (pendingCastItem = item)}
              >
                <div class="poster-wrap">
                  {#if item.posterUrl}
                    <img src={item.posterUrl} alt={item.title} loading="lazy" />
                  {:else}
                    <div class="poster-fallback">{item.mediaType}</div>
                  {/if}
                  {#if item.progressPct > 0}
                    <div class="poster-progress">
                      <span style={`width: ${item.progressPct}%`}></span>
                    </div>
                  {/if}
                </div>
                <div class="media-meta">
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </div>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </div>
</section>

<!-- Cast Confirmation Modal -->
{#if pendingCastItem}
  <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="Confirm cast playback">
    <button
      type="button"
      class="modal-scrim"
      aria-label="Close modal"
      onclick={() => (pendingCastItem = null)}
    ></button>
    <div class="modal-card">
      <div class="modal-head">
        <span>CONFIRM_CAST // PLAYBACK_TARGET</span>
        <button type="button" class="close-x" onclick={() => (pendingCastItem = null)}>✕</button>
      </div>

      <div class="modal-body">
        {#if pendingCastItem.posterUrl}
          <img class="modal-poster" src={pendingCastItem.posterUrl} alt={pendingCastItem.title} />
        {/if}
        <div class="modal-copy">
          <h3>{pendingCastItem.title}</h3>
          <span class="modal-sub">{pendingCastItem.subtitle}</span>
          {#if pendingCastItem.overview}
            <p>{pendingCastItem.overview}</p>
          {/if}
          <div class="target-banner">
            TARGET SCREEN:
            <strong>{selectedSession ? selectedSession.deviceName : 'NONE SELECTED'}</strong>
          </div>
        </div>
      </div>

      <div class="modal-actions">
        {#if pendingCastItem.resumeTicks > 0}
          <button
            type="button"
            class="btn btn-primary"
            disabled={!selectedSession || busyAction}
            onclick={() => pendingCastItem && confirmCast(pendingCastItem, pendingCastItem.resumeTicks)}
          >
            ▶ RESUME ({formatTicks(pendingCastItem.resumeTicks)})
          </button>
        {/if}
        <button
          type="button"
          class="btn"
          class:btn-primary={pendingCastItem.resumeTicks === 0}
          class:btn-secondary={pendingCastItem.resumeTicks > 0}
          disabled={!selectedSession || busyAction}
          onclick={() => pendingCastItem && confirmCast(pendingCastItem, 0)}
        >
          {pendingCastItem.resumeTicks > 0 ? 'PLAY FROM START' : '▶ CAST NOW'}
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          onclick={() => (pendingCastItem = null)}
        >
          CANCEL
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .deck-panel {
    background: var(--cp-card-bg);
    border: 1px solid var(--border-subtle);
    border-top: 3px solid var(--cp-yellow);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    border-bottom: 1px dashed var(--border-subtle);
    padding-bottom: 0.8rem;
  }

  .panel-kicker {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--cp-cyan);
    display: block;
  }

  .panel-head h2 {
    font-size: 1.25rem;
    letter-spacing: 0.08em;
    color: var(--cp-yellow);
  }

  .conn-pill {
    font-family: var(--font-mono);
    font-size: 0.74rem;
    padding: 0.3rem 0.65rem;
    border: 1px solid var(--border-subtle);
    color: var(--text-muted);
    background: rgba(0, 0, 0, 0.7);
  }

  .conn-pill.ok {
    border-color: var(--cp-cyan);
    color: var(--cp-cyan);
  }

  .conn-pill.bad {
    border-color: var(--cp-red);
    color: #ff6b91;
  }

  .notice-box {
    background: rgba(136, 4, 37, 0.22);
    border: 1px solid var(--cp-red);
    padding: 0.85rem 1rem;
    font-family: var(--font-mono);
    font-size: 0.8rem;
    color: var(--text-muted);
  }

  .sub-block,
  .carousel-block {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .sub-label {
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--cp-cyan);
    letter-spacing: 0.08em;
  }

  .muted-note {
    font-family: var(--font-mono);
    font-size: 0.78rem;
    color: var(--text-dim);
    padding: 0.65rem 0.8rem;
    border: 1px dashed rgba(85, 234, 212, 0.16);
  }

  .device-picker {
    display: flex;
    gap: 0.65rem;
    overflow-x: auto;
    padding-bottom: 0.25rem;
    -webkit-overflow-scrolling: touch;
  }

  .target-card {
    min-height: 60px;
    min-width: 175px;
    padding: 0.6rem 0.85rem;
    background: rgba(0, 6, 14, 0.88);
    border: 1px solid rgba(85, 234, 212, 0.22);
    color: var(--text-main);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.35rem;
    text-align: left;
    cursor: pointer;
    flex-shrink: 0;
    clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px));
  }

  .target-card.selected {
    border-color: var(--cp-yellow);
    background: rgba(243, 230, 0, 0.12);
    box-shadow: 0 0 14px rgba(243, 230, 0, 0.22);
  }

  .target-top {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .target-dot {
    width: 8px;
    height: 8px;
    background: var(--text-dim);
    border-radius: 50%;
  }

  .target-dot.live {
    background: var(--cp-cyan);
    box-shadow: 0 0 8px var(--cp-cyan);
  }

  .target-meta {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--text-muted);
  }

  .target-state {
    color: var(--cp-yellow);
  }

  .now-playing {
    background-image: var(--backdrop-url);
    background-size: cover;
    background-position: center;
    border: 1px solid var(--cp-cyan);
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
    overflow: hidden;
  }

  .np-scrim {
    background: linear-gradient(135deg, rgba(2, 6, 14, 0.94), rgba(5, 11, 22, 0.88));
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .np-top {
    display: flex;
    gap: 0.9rem;
    align-items: flex-start;
  }

  .np-poster {
    width: 78px;
    aspect-ratio: 2 / 3;
    object-fit: cover;
    border: 1px solid var(--cp-yellow);
    flex-shrink: 0;
  }

  .np-info {
    min-width: 0;
    flex: 1;
  }

  .np-device-tag {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--cp-cyan);
    letter-spacing: 0.08em;
  }

  .np-info h3 {
    font-size: 1.2rem;
    margin: 0.15rem 0;
    color: #ffffff;
  }

  .np-subtitle {
    font-family: var(--font-mono);
    font-size: 0.8rem;
    color: var(--text-muted);
    margin-bottom: 0.5rem;
  }

  .np-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .np-badge {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    padding: 0.18rem 0.48rem;
    background: rgba(0, 0, 0, 0.75);
    border: 1px solid rgba(255, 255, 255, 0.2);
    color: var(--text-muted);
  }

  .np-badge.yellow {
    border-color: var(--cp-yellow);
    color: var(--cp-yellow);
  }

  .np-badge.cyan {
    border-color: var(--cp-cyan);
    color: var(--cp-cyan);
  }

  .scrub-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .scrub-slider,
  .vol-slider {
    width: 100%;
    min-height: 36px;
    accent-color: var(--cp-yellow);
    cursor: pointer;
  }

  .scrub-times {
    display: flex;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 0.74rem;
    color: var(--text-muted);
  }

  .transport-row {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.45rem;
  }

  .t-btn {
    min-height: 48px;
    background: rgba(0, 6, 14, 0.9);
    border: 1px solid rgba(85, 234, 212, 0.3);
    color: var(--text-main);
    font-family: var(--font-mono);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
  }

  .t-btn.primary {
    background: var(--cp-yellow);
    color: #000000;
    border-color: var(--cp-yellow);
  }

  .t-btn.danger {
    border-color: var(--cp-red);
    color: #ff6b91;
  }

  .t-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .controls-lower {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .volume-box {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .mute-btn {
    min-height: 44px;
    min-width: 108px;
    padding: 0 0.7rem;
    background: rgba(0, 6, 14, 0.9);
    border: 1px solid rgba(85, 234, 212, 0.3);
    color: var(--cp-cyan);
    font-family: var(--font-mono);
    font-size: 0.76rem;
    cursor: pointer;
  }

  .mute-btn.muted {
    border-color: var(--cp-red);
    color: #ff6b91;
  }

  .track-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.65rem;
  }

  .track-select {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .track-select span {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--text-dim);
  }

  .track-select select {
    min-height: 44px;
    background: rgba(0, 6, 14, 0.95);
    border: 1px solid rgba(85, 234, 212, 0.28);
    color: var(--text-main);
    padding: 0.35rem 0.55rem;
    font-family: var(--font-mono);
    font-size: 0.78rem;
  }

  .carousels-stack {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  .carousel-track {
    display: flex;
    gap: 0.75rem;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    padding-bottom: 0.35rem;
    -webkit-overflow-scrolling: touch;
  }

  .media-card {
    width: 132px;
    flex-shrink: 0;
    scroll-snap-align: start;
    background: rgba(0, 6, 14, 0.85);
    border: 1px solid rgba(85, 234, 212, 0.18);
    color: var(--text-main);
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    transition: var(--transition);
  }

  .media-card:hover {
    border-color: var(--cp-yellow);
    transform: translateY(-2px);
  }

  .poster-wrap {
    position: relative;
    width: 100%;
    aspect-ratio: 2 / 3;
    background: #020814;
  }

  .poster-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .poster-fallback {
    height: 100%;
    display: grid;
    place-items: center;
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--text-dim);
  }

  .poster-progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 4px;
    background: rgba(0, 0, 0, 0.7);
  }

  .poster-progress span {
    display: block;
    height: 100%;
    background: var(--cp-yellow);
  }

  .media-meta {
    padding: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .media-meta strong {
    font-size: 0.84rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .media-meta small {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 1050;
    display: grid;
    place-items: center;
    padding: 1rem;
  }

  .modal-scrim {
    position: fixed;
    inset: 0;
    background: rgba(0, 4, 10, 0.76);
    backdrop-filter: blur(4px);
    border: none;
  }

  .modal-card {
    position: relative;
    z-index: 1;
    width: min(560px, 100%);
    background: rgba(6, 10, 20, 0.98);
    border: 1px solid var(--cp-cyan);
    border-top: 3px solid var(--cp-yellow);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
  }

  .modal-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: var(--font-mono);
    font-size: 0.78rem;
    color: var(--cp-cyan);
  }

  .close-x {
    min-width: 40px;
    min-height: 40px;
    background: transparent;
    border: 1px solid var(--border-subtle);
    color: var(--text-main);
    cursor: pointer;
  }

  .modal-body {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .modal-poster {
    width: 105px;
    aspect-ratio: 2 / 3;
    object-fit: cover;
    border: 1px solid var(--cp-yellow);
    flex-shrink: 0;
  }

  .modal-copy h3 {
    font-size: 1.3rem;
    color: #ffffff;
  }

  .modal-sub {
    display: block;
    font-family: var(--font-mono);
    font-size: 0.78rem;
    color: var(--cp-yellow);
    margin-bottom: 0.5rem;
  }

  .modal-copy p {
    font-size: 0.85rem;
    color: var(--text-muted);
    display: -webkit-box;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin-bottom: 0.65rem;
  }

  .target-banner {
    font-family: var(--font-mono);
    font-size: 0.76rem;
    color: var(--cp-cyan);
  }

  .modal-actions {
    display: flex;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  @media (max-width: 560px) {
    .transport-row {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .track-grid {
      grid-template-columns: 1fr;
    }
    .modal-body {
      flex-direction: column;
    }
  }
</style>
