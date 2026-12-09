<script lang="ts">
  import type { CommandViewId } from '../types';

  interface Props {
    activeView: CommandViewId;
    tailnetOnlineCount: number | null;
    tailnetTotalCount: number | null;
    onSelectView: (view: CommandViewId) => void;
    onSyncTailnet: () => void;
  }

  let {
    activeView,
    tailnetOnlineCount,
    tailnetTotalCount,
    onSelectView,
    onSyncTailnet
  }: Props = $props();

  let open = $state(false);

  const viewItems: Array<{
    id: CommandViewId;
    code: string;
    title: string;
    subtitle: string;
  }> = [
    {
      id: 'portals',
      code: '01',
      title: 'PORTALS',
      subtitle: 'Media & Reverse Proxy Ingress'
    },
    {
      id: 'tailnet',
      code: '02',
      title: 'TAILNET',
      subtitle: 'Tailscale Devices, IPs & MagicDNS'
    },
    {
      id: 'jellyfin',
      code: '03',
      title: 'JELLYFIN',
      subtitle: 'Network Casting & Remote Deck'
    },
    {
      id: 'qbit',
      code: '04',
      title: 'QBITTORRENT',
      subtitle: 'Download Pipeline & VPN Guardrails'
    }
  ];

  let activeLabel = $derived(
    activeView === 'portals'
      ? 'PORTALS'
      : activeView === 'tailnet'
        ? 'TAILNET'
        : activeView === 'jellyfin'
          ? 'JELLYFIN'
          : 'QBITTORRENT'
  );

  function toggleMenu() {
    open = !open;
  }

  function closeMenu() {
    open = false;
  }

  function chooseView(view: CommandViewId) {
    onSelectView(view);
    open = false;
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      open = false;
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <button
    type="button"
    class="menu-backdrop"
    aria-label="Close command menu"
    onclick={closeMenu}
  ></button>
{/if}

<div class="menu-anchor">
  <button
    type="button"
    class="menu-trigger"
    class:is-open={open}
    aria-expanded={open}
    aria-haspopup="menu"
    onclick={toggleMenu}
  >
    <svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
      {#if open}
        <path
          d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
        />
      {:else}
        <path d="M3 6h18v2.2H3V6zm0 4.9h18v2.2H3v-2.2zm0 4.9h18V18H3v-2.2z" />
      {/if}
    </svg>
    <span class="menu-trigger-text">
      <small>MENU</small>
      <strong>{activeLabel}</strong>
    </span>
  </button>

  {#if open}
    <div class="floating-menu" role="menu" aria-label="Command Center Views">
      <div class="floating-menu-header">
        <span>SYS_NAV // SELECT_PAGE</span>
        <span class="menu-hint">ESC</span>
      </div>

      <div class="floating-menu-list">
        {#each viewItems as item}
          <button
            type="button"
            role="menuitem"
            class="menu-item"
            class:active={activeView === item.id}
            onclick={() => chooseView(item.id)}
          >
            <span class="menu-item-code">[{item.code}]</span>
            <span class="menu-item-body">
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
            <span class="menu-item-meta">
              {#if item.id === 'tailnet' && tailnetTotalCount !== null}
                <span class="pill-count">{tailnetOnlineCount}/{tailnetTotalCount}</span>
              {:else if item.id === 'portals'}
                <span class="pill-count">9 NODES</span>
              {:else if item.id === 'jellyfin'}
                <span class="pill-count">CAST</span>
              {:else if item.id === 'qbit'}
                <span class="pill-count">VPN/DL</span>
              {:else}
                <span class="pill-count">MESH</span>
              {/if}
            </span>
          </button>
        {/each}
      </div>

      <div class="floating-menu-footer">
        <button
          type="button"
          class="menu-sync-btn"
          onclick={() => {
            onSyncTailnet();
            chooseView('tailnet');
          }}
        >
          ↻ SYNC TAILNET
        </button>
        <span class="menu-proto">
          {typeof window !== 'undefined' && window.location.protocol === 'https:'
            ? 'HTTPS // MAGICDNS'
            : 'HTTP // LAN'}
        </span>
      </div>
    </div>
  {/if}
</div>

<style>
  .menu-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 4, 10, 0.58);
    backdrop-filter: blur(3px);
    border: none;
    z-index: 890;
    cursor: default;
  }

  .menu-anchor {
    position: relative;
    z-index: 900;
    flex-shrink: 0;
  }

  .menu-trigger {
    min-height: 50px;
    min-width: 148px;
    padding: 0.5rem 0.95rem;
    background: rgba(8, 12, 22, 0.95);
    border: 1px solid var(--cp-yellow);
    border-left: 4px solid var(--cp-yellow);
    color: var(--cp-yellow);
    display: inline-flex;
    align-items: center;
    gap: 0.7rem;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
    box-shadow: 0 0 18px rgba(243, 230, 0, 0.2);
    transition: var(--transition);
  }

  .menu-trigger:hover,
  .menu-trigger.is-open {
    background: var(--cp-yellow);
    color: #000000;
    box-shadow: 0 0 22px var(--cp-yellow-glow);
  }

  .menu-icon {
    width: 22px;
    height: 22px;
    fill: currentColor;
    flex-shrink: 0;
  }

  .menu-trigger-text {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.1;
    font-family: var(--font-mono);
    text-transform: uppercase;
  }

  .menu-trigger-text small {
    font-size: 0.65rem;
    opacity: 0.78;
    letter-spacing: 0.1em;
  }

  .menu-trigger-text strong {
    font-size: 0.92rem;
    letter-spacing: 0.08em;
  }

  .floating-menu {
    position: absolute;
    top: calc(100% + 0.65rem);
    right: 0;
    width: min(360px, calc(100vw - 2rem));
    background: rgba(5, 9, 18, 0.98);
    border: 1px solid var(--cp-cyan);
    border-top: 3px solid var(--cp-yellow);
    padding: 1rem;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.9), 0 0 26px rgba(85, 234, 212, 0.22);
    backdrop-filter: blur(16px);
  }

  .floating-menu-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: 0.74rem;
    color: var(--cp-cyan);
    letter-spacing: 0.08em;
    padding-bottom: 0.65rem;
    margin-bottom: 0.75rem;
    border-bottom: 1px dashed var(--border-subtle);
  }

  .menu-hint {
    color: var(--text-dim);
    border: 1px solid var(--border-subtle);
    padding: 0.1rem 0.35rem;
    font-size: 0.68rem;
  }

  .floating-menu-list {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .menu-item {
    width: 100%;
    min-height: 62px;
    padding: 0.75rem 0.9rem;
    background: rgba(11, 16, 28, 0.9);
    border: 1px solid rgba(85, 234, 212, 0.22);
    color: var(--text-main);
    display: flex;
    align-items: center;
    gap: 0.85rem;
    text-align: left;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
    transition: var(--transition);
  }

  .menu-item:hover {
    border-color: var(--cp-cyan);
    background: rgba(85, 234, 212, 0.09);
  }

  .menu-item.active {
    background: rgba(243, 230, 0, 0.13);
    border-color: var(--cp-yellow);
    border-left: 4px solid var(--cp-yellow);
  }

  .menu-item-code {
    font-family: var(--font-mono);
    font-size: 0.88rem;
    color: var(--cp-yellow);
    font-weight: 700;
  }

  .menu-item-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .menu-item-body strong {
    font-size: 1.05rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .menu-item-body small {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .pill-count {
    font-family: var(--font-mono);
    font-size: 0.72rem;
    padding: 0.22rem 0.5rem;
    background: rgba(0, 0, 0, 0.75);
    border: 1px solid rgba(85, 234, 212, 0.3);
    color: var(--cp-cyan);
    white-space: nowrap;
  }

  .floating-menu-footer {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px dashed var(--border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .menu-sync-btn {
    min-height: 40px;
    padding: 0.4rem 0.75rem;
    background: rgba(0, 6, 14, 0.85);
    border: 1px solid rgba(85, 234, 212, 0.3);
    color: var(--cp-cyan);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    clip-path: polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 6px 100%, 0 calc(100% - 6px));
  }

  .menu-sync-btn:hover {
    background: var(--cp-cyan);
    color: #000000;
  }

  .menu-proto {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    color: var(--text-dim);
  }
</style>
