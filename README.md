# Edge Gateway (Caddy Ingress & Landing Portal)

A decoupled, high-resilience reverse proxy and **tablet-first Cyberpunk Command Center PWA** (Svelte 5 + Bun) for the host's application stack, running **Caddy v2** with native **Tailscale MagicDNS SSL** integration.

---

## 🏛️ Architecture Overview

The ingress layer runs as an independent Docker Compose project located in `edge-gateway/`, separated from application stacks like `media-server`.

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        TClient["Tailscale Client\n(Remote iOS / Android / Laptop)"]
        LClient["Local LAN Client\n(192.168.1.0/24)"]
    end

    subgraph Host["Host Machine (netocp-macbookpro11-4)"]
        subgraph Gateway["Edge Gateway Stack (~/git/edge-gateway)"]
            Caddy["Caddy Reverse Proxy\n(Ports 80, 443, 443/udp)"]
            Dashboard["Command Center PWA\n(Svelte 5 + Bun :3000)"]
            TS_Sock["Tailscale Socket\n(/var/run/tailscale/tailscaled.sock)"]
        end

        subgraph Networks["Docker Bridge Networks"]
            ProxyNet["proxy-net (External Bridge)"]
            MediaNet["media-net (172.20.0.0/16)"]
        end

        subgraph MediaServer["Media Stack (~/git/media-server)"]
            Radarr["Radarr :7878"]
            Sonarr["Sonarr :8989"]
            SonarrAnime["Sonarr (Anime) :8989"]
            Prowlarr["Prowlarr :9696"]
            Bazarr["Bazarr :6767"]
            BazarrAnime["Bazarr (Anime) :6767"]
            Gluetun["Gluetun VPN Gateway\n(Dispatcharr / Uchiyomi)"]
        end
    end

    subgraph NAS["NAS (192.168.1.212)"]
        NAS_Jellyfin["Jellyfin :8096"]
        NAS_QBit["qBittorrent :8080"]
    end

    TClient -->|MagicDNS HTTPS:443| Caddy
    LClient -->|HTTP:80| Caddy
    Caddy -.->|Fetch Let's Encrypt Certs| TS_Sock
    Caddy -->|Serve Command Center| Dashboard
    Dashboard -.->|Read Devices / IPs| TS_Sock

    Caddy -->|Reverse Proxy| MediaNet
    Caddy -->|Reverse Proxy LAN| NAS_Jellyfin
    Caddy -->|Reverse Proxy LAN| NAS_QBit
    MediaNet --> Radarr
    MediaNet --> Sonarr
    MediaNet --> SonarrAnime
    MediaNet --> Prowlarr
    MediaNet --> Bazarr
    MediaNet --> BazarrAnime
    MediaNet --> Gluetun
```

### Why Separate from `media-server`?
1. **Zero Blast Radius**: Restarting, upgrading, or modifying `media-server` containers never interrupts Caddy, the landing portal, or host-wide SSL termination.
2. **Layered Isolation**: Caddy does not mount host storage volumes (`/data`, config directories) or VPN secrets.
3. **Extensibility**: Future independent stacks (e.g. Home Assistant, Portainer, Prometheus/Grafana) can attach to `proxy-net` without altering media configs.

---

## 🚀 Quick Start

### 1. Ensure `proxy-net` is created
```bash
docker network create proxy-net
```

### 2. Configure Environment (`.env`)
The `.env` file contains your Tailscale node domain and host LAN IP:
```bash
# In ~/git/edge-gateway/.env
TAILSCALE_DOMAIN=netocp-macbookpro11-4.tail5e7831.ts.net
HOST_IP=192.168.1.247
NAS_IP=192.168.1.212

# Media Deck integrations (optional URL overrides default to NAS_IP ports 8096/8080)
JELLYFIN_API_KEY=<your-jellyfin-api-key>
JELLYFIN_USER_ID=netocp
QBIT_USER=<your-qbit-username>
QBIT_PASS=<your-qbit-password>
# QBIT_GLUETUN_URL=http://192.168.1.212:8000
```

### 3. Start Edge Gateway
```bash
cd /home/netocp/git/edge-gateway
docker compose up -d
```

Check logs to verify startup:
```bash
docker compose logs -f
```

---

## 🔒 Tailscale SSL Integration

Caddy natively communicates with the local Tailscale daemon socket mounted at `/var/run/tailscale/tailscaled.sock:ro`. When a request arrives at your MagicDNS address (`netocp-macbookpro11-4.tail5e7831.ts.net`), Caddy automatically requests and renews Let's Encrypt certificates directly through Tailscale.

> [!IMPORTANT]
> **Enable HTTPS Certificates in Tailscale:**
> Tailscale requires that **HTTPS Certificates** be activated for your tailnet:
> 1. Open the [Tailscale Admin Console](https://login.tailscale.com/admin/dns).
> 2. Go to **DNS** > **HTTPS Certificates**.
> 3. Click **Enable HTTPS Certificates**.
> 
> Once enabled, Caddy issues and manages legitimate Let's Encrypt TLS certificates automatically with zero extra scripts.

---

## 🌐 Routes & Portal Ingress

| Service | Category | Caddy Ingress Subpath | Container Target | Direct Host Fallback |
| :--- | :--- | :--- | :--- | :--- |
| **Command Center PWA** | Dashboard & Tailnet | `/` & `/_cc/api/*` | `command-center:3000` (Svelte + Bun) | `http://192.168.1.247:80` |
| **Jellyfin** | Streaming | `/jellyfin/` | `192.168.1.212:8096` (NAS) | `http://192.168.1.212:8096` |
| **Sonarr** | TV Automation | `/sonarr/` | `sonarr:8989` | `http://192.168.1.247:8989` |
| **Sonarr (Anime)** | Anime Automation | `/anime/`, `/sonarr-anime/` | `sonarr-anime:8989` | `http://192.168.1.247:8990` |
| **Radarr** | Movie Automation | `/radarr/` | `radarr:7878` | `http://192.168.1.247:7878` |
| **Prowlarr** | Indexers | `/prowlarr/` | `prowlarr:9696` | `http://192.168.1.247:9696` |
| **Bazarr** | Subtitles | `/bazarr/` | `bazarr:6767` | `http://192.168.1.247:6767` |
| **Bazarr (Anime)**| Anime Subtitles | `/bazarr-anime/` | `bazarr-anime:6767` | `http://192.168.1.247:6768` |
| **qBittorrent** | Torrents (NAS) | `/qbit/`, `/qbittorrent/` | `192.168.1.212:8080` (NAS) | `http://192.168.1.212:8080` |

---

## 🛠️ Management & Maintenance

### Reload Caddy without Downtime
If you edit `Caddyfile`, reload the configuration instantly without restarting the container:
```bash
docker exec -w /etc/caddy caddy caddy reload
```

### Validate Caddyfile Syntax
```bash
docker exec -w /etc/caddy caddy caddy validate
```

### View Live Access Logs
```bash
docker compose logs -f caddy command-center
```

---

## 🧪 Testing with a Real Tailscale Container

Set `TS_AUTHKEY` in `/home/netocp/git/edge-gateway/.env` and launch the isolated test override:

```bash
cd /home/netocp/git/edge-gateway
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build tailscale-test command-center
curl -s http://127.0.0.1:3000/_cc/api/tailscale/devices
docker compose -f docker-compose.yml -f docker-compose.test.yml down -v
```
