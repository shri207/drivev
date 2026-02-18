# DrieV — OAuth, Rate Limiting, Metadata & Scalability

## 1. Authentication Strategy (Multi-Provider OAuth)

### 1.1 OAuth Flow Per Provider

```
User clicks "Connect Google Drive"
        │
        ▼
┌────────────────────────────┐
│ 1. Frontend → /auth/init   │
│    params: provider=gdrive │
└────────────┬───────────────┘
             ▼
┌────────────────────────────┐
│ 2. Backend generates:      │
│    • state token (CSRF)    │
│    • PKCE code_verifier    │
│    • code_challenge        │
│    Stores in Redis (5min)  │
└────────────┬───────────────┘
             ▼
┌────────────────────────────┐
│ 3. Redirect to provider's  │
│    OAuth consent screen    │
│    Scopes: files.readwrite │
└────────────┬───────────────┘
             ▼
┌────────────────────────────┐
│ 4. User grants permission  │
│    Provider redirects back │
│    with auth code          │
└────────────┬───────────────┘
             ▼
┌────────────────────────────┐
│ 5. Backend exchanges code  │
│    for access + refresh    │
│    tokens (with PKCE)      │
└────────────┬───────────────┘
             ▼
┌────────────────────────────┐
│ 6. Encrypt tokens with     │
│    server-side key          │
│    Store in provider_accounts│
│    Fetch initial quota     │
└────────────────────────────┘
```

### 1.2 Provider OAuth Configuration

| Provider | Scopes Required | Token Lifetime | Free Quota |
|----------|----------------|----------------|-----------|
| Google Drive | `drive.file` | 1 hour (refresh: indefinite) | 15 GB |
| Dropbox | `files.content.write`, `files.content.read` | 4 hours (refresh: indefinite) | 2 GB |
| OneDrive | `Files.ReadWrite`, `offline_access` | 1 hour (refresh: 90 days*) | 5 GB |
| Box | `root_readwrite` | 1 hour (refresh: 60 days) | 10 GB |

*OneDrive refresh tokens must be used within 90 days or they expire.

### 1.3 Token Refresh Strategy

```
Background Job: TokenRefreshWorker (runs every 5 minutes)

1. Query: SELECT * FROM provider_accounts
          WHERE token_expires < NOW() + INTERVAL '10 minutes'
          AND is_healthy = TRUE

2. For each expiring token:
   a. Call provider's token refresh endpoint
   b. Encrypt new tokens
   c. Update provider_accounts row
   d. If refresh fails (token revoked):
      - Mark is_healthy = FALSE
      - Notify user via WebSocket: "Google Drive #2 disconnected"
      - Do NOT delete chunks — they may still be readable
```


## 2. Metadata Management

### 2.1 Virtual Filesystem Abstraction

The metadata service presents a traditional filesystem to clients:

```
/                              (root)
├── Documents/
│   ├── report.pdf             → 15 chunks across GDrive + Dropbox
│   └── notes.txt              → 1 chunk on OneDrive (tiny file)
├── Photos/
│   ├── vacation/
│   │   ├── img001.jpg         → 3 chunks across 2 providers
│   │   └── img002.jpg         → 3 chunks across 2 providers
│   └── profile.png            → 1 chunk on GDrive
└── Videos/
    └── presentation.mp4       → 120 chunks across 4 providers
```

### 2.2 Metadata Manifest (per file version)

```json
{
  "file_id": "uuid-...",
  "version": 3,
  "original_name": "report.pdf",
  "size_bytes": 157286400,
  "mime_type": "application/pdf",
  "encryption": {
    "algorithm": "AES-256-GCM",
    "wrapped_key": "base64...",
    "iv": "base64..."
  },
  "chunks": [
    {
      "index": 0,
      "size": 10485760,
      "hash": "sha256:abc123...",
      "provider": "google_drive",
      "account_id": "uuid-...",
      "remote_path": "/driev/a1b2c3/chunk_000.bin",
      "is_parity": false
    }
  ],
  "manifest_signature": "ed25519:xyz789..."
}
```


## 3. API Rate Limit Management

### 3.1 Provider Rate Limits

| Provider | Rate Limits | Strategy |
|----------|------------|----------|
| Google Drive | 12,000 queries/100s/user, 1B/day/project | Per-user token bucket, batch API |
| Dropbox | 200 calls/user/5min (write), 1000/5min (read) | Aggressive queuing, batch uploads |
| OneDrive | 10,000 requests/10min/app | Sliding window counter |
| Box | 10 requests/second/user | Token bucket with 100ms spacing |

