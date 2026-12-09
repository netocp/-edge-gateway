<script lang="ts">
  import type { QbitStateResponse, QbitTorrentItem } from '../types';

  type TorrentFilter = 'all' | 'active' | 'downloading' | 'seeding' | 'paused';

  interface Props {
    stateData: QbitStateResponse | null;
    loading: boolean;
    onRefresh: () => Promise<void>;
    onToast: (msg: string) => void;
  }

  let { stateData, loading, onRefresh, onToast }: Props = $props();

  let filter = $state<TorrentFilter>('all');
  let busyKey = $state<string | null>(null);
  let showAddModal = $state(false);
  let magnetUrls = $state('');
  let selectedCategory = $state('movies');
  let selectedFile = $state<File | null>(null);
  let submittingAdd = $state(false);

  let torrents = $derived(stateData?.torrents ?? []);

  let filteredTorrents = $derived.by(() => {
    return torrents.filter((t) => {
      if (filter === 'active') return t.isActive;
      if (filter === 'downloading') return !t.isPaused && t.progressPct < 100;
      if (filter === 'seeding') return !t.isPaused && t.progressPct >= 100;
      if (filter === 'paused') return t.isPaused;
      return true;
    });
  });

  let categoryChoices = $derived.by(() => {
    const existing = stateData?.categories ?? [];
    const defaults = ['movies', 'tv', 'anime', 'music'];
    return Array.from(new Set([...existing, ...defaults]));
  });

  function formatSpeed(bytesPerSec: number): string {
    if (bytesPerSec <= 0) return '0 KB/s';
    const kb = bytesPerSec / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB/s`;
    return `${(kb / 1024).toFixed(2)} MB/s`;
  }

  function formatEta(seconds: number): string {
    if (seconds <= 0 || seconds >= 8640000) return '∞';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  async function toggleThrottle() {
    busyKey = 'throttle';
    try {
      const res = await fetch('/_cc/api/qbit/throttle', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Throttle toggle failed (${res.status})`);
      } else {
        onToast(stateData?.throttleEnabled ? 'BANDWIDTH CAP DISABLED' : 'BANDWIDTH CAP ENABLED');
        await onRefresh();
      }
    } finally {
      busyKey = null;
    }
  }

  async function toggleTorrent(torrent: QbitTorrentItem) {
    const action = torrent.isPaused ? 'resume' : 'pause';
    busyKey = torrent.hash;
    try {
      const res = await fetch('/_cc/api/qbit/torrents/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hash: torrent.hash, action })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Torrent ${action} failed`);
      } else {
        onToast(`${action.toUpperCase()}D: ${torrent.name}`);
        await onRefresh();
      }
    } finally {
      busyKey = null;
    }
  }

  async function submitAddTorrent(event: SubmitEvent) {
    event.preventDefault();
    if (!magnetUrls.trim() && !selectedFile) {
      onToast('PASTE A MAGNET LINK OR SELECT A .TORRENT FILE');
      return;
    }

    submittingAdd = true;
    try {
      const form = new FormData();
      if (magnetUrls.trim()) form.set('urls', magnetUrls.trim());
      if (selectedCategory) form.set('category', selectedCategory);
      if (selectedFile) form.set('file', selectedFile);

      const res = await fetch('/_cc/api/qbit/torrents/add', {
        method: 'POST',
        body: form
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || `Add torrent failed (${res.status})`);
      } else {
        onToast(`ADDED TORRENT TO [${selectedCategory.toUpperCase()}]`);
        magnetUrls = '';
        selectedFile = null;
        showAddModal = false;
        await onRefresh();
      }
    } finally {
      submittingAdd = false;
    }
  }
</script>

