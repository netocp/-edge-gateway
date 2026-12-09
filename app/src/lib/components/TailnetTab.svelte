<script lang="ts">
  import { copyToClipboard } from '../clipboard';
  import type { TailnetResponse, TailscaleDevice } from '../types';

  type StatusFilter = 'all' | 'online' | 'offline' | 'exit';

  interface Props {
    data: TailnetResponse | null;
    loading: boolean;
    error: string | null;
    autoRefresh: boolean;
    onRefresh: () => void;
    onToggleAutoRefresh: () => void;
    onCopyToast: (label: string) => void;
  }

  let {
    data,
    loading,
    error,
    autoRefresh,
    onRefresh,
    onToggleAutoRefresh,
    onCopyToast
  }: Props = $props();

  let searchQuery = $state('');
  let filter = $state<StatusFilter>('all');
  let copiedKey = $state<string | null>(null);

  let normalizedQuery = $derived(searchQuery.trim().toLowerCase());

  let filteredDevices = $derived.by(() => {
    const devices = data?.devices ?? [];
    return devices.filter((device) => {
      if (filter === 'online' && !device.online) return false;
      if (filter === 'offline' && device.online) return false;
      if (filter === 'exit' && !device.exitNode && !device.exitNodeOption) return false;
      if (!normalizedQuery) return true;

      const haystack = [
        device.hostname,
        device.dnsName,
        device.shortDnsName,
        device.ipv4 ?? '',
        device.ipv6 ?? '',
        device.os,
        device.relay ?? '',
        ...device.tags
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedQuery);
    });
  });

  async function handleCopy(value: string | null, label: string, key: string) {
    if (!value) return;
    const ok = await copyToClipboard(value);
    if (ok) {
      copiedKey = key;
      onCopyToast(`COPIED ${label}: ${value}`);
      setTimeout(() => {
        if (copiedKey === key) copiedKey = null;
      }, 1500);
    } else {
      onCopyToast(`COPY FAILED FOR ${label}`);
    }
  }

  function formatRelativeTime(iso: string | null): string {
    if (!iso) return 'N/A';
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) return iso;
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  }

  function getOpenHref(device: TailscaleDevice): string | null {
    const target = device.dnsName || device.ipv4;
    if (!target) return null;
    return `https://${target}`;
  }
</script>

<section class="tailnet-summary">
  <div class="summary-stats">
    <div class="summary-chip">
      <span>TAILNET</span>
      <strong>{data?.tailnet ?? 'LOADING...'}</strong>
    </div>
    <div class="summary-chip">
      <span>NODES_ONLINE</span>
      <strong class="cyan">{data ? `${data.onlineCount} / ${data.totalCount}` : '--'}</strong>
    </div>
    <div class="summary-chip">
      <span>MAGICDNS_SUFFIX</span>
      <strong>{data?.magicDnsSuffix || 'N/A'}</strong>
    </div>
    <div class="summary-chip">
      <span>LAST_SYNC</span>
      <strong>{data ? formatRelativeTime(data.fetchedAt) : '--'}</strong>
    </div>
  </div>

  <div class="summary-controls">
    <button
      type="button"
      class="filter-btn"
      class:active={autoRefresh}
      onclick={onToggleAutoRefresh}
    >
      AUTO 20S: {autoRefresh ? 'ON' : 'OFF'}
    </button>
    <button
      type="button"
      class="btn btn-primary sync-btn"
      disabled={loading}
      onclick={onRefresh}
    >
      {loading ? 'SYNCING...' : '↻ SYNC NOW'}
    </button>
  </div>
</section>

