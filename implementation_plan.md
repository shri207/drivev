# Unified Cloud Storage System Architecture - "Project Chimera"

## 1. Executive Summary
"Project Chimera" is a unified virtual filesystem that aggregates multiple free cloud storage accounts (Google Drive, Dropbox, OneDrive) into a single, logical, encrypted drive. It provides redundancy, increased capacity, and privacy by sharding data across providers.

## 2. High-Level Architecture

The system follows a microservices architecture to segregate the heavy I/O of file processing from metadata management.

```mermaid
graph TD
    Client[Web Client / Desktop Agent] -->|HTTPS| LB[Load Balancer]
    LB --> Gateway[API Gateway]
    
    Gateway --> Auth[Auth Service]
    Gateway --> Meta[Metadata Service]
    Gateway --> Block[Block/Stream Service]
    
    Auth --> DB[(Postgres/Redis)]
    Meta --> DB
    
    Block -->|Stream| Encrypt[Encryption Engine]
    Encrypt -->|Chunks| Manager[Transfer Manager]
    
    Manager -->|API| GDrive[Google Drive]
    Manager -->|API| OD[OneDrive]
    Manager -->|API| DBX[Dropbox]
    
    Manager -.->|Queue| Worker[Background Workers]
    Worker -->|Retry/Sync| Manager
```

### Core Components
1.  **Client (Web/Desktop)**:
    *   **Web**: React/Next.js. Handles file selection, drag-and-drop, generic file management.
    *   **Standard Mode**: Uploads to Backend.
    *   **Zero-Knowledge Mode (Adanced)**: WASM-based inc-browser encryption and chunking (heavy CPU/RAM usage, but maximum privacy).
    *   **Desktop**: Electron/Rust. Virtual File System driver (FUSE/Dokany) for native OS mounting.

2.  **Auth Service**:
    *   Manages user identity (JWT).
    *   Manages **Provider OAuth Tokens**. Critical: Needs secure storage for refresh tokens.
    *   Handles token rotation and refreshing automatically.

3.  **Metadata Service**:
    *   Stores the "Virtual File System" (VFS) tree.
    *   Maps Virtual Files -> List of Chunks -> Locations on Providers.
    *   Doesn't touch binary data, strictly relational structural data.

4.  **Block/Stream Service (The Engine)**:
    *   **Ingest**: Receives file streams.
    *   **Chunking**: Splits stream into fixed-size chunks (e.g., 4MB, 16MB) or variable (CDC).
    *   **Process**: Compresses (Zstd) -> Encrypts (AES-256-GCM) -> Erasure Codes (Reed-Solomon).
    *   **Distribute**: Pushes chunks to optimal providers based on available space and rate limits.

5.  **Background Workers**:
    *   Housekeeping: Token refresh, Re-balancing (if a drive gets full), Scrubbing (deleting orphaned chunks), Trash cleanup.

---

## 3. Technology Stack

### Backend
*   **Language**: **Go (Golang)**. 
    *   *Why*: Superior concurrency primitives (goroutines) for handling thousands of simultaneous upload streams and extensive I/O waiting without overhead.
*   **Web Framework**: Fiber or Echo (Go), or NestJS (Node) if team prefers TS. *Recommendation: Go.*
*   **Orchestration**: Kubernetes (K8s) or Docker Swarm.

### Frontend
*   **Framework**: **Next.js (React)**.
*   **State Management**: Zustand (lightweight) or TanStack Query (perfect for async file lists).
*   **Cryptography**: Web Crypto API / WASM (Rust compiled to WASM for shared logic with desktop).

### Database
*   **Primary DB**: **PostgreSQL**. Robust, relational, ACID compliance is required for file system integrity.
*   **Caching/Queue**: **Redis**. Caching file lists, distributed locks (preventing write conflicts), Job queue (BullMQ/Asynq).

---

## 4. Key Technical Strategies

### A. Authentication (OAuth Hub)
One user = Many Providers.
*   **Strategy**: Use `passport.js` (Node) or `goth` (Go) for OAuth flows.
*   **Token Storage**: Encrypt Access/Refresh tokens in DB using a Master Key (KMS).
*   **Refresh Loop**: A background worker checks for tokens expiring in <5 mins and refreshes them.

### B. File Chunking & Reconstruction (The "RAID 5" of Cloud)
To store a 100MB file across 3 accounts with 50MB free each:
1.  **Split**: File -> N chunks.
2.  **Redundancy (Erasure Coding)**: Use Reed-Solomon (N data shards + M parity shards).
    *   *Example*: 100MB file -> Split into 4 x 25MB shards. Add 2 x 25MB parity shards. Total: 150MB.
    *   *Benefit*: Can lose ANY 2 drives (providers) and still recover the file.
3.  **Distribution**: Upload Shard 1->GDrive, Shard 2->OneDrive, Shard 3->DropBox, etc.

**Simpler MVP Approach (Mirroring):**
*   Chunk file (10MB blocks).
*   Upload each chunk to Provider A.
*   Async queue uploads copy of chunk to Provider B.
*   *Pros*: Easier to implement. *Cons*: Uses 2x storage.

### C. Database Schema (ER Diagram)