<section class="qbit-panel">
  <header class="panel-head">
    <div>
      <span class="panel-kicker">// 02_SEC_PIPELINE</span>
      <h2>QBITTORRENT PIPELINE</h2>
    </div>
    <button type="button" class="btn btn-primary add-btn" onclick={() => (showAddModal = true)}>
      + ADD
    </button>
  </header>

  <!-- Top Bar: VPN Health + Throttle Toggle + Global Speeds -->
  <div class="guardrail-bar">
    <div
      class="vpn-pill"
      class:healthy={stateData?.vpn.status === 'healthy'}
      class:warning={stateData?.vpn.status === 'warning'}
      class:disconnected={!stateData || stateData.vpn.status === 'disconnected'}
    >
      <span class="vpn-dot"></span>
      <div class="vpn-text">
        <strong>{stateData?.vpn.label ?? 'CHECKING_VPN...'}</strong>
        <small>{stateData?.vpn.detail ?? 'Querying NAS qBittorrent / Gluetun'}</small>
      </div>
    </div>

    <div class="throttle-box">
      <div class="speed-readout">
        <span class="dl">↓ {formatSpeed(stateData?.dlSpeed ?? 0)}</span>
        <span class="ul">↑ {formatSpeed(stateData?.upSpeed ?? 0)}</span>
      </div>
      <button
        type="button"
        class="throttle-btn"
        class:active={stateData?.throttleEnabled}
        disabled={!stateData?.connected || busyKey === 'throttle'}
        onclick={toggleThrottle}
      >
        {stateData?.throttleEnabled ? '⚡ THROTTLED: ON' : '⚡ THROTTLE: OFF'}
      </button>
    </div>
  </div>

  {#if stateData && !stateData.connected}
    <div class="notice-box">
      <strong>QBITTORRENT STATUS:</strong> {stateData.error || 'Unable to reach qBittorrent WebUI'}
    </div>
  {/if}

  <!-- Filter Pills -->
  <div class="qbit-filters" role="group" aria-label="Torrent filters">
    {#each ['all', 'active', 'downloading', 'seeding', 'paused'] as key}
      <button
        type="button"
        class="filter-btn"
        class:active={filter === key}
        onclick={() => (filter = key as TorrentFilter)}
      >
        {key.toUpperCase()}
      </button>
    {/each}
  </div>

  <!-- Transfers List -->
  {#if loading && !stateData}
    <div class="muted-note">LOADING QBITTORRENT TRANSFERS...</div>
  {:else if filteredTorrents.length === 0}
    <div class="muted-note">NO TRANSFERS IN "{filter.toUpperCase()}" VIEW.</div>
  {:else}
    <div class="torrent-list">
      {#each filteredTorrents.slice(0, 30) as torrent (torrent.hash)}
        <article class="torrent-card" class:paused={torrent.isPaused}>
          <div class="torrent-top">
            <strong class="torrent-name" title={torrent.name}>{torrent.name}</strong>
            <span class="cat-badge">{torrent.category}</span>
          </div>

          <div class="progress-row">
            <div class="progress-track">
              <div
                class="progress-fill"
                class:complete={torrent.progressPct >= 100}
                style={`width: ${torrent.progressPct}%`}
              ></div>
            </div>
            <span class="pct-label">{torrent.progressPct.toFixed(1)}%</span>
          </div>

          <div class="torrent-bottom">
            <div class="torrent-metrics">
              <span class="dl">↓ {formatSpeed(torrent.dlspeed)}</span>
              <span class="ul">↑ {formatSpeed(torrent.upspeed)}</span>
              <span>ETA {formatEta(torrent.etaSeconds)}</span>
              <span class="state-chip">{torrent.state.toUpperCase()}</span>
            </div>

            <button
              type="button"
              class="pause-btn"
              class:resume={torrent.isPaused}
              disabled={busyKey === torrent.hash}
              onclick={() => toggleTorrent(torrent)}
            >
              {torrent.isPaused ? '▶ RESUME' : '⏸ PAUSE'}
            </button>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<!-- Quick Add Magnet / Torrent Modal -->
{#if showAddModal}
  <div class="modal-overlay" role="dialog" aria-modal="true" aria-label="Add torrent">
    <button
      type="button"
      class="modal-scrim"
      aria-label="Close modal"
      onclick={() => (showAddModal = false)}
    ></button>
    <form class="modal-card" onsubmit={submitAddTorrent}>
      <div class="modal-head">
        <span>ADD_TORRENT // MAGNET_OR_FILE</span>
        <button type="button" class="close-x" onclick={() => (showAddModal = false)}>✕</button>
      </div>

      <label class="field-label">
        <span>MAGNET LINK(S)</span>
        <textarea
          rows="3"
          bind:value={magnetUrls}
          placeholder="magnet:?xt=urn:btih:..."
        ></textarea>
      </label>

      <label class="file-picker">
        <span>{selectedFile ? `FILE: ${selectedFile.name}` : 'OR CHOOSE .TORRENT FILE'}</span>
        <input
          type="file"
          accept=".torrent,application/x-bittorrent"
          onchange={(e) => {
            const files = (e.target as HTMLInputElement).files;
            selectedFile = files?.[0] ?? null;
          }}
        />
      </label>

      <div class="cat-picker">
        <span class="field-caption">CATEGORY</span>
        <div class="cat-chips">
          {#each categoryChoices as cat}
            <button
              type="button"
              class="filter-btn"
              class:active={selectedCategory === cat}
              onclick={() => (selectedCategory = cat)}
            >
              {cat.toUpperCase()}
            </button>
          {/each}
          <button
            type="button"
            class="filter-btn"
            class:active={selectedCategory === 'uncategorized'}
            onclick={() => (selectedCategory = 'uncategorized')}
          >
            NONE
          </button>
        </div>
      </div>

      <div class="modal-actions">
        <button type="submit" class="btn btn-primary" disabled={submittingAdd}>
          {submittingAdd ? 'SUBMITTING...' : 'SUBMIT TORRENT'}
        </button>
        <button type="button" class="btn btn-secondary" onclick={() => (showAddModal = false)}>
          CANCEL
        </button>
      </div>
    </form>
  </div>
{/if}

<style>
  .qbit-panel {
    background: var(--cp-card-bg);
    border: 1px solid var(--border-subtle);
    border-top: 3px solid var(--cp-cyan);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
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
    color: var(--cp-cyan);
  }

  .add-btn {
    flex: initial;
    min-width: 112px;
  }

  .guardrail-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 0.75rem;
  }

  .vpn-pill {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.65rem 0.85rem;
    background: rgba(0, 6, 14, 0.9);
    border: 1px solid var(--border-subtle);
    border-left: 4px solid var(--text-dim);
  }

  .vpn-pill.healthy {
    border-color: rgba(34, 197, 94, 0.45);
    border-left-color: #22c55e;
  }

  .vpn-pill.warning {
    border-color: rgba(243, 230, 0, 0.45);
    border-left-color: var(--cp-yellow);
  }

  .vpn-pill.disconnected {
    border-color: rgba(197, 0, 60, 0.6);
    border-left-color: var(--cp-red);
  }

  .vpn-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--text-dim);
  }

  .vpn-pill.healthy .vpn-dot {
    background: #22c55e;
    box-shadow: 0 0 10px #22c55e;
  }

  .vpn-pill.warning .vpn-dot {
    background: var(--cp-yellow);
    box-shadow: 0 0 10px var(--cp-yellow);
  }

  .vpn-pill.disconnected .vpn-dot {
    background: var(--cp-red);
    box-shadow: 0 0 10px var(--cp-red);
  }

  .vpn-text {
    display: flex;
    flex-direction: column;
    font-family: var(--font-mono);
    min-width: 0;
  }

  .vpn-text strong {
    font-size: 0.82rem;
    color: #ffffff;
  }

  .vpn-text small {
    font-size: 0.7rem;
    color: var(--text-muted);
    word-break: break-word;
  }

  .throttle-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    background: rgba(0, 6, 14, 0.85);
    border: 1px solid rgba(85, 234, 212, 0.18);
    padding: 0.6rem 0.8rem;
  }

  .speed-readout {
    display: flex;
    gap: 0.9rem;
    font-family: var(--font-mono);
    font-size: 0.84rem;
  }

  .dl {
    color: var(--cp-cyan);
  }

  .ul {
    color: var(--cp-yellow);
  }

  .throttle-btn {
    min-height: 44px;
    padding: 0.45rem 0.9rem;
    background: rgba(10, 14, 24, 0.9);
    border: 1px solid rgba(85, 234, 212, 0.32);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
  }

  .throttle-btn.active {
    background: var(--cp-yellow);
    color: #000000;
    border-color: var(--cp-yellow);
    box-shadow: 0 0 12px var(--cp-yellow-glow);
  }

  .notice-box {
    background: rgba(136, 4, 37, 0.22);
    border: 1px solid var(--cp-red);
    padding: 0.75rem 0.95rem;
    font-family: var(--font-mono);
    font-size: 0.78rem;
    color: var(--text-muted);
  }

  .qbit-filters {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .qbit-filters .filter-btn {
    min-height: 40px;
    padding: 0.4rem 0.75rem;
    font-size: 0.74rem;
  }

  .muted-note {
    font-family: var(--font-mono);
    font-size: 0.78rem;
    color: var(--text-dim);
    padding: 0.8rem;
    border: 1px dashed rgba(85, 234, 212, 0.16);
  }

  .torrent-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
    gap: 0.85rem;
  }

  .torrent-card {
    background: rgba(0, 6, 14, 0.9);
    border: 1px solid rgba(85, 234, 212, 0.22);
    padding: 0.75rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .torrent-card.paused {
    opacity: 0.75;
    border-color: rgba(94, 113, 125, 0.4);
  }

  .torrent-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .torrent-name {
    font-size: 0.95rem;
    color: #ffffff;
    word-break: break-word;
    line-height: 1.25;
  }

  .cat-badge {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    padding: 0.18rem 0.45rem;
    background: rgba(243, 230, 0, 0.12);
    border: 1px solid rgba(243, 230, 0, 0.45);
    color: var(--cp-yellow);
    text-transform: uppercase;
    flex-shrink: 0;
  }

  .progress-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .progress-track {
    flex: 1;
    height: 7px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: var(--cp-cyan);
    transition: width 0.25s ease;
  }

  .progress-fill.complete {
    background: var(--cp-yellow);
  }

  .pct-label {
    font-family: var(--font-mono);
    font-size: 0.74rem;
    color: var(--text-muted);
    min-width: 46px;
    text-align: right;
  }

  .torrent-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .torrent-metrics {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .state-chip {
    color: var(--text-dim);
  }

  .pause-btn {
    min-height: 44px;
    padding: 0.38rem 0.8rem;
    background: rgba(85, 234, 212, 0.1);
    border: 1px solid var(--cp-cyan);
    color: var(--cp-cyan);
    font-family: var(--font-mono);
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
  }

  .pause-btn.resume {
    border-color: var(--cp-yellow);
    color: var(--cp-yellow);
    background: rgba(243, 230, 0, 0.12);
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
    width: min(520px, 100%);
    background: rgba(6, 10, 20, 0.98);
    border: 1px solid var(--cp-cyan);
    border-top: 3px solid var(--cp-yellow);
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.95rem;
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

  .field-label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .field-label span,
  .field-caption {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--cp-yellow);
  }

  .field-label textarea {
    width: 100%;
    padding: 0.65rem;
    background: rgba(0, 6, 14, 0.95);
    border: 1px solid rgba(85, 234, 212, 0.3);
    color: var(--text-main);
    font-family: var(--font-mono);
    font-size: 0.82rem;
    resize: vertical;
  }

  .file-picker {
    min-height: 46px;
    border: 1px dashed rgba(85, 234, 212, 0.4);
    padding: 0.6rem 0.85rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 0.76rem;
    color: var(--cp-cyan);
    cursor: pointer;
  }

  .file-picker input {
    display: none;
  }

  .cat-picker {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .cat-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .cat-chips .filter-btn {
    min-height: 40px;
    padding: 0.35rem 0.75rem;
    font-size: 0.75rem;
  }

  .modal-actions {
    display: flex;
    gap: 0.65rem;
    flex-wrap: wrap;
  }
</style>