<div class="toolbar">
  <div class="search-box">
    <svg class="search-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"
      />
    </svg>
    <input
      type="search"
      bind:value={searchQuery}
      placeholder="FILTER DEVICES // HOST, 100.X IP, MAGICDNS, OS..."
      aria-label="Filter Tailscale devices"
    />
    {#if searchQuery}
      <button
        type="button"
        class="search-clear"
        aria-label="Clear filter"
        onclick={() => (searchQuery = '')}
      >
        ✕
      </button>
    {/if}
  </div>

  <div class="filter-tags" role="group" aria-label="Device status filters">
    <button
      type="button"
      class="filter-btn"
      class:active={filter === 'all'}
      onclick={() => (filter = 'all')}
    >
      ALL
    </button>
    <button
      type="button"
      class="filter-btn"
      class:active={filter === 'online'}
      onclick={() => (filter = 'online')}
    >
      ONLINE
    </button>
    <button
      type="button"
      class="filter-btn"
      class:active={filter === 'offline'}
      onclick={() => (filter = 'offline')}
    >
      OFFLINE
    </button>
    <button
      type="button"
      class="filter-btn"
      class:active={filter === 'exit'}
      onclick={() => (filter = 'exit')}
    >
      EXIT_NODES
    </button>
  </div>
</div>

{#if error}
  <div class="error-panel">
    <div>
      <strong>TAILSCALE DAEMON READ ERROR</strong>
      <p>{error}</p>
    </div>
    <button type="button" class="btn btn-action-red" onclick={onRefresh}>RETRY</button>
  </div>
{/if}

{#if loading && !data}
  <div class="empty-state">QUERYING TAILSCALED LOCALAPI SOCKET...</div>
{:else if filteredDevices.length === 0}
  <div class="empty-state">
    NO TAILSCALE DEVICES MATCH CURRENT FILTERS.
  </div>
{:else}
  <div class="device-grid">
    {#each filteredDevices as device (device.id)}
      {@const openHref = getOpenHref(device)}
      <article class="card device-card" class:is-offline={!device.online}>
        <div class="device-header">
          <div class="device-title-wrap">
            <span class="status-led" class:online={device.online} title={device.online ? 'Online' : 'Offline'}></span>
            <div class="device-names">
              <h2>{device.hostname}</h2>
              <span class="device-os">{device.os.toUpperCase()}</span>
            </div>
          </div>

          <div class="device-badges">
            {#if device.isSelf}
              <span class="mini-badge self">SELF</span>
            {/if}
            {#if device.exitNode}
              <span class="mini-badge exit">EXIT_ACTIVE</span>
            {:else if device.exitNodeOption}
              <span class="mini-badge">EXIT_CAPABLE</span>
            {/if}
            {#if device.curAddr}
              <span class="mini-badge cyan">DIRECT</span>
            {:else if device.relay && device.online}
              <span class="mini-badge">DERP:{device.relay.toUpperCase()}</span>
            {/if}
          </div>
        </div>

        <div class="endpoint-stack">
          <!-- Tailscale IPv4 Row -->
          <div class="endpoint-row">
            <div class="endpoint-info">
              <span class="endpoint-label">TAILSCALE_IPV4</span>
              <code class="endpoint-value">{device.ipv4 ?? 'UNASSIGNED'}</code>
            </div>
            <button
              type="button"
              class="copy-btn"
              disabled={!device.ipv4}
              onclick={() => handleCopy(device.ipv4, 'IPV4', `${device.id}-ip`)}
            >
              {copiedKey === `${device.id}-ip` ? 'COPIED ✓' : 'COPY IP'}
            </button>
          </div>

          <!-- MagicDNS FQDN Row -->
          <div class="endpoint-row">
            <div class="endpoint-info">
              <span class="endpoint-label">MAGICDNS_FQDN</span>
              <code class="endpoint-value">{device.dnsName || device.shortDnsName}</code>
            </div>
            <div class="endpoint-btns">
              <button
                type="button"
                class="copy-btn cyan"
                disabled={!device.dnsName}
                onclick={() => handleCopy(device.dnsName, 'MAGICDNS', `${device.id}-dns`)}
              >
                {copiedKey === `${device.id}-dns` ? 'COPIED ✓' : 'COPY DNS'}
              </button>
              {#if openHref}
                <a
                  href={openHref}
                  target="_blank"
                  rel="noopener"
                  class="btn btn-primary open-btn"
                  title={`Open ${openHref}`}
                >
                  OPEN
                </a>
              {/if}
            </div>
          </div>
        </div>

        <div class="device-footer">
          {#if device.ipv6}
            <button
              type="button"
              class="ipv6-pill"
              onclick={() => handleCopy(device.ipv6, 'IPV6', `${device.id}-v6`)}
              title="Tap to copy IPv6"
            >
              {copiedKey === `${device.id}-v6` ? 'IPV6 COPIED ✓' : `IPV6: ${device.ipv6}`}
            </button>
          {/if}
          <span class="seen-meta">
            {#if device.online}
              {device.active ? 'TRAFFIC_ACTIVE' : 'ONLINE_IDLE'}
            {:else}
              SEEN: {formatRelativeTime(device.lastSeen)}
            {/if}
          </span>
        </div>
      </article>
    {/each}
  </div>
{/if}

<style>
  .tailnet-summary {
    background: rgba(5, 9, 18, 0.92);
    border: 1px solid rgba(85, 234, 212, 0.25);
    border-left: 4px solid var(--cp-cyan);
    padding: 1rem 1.2rem;
    margin-bottom: 1.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
  }

  .summary-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem;
  }

  .summary-chip {
    display: flex;
    flex-direction: column;
    font-family: var(--font-mono);
  }

  .summary-chip span {
    font-size: 0.7rem;
    color: var(--text-dim);
    letter-spacing: 0.08em;
  }

  .summary-chip strong {
    font-size: 0.95rem;
    color: var(--cp-yellow);
  }

  .summary-chip strong.cyan {
    color: var(--cp-cyan);
  }

  .summary-controls {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .sync-btn {
    flex: initial;
    min-width: 132px;
  }

  .error-panel {
    background: rgba(136, 4, 37, 0.22);
    border: 1px solid var(--cp-red);
    padding: 1rem 1.25rem;
    margin-bottom: 1.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    font-family: var(--font-mono);
  }

  .error-panel strong {
    color: #ff6b91;
    display: block;
    margin-bottom: 0.2rem;
  }

  .error-panel p {
    font-size: 0.82rem;
    color: var(--text-muted);
  }

  .error-panel .btn {
    flex: initial;
  }

  .device-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
    gap: 1.25rem;
  }

  .device-card {
    gap: 1rem;
  }

  .device-card.is-offline {
    opacity: 0.76;
    border-top-color: rgba(94, 113, 125, 0.55);
  }

  .device-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .device-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  .status-led {
    width: 12px;
    height: 12px;
    flex-shrink: 0;
    background: var(--text-dim);
    clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  }

  .status-led.online {
    background: var(--cp-cyan);
    box-shadow: 0 0 12px var(--cp-cyan);
  }

  .device-names {
    min-width: 0;
  }

  .device-names h2 {
    font-size: 1.22rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .device-os {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .device-badges {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.35rem;
  }

  .mini-badge {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    padding: 0.18rem 0.45rem;
    background: rgba(0, 0, 0, 0.75);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: var(--text-muted);
  }

  .mini-badge.self {
    border-color: var(--cp-yellow);
    color: var(--cp-yellow);
  }

  .mini-badge.cyan {
    border-color: var(--cp-cyan);
    color: var(--cp-cyan);
  }

  .mini-badge.exit {
    border-color: var(--cp-red);
    color: #ff6b91;
  }

  .endpoint-stack {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .endpoint-row {
    background: rgba(0, 6, 14, 0.88);
    border: 1px solid rgba(85, 234, 212, 0.2);
    padding: 0.65rem 0.75rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .endpoint-info {
    min-width: 0;
    flex: 1 1 180px;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .endpoint-label {
    font-family: var(--font-mono);
    font-size: 0.68rem;
    color: var(--text-dim);
    letter-spacing: 0.08em;
  }

  .endpoint-value {
    font-family: var(--font-mono);
    font-size: 0.9rem;
    color: var(--cp-yellow);
    word-break: break-all;
  }

  .endpoint-btns {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .copy-btn {
    min-height: 44px;
    padding: 0.45rem 0.85rem;
    background: rgba(243, 230, 0, 0.12);
    border: 1px solid var(--cp-yellow);
    color: var(--cp-yellow);
    font-family: var(--font-mono);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
    transition: var(--transition);
    white-space: nowrap;
  }

  .copy-btn:hover:not(:disabled) {
    background: var(--cp-yellow);
    color: #000000;
  }

  .copy-btn.cyan {
    background: rgba(85, 234, 212, 0.1);
    border-color: var(--cp-cyan);
    color: var(--cp-cyan);
  }

  .copy-btn.cyan:hover:not(:disabled) {
    background: var(--cp-cyan);
    color: #000000;
  }

  .copy-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .open-btn {
    flex: initial;
    min-height: 44px;
    padding: 0.45rem 0.9rem;
  }

  .device-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding-top: 0.35rem;
    border-top: 1px dashed rgba(85, 234, 212, 0.16);
  }

  .ipv6-pill {
    background: transparent;
    border: 1px solid rgba(85, 234, 212, 0.22);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: 0.72rem;
    padding: 0.28rem 0.55rem;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .ipv6-pill:hover {
    border-color: var(--cp-cyan);
    color: var(--cp-cyan);
  }

  .seen-meta {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--text-dim);
    margin-left: auto;
  }
</style>
