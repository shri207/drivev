# DrieV — File Chunking, Encryption & Database Schema

## 1. File Chunking Strategy

### 1.1 Chunk Size Selection

| File Size | Chunk Size | Rationale |
|-----------|-----------|-----------|
| < 5 MB | No chunking | Single provider, no overhead |
| 5–100 MB | 5 MB chunks | Balance between parallelism & overhead |
| 100 MB–1 GB | 10 MB chunks | Good throughput, manageable chunk count |
| > 1 GB | 25 MB chunks | Avoids too many chunks (API call overhead) |

### 1.2 Chunking Algorithm

```
function chunkFile(encryptedBlob, fileSize):
    chunkSize = selectChunkSize(fileSize)
    chunks = []
    offset = 0
    index = 0
    
    while offset < fileSize:
        end = min(offset + chunkSize, fileSize)
        chunkData = encryptedBlob.slice(offset, end)
        
        chunk = {
            index: index,
            data: chunkData,
            size: end - offset,
            hash: SHA256(chunkData),       // integrity verification
            checksum: CRC32(chunkData)     // quick corruption check
        }
        chunks.push(chunk)
        offset = end
        index++
    
    return chunks
```

### 1.3 Redundancy via Erasure Coding

Using Reed-Solomon erasure coding (library: `node-erasure`):

```
Data chunks:    15 (original file split)
Parity chunks:  3 (20% redundancy ratio)
Total chunks:  18

Recovery: Any 15 of 18 chunks can reconstruct the original file.
          Up to 3 chunks can be permanently lost.
```

**Redundancy Levels** (user-configurable):
| Level | Parity Ratio | Overhead | Fault Tolerance |
|-------|-------------|----------|-----------------|
| None | 0% | 0% | No recovery |
| Low | 10% | 10% | 1–2 chunks |
| Standard | 20% | 20% | ~3 chunks |
| High | 50% | 50% | ~7 chunks |


## 2. Encryption & Security Model

### 2.1 Zero-Knowledge Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    CLIENT SIDE                           │
│                                                         │
│  User Password ──► Argon2id(password, salt)             │
│                         │                               │
│                         ▼                               │
│                   Master Key (256-bit)                   │
│                         │                               │
│              ┌──────────┴──────────┐                    │
│              ▼                     ▼                    │
│     File Encryption Key    Metadata Enc. Key            │
│     (per-file, random)     (for filenames)              │
│              │                     │                    │
│              ▼                     ▼                    │
│     AES-256-GCM encrypt    Encrypt filename             │
│     file contents          & sensitive metadata         │
│              │                     │                    │
│              ▼                     ▼                    │
│     Encrypted blob +       Encrypted metadata           │
│     wrapped file key       sent to server               │
└─────────────────────────────────────────────────────────┘
                         │
                         ▼ Only encrypted data leaves client
┌─────────────────────────────────────────────────────────┐
│                    SERVER SIDE                           │
│                                                         │
│  Server NEVER has access to:                            │
│    • User's master key                                  │
│    • Decrypted file contents                            │
│    • Original filenames (optional paranoid mode)        │
│                                                         │
│  Server stores:                                         │
│    • Encrypted chunks on cloud providers                │
│    • Encrypted file encryption keys (wrapped)           │
│    • Chunk location manifest                            │
│    • Encrypted metadata                                 │
└─────────────────────────────────────────────────────────┘
```

### 2.2 Key Hierarchy

```
User Password
    │
    ▼ Argon2id (time=3, mem=64MB, parallelism=4, salt=16B)
Master Key (256-bit)
    │
    ├──► Key Encryption Key (KEK)     — wraps per-file keys
    ├──► Metadata Encryption Key      — encrypts filenames
    └──► Auth Key                     — used for server auth (separate from password)
    
Per-File Keys:
    Each file gets a random 256-bit AES key
    The key is wrapped (encrypted) with the KEK
    Wrapped key stored in metadata alongside chunk map
```

### 2.3 Encryption Spec

| Component | Algorithm | Details |
|-----------|----------|---------|
| KDF | Argon2id | t=3, m=65536, p=4 |
| File encryption | AES-256-GCM | Random 96-bit IV per chunk |
| Key wrapping | AES-256-KW (RFC 3394) | Per-file key wrapped with KEK |
| Hashing | SHA-256 | Chunk integrity |
| Signing | Ed25519 | Manifest signature (tamper detection) |


## 3. Database Schema (PostgreSQL)

### 3.1 Core Tables

```sql
-- Users
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,        -- Argon2id hash of auth key
    master_key_salt BYTEA NOT NULL,               -- Salt for KDF
    kek_wrapped     BYTEA,                        -- KEK encrypted with master key (for key recovery)
    plan            VARCHAR(20) DEFAULT 'free',
    total_quota_bytes BIGINT DEFAULT 0,           -- sum of all connected providers
    used_bytes      BIGINT DEFAULT 0,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Connected cloud storage providers
