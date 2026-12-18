"""Idempotent Supabase PostgreSQL seed script for KakshaKeeper.

Usage:
    python seed.py
    python seed.py --init-schema
"""

import argparse
from datetime import date, time, timedelta
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from backend.core.security import hash_password
from backend.database import close_db_pool, get_db_cursor, init_db_pool

SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def apply_schema() -> None:
    """Execute schema.sql against the configured Supabase PostgreSQL database."""
    sql = SCHEMA_PATH.read_text(encoding="utf-8")
    with get_db_cursor(commit=True) as cur:
        cur.execute(sql)
    print("Applied schema.sql successfully.")


def seed_database() -> None:
    """Populate realistic Indian college campus data idempotently."""
    init_db_pool()
    try:
        # 1. Users & Roles (Demo password for all seeded accounts: Kaksha@2026)
        demo_hash = hash_password("Kaksha@2026")
        users = [
            ("Dr. Kavitha Sundaram", "admin@kakshakeeper.edu", "Admin", "Campus Operations"),
            ("Prof. Rajeshwar Nair", "faculty@kakshakeeper.edu", "Faculty", "Computer Science & Engg"),
            ("Ananya Deshmukh", "student@kakshakeeper.edu", "Student", "Computer Science & Engg"),
            ("Rohan Kulkarni", "rohan.k@kakshakeeper.edu", "Student", "Electronics & Comm"),
            ("Suresh Vishwakarma", "maintenance@kakshakeeper.edu", "Maintenance", "Electrical & HVAC"),
            ("Meenakshi Iyer", "staff@kakshakeeper.edu", "Staff", "Facility Coordination"),
            ("Karthik Subramanian", "karthik.m@kakshakeeper.edu", "Maintenance", "AV & Networking"),
        ]

        user_ids = {}
        with get_db_cursor(commit=True) as cur:
            for name, email, role, dept in users:
                cur.execute(
                    """
                    INSERT INTO users_roles (name, email, password_hash, role, department)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (email) DO UPDATE
                        SET name = EXCLUDED.name,
                            role = EXCLUDED.role,
                            department = EXCLUDED.department
                    RETURNING id::text, email
                    """,
                    (name, email, demo_hash, role, dept),
                )
                row = cur.fetchone()
                user_ids[row["email"]] = row["id"]

        # 2. Buildings, Floors & Classrooms
        classrooms = [
            ("Aryabhatta Academic Block", 1, "AB-101", "Smart Lecture Hall 101", 90, ["4K Projector", "AC", "Smart Board", "PA Mic"], "Available", 12.9721, 77.5941),
            ("Aryabhatta Academic Block", 1, "AB-104", "Tutorial Room 104", 45, ["Whiteboard", "AC", "Wi-Fi 6"], "Occupied", 12.9722, 77.5943),
            ("Aryabhatta Academic Block", 2, "AB-202", "AI & Data Science Lab", 60, ["Workstations", "Dual Projector", "AC", "UPS"], "Available", 12.9723, 77.5940),
            ("Aryabhatta Academic Block", 3, "AB-305", "Seminar Theatre 305", 140, ["Dolby Audio", "Laser Projector", "AC", "Recording Rig"], "Available", 12.9724, 77.5942),
            ("Vikram Sarabhai Tech Wing", 1, "VS-102", "Embedded Systems Lab", 50, ["Oscilloscopes", "Smart Board", "AC", "ESD Benches"], "Maintenance", 12.9712, 77.5951),
            ("Vikram Sarabhai Tech Wing", 2, "VS-201", "Cloud & Systems Studio", 64, ["4K Display", "AC", "Gigabit LAN", "Whiteboard"], "Available", 12.9713, 77.5953),
            ("Vikram Sarabhai Tech Wing", 2, "VS-208", "Electronics Design Hall", 55, ["Projector", "AC", "Power Backup"], "Occupied", 12.9711, 77.5950),
            ("Ramanujan Innovation Centre", 1, "RI-101", "Design Thinking Pod", 36, ["Modular Seating", "Interactive TV", "AC"], "Available", 12.9708, 77.5938),
            ("Ramanujan Innovation Centre", 3, "RI-301", "Robotics & IoT Arena", 75, ["3D Printers", "Workbench Power", "AC", "Projector"], "Available", 12.9709, 77.5936),
            ("Nalanda Lecture Complex", 1, "NL-101", "Main Auditorium Hall", 240, ["Stage Lighting", "Dual Laser Projectors", "Central AC", "Livestream"], "Available", 12.9728, 77.5956),
            ("Nalanda Lecture Complex", 2, "NL-204", "Mathematics Colloquium", 70, ["Chalk & Glass Board", "Projector", "AC"], "Available", 12.9729, 77.5954),
            ("Nalanda Lecture Complex", 4, "NL-402", "Executive Boardroom", 28, ["Video Conferencing", "4K TV", "AC"], "Occupied", 12.9727, 77.5957),
        ]

        room_ids = {}
        with get_db_cursor(commit=True) as cur:
            for bld, flr, num, name, cap, amen, st, lat, lng in classrooms:
                cur.execute(
                    """
                    INSERT INTO buildings_floors_classrooms
                        (building, floor, room_number, name, capacity, amenities, status, latitude, longitude)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (building, room_number) DO UPDATE
                        SET floor = EXCLUDED.floor,
                            name = EXCLUDED.name,
                            capacity = EXCLUDED.capacity,
                            amenities = EXCLUDED.amenities,
                            status = EXCLUDED.status,
                            latitude = EXCLUDED.latitude,
                            longitude = EXCLUDED.longitude
                    RETURNING id::text, room_number
                    """,
                    (bld, flr, num, name, cap, amen, st, lat, lng),
                )
                row = cur.fetchone()
                room_ids[row["room_number"]] = row["id"]

        # 3. Bookings (idempotent check by title + booking_date)
        today = date.today()
        tomorrow = today + timedelta(days=1)
        bookings_seed = [
            ("AB-101", "faculty@kakshakeeper.edu", "CS301 Algorithms & Complexity Lecture", today, time(9, 0), time(10, 30), "Confirmed"),
            ("AB-104", "student@kakshakeeper.edu", "ACM Competitive Programming Club", today, time(11, 0), time(12, 30), "Confirmed"),
            ("VS-201", "faculty@kakshakeeper.edu", "Distributed Systems Lab Evaluation", today, time(14, 0), time(16, 0), "Confirmed"),
            ("NL-101", "staff@kakshakeeper.edu", "Smart India Hackathon Campus Orientation", tomorrow, time(10, 0), time(12, 0), "Confirmed"),
            ("RI-101", "rohan.k@kakshakeeper.edu", "IEEE Student Chapter Design Sprint", tomorrow, time(15, 0), time(17, 0), "Confirmed"),
            ("AB-202", "faculty@kakshakeeper.edu", "Deep Learning Capstone Review", tomorrow + timedelta(days=1), time(9, 30), time(11, 30), "Pending"),
        ]

        booking_ids = {}
        with get_db_cursor(commit=True) as cur:
            for room_no, email, title, b_date, s_time, e_time, b_status in bookings_seed:
                cur.execute(
                    """
                    SELECT id::text FROM bookings
                    WHERE classroom_id = %s::uuid AND title = %s AND booking_date = %s
                    """,
                    (room_ids[room_no], title, b_date),
                )
                existing = cur.fetchone()
                if existing:
                    booking_ids[title] = existing["id"]
                else:
                    cur.execute(
                        """
                        INSERT INTO bookings (classroom_id, user_id, title, booking_date, start_time, end_time, status)
                        VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s, %s)
                        RETURNING id::text
                        """,
                        (room_ids[room_no], user_ids[email], title, b_date, s_time, e_time, b_status),
                    )
                    booking_ids[title] = cur.fetchone()["id"]

        # 4. Maintenance Issues + 5. Staff Assignments
        issues_seed = [
            (
                "VS-102",
                "faculty@kakshakeeper.edu",
                "maintenance@kakshakeeper.edu",
                "HVAC Compressor Cooling Failure",
                "Split AC unit #2 in Embedded Systems Lab is blowing warm air and tripping the MCB.",
                "Critical",
                "In Progress",
            ),
            (
                "AB-101",
                "student@kakshakeeper.edu",
                "karthik.m@kakshakeeper.edu",
                "4K Projector HDMI Signal Flicker",
                "Podium HDMI-1 cable intermittently drops video during lecture slide transitions.",
                "High",
                "In Progress",
            ),
            (
                "NL-204",
                "faculty@kakshakeeper.edu",
                None,
                "Rear Acoustic Speaker Buzzing",
                "Low-frequency hum coming from rear-left ceiling speaker whenever mic channel 2 is active.",
                "Medium",
                "Open",
            ),
            (
                "RI-301",
                "rohan.k@kakshakeeper.edu",
                "karthik.m@kakshakeeper.edu",
                "Wi-Fi 6 Access Point Rebooted",
                "Access point near Workbench 4 was replaced and verified stable at 600 Mbps.",
                "Low",
                "Resolved",
            ),
        ]

        issue_ids = {}
        with get_db_cursor(commit=True) as cur:
            for room_no, rep_email, staff_email, title, desc, prio, st in issues_seed:
                cur.execute(
                    """
                    SELECT id::text FROM maintenance_issues
                    WHERE classroom_id = %s::uuid AND title = %s
                    """,
                    (room_ids[room_no], title),
                )
                existing = cur.fetchone()
                if existing:
                    issue_ids[title] = existing["id"]
                else:
                    staff_id = user_ids[staff_email] if staff_email else None
                    cur.execute(
                        """
                        INSERT INTO maintenance_issues
                            (classroom_id, reported_by, assigned_staff_id, title, description, priority, status)
                        VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s, %s, %s)
                        RETURNING id::text
                        """,
                        (room_ids[room_no], user_ids[rep_email], staff_id, title, desc, prio, st),
                    )
                    iid = cur.fetchone()["id"]
                    issue_ids[title] = iid

                    if staff_id:
                        assign_status = "Completed" if st == "Resolved" else "In Progress"
                        cur.execute(
                            """
                            INSERT INTO staff_assignments (staff_id, issue_id, assigned_by, notes, status)
                            VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s)
                            """,
                            (
                                staff_id,
                                iid,
                                user_ids["staff@kakshakeeper.edu"],
                                "Initial campus triage assignment via KakshaKeeper.",
                                assign_status,
                            ),
                        )

        # 6. Student-Staff Messages & Threads
        stu_id = user_ids["student@kakshakeeper.edu"]
        stf_id = user_ids["staff@kakshakeeper.edu"]
        mnt_id = user_ids["maintenance@kakshakeeper.edu"]
        pair_1 = sorted([stu_id, stf_id])
        thread_1 = f"thread_{pair_1[0]}_{pair_1[1]}"
        pair_2 = sorted([stu_id, mnt_id])
        thread_2 = f"thread_{pair_2[0]}_{pair_2[1]}"

        with get_db_cursor(commit=True) as cur:
            cur.execute("SELECT COUNT(*)::int AS cnt FROM messages_threads")
            if cur.fetchone()["cnt"] == 0:
                cur.execute(
                    """
                    INSERT INTO messages_threads
                        (thread_id, sender_id, receiver_id, booking_id, issue_id, body, is_read)
                    VALUES
                        (%s, %s::uuid, %s::uuid, %s::uuid, NULL,
                         'Namaste Meenakshi ma''am, could we keep AB-104 open 15 minutes early for ACM club setup?', TRUE),
                        (%s, %s::uuid, %s::uuid, %s::uuid, NULL,
                         'Sure Ananya! I have notified the floor attendant to unlock AB-104 at 10:45 AM.', FALSE),
                        (%s, %s::uuid, %s::uuid, NULL, %s::uuid,
                         'Hi Suresh ji, the AB-101 projector HDMI flicker happened again during morning class.', FALSE)
                    """,
                    (
                        thread_1, stu_id, stf_id, booking_ids.get("ACM Competitive Programming Club"),
                        thread_1, stf_id, stu_id, booking_ids.get("ACM Competitive Programming Club"),
                        thread_2, stu_id, mnt_id, issue_ids.get("4K Projector HDMI Signal Flicker"),
                    ),
                )

        # 7. Notifications
        with get_db_cursor(commit=True) as cur:
            cur.execute("SELECT COUNT(*)::int AS cnt FROM notifications")
            if cur.fetchone()["cnt"] == 0:
                cur.execute(
                    """
                    INSERT INTO notifications (user_id, type, title, message, is_read, related_id)
                    VALUES
                        (%s::uuid, 'welcome', 'Welcome to KakshaKeeper',
                         'Your campus command center is connected to Supabase PostgreSQL.', FALSE, NULL),
                        (%s::uuid, 'booking_confirmed', 'Booking Confirmed: AB-104',
                         'ACM Competitive Programming Club is confirmed for today 11:00–12:30.', FALSE, %s::uuid),
                        (%s::uuid, 'maintenance_alert', 'Critical Issue in VS-102',
                         'HVAC Compressor Cooling Failure is assigned and In Progress.', FALSE, %s::uuid),
                        (%s::uuid, 'maintenance_alert', 'Unassigned Open Issue: NL-204',
                         'Rear Acoustic Speaker Buzzing requires technician assignment.', FALSE, %s::uuid)
                    """,
                    (
                        user_ids["admin@kakshakeeper.edu"],
                        stu_id, booking_ids.get("ACM Competitive Programming Club"),
                        mnt_id, issue_ids.get("HVAC Compressor Cooling Failure"),
                        stf_id, issue_ids.get("Rear Acoustic Speaker Buzzing"),
                    ),
                )

        print("KakshaKeeper seed completed successfully!")
        print("Seeded Demo Accounts (password: Kaksha@2026):")
        for _, email, role, _ in users:
            print(f"  - {role:12s} | {email}")
    finally:
        close_db_pool()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed KakshaKeeper Supabase PostgreSQL database.")
    parser.add_argument("--init-schema", action="store_true", help="Apply schema.sql before seeding.")
    args = parser.parse_args()

    if args.init_schema:
        init_db_pool()
        apply_schema()
    seed_database()
