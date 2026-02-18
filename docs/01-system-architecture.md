# DrieV — System Architecture & Tech Stack

## 1. Vision

DrieV is a **virtual drive layer** that unifies multiple free cloud storage accounts (Google Drive, Dropbox, OneDrive, Box, etc.) into a single logical filesystem. It is NOT a UI aggregator — it acts as a transparent abstraction over heterogeneous storage backends with file chunking, encryption, and redundancy.

## 2. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                 │
│  ┌──────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────┐ │
│  │ Web App  │  │ Desktop Sync │  │  Mobile App  │  │  CLI Tool  │ │
│  │ (React)  │  │  (Electron)  │  │ (React Nat.) │  │  (Node.js) │ │
│  └────┬─────┘  └──────┬───────┘  └──────┬───────┘  └─────┬──────┘ │
└───────┼────────────────┼────────────────┼─────────────────┼────────┘
        │                │                │                 │
        └────────────────┴───────┬────────┴─────────────────┘
                                 │ HTTPS/WSS
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                       API GATEWAY (Kong / Nginx)                    │
│                    Rate Limiting · Auth · Routing                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
        ┌──────────────────────┼──────────────────────┐
        ▼                      ▼                      ▼
┌──────────────┐  ┌────────────────────┐  ┌───────────────────┐
│  Auth Service│  │  File Orchestrator │  │  Metadata Service │
│  (OAuth Hub) │  │  (Core Engine)     │  │  (Virtual FS)     │
│              │  │                    │  │                   │
│ • OAuth2     │  │ • Upload pipeline  │  │ • File tree       │
│ • Token mgmt│  │ • Download recon.  │  │ • Search/index    │
│ • Provider   │  │ • Chunking engine  │  │ • Versioning      │
│   registry   │  │ • Encryption       │  │ • Sharing          │
└──────┬───────┘  │ • Redundancy       │  └────────┬──────────┘
       │          │ • Placement engine  │           │
       │          └─────────┬──────────┘           │
       │                    │                      │
       │          ┌─────────▼──────────┐           │
       │          │  Provider Adapter  │           │
       │          │  Layer (PAL)       │           │
       │          │                    │           │
       │          │ ┌───────┐ ┌──────┐│           │
       │          │ │GDrive │ │Dropbx││           │
       │          │ │Adapter│ │Adapt.││           │
       │          │ └───────┘ └──────┘│           │
       │          │ ┌───────┐ ┌──────┐│           │
       │          │ │OneDrv │ │ Box  ││           │
       │          │ │Adapter│ │Adapt.││           │
       │          │ └───────┘ └──────┘│           │
       │          └────────┬──────────┘           │
       │                   │                      │
       ▼                   ▼                      ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        DATA LAYER                                   │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────┐               │
