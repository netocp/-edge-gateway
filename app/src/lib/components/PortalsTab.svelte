<script lang="ts">
  import { CATEGORIES, SERVICE_NODES, resolveDirectUrl } from '../services';
  import type { PortalConfig, ServiceCategory, TailnetResponse } from '../types';

  interface Props {
    config: PortalConfig;
    tailnet: TailnetResponse | null;
  }

  let { config, tailnet }: Props = $props();

  let searchQuery = $state('');
  let selectedCategory = $state<'all' | ServiceCategory>('all');

  let browserHost = $derived(
    typeof window !== 'undefined' ? window.location.hostname : config.hostIp
  );

  let normalizedQuery = $derived(searchQuery.trim().toLowerCase());

  let visibleSections = $derived(
    CATEGORIES.filter((cat): cat is Required<typeof cat> => cat.id !== 'all')
      .filter((cat) => selectedCategory === 'all' || selectedCategory === cat.id)
      .map((cat) => {
        const items = SERVICE_NODES.filter((node) => {
          if (node.category !== cat.id) return false;
          if (!normalizedQuery) return true;
          const haystack = `${node.name} ${node.tag} ${node.description} ${node.keywords}`.toLowerCase();
          return haystack.includes(normalizedQuery);
        });
        return { ...cat, items };
      })
      .filter((section) => section.items.length > 0)
  );

  let selfNode = $derived(tailnet?.devices.find((d) => d.isSelf) ?? null);
</script>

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
      placeholder="SEARCH PORTALS // EXEC QUERY..."
      aria-label="Search portals"
    />
    {#if searchQuery}
      <button
        type="button"
        class="search-clear"
        aria-label="Clear search"
        onclick={() => (searchQuery = '')}
      >
        ✕
      </button>
    {/if}
  </div>

  <div class="filter-tags" role="group" aria-label="Service categories">
    {#each CATEGORIES as cat}
      <button
        type="button"
        class="filter-btn"
        class:active={selectedCategory === cat.id}
        onclick={() => (selectedCategory = cat.id)}
      >
        {cat.label}
      </button>
    {/each}
  </div>
</div>

{#if visibleSections.length === 0}
  <div class="empty-state">
    NO MATCHING PORTAL NODES FOR "{searchQuery}". CLEAR SEARCH OR RESET CATEGORY FILTER.
  </div>
{:else}
  {#each visibleSections as section}
    <section class="category-section" data-cat={section.id}>
      <h2 class="category-title">
        {section.sectionTitle} <span>// {section.sectionCode}</span>
      </h2>
      <div class="services-grid">
        {#each section.items as node (node.id)}
          {@const direct = resolveDirectUrl(node, config, browserHost)}
          <div class="card">
            <div class="card-top">
              <div class="app-icon {node.iconClass}">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={node.iconPath} />
                </svg>
              </div>
              <div class="app-meta">
                <h2>{node.name}</h2>
                <span class="app-tag">{node.tag}</span>
              </div>
            </div>
            <p class="app-desc">{node.description}</p>
            <div class="card-actions">
              {#if node.primaryHref}
                <a
                  href={node.primaryHref}
                  class="btn"
                  class:btn-primary={node.accent === 'primary'}
                  class:btn-action-red={node.accent === 'red'}
                >
                  CONNECT
                </a>
              {:else}
                <a
                  href={direct.url}
                  target="_blank"
                  rel="noopener"
                  class="btn"
                  class:btn-primary={node.accent === 'primary'}
                  class:btn-action-red={node.accent === 'red'}
                >
                  CONNECT
                </a>
              {/if}
              <a
                href={direct.url}
                target="_blank"
                rel="noopener"
                class="btn btn-secondary"
                title={direct.title}
              >
                {direct.label}
              </a>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/each}
{/if}

<div class="info-card">
  <div class="info-header">
    <h3>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8h16v10z"
        />
      </svg>
      CYBERDECK // TELEMETRY & ROUTING MATRIX
    </h3>
  </div>
  <p class="info-body">
    INGRESS NODE ACTIVE. CADDY LAYER TERMINATES TAILSCALE MAGICDNS HTTPS AUTOMATICALLY VIA LOCAL
    DAEMON SOCKET. ISOLATED FROM CORE APPLICATION STORAGE WITH ZERO PRIVILEGE LEAK.
  </p>
  <div class="info-grid">
    <div class="info-stat">
      <span>MAGICDNS_FQDN</span>
      <code>https://{selfNode?.dnsName || config.tailscaleDomain}</code>
    </div>
    <div class="info-stat">
      <span>HOST_LAN_INTERFACE</span>
      <code>http://{config.hostIp}:80</code>
    </div>
    <div class="info-stat">
      <span>NAS_MEDIA_NODE</span>
      <code>{config.nasIp} (Jellyfin :8096 &bull; qBit :8080)</code>
    </div>
    <div class="info-stat">
      <span>ACTIVE_NETWORKS</span>
      <code>proxy-net &bull; media-net</code>
    </div>
    <div class="info-stat">
      <span>TAILNET_MESH</span>
      <code>
        {#if tailnet}
          {tailnet.onlineCount}/{tailnet.totalCount} ONLINE // {tailnet.backendState.toUpperCase()}
        {:else}
          TAILSCALE_SOCKET_V1 // READY
        {/if}
      </code>
    </div>
  </div>
</div>
