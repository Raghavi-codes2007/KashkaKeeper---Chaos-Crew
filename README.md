# 🏫 KakshaKeeper

### Integrated Campus Classroom & Maintenance Management System

\<p align="center">
&#x20; \<strong>Smarter Classrooms. Seamless Scheduling. Efficient Campus Management.\</strong>
\</p>

\<p align="center">
&#x20; \<img src="[https://img.shields.io/badge/Team-Chaos%20Crew-7C3AED?style=for-the-badge](https://img.shields.io/badge/Team-Chaos%20Crew-7C3AED?style=for-the-badge)" />
&#x20; \<img src="[https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white](https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge\&logo=fastapi\&logoColor=white)" />
&#x20; \<img src="[https://img.shields.io/badge/Database-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white](https://img.shields.io/badge/Database-Supabase-3ECF8E?style=for-the-badge\&logo=supabase\&logoColor=white)" />
&#x20; \<img src="[https://img.shields.io/badge/AI-Google%20Gemini-4285F4?style=for-the-badge&logo=google&logoColor=white](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?style=for-the-badge\&logo=google\&logoColor=white)" />
\</p>

---

## 📌 About KakshaKeeper

KakshaKeeper is an integrated campus management platform designed to simplify classroom availability, reservation, and infrastructure maintenance across large academic complexes.

The platform brings classroom registration, floor-wise availability visualization, intelligent room search, conflict-free booking, and maintenance tracking into one centralized system.

By connecting students, faculty, administrators, and maintenance personnel, KakshaKeeper aims to improve campus resource utilization, simplify administrative operations, and create a more organized academic environment.

---

## 🚨 Problem Statement

Managing classroom availability and campus maintenance across large academic complexes is challenging. Develop a centralized platform to view floor-wise classroom availability, search and reserve suitable classrooms, report infrastructure issues and track maintenance activities.

---

## 📋 Functional Requirements

KakshaKeeper addresses the following functional requirements:

| No. | Requirement                           | Description                                                 |
| --- | ------------------------------------- | ----------------------------------------------------------- |
| 01  | Classroom Registration & Management   | Register, update, and manage classroom information.         |
| 02  | Floor-wise Availability Visualization | View classroom availability across buildings and floors.    |
| 03  | Room Search                           | Search classrooms based on seating capacity and facilities. |
| 04  | Booking & Conflict Detection          | Reserve classrooms and prevent overlapping bookings.        |
| 05  | Maintenance Issue Reporting           | Report infrastructure issues with image attachments.        |
| 06  | Issue Categorization & Priority       | Categorize issues and assign priority levels.               |
| 07  | Staff Allocation                      | Assign maintenance personnel to reported issues.            |
| 08  | Maintenance Status Tracking           | Monitor maintenance requests and their progress.            |
| 09  | Admin Dashboard                       | Provide a centralized overview of campus operations.        |

---

## 💡 Our Proposed Solution

KakshaKeeper transforms disconnected classroom scheduling and maintenance processes into a unified digital management experience.

### Core Modules

**🏫 1. Classroom Management**

- Register and manage classrooms.
- Organize rooms by buildings and floors.
- Maintain seating capacity and facility information.
- Visualize floor-wise availability.

**🔍 2. Smart Room Discovery**

- Search classrooms based on capacity.
- Filter rooms using available facilities.
- View suitable classrooms before booking.

**📅 3. Smart Booking System**

- Create classroom reservations.
- Check room availability for selected time slots.
- Detect overlapping reservations.
- Prevent double-booking through backend validation.

**🔧 4. Maintenance Management**

- Submit infrastructure complaints.
- Upload supporting photographs.
- Categorize issues and assign priorities.
- Allocate maintenance personnel.
- Track maintenance progress and resolution.

**👥 5. Role-Based Access Control**

- Student
- Faculty
- Staff
- Maintenance
- Admin

Each role receives access to the operations relevant to its responsibilities.

**🔔 6. Notifications & Communication**

- Persistent notifications for important activities.
- Student–staff messaging.
- Booking and maintenance updates.
- Voice dictation and read-aloud support.

**🤖 7. AI-Powered Assistance**

- Integrated Google Gemini-powered AI assistant.
- Chat-based assistance.
- Global voice interface.

