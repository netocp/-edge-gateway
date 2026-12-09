<script lang="ts">
  import { onMount } from 'svelte';
  import FloatingMenu from './lib/components/FloatingMenu.svelte';
  import JellyfinDeck from './lib/components/JellyfinDeck.svelte';
  import PortalsTab from './lib/components/PortalsTab.svelte';
  import QbitPipeline from './lib/components/QbitPipeline.svelte';
  import TailnetTab from './lib/components/TailnetTab.svelte';
  import type {
    CommandViewId,
    JellyfinStateResponse,
    PortalConfig,
    QbitStateResponse,
    TailnetResponse
  } from './lib/types';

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

  let jellyfinState = $state<JellyfinStateResponse | null>(null);
  let jellyfinLoading = $state(false);
  let qbitState = $state<QbitStateResponse | null>(null);
  let qbitLoading = $state(false);

  let toastMessage = $state<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  function readHashView(): CommandViewId {
    if (typeof window === 'undefined') return 'portals';
    if (window.location.hash === '#tailnet') return 'tailnet';
    if (window.location.hash === '#jellyfin' || window.location.hash === '#deck') return 'jellyfin';
    if (window.location.hash === '#qbit') return 'qbit';
    return 'portals';
  }

  function selectView(view: CommandViewId) {
    activeView = view;
    if (typeof window !== 'undefined') {
      const targetHash = `#${view}`;
      if (window.location.hash !== targetHash) {
        history.pushState(null, '', targetHash);
      }
    }
    if (view === 'tailnet' && !tailnetData && !tailnetLoading) {
      void fetchTailnet();
    } else if (view === 'jellyfin' && !jellyfinState && !jellyfinLoading) {
      void fetchJellyfin();
    } else if (view === 'qbit' && !qbitState && !qbitLoading) {
      void fetchQbit();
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

  async function fetchJellyfin() {
    if (jellyfinLoading) return;
    jellyfinLoading = true;
    try {
      const res = await fetch('/_cc/api/jellyfin/state', { cache: 'no-store' });
      if (res.ok) {
        jellyfinState = (await res.json()) as JellyfinStateResponse;
      }
    } catch {
      // Retain prior snapshot if transient network glitch
    } finally {
      jellyfinLoading = false;
    }
  }

  async function fetchQbit() {
    if (qbitLoading) return;
    qbitLoading = true;
    try {
      const res = await fetch('/_cc/api/qbit/state', { cache: 'no-store' });
      if (res.ok) {
        qbitState = (await res.json()) as QbitStateResponse;
      }
    } catch {
      // Retain prior snapshot if transient network glitch
    } finally {
      qbitLoading = false;
    }
  }

  onMount(() => {
    activeView = readHashView();
    void fetchConfig();
    void fetchTailnet();
    if (activeView === 'jellyfin') void fetchJellyfin();
    if (activeView === 'qbit') void fetchQbit();

    const handleHashChange = () => {
      activeView = readHashView();
      if (activeView === 'jellyfin' && !jellyfinState) void fetchJellyfin();
      if (activeView === 'qbit' && !qbitState) void fetchQbit();
    };
    window.addEventListener('hashchange', handleHashChange);

    const tailnetInterval = setInterval(() => {
      if (activeView === 'tailnet' && autoRefresh && !document.hidden) {
        void fetchTailnet();
      }
    }, 20000);

    const mediaInterval = setInterval(() => {
      if (document.hidden) return;
      if (activeView === 'jellyfin') void fetchJellyfin();
      else if (activeView === 'qbit') void fetchQbit();
    }, 2500);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      clearInterval(tailnetInterval);
      clearInterval(mediaInterval);
    };
  });

  const viewSubtitles: Record<CommandViewId, string> = {
    portals: 'INGRESS PORTALS',
    tailnet: 'TAILNET MESH',
    jellyfin: 'JELLYFIN REMOTE & CAST',
    qbit: 'QBITTORRENT PIPELINE'
  };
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
            <p>NIGHT CITY COMMAND CENTER &bull; {viewSubtitles[activeView]}</p>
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
    {:else if activeView === 'tailnet'}
      <TailnetTab
        data={tailnetData}
        loading={tailnetLoading}
        error={tailnetError}
        {autoRefresh}
        onRefresh={() => void fetchTailnet()}
        onToggleAutoRefresh={() => (autoRefresh = !autoRefresh)}
        onCopyToast={showToast}
      />
    {:else if activeView === 'jellyfin'}
      <JellyfinDeck
        stateData={jellyfinState}
        loading={jellyfinLoading}
        onRefresh={fetchJellyfin}
        onToast={showToast}
      />
    {:else}
      <QbitPipeline
        stateData={qbitState}
        loading={qbitLoading}
        onRefresh={fetchQbit}
        onToast={showToast}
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
