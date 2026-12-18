# KakshaKeeper

**KakshaKeeper** is an Integrated Campus Classroom and Maintenance Management System built as a FastAPI Modular Monolith backed exclusively by **Supabase PostgreSQL**, **Supabase Storage**, **Google Gemini API**, and **Google Maps Platform**.

---

## Architecture Highlights

- **Strict Branding:** Consistently branded as **KakshaKeeper** across UI, metadata, API gateway, and exports.
- **API Gateway (`/api/v1/*`):** Every frontend view—including the **Global Voice Bar** (`/api/v1/ai/voice`) and **KakshaKeeper AI Sidebar** (`/api/v1/ai/chat`)—routes exclusively through FastAPI for JWT Authentication, RBAC (`Student`, `Faculty`, `Maintenance`, `Staff`, `Admin`), sliding-window rate limiting, and audit logging.
- **Supabase PostgreSQL Only:** Uses parameterized SQL (`psycopg2` ThreadedConnectionPool) with `sslmode=require`. No SQLite or in-memory databases.
- **Conflict-Free Bookings:** Row-locked (`SELECT ... FOR UPDATE`) overlap checks on `(classroom_id, booking_date, start_time, end_time)` plus real-time UI pre-checks.
- **Maintenance & Persistent Photos:** Image validation (JPEG/PNG/WebP, max 5 MB, magic byte verification) uploaded to **Supabase Storage**.
- **Student–Staff Contact & Chat:** Threaded messaging (`/api/v1/messages`) with role badges, voice dictation/read-aloud, and optional links to specific Bookings or Maintenance Issues.
- **Event-Driven Notifications:** Bookings, Maintenance updates, Staff assignments, and Messages emit persistent rows in `notifications` and stream via SSE + polling to the top-bar Notification Bell.

---

## Project Structure

```text
KakshaKeeper/
├── .env.example
├── .gitignore
├── requirements.txt
├── schema.sql
├── seed.py
├── backend/
│   ├── main.py                  # FastAPI App, API Gateway (/api/v1), CORS, Static Frontend
│   ├── config.py                # Pydantic Settings from environment variables
│   ├── database.py              # Supabase PostgreSQL pool + sslmode=require
│   ├── core/                    # JWT/RBAC, Sliding-Window Rate Limiter, Audit Middleware
│   ├── models/                  # Pydantic request/response schemas
│   ├── services/                # Image Storage (Supabase), Gemini AI, Notification Broker
│   └── routers/                 # auth, dashboard, classrooms, bookings, maintenance, staff, messages, notifications, ai, reports
└── frontend/
    ├── index.html
    ├── css/
    │   ├── tokens.css           # Exact KakshaKeeper color tokens & gradients
    │   └── styles.css           # Responsive SaaS shell, Global Voice Bar, AI Drawer, tables
    └── js/
        ├── app.js               # Router & lifecycle
        ├── api.js               # Gateway client (/api/v1/*)
        ├── state.js             # Shared UI state
        ├── utils.js             # Escaping, badges, sortable tables
        ├── components/          # sidebar, topbar, voiceBar, aiDrawer, notifications, modal
        └── views/               # auth, dashboard, classrooms, bookings, maintenance, staff, messages, explorer, reports, settings
```

---

## Windows PowerShell Local Setup & Run

1. **Create and activate a Python virtual environment** (Python 3.11+ recommended):
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

2. **Configure environment variables** (never commit `.env` to Git):
   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```
   Fill in:
   - `DATABASE_URL`: Your Supabase **Session Pooler** connection string (`postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`) for reliable IPv4 access on Windows.
   - `JWT_SECRET_KEY`: A long random secret string.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: Required for maintenance photo uploads (`maintenance-images` bucket).
   - `GEMINI_API_KEY`: Server-side Google Gemini API key.
   - `GOOGLE_MAPS_API_KEY`: HTTP-referrer-restricted browser key for Campus Explorer.

3. **Initialize schema & seed realistic Indian campus data:**
   ```powershell
   python seed.py --init-schema
   ```
   Re-running `python seed.py` is idempotent.

   **Seeded Demo Accounts** (Password: `Kaksha@2026`):
   - `admin@kakshakeeper.edu` (Admin)
   - `faculty@kakshakeeper.edu` (Faculty)
   - `student@kakshakeeper.edu` (Student)
   - `staff@kakshakeeper.edu` (Staff)
   - `maintenance@kakshakeeper.edu` (Maintenance)

4. **Start KakshaKeeper:**
   ```powershell
   uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   Open `http://localhost:8000` in your browser. API docs are available at `http://localhost:8000/docs`.

---

## Laptop DB Client Verification (DBeaver / `psql`)

Connect directly from Windows to the **same shared Supabase PostgreSQL database** using SSL:

### Using `psql` in PowerShell
```powershell
psql "postgresql://postgres.<project-ref>:<your-db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
```
Inside `psql`:
```sql
SELECT building, room_number, status FROM buildings_floors_classrooms ORDER BY building, room_number;
SELECT title, booking_date, start_time, end_time, status FROM bookings;
```

### Using DBeaver
1. **New Database Connection → PostgreSQL**.
2. Enter the Supabase Pooler **Host**, **Port** (`5432`), **Database** (`postgres`), **Username** (`postgres.<project-ref>`), and **Password**.
3. Open **SSL** tab → check **Use SSL** → set **SSL mode** to `require`.
4. Test Connection, then inspect/insert/update/delete rows in `bookings` or `buildings_floors_classrooms` and refresh the KakshaKeeper UI to verify live persistence.

---

## Cloud Deployment & Shared Database Rules

When deploying to Render, Railway, Fly.io, or Cloud Run:
1. Set the exact same `DATABASE_URL` (Supabase PostgreSQL with `sslmode=require`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`, and `JWT_SECRET_KEY` as platform environment variables.
2. Start command:
   ```text
   uvicorn backend.main:app --host 0.0.0.0 --port $PORT
   ```
3. Never commit `.env` or keys to GitHub. Verify `.gitignore` excludes `.env` before pushing.