CREATE TABLE provider_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider        VARCHAR(50) NOT NULL,          -- 'google_drive', 'dropbox', 'onedrive', 'box'
    provider_uid    VARCHAR(255) NOT NULL,          -- user ID on the provider
    display_name    VARCHAR(255),
    access_token    BYTEA NOT NULL,                -- AES-encrypted at rest
    refresh_token   BYTEA NOT NULL,                -- AES-encrypted at rest
    token_expires   TIMESTAMPTZ,
    quota_total     BIGINT DEFAULT 0,
    quota_used      BIGINT DEFAULT 0,
    is_healthy      BOOLEAN DEFAULT TRUE,
    last_health_at  TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(user_id, provider, provider_uid)
);

-- Virtual filesystem entries (files and folders)
CREATE TABLE fs_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id       UUID REFERENCES fs_entries(id) ON DELETE CASCADE,
    name            VARCHAR(500) NOT NULL,          -- encrypted in paranoid mode
    name_encrypted  BYTEA,                         -- encrypted filename
    type            VARCHAR(10) NOT NULL CHECK (type IN ('file', 'folder')),
    mime_type       VARCHAR(255),
    size_bytes      BIGINT DEFAULT 0,
    version         INTEGER DEFAULT 1,
    is_trashed      BOOLEAN DEFAULT FALSE,
    trashed_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(user_id, parent_id, name)               -- no duplicate names in same folder
);
CREATE INDEX idx_fs_parent ON fs_entries(user_id, parent_id);
CREATE INDEX idx_fs_search ON fs_entries USING gin(to_tsvector('english', name));

-- File versions
CREATE TABLE file_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id         UUID NOT NULL REFERENCES fs_entries(id) ON DELETE CASCADE,
    version         INTEGER NOT NULL,
    size_bytes      BIGINT NOT NULL,
    chunk_count     INTEGER NOT NULL,
    parity_count    INTEGER DEFAULT 0,
    encryption_iv   BYTEA NOT NULL,                -- IV for this version
    wrapped_key     BYTEA NOT NULL,                -- per-file key wrapped with KEK
    manifest_hash   VARCHAR(64) NOT NULL,          -- SHA-256 of the chunk manifest
    status          VARCHAR(20) DEFAULT 'uploading'
                    CHECK (status IN ('uploading','available','corrupted','deleting')),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(file_id, version)
);

-- Chunk records — the core mapping
CREATE TABLE chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id      UUID NOT NULL REFERENCES file_versions(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL,              -- order in file (0-based)
    is_parity       BOOLEAN DEFAULT FALSE,         -- true = erasure coding parity
    size_bytes      INTEGER NOT NULL,
    hash_sha256     VARCHAR(64) NOT NULL,           -- integrity check
    provider_id     UUID NOT NULL REFERENCES provider_accounts(id),
    remote_path     VARCHAR(1000) NOT NULL,         -- path/key on provider
    upload_status   VARCHAR(20) DEFAULT 'pending'
                    CHECK (upload_status IN ('pending','uploading','uploaded','failed')),
    uploaded_at     TIMESTAMPTZ,
    
    UNIQUE(version_id, chunk_index, is_parity)
);
CREATE INDEX idx_chunks_version ON chunks(version_id, chunk_index);
CREATE INDEX idx_chunks_provider ON chunks(provider_id);

-- Sharing links
CREATE TABLE share_links (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id         UUID NOT NULL REFERENCES fs_entries(id) ON DELETE CASCADE,
    created_by      UUID NOT NULL REFERENCES users(id),
    token           VARCHAR(64) UNIQUE NOT NULL,    -- public share token
    password_hash   VARCHAR(255),                   -- optional password protection
    expires_at      TIMESTAMPTZ,
    max_downloads   INTEGER,
    download_count  INTEGER DEFAULT 0,
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Background jobs tracking
CREATE TABLE jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    type            VARCHAR(50) NOT NULL,           -- 'upload', 'download', 'delete', 'sync'
    status          VARCHAR(20) DEFAULT 'queued',
    payload         JSONB NOT NULL,
    progress        INTEGER DEFAULT 0,              -- 0–100
    error           TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Audit log
CREATE TABLE audit_log (
    id              BIGSERIAL PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id),
    action          VARCHAR(50) NOT NULL,
    resource_type   VARCHAR(50),
    resource_id     UUID,
    details         JSONB,
    ip_address      INET,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_audit_user ON audit_log(user_id, created_at DESC);
```

### 3.2 Entity Relationship Diagram

```
┌──────────┐    1:N    ┌──────────────────┐
│  users   │──────────►│ provider_accounts│
└──────────┘           └──────────────────┘
     │                          ▲
     │ 1:N                      │ N:1
     ▼                          │
┌──────────┐    1:N    ┌────────┴─────────┐
│fs_entries│──────────►│  file_versions   │
│(files &  │           └──────────────────┘
│ folders) │                    │ 1:N
└──────────┘                    ▼
     │              ┌──────────────────────┐
     │ 1:N          │       chunks         │
     ▼              │ (maps to specific    │
┌──────────┐        │  provider_account)   │
│share_link│        └──────────────────────┘
└──────────┘
```