│  │ PostgreSQL │  │    Redis     │  │ Cloud Storage│               │
│  │ (metadata) │  │  (cache/     │  │  Providers   │               │
│  │            │  │   sessions)  │  │  (actual     │               │
│  │            │  │              │  │   file data) │               │
│  └────────────┘  └──────────────┘  └──────────────┘               │
│  ┌────────────┐                                                    │
│  │ RabbitMQ / │  ← Async job queue for uploads, downloads,        │
│  │ Bull (MQ)  │    sync operations, health checks                 │
│  └────────────┘                                                    │
└─────────────────────────────────────────────────────────────────────┘
```

## 3. Tech Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| **Frontend (Web)** | React 18 + TypeScript + Vite | Fast dev, rich ecosystem, SSR-ready |
| **Desktop Sync** | Electron + chokidar (file watcher) | Cross-platform, native FS access |
| **API Gateway** | Kong or Nginx + Lua | Rate limiting, auth, routing, caching |
| **Backend** | Node.js (NestJS) + TypeScript | Async I/O perfect for streaming/proxy workloads |
| **File Orchestrator** | NestJS microservice | Core chunking, encryption, placement logic |
| **Auth Service** | NestJS microservice | OAuth2 flows, token refresh, provider registry |
| **Metadata Service** | NestJS microservice | Virtual filesystem CRUD, search, versioning |
| **Database** | PostgreSQL 16 | ACID, JSONB for flexible metadata, proven at scale |
| **Cache** | Redis 7 | Sessions, token cache, hot metadata, rate counters |
| **Message Queue** | BullMQ (Redis-backed) | Job scheduling, retry logic, priority queues |
| **Object Storage** | Provider APIs (GDrive, Dropbox, etc.) | The actual storage backends |
| **Search** | PostgreSQL FTS → Elasticsearch (later) | Start simple, scale when needed |
| **Monitoring** | Prometheus + Grafana + Sentry | Metrics, dashboards, error tracking |
| **CI/CD** | GitHub Actions + Docker + Terraform | Automated build, test, deploy |
| **Container Orchestration** | Docker Compose (MVP) → K8s (scale) | Progressive complexity |

## 4. Core Services Breakdown

### 4.1 Auth Service
- Manages OAuth2 authorization code flows for each provider
- Stores encrypted refresh tokens in PostgreSQL
- Runs a background job to proactively refresh tokens before expiry
- Provides a unified `getValidToken(userId, providerId)` API to other services
- Handles provider registration (add/remove accounts)

### 4.2 File Orchestrator (Core Engine)
This is the heart of DrieV:
- **Upload Pipeline**: Encrypt → Chunk → Place → Upload → Confirm
- **Download Pipeline**: Locate chunks → Download in parallel → Reassemble → Decrypt → Stream
- **Placement Engine**: Decides WHERE to store each chunk based on available space, provider health, and redundancy policy
- **Health Monitor**: Checks provider connectivity and quota availability

### 4.3 Metadata Service
- Maintains the virtual filesystem tree (folders, files, permissions)
- Maps virtual files → physical chunks across providers
- Handles search, versioning, trash, and sharing
- Provides the file browser API consumed by all clients

### 4.4 Provider Adapter Layer (PAL)
Each adapter implements a common interface:
```typescript
interface StorageAdapter {
  getQuota(): Promise<QuotaInfo>;
  uploadChunk(chunk: Buffer, remotePath: string): Promise<ChunkRef>;
  downloadChunk(chunkRef: ChunkRef): Promise<Readable>;
  deleteChunk(chunkRef: ChunkRef): Promise<void>;
  listFiles(path: string): Promise<RemoteFile[]>;
  getHealth(): Promise<HealthStatus>;
}
```
- Adapters normalize errors, handle retries, and respect provider-specific rate limits
- New providers are added by implementing this interface — **plugin architecture**

## 5. Data Flow — File Upload

```
User selects file "report.pdf" (150MB)
         │
         ▼
┌─────────────────────┐
│ 1. Client encrypts  │  Client-side AES-256-GCM encryption
│    file with user's │  (zero-knowledge: server never sees plaintext)
│    derived key       │
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 2. Upload encrypted │  Streamed upload via chunked HTTP
│    blob to server   │
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 3. Chunking Engine  │  Split into N chunks (default 10MB each)
│    splits blob      │  → 15 chunks for 150MB
│                     │  SHA-256 hash per chunk for integrity
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 4. Redundancy       │  Reed-Solomon erasure coding (optional)
│    Engine           │  Creates M parity chunks (e.g., 3 parity)
│                     │  → 18 total chunks (15 data + 3 parity)
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 5. Placement Engine │  Algorithm: round-robin weighted by free space
│    assigns chunks   │  Constraints: no 2 copies on same provider
│    to providers     │  Result: GDrive(6), Dropbox(5), OneDrive(7)
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 6. Parallel Upload  │  BullMQ jobs, one per chunk
│    to providers     │  3 retries with exponential backoff
│                     │  Progress tracked in metadata DB
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 7. Metadata commit  │  Atomic transaction: file record + chunk map
│                     │  Status: "available"
└─────────────────────┘
```

## 6. Data Flow — File Download

```
User requests "report.pdf"
         │
         ▼
┌─────────────────────┐
│ 1. Metadata lookup  │  Get chunk manifest from DB
│                     │  → 15 data chunks + locations
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 2. Parallel download│  Concurrent downloads from providers
│    of all chunks    │  Fastest-provider-first strategy
│                     │  If chunk fails → use parity to reconstruct
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 3. Integrity check  │  Verify SHA-256 hash per chunk
│                     │  Retry or reconstruct on mismatch
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 4. Reassemble       │  Concatenate chunks in order
│                     │  Stream to client
└─────────┬───────────┘
          ▼
┌─────────────────────┐
│ 5. Client decrypts  │  AES-256-GCM with user's key
│                     │  User sees original report.pdf
└─────────────────────┘
```