```mermaid
erDiagram
    USERS ||--o{ ACCOUNTS : owns
    USERS ||--o{ FILES : owns
    FILES ||--o{ FILES : parent
    FILES ||--o{ CHUNKS : contains
    ACCOUNTS ||--o{ CHUNK_REPLICAS : stores
    CHUNKS ||--o{ CHUNK_REPLICAS : has_copy

    USERS {
        uuid id PK
        string email
        string password_hash
        string master_key_salt
        timestamp created_at
    }

    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        enum provider_type "gdrive, onedrive, dropbox"
        jsonb credentials "Encrypted OAuth Tokens"
        bigint quota_total
        bigint quota_used
        boolean is_rate_limited
        timestamp rate_limit_reset
    }

    FILES {
        uuid id PK
        uuid user_id FK
        uuid parent_id FK "Nullable (Root)"
        string name
        bigint size
        string mime_type
        boolean is_folder
        string encryption_iv
        jsonb erasure_coding_config
    }

    CHUNKS {
        uuid id PK
        uuid file_id FK
        int sequence_index
        bigint size
        string hash "SHA-256 integrity"
    }

    CHUNK_REPLICAS {
        uuid id PK
        uuid chunk_id FK
        uuid account_id FK
        string remote_file_id "Provider's ID"
        enum status "pending, synced, error"
    }
```

### D. Security & Encryption
**Zero-Knowledge (Ideal)**:
1.  User enters passphrase.
2.  Client derives `UserMasterKey`.
3.  Client generates `FileKey` for upload.
4.  Data encrypted *before* leaving browser.
5.  Server sees only blobs.

**Server-Side Encryption (MVP)**:
1.  Server holds keys (encrypted by user password).
2.  Data in transit is TLS 1.3.
3.  Data at rest (on GDrive/OneDrive) is AES-256 encrypted blob.
4.  Providers cannot read files.

### E. Rate Limit Handling
*   **Problem**: Providers ban API keys if you hit them too hard.
*   **Solution**: 
    1.  **Central "Budget"**: Redis tracks requests/min per provider.
    2.  **Backpressure**: If GDrive 429s, pause GDrive queue for X seconds, route new chunks to OneDrive.
    3.  **User-defined Keys**: Allow power users to bring their own API Credentials (Client ID/Secret) to bypass shared quotas.

---

## 5. Deployment & Cost Analysis

### Infrastructure Costs (Scenario: 10,000 Users)
**Assumptions**:
*   Total Storage: 10k users * 100GB avg = **1 Petabyte** (Virtual).
*   Active Users: 10% daily (1,000 users).
*   Bandwidth: 1GB download/user/day = **1 TB / day** (~30TB/month).

| Item | Service / Provider | Specs | est. Cost / Month |
| :--- | :--- | :--- | :--- |
| **Compute (App/API)** | Hetzner Cloud (CPX41) x 3 | 16 vCPU, 32GB RAM total | $150 |
| **Compute (Background Workers)** | Hetzner Cloud (CPX31) x 2 | 8 vCPU, 16GB RAM total | $80 |
| **Load Balancer** | Hetzner LB | High Availability | $20 |
| **Database (Postgres)** | Managed (DigitalOcean/AWS) | 4 vCPU, 8GB RAM, 100GB Storage | $100 |
| **Cache (Redis)** | Managed | In-memory 2GB | $30 |
| **Bandwidth (Egress)** | Hetzner / OVH | 30TB Included (Excess @ ~€1/TB) | ~$50 (Buffer) |
| **Domain & SSL** | Cloudflare | Pro Plan | $20 |
| **Total** | | | **~$450 / month** |

**Cost per User**: $0.045 / month.
**Revenue Potential**:
*   Free Tier: Ad-supported or limited to 3 drives.
*   Pro Tier ($5/mo): Unlimited drives, Priority Support.
*   **Profit Margin**: Extremely high (>90%) since *storage* cost is $0 (borne by user's free accounts).

### Deployment Strategy
1.  **Core**: Kubernetes Cluster on DigitalOcean/Linode (Cost-effective).
2.  **Database**: Managed Postgres (Reliability).
3.  **Queues**: Redis.

---

## 6. Implementation Roadmap

### Phase 1: The Core (MVP)
*   Unified Auth (Google + OneDrive).
*   Simple File Upload (Server-side encryption).
*   Basic Metadata (Virtual folders).
*   Download/Stream back.

### Phase 2: Redundancy & Scale
*   Implement Erasure Coding (Reed-Solomon).
*   Worker queues for background replication.
*   "Smart" upload router (load balance across drives).

### Phase 3: Clients
*   Desktop Sync Client (Electron/Rust).
*   Local FUSE mount.

---

## 7. Risks & Monetization

### Risks
*   **TOS Violations**: Google/Microsoft may flag encrypted blobs as suspicious or ban API keys for "abusive" storage usage. *Mitigation*: User-supplied API keys. Obfuscate file headers.
*   **Data Loss**: If a user loses access to 4 out of 5 accounts, files might be unrecoverable.

### Edge Cases & Failure Handling
1.  **Provider Revocation**: If a user revokes access to Google Drive, all chunks there become inaccessible.
    *   *Handling*: System detects 401/403. Marks provider as "Offline". Triggers "Health Check" on all affected files. If Erasure Coding parity exists, system *rebuilds* lost chunks onto a healthy provider immediately.
2.  **Partial Upload Failure**: User uploads 100MB, but internet cuts at 90MB.
    *   *Handling*: Resumable Uploads (tus protocol). Block Service keeps "Partial" state. Abandoned partials cleaned up after 24h.
3.  **Split-Brain / Metadata Sync**:
    *   *Handling*: Metadata DB is the source of truth. If generic cloud drive has files not in DB, they are ignored (or imported as "Foreign").

### Monetization
*   **Freemium**: Free for 3 connected drives.
*   **Pro**: Unlimited drives, Higher Speed (Priority queue), Support for FTP/S3/WebDAV.
