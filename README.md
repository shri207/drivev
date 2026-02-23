# Project Chimera - Unified Cloud Storage

## Overview
Project Chimera is a unified virtual filesystem that aggregates multiple cloud storage accounts (Google Drive, Dropbox, OneDrive) into a single, logical drive. This MVP implementation demonstrates the core backend architecture and a functional dashboard.

## Features (MVP)
- **Unified Dashboard**: View aggregated storage usage across all connected providers.
- **File Management**: List recent files with their sync status.
- **File Upload**: Upload files to the local "cloud" storage simulation.
- **Database Seeding**: Automatically populates the database with a demo user and sample data.

## Prerequisites
- Docker & Docker Compose
- Go 1.21+ (Optional, for local dev without Docker)
- Node.js 20+ (Optional, for local dev without Docker)

## Quick Start (Recommended)

1.  **Build and Run**:
    ```bash
    docker-compose up --build
    ```
    *Note: The first run may take a moment to initialize the database and seed the demo data.*

2.  **Access the App**:
    - **Frontend Dashboard**: [http://localhost:3000](http://localhost:3000)
    - **Backend API**: [http://localhost:8080](http://localhost:8080)
      - Health Check: `GET /health`
      - Dashboard Stats: `GET /api/dashboard`
      - File List: `GET /api/files`

## Manual Setup (If not using Docker)

### Backend
1.  Navigate to `backend/`
2.  Create a `.env` file or set environment variables for DB connection (see `docker-compose.yml` for reference).
    - Or ensure a local Postgres instance is running.
3.  Run `go mod tidy` to install dependencies.
4.  Run `go run main.go`

### Frontend
1.  Navigate to `frontend/`
2.  Run `npm install`
3.  Run `npm run dev`
4.  Open [http://localhost:3000](http://localhost:3000)

## Project Structure
- `backend/`: Go API server (Fiber + GORM)
    - `models/`: Database schemas (User, Provider, File)
    - `controllers/`: API handlers and business logic
- `frontend/`: Next.js Web App (Tailwind CSS)
- `docker-compose.yml` Infrastructure (Postgres, Redis)
