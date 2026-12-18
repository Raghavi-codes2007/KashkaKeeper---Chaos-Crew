-- KakshaKeeper PostgreSQL Schema (Supabase PostgreSQL)
-- Run this in Supabase SQL Editor or via psql:
--   psql "postgresql://..." -f schema.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users & Roles
CREATE TABLE IF NOT EXISTS users_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('Student', 'Faculty', 'Maintenance', 'Staff', 'Admin')),
    department VARCHAR(120) NOT NULL DEFAULT 'General',
    notification_prefs JSONB NOT NULL DEFAULT '{"email": true, "in_app": true, "voice_readout": true}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_roles_email ON users_roles (email);
CREATE INDEX IF NOT EXISTS idx_users_roles_role ON users_roles (role);

-- 2. Buildings, Floors & Classrooms
CREATE TABLE IF NOT EXISTS buildings_floors_classrooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    building VARCHAR(120) NOT NULL,
    floor INTEGER NOT NULL,
    room_number VARCHAR(32) NOT NULL,
    name VARCHAR(160) NOT NULL,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    amenities TEXT[] NOT NULL DEFAULT '{}',
    status VARCHAR(32) NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Occupied', 'Maintenance')),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_building_room UNIQUE (building, room_number)
);

CREATE INDEX IF NOT EXISTS idx_classrooms_building_floor ON buildings_floors_classrooms (building, floor);
CREATE INDEX IF NOT EXISTS idx_classrooms_status ON buildings_floors_classrooms (status);

-- 3. Bookings
CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID NOT NULL REFERENCES buildings_floors_classrooms(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    booking_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Pending', 'Cancelled', 'Completed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_booking_time_order CHECK (start_time < end_time)
);

CREATE INDEX IF NOT EXISTS idx_bookings_classroom_date ON bookings (classroom_id, booking_date, start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, booking_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

-- 4. Maintenance Issues
CREATE TABLE IF NOT EXISTS maintenance_issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    classroom_id UUID NOT NULL REFERENCES buildings_floors_classrooms(id) ON DELETE CASCADE,
    reported_by UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    assigned_staff_id UUID REFERENCES users_roles(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    priority VARCHAR(24) NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
    status VARCHAR(24) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
    image_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_status_priority ON maintenance_issues (status, priority);
CREATE INDEX IF NOT EXISTS idx_maintenance_classroom ON maintenance_issues (classroom_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_assigned_staff ON maintenance_issues (assigned_staff_id);

-- 5. Staff Assignments
CREATE TABLE IF NOT EXISTS staff_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    issue_id UUID NOT NULL REFERENCES maintenance_issues(id) ON DELETE CASCADE,
    assigned_by UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    notes TEXT NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'In Progress', 'Completed', 'Reassigned')),
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_assignments_staff ON staff_assignments (staff_id, status);
CREATE INDEX IF NOT EXISTS idx_staff_assignments_issue ON staff_assignments (issue_id);

-- 6. Messages & Threads (Student-Staff Contact & Chat)
CREATE TABLE IF NOT EXISTS messages_threads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id VARCHAR(128) NOT NULL,
    sender_id UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
    issue_id UUID REFERENCES maintenance_issues(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_thread_id ON messages_threads (thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_unread ON messages_threads (receiver_id, is_read);

-- 7. Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users_roles(id) ON DELETE CASCADE,
    type VARCHAR(64) NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    related_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, is_read, created_at DESC);

-- 8. API Gateway Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users_roles(id) ON DELETE SET NULL,
    method VARCHAR(12) NOT NULL,
    path VARCHAR(255) NOT NULL,
    status_code INTEGER NOT NULL,
    ip_address VARCHAR(64),
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