**📊 8. Centralized Admin Dashboard**

- Monitor classroom resources.
- Track booking activities.
- Oversee maintenance requests.
- Manage staff assignments.
- Access operational reports.

---

## 🖥️ Application Preview

Explore the KakshaKeeper interface.

### 01. Login Page

Secure login interface with role-based access to campus management functionalities.

\<p align="center">
&#x20; \<img src="screenshots/login.png" alt="KakshaKeeper Login Page" width="90%" />
\</p>

### 02. Admin Dashboard

A centralized dashboard providing an overview of classroom resources, bookings, maintenance activities, and notifications.

\<p align="center">
&#x20; \<img src="screenshots/dashboard.png" alt="KakshaKeeper Admin Dashboard" width="90%" />
\</p>

### 03. Classroom Management

\<p align="center">
&#x20; \<img src="screenshots/classrooms.png" alt="Classroom Management" width="90%" />
\</p>

### 04. Classroom Booking

\<p align="center">
&#x20; \<img src="screenshots/bookings.png" alt="Classroom Booking" width="90%" />
\</p>

### 05. Maintenance Management

\<p align="center">   \<img src="screenshots/maintenance.png" alt="Maintenance Management" width="90%" /> \</p>

> **Screenshot instructions:** Replace these placeholders with screenshots captured from the actual running application. Keep the filenames unchanged or update their paths.

---

## 🏗️ System Architecture

KakshaKeeper follows a **FastAPI Modular Monolith Architecture** with a centralized API gateway.

The frontend communicates with the backend through `/api/v1/*`, where authentication, authorization, request validation, rate limiting, and audit logging are handled before accessing application services.

### Architecture Diagram

\<p align="center">   \<img src="screenshots/architecture.png" alt="KakshaKeeper System Architecture Diagram" width="95%" /> \</p>

**Architecture diagram placeholder:** Upload your actual architecture diagram as `screenshots/architecture.png`.

The architecture consists of the following layers:

| Layer                | Components                                                                      |
| -------------------- | ------------------------------------------------------------------------------- |
| Presentation Layer   | HTML, CSS, JavaScript                                                           |
| API Gateway          | FastAPI REST endpoints                                                          |
| Security Layer       | JWT, RBAC, rate limiting, audit logging                                         |
| Business Logic Layer | Classroom, booking, maintenance, messaging, notification, reporting, AI modules |
| Database Layer       | Supabase PostgreSQL                                                             |
| Storage Layer        | Supabase Storage                                                                |
| External Services    | Google Gemini API, Google Maps Platform                                         |

### Architecture Highlights

- Centralized API gateway for frontend communication.
- Modular backend with dedicated routers and services.
- JWT authentication and role-based access control.
- PostgreSQL-backed persistent data management.
- Row-locked booking validation for conflict prevention.
- Supabase Storage for maintenance photographs.
- Server-Sent Events (SSE) and polling for notifications.
- External AI and mapping integrations.

---

## 🔄 Application Workflow

```mermaid
flowchart TD
    A["User Login"] --> B["Role-Based Authentication"]
    B --> C["Access Dashboard"]
    C --> D{"Select Operation"}

    D --> E["Classroom Management"]
    D --> F["Search & Booking"]
    D --> G["Maintenance Reporting"]
    D --> H["Admin Management"]

    E --> I["Floor-wise Availability"]
    F --> J["Conflict Detection"]
    J --> K["Booking Confirmation"]

    G --> L["Upload Issue Images"]
    L --> M["Categorization & Priority"]
    M --> N["Staff Allocation"]
    N --> O["Maintenance Tracking"]

    H --> P["Monitor Campus Operations"]

    I --> Q["Centralized Database"]
    K --> Q
    O --> Q
    P --> Q
```

---

## 🛠️ Technology Stack

| Category         | Technologies            |
| ---------------- | ----------------------- |
| Frontend         | HTML5, CSS3, JavaScript |
| Backend          | Python, FastAPI         |
| Database         | Supabase PostgreSQL     |
| Database Driver  | Psycopg2                |
| Authentication   | JWT                     |
| File Storage     | Supabase Storage        |
| AI Integration   | Google Gemini API       |
| Maps Integration | Google Maps Platform    |
| Notifications    | SSE and Polling         |
| Server           | Uvicorn                 |

