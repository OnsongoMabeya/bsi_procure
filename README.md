# BSI Procurement System

Monorepo for the BSI tender/procurement management system.

## Structure

- `/backend` — Express.js API
- `/frontend` — React (Vite) SPA
- `/shared` — Shared constants/types

## Quick start

> **Prerequisites:** Node.js ≥ 18, MySQL 8 running locally (user `john`, password configured in `.env`).

1. Install backend dependencies and run the one-time setup (creates DB, tables, default ADMIN):

   ```bash
   cd backend
   npm install
   npm run setup
   # Default ADMIN — change password after first login:
   #   Email:    admin@bsint.net
   #   Password: Admin@123
   ```

2. Start the backend:

   ```bash
   npm run dev
   ```

3. In a new terminal, install and run the frontend:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. Open <http://localhost:3005> — you will be redirected to the login page. Backend API runs on port 5005.

> **Re-running setup is safe** — it skips any steps that are already done (existing DB, existing tables, existing users).

## Docker deployment (recommended for the physical server)

> **Prerequisites:** Docker and Docker Compose installed.

1. Copy and fill in the backend env file:

   ```bash
   cp backend/.env.example .env
   cp backend/.env.example backend/.env
   # Set strong DB_USER, DB_PASSWORD, DB_ROOT_PASSWORD, and JWT_SECRET in both files.
   # Compose reads .env; the backend container reads backend/.env.
   ```

2. Build and start all containers (MySQL + backend + frontend):

   ```bash
   docker compose up --build -d
   ```

3. Run setup inside the backend container (first time only — creates DB, tables, ADMIN user):

   ```bash
   docker compose exec backend npm run setup
   ```

4. Open <http://localhost:3005>

**Useful commands:**

```bash
docker compose logs -f          # live logs from all containers
docker compose logs -f backend  # backend logs only
docker compose down             # stop all containers (data persisted in volume)
docker compose down -v          # stop + wipe database volume
docker compose up --build -d    # rebuild after code changes
```

> **Note:** When running via Docker, `DB_HOST` in `.env` should be `localhost` for local dev (non-Docker).
> Docker Compose automatically overrides it to `mysql` (the container name) at runtime — you do not need to change your `.env`.
> The database is reachable only inside the Compose network. Frontend and backend host ports bind to localhost for a host-based HTTPS reverse proxy.

### AI / LLM setup

The AI checklist scanner supports two providers: **Ollama** (free, local) and **Google Gemini** (cloud). Configure it in `backend/.env`.

#### Option A — Ollama (default, no API cost)

Docker Compose includes an **Ollama service** (`bsi_ollama`) that runs the model inside a container. It uses CPU by default, so scans can be slow.

```env
# backend/.env
LLM_PROVIDER=ollama
LLM_OLLAMA_URL=http://ollama:11434
LLM_OLLAMA_MODEL=llama3.1
```

On first start the Ollama container downloads the model (~4.7 GB) and caches it in a Docker volume. Subsequent restarts are fast.

To use a different free model, change `LLM_OLLAMA_MODEL` to any model from <https://ollama.com/library> (e.g. `mistral`, `qwen2.5`, `gemma2`) and restart:

```bash
docker compose down
docker compose up --build -d
```

For much faster scans on macOS (or any host with a GPU), run Ollama **on the host machine** instead of inside Docker and point the backend at it:

```env
LLM_OLLAMA_URL=http://host.docker.internal:11434
```

This avoids the CPU-only container and uses the host's GPU acceleration. The Docker Ollama service will still start but is not used in this configuration.

#### Option B — Google Gemini

Set `LLM_PROVIDER=gemini` and add your API key from <https://aistudio.google.com/apikey>:

```env
LLM_PROVIDER=gemini
LLM_API_KEY=your-gemini-key-here
```

## Implementation Phases

The full phase plan lives in `BSI_Implementation_Phasing_Instructions.md` (kept local-only, not pushed to GitHub).

### Phase 11 highlights (just completed)
- Merge serialized documents into single PDF (physical submission) or named ZIP archive (digital submission).
- SubmissionPanel UI for tender detail page with PDF merge and ZIP creation buttons.
- SubmissionsPage tab for viewing all submissions across all tenders with filtering.
- Immutable submission records — once marked as submitted, cannot be edited or deleted.
- Submission method selection: manual upload or email (external tender submission email delivery remains stubbed).
- Submission history view showing all previous submissions with details.
- Role-based page access: CEO, GM, FL, INFO, HOT, and ADMIN; only FL, INFO, and ADMIN can create or finalize submissions.
- Automated test script verifying all submission functionality.

### Previous phases
- **Phase 10 — Page Serialization**: 6-digit Bates page stamping, submission mode selection, serialization status tracking.
- **Phase 9 — Document Assembly & Ordering**: Drag-and-drop reordering of approved documents, auto-generated Table of Contents.
- **Phase 8 — Signatures & Stamps**: Sign & Stamp workspace in the form editor with drag-and-place CEO/Director signatures and Company Stamp assets, immutable audit log.
- **Reselect Pages** (post-Phase-8 enhancement): a form's extracted page range can be changed after the fact via the "Reselect Pages" button in the form editor toolbar.

### Current phase
**Phase 14 — Polish & Hardening** is in progress. The security, backup, deployment, and responsive-hardening work is implemented and verified; the broader error-handling/validation review remains.

| Phase | Name                                                  | Implementation | Testing        |
|-------|-------------------------------------------------------|----------------|----------------|
| 0     | Scaffolding                                           | ✅ Complete    | ✅ Complete    |
| 1     | Auth & Roles                                          | ✅ Complete    | ✅ Complete    |
| 2     | Core Layout & Navigation                              | ✅ Complete    | ✅ Complete    |
| 3     | Tender Intake & Feasibility                           | ✅ Complete    | ✅ Complete    |
| 4     | AI Checklist Extraction (Gemini + Ollama, multi-role) | ✅ Complete    | ✅ Complete    |
| 5     | Document Gathering & My Tasks                         | ✅ Complete    | ✅ Complete    |
| 6     | Company Documents, Profile & My Documents             | ✅ Complete    | ✅ Complete    |
| 7     | Form Filling Engine                                   | ✅ Complete    | ✅ Complete    |
| 8     | Signatures & Stamps                                   | ✅ Complete    | ✅ Complete    |
| 9     | Document Assembly & Ordering                          | ✅ Complete    | ✅ Complete    |
| 10    | Page Serialization                                    | ✅ Complete    | ✅ Complete    |
| 11    | Final Submission                                      | ✅ Complete    | ✅ Complete    |
| 12    | Email Alerts                                          | ✅ Complete    | ✅ Complete    |
| 13    | Past Tenders & Audit Archive                          | ✅ Complete    | ✅ Complete    |
| 14    | Polish & Hardening                                    | 🔄 In progress | 🔄 In progress |
| 15    | WhatsApp Alerts                                       | ⏳ Pending     | ⏳ Pending     |
| 16    | Role-Based Dashboard & Operational Insights           | ⏳ Pending     | ⏳ Pending     |

## Environment variables

Copy `.env.example` to `.env` and fill in the real values for:

- Database credentials (`DB_*`)
- JWT secret (`JWT_SECRET`)
- LLM provider key (`LLM_API_KEY`)
- Meta WhatsApp token (`META_API_TOKEN`, etc.)
- SMTP credentials
