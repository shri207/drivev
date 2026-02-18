# Project Chimera - Unified Cloud Storage

## Architecture
This project uses a high-performance **Go (Fiber)** backend and a **Next.js** frontend, orchestrated via **Docker Compose**.

## Prerequisites
- Docker & Docker Compose
- Go 1.21+ (Optional, for local dev without Docker)
- Node.js 20+ (Optional, for local dev without Docker)

## Quick Start (Recommended)

1.  **Build and Run**:
    ```bash
    docker-compose up --build
    ```
2.  **Access the App**:
    - Frontend: [http://localhost:3000](http://localhost:3000)
    - Backend API: [http://localhost:8080](http://localhost:8080)

## Manual Setup (If not using Docker)

### Backend
1.  Navigate to `backend/`
2.  Run `go mod download`
3.  Run `go run main.go`

### Frontend
1.  Navigate to `frontend/`
2.  Run `npm install`
3.  Run `npm run dev`

## Project Structure
- `backend/`: Go API server (Fiber + GORM)
- `frontend/`: Next.js Web App (Tailwind CSS)
- `docker-compose.yml`: Infrastructure (Postgres, Redis)