---

## 🗂️ Project Structure

```text
KakshaKeeper/
│
├── .env.example
├── .gitignore
├── requirements.txt
├── schema.sql
├── seed.py
│
├── backend/
│   ├── main.py
│   ├── config.py
│   ├── database.py
│   │
│   ├── core/
│   ├── models/
│   ├── services/
│   └── routers/
│
├── frontend/
│   ├── index.html
│   │
│   ├── css/
│   │   ├── tokens.css
│   │   └── styles.css
│   │
│   └── js/
│       ├── app.js
│       ├── api.js
│       ├── state.js
│       ├── utils.js
│       ├── components/
│       └── views/
│
└── screenshots/
    ├── architecture.png
    ├── login.png
    ├── dashboard.png
    ├── classrooms.png
    ├── bookings.png
    └── maintenance.png
```

---

## ⚙️ Installation & Setup

### Prerequisites

- Python 3.11+
- Git
- Supabase account
- Google Gemini API key
- Google Maps API key

### 1. Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd KakshaKeeper
```

### 2. Create a Virtual Environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

```powershell
Copy-Item .env.example .env
notepad .env
```

Configure the following variables:

| Environment Variable      | Purpose                        |
| ------------------------- | ------------------------------ |
| DATABASE_URL              | Supabase PostgreSQL connection |
| JWT_SECRET_KEY            | JWT signing secret             |
| SUPABASE_URL              | Supabase project URL           |
| SUPABASE_SERVICE_ROLE_KEY | Server-side storage access     |
| GEMINI_API_KEY            | Google Gemini API              |
| GOOGLE_MAPS_API_KEY       | Google Maps integration        |

**Security:** Never commit `.env` or private API credentials to GitHub.

### 5. Initialize the Database

```bash
python seed.py --init-schema
```

### 6. Run the Application

```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

Open the application:

`http://localhost:8000`

API documentation:

`http://localhost:8000/docs`

---

## 🗄️ Database Management

KakshaKeeper uses Supabase PostgreSQL exclusively for persistent application data.

Key database operations include:

- Classroom and building management.
- Booking and availability records.
- User and role management.
- Maintenance requests and assignments.
- Messages and notifications.
- Operational reports.

Database connections use SSL and parameterized SQL queries.

---

## 🔐 Security

- JWT-based authentication.
- Role-Based Access Control.
- Parameterized SQL queries.
- SSL-secured database connections.
- Sliding-window rate limiting.
- Audit logging.
- Server-side environment variable management.
- Image format and size validation.

---

## 🚀 Deployment

The application can be deployed on platforms such as:

- Render
- Railway
- Fly.io
- Google Cloud Run

Configure the required environment variables in your hosting platform.

Start command:

```bash
uvicorn backend.main:app --host 0.0.0.0 --port $PORT
```

---

## 🎯 Project Impact

KakshaKeeper aims to:

- Improve classroom resource utilization.
- Reduce scheduling conflicts.
- Simplify classroom discovery and reservations.
- Improve visibility into campus infrastructure issues.
- Streamline maintenance staff allocation.
- Provide centralized operational monitoring.
- Improve coordination between students, faculty, and campus staff.

---

## 🔮 Future Enhancements

- AI-based classroom recommendations.
- Predictive classroom utilization analytics.
- Advanced scheduling optimization.
- QR-based classroom check-in.
- Mobile application integration.
- Advanced campus performance analytics.

---

## 👨‍💻 Team Chaos Crew

Developed with collaboration, creativity, and innovation by **Team Chaos Crew**.

| Team Member      | Register Number |
| ---------------- | --------------- |
| Raghavi M        | 2025503520      |
| Santhiya S       | 2025503554      |
| Naina Bawanthade | 2025503070      |

---

## ❤️ Our Vision

**KakshaKeeper – One platform. Every classroom. A smarter campus.**

We envision a connected academic environment where classroom resources are efficiently utilized, maintenance operations are transparent, and campus management becomes simpler through technology.

\<p align="center">
&#x20; \<strong>Built with ❤️ by Team Chaos Crew\</strong>
&#x20; \<br/>
&#x20; \<em>Making campus management smarter, one classroom at a time.\</em>
\</p>