### 3.2 Rate Limiter Implementation

```
┌─────────────────────────────────────────────┐
│           Per-Provider Rate Limiter          │
│                                             │
│  Redis-based sliding window + token bucket  │
│                                             │
│  Key: ratelimit:{userId}:{provider}         │
│                                             │
│  Before each API call:                      │
│    1. Check remaining tokens                │
│    2. If tokens available → proceed         │
│    3. If exhausted → queue with delay       │
│    4. If 429 received → exponential backoff │
│       (1s → 2s → 4s → 8s → max 60s)        │
│                                             │
│  Strategies:                                │
│    • Batch multiple small ops into one call │
│    • Spread uploads across providers        │
│    • Pre-fetch tokens before burst ops      │
│    • Use resumable uploads (fewer calls)    │
└─────────────────────────────────────────────┘
```

### 3.3 Smart Scheduling

```
Upload 100 chunks across 4 providers:

Provider     | Limit     | Allocated | Delay Between
-------------|-----------|-----------|---------------
Google Drive | High      | 35 chunks | 50ms
OneDrive     | Medium    | 30 chunks | 100ms
Box          | Medium    | 25 chunks | 120ms
Dropbox      | Tight     | 10 chunks | 300ms

→ Placement engine considers rate limits as a factor in chunk distribution
→ Slower providers get fewer chunks, faster ones get more
```


## 4. Scalability Strategy

### 4.1 Scaling Axes

```
10K users → 100K users → 1M users

┌─────────────────────────────────────────────────────┐
│ HORIZONTAL SCALING STRATEGY                         │
│                                                     │
│ Stateless Services (scale freely):                  │
│   • API Gateway         → N instances behind LB     │
│   • Auth Service         → N instances              │
│   • Metadata Service     → N instances              │
│   • File Orchestrator    → N instances              │
│                                                     │
│ Stateful Services (scale carefully):                │
│   • PostgreSQL           → Read replicas + PgBouncer│
│                            → Partitioning at 1M+    │
│   • Redis                → Redis Cluster (3+ nodes) │
│   • BullMQ Workers       → Scale workers per queue  │
│                                                     │
│ Key Bottleneck: Provider API rate limits             │
│   → This is the TRUE ceiling, not our infra         │
│   → Mitigation: spread users across multiple API    │
│     project credentials (credential pooling)        │
└─────────────────────────────────────────────────────┘
```

### 4.2 Database Scaling Path

| Stage | Users | Strategy |
|-------|-------|---------|
| MVP | 0–10K | Single PostgreSQL, PgBouncer connection pool |
| Growth | 10–100K | Read replicas for metadata queries, partitioning `chunks` by user_id |
| Scale | 100K–1M | Citus (distributed PG) or shard by user_id, dedicated analytics DB |

### 4.3 Caching Strategy

```
Redis Cache Layers:

L1: Session + Auth tokens (TTL: 15 min)
    Key: session:{sessionId}
    
L2: User quota snapshots (TTL: 5 min)
    Key: quota:{userId}
    Avoids hitting provider APIs for dashboard display

L3: File metadata hot cache (TTL: 10 min)
    Key: meta:{fileId}:{version}
    Most recently accessed files' chunk manifests

L4: Provider health status (TTL: 1 min)
    Key: health:{providerId}
    Quick lookups during placement decisions
```


## 5. Sync Strategy (Desktop Client)

### 5.1 Sync Protocol

```
┌──────────────┐          ┌──────────────┐
│ Desktop      │  WSS     │  Sync        │
│ Client       │◄────────►│  Service     │
│              │          │              │
│ • File       │          │ • Change     │
│   watcher    │          │   feed       │
│   (chokidar) │          │   (per-user) │
│ • Local DB   │          │ • Conflict   │
│   (SQLite)   │          │   resolver   │
│ • Sync       │          │ • Delta      │
│   engine     │          │   sync       │
└──────────────┘          └──────────────┘

Sync Algorithm:
1. Client connects via WebSocket
2. Server sends changelog since last sync cursor
3. Client applies remote changes to local FS
4. Client sends local changes to server
5. Conflicts resolved by:
   a. Last-write-wins (default)
   b. Fork-and-rename (if both modified)
   c. User prompt (configurable)
6. Sync cursor updated on both sides
```

### 5.2 Selective Sync & Smart Caching

```
Selective Sync:
  User can choose which folders to sync locally
  Unsynced files appear as "cloud-only" placeholders
  
Smart Caching:
  Recently accessed files cached locally with LRU eviction
  Cache size configurable (default: 5GB local limit)
  Pinned files never evicted
```
