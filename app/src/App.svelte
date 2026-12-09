<script lang="ts">
  import { onMount } from 'svelte';
  import FloatingMenu from './lib/components/FloatingMenu.svelte';
  import PortalsTab from './lib/components/PortalsTab.svelte';
  import TailnetTab from './lib/components/TailnetTab.svelte';
  import type { CommandViewId, PortalConfig, TailnetResponse } from './lib/types';

  let activeView = $state<CommandViewId>('portals');
  let config = $state<PortalConfig>({
    hostIp: '192.168.1.247',
    nasIp: '192.168.1.212',
    tailscaleDomain: 'netocp-macbookpro11-4.tail5e7831.ts.net'
  });

  let tailnetData = $state<TailnetResponse | null>(null);
  let tailnetLoading = $state(false);
  let tailnetError = $state<string | null>(null);
  let autoRefresh = $state(true);
  let toastMessage = $state<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function readHashView(): CommandViewId {
    if (typeof window === 'undefined') return 'portals';
    return window.location.hash === '#tailnet' ? 'tailnet' : 'portals';
  }

  function selectView(view: CommandViewId) {
    activeView = view;
    if (typeof window !== 'undefined') {
      const targetHash = view === 'tailnet' ? '#tailnet' : '#portals';
      if (window.location.hash !== targetHash) {
        history.pushState(null, '', targetHash);
      }
    }
    if (view === 'tailnet' && !tailnetData && !tailnetLoading) {
      void fetchTailnet();
    }
  }

  function showToast(msg: string) {
    toastMessage = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = null;
    }, 2400);
  }

  async function fetchConfig() {
    try {
      const res = await fetch('/_cc/api/config');
      if (res.ok) {
        config = (await res.json()) as PortalConfig;
      }
    } catch {
      // Retain defaults if offline
    }
  }

  async function fetchTailnet() {
    if (tailnetLoading) return;
    tailnetLoading = true;
    tailnetError = null;
    try {
      const res = await fetch('/_cc/api/tailscale/devices', { cache: 'no-store' });
      const payload = await res.json();
      if (!res.ok) {
        tailnetError = payload?.error || `HTTP ${res.status}`;
      } else {
        tailnetData = payload as TailnetResponse;
      }
    } catch (err) {
      tailnetError = err instanceof Error ? err.message : 'Network error';
    } finally {
      tailnetLoading = false;
    }
  }

  onMount(() => {
    activeView = readHashView();
    void fetchConfig();
    void fetchTailnet();

    const handleHashChange = () => {
      activeView = readHashView();
    };
    window.addEventListener('hashchange', handleHashChange);

    const interval = setInterval(() => {
      if (activeView === 'tailnet' && autoRefresh && !document.hidden) {
        void fetchTailnet();
      }
    }, 20000);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      clearInterval(interval);
    };
  });
</script>

<div class="container">
  <header class="hud-header">
    <div class="header-top">
      <div class="header-main">
        <div class="logo-area">
          <div class="logo-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
            </svg>
          </div>
          <div class="brand">
            <h1>EDGE <span>//</span> GATEWAY</h1>
            <p>NIGHT CITY COMMAND CENTER &bull; {activeView === 'portals' ? 'INGRESS PORTALS' : 'TAILNET MESH'}</p>
          </div>
        </div>

        <div class="system-badges">
          <div class="badge badge-yellow">
            <div class="badge-dot"></div>
            <span>[SYS_ONLINE] CADDY_V2</span>
          </div>
          <div class="badge">
            <div class="badge-dot"></div>
            <span>
              {#if tailnetData}
                [TAILNET] {tailnetData.onlineCount}/{tailnetData.totalCount} ONLINE
              {:else}
                [NET] TAILSCALE_HTTPS
              {/if}
            </span>
          </div>
          <div class="badge badge-red">
            <span>[HOST] {config.hostIp}</span>
          </div>
          <div class="badge">
            <span>[NAS] {config.nasIp}</span>
          </div>
        </div>
      </div>

      <FloatingMenu
        {activeView}
        tailnetOnlineCount={tailnetData?.onlineCount ?? null}
        tailnetTotalCount={tailnetData?.totalCount ?? null}
        onSelectView={selectView}
        onSyncTailnet={() => void fetchTailnet()}
      />
    </div>
  </header>

  <main>
    {#if activeView === 'portals'}
      <PortalsTab {config} tailnet={tailnetData} />
    {:else}
      <TailnetTab
        data={tailnetData}
        loading={tailnetLoading}
        error={tailnetError}
        {autoRefresh}
        onRefresh={() => void fetchTailnet()}
        onToggleAutoRefresh={() => (autoRefresh = !autoRefresh)}
        onCopyToast={showToast}
      />
    {/if}
  </main>

  <footer>
    <p>
      NIGHT CITY COMMAND CENTER &bull; RUNNING ON
      <a href="https://caddyserver.com" target="_blank" rel="noopener">CADDY V2</a> &bull; SECURED BY
      TAILSCALE
    </p>
  </footer>
</div>

{#if toastMessage}
  <div class="toast" role="status" aria-live="polite">{toastMessage}</div>
{/if}
