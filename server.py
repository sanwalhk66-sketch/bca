#!/usr/bin/env python3
"""BCA DCSA Club Portal Backend (Python stdlib + SQLite Database)."""

import datetime
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import time
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "bca.db")
SESSION_TTL_SECONDS = 7 * 24 * 3600

DEFAULT_SITE_SETTINGS = {
    "brandName": "BCA DCSA Club",
    "brandMark": "BCA",
    "dashboardTitle": "BCA First Semester Study Portal",
    "dashboardSubtitle": "Access subject syllabi, class timetable, study notes, and revision tracking from one workspace.",
    "footerLeft": "© 2026 BCA DCSA Club",
    "footerRight": "Notes • Timetable • Study Resources",
    "hideDefaultAnn": "false",
    "timetablePdfUrl": "https://drive.google.com/file/d/1tBujPqeuj8Ui0qGdiboRKa9GwGtGh83J/view?usp=sharing",
}

DEFAULT_SUBJECTS = [
    ("python", "B25-CIL-101", "Computer Fundamentals & Problem Solving using Python", "Computer architecture, number systems, logic gates, algorithms, Python basics, and data structures.", 28),
    ("web-tech", "B25-CIL-102", "Introduction to Web Technologies", "WWW & HTTP/HTTPS fundamentals, HTML forms and tables, CSS Box Model, Flexbox, Grid, and publishing.", 29),
    ("linux", "Core Lab", "Linux and Shell Programming", "Linux filesystem hierarchy, commands, permissions (`chmod`/`chown`), process control, and shell scripts.", 30),
    ("datascience", "B25-CIL-102", "Introduction to Data Science", "Data Science lifecycle, NumPy arrays and broadcasting, pandas DataFrames, merging, and cleaning.", 32),
    ("statistics", "Core Math", "Introduction to Statistics", "Data classification, mean/median/mode, dispersion, skewness, correlation, regression, and probability.", 30),
]

DEFAULT_TIMETABLE = [
    (1, "9:00–10:00", "BCA 1st", "BCA 1st", "BCA 1st", "BCA 1st", "BCA 1st"),
    (2, "10:00–11:00", "CIL101", "CIL101", "CIL101", "CIL101", "CIL101"),
    (3, "11:00–12:00", "CIL102", "CIL102", "CIL102", "CIL102", "CIL102"),
]

DEFAULT_BCA_FEE = {"sem1_tuition": 25000, "sem1_other": 10000, "sem2_tuition": 25000}


def get_db():
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_password(password, salt=None):
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return salt, digest


def verify_password(password, salt, expected_hash):
    _, candidate = hash_password(password, salt)
    return hmac.compare_digest(candidate, expected_hash)


def init_db():
    os.makedirs(DATA_DIR, exist_ok=True)
    with get_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                uid TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                roll_no TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL UNIQUE,
                semester TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('student', 'employee')),
                salt TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS site_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subjects (
                subject_key TEXT PRIMARY KEY,
                code TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                total_topics INTEGER NOT NULL DEFAULT 30
            );

            CREATE TABLE IF NOT EXISTS unit_notes (
                subject_key TEXT NOT NULL REFERENCES subjects(subject_key) ON DELETE CASCADE,
                unit_num TEXT NOT NULL,
                heading TEXT NOT NULL DEFAULT '',
                raw_text TEXT NOT NULL DEFAULT '',
                body_html TEXT NOT NULL DEFAULT '',
                PRIMARY KEY (subject_key, unit_num)
            );

            CREATE TABLE IF NOT EXISTS announcements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                date_label TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS timetable_rows (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sort_order INTEGER NOT NULL,
                time_slot TEXT NOT NULL,
                mon TEXT NOT NULL,
                tue TEXT NOT NULL,
                wed TEXT NOT NULL,
                thu TEXT NOT NULL,
                fri TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS custom_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                subject_key TEXT NOT NULL,
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                link TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS custom_links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS fee_overrides (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                sem1_tuition INTEGER NOT NULL,
                sem1_other INTEGER NOT NULL,
                sem2_tuition INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_progress (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                subject_key TEXT NOT NULL,
                topic_id TEXT NOT NULL,
                PRIMARY KEY (user_id, subject_key, topic_id)
            );
            """
        )

        # Seed default Employee/Admin account if none exists
        emp_count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'employee'").fetchone()[0]
        if emp_count == 0:
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            salt, pw_hash = hash_password("admin123")
            conn.execute(
                """
                INSERT INTO users (uid, name, roll_no, email, semester, role, salt, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?, 'employee', ?, ?, ?)
                """,
                ("emp_default", "DCSA Staff Admin", "EMP-DCSA-01", "admin@dcsa.kuk", "Department Staff / Admin", salt, pw_hash, now_iso),
            )

        # Seed default site settings
        for k, v in DEFAULT_SITE_SETTINGS.items():
            conn.execute("INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)", (k, v))

        # Seed default subjects
        if conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0] == 0:
            conn.executemany(
                "INSERT INTO subjects (subject_key, code, title, description, total_topics) VALUES (?, ?, ?, ?, ?)",
                DEFAULT_SUBJECTS,
            )

        # Seed default timetable
        if conn.execute("SELECT COUNT(*) FROM timetable_rows").fetchone()[0] == 0:
            conn.executemany(
                "INSERT INTO timetable_rows (sort_order, time_slot, mon, tue, wed, thu, fri) VALUES (?, ?, ?, ?, ?, ?, ?)",
                DEFAULT_TIMETABLE,
            )

        # Seed default BCA fee
        conn.execute(
            "INSERT OR IGNORE INTO fee_overrides (id, sem1_tuition, sem1_other, sem2_tuition) VALUES (1, ?, ?, ?)",
            (DEFAULT_BCA_FEE["sem1_tuition"], DEFAULT_BCA_FEE["sem1_other"], DEFAULT_BCA_FEE["sem2_tuition"]),
        )
        conn.commit()


def escape_html(text):
    return (
        str(text or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def user_to_dict(row):
    return {
        "id": row["id"],
        "userId": row["uid"],
        "name": row["name"],
        "rollNo": row["roll_no"],
        "email": row["email"],
        "semester": row["semester"],
        "role": row["role"],
    }


def build_bootstrap_payload(conn, user=None):
    settings_rows = conn.execute("SELECT key, value FROM site_settings").fetchall()
    settings = {r["key"]: r["value"] for r in settings_rows}

    subj_rows = conn.execute("SELECT subject_key, code, title, description, total_topics FROM subjects").fetchall()
    subjects = {
        r["subject_key"]: {"code": r["code"], "title": r["title"], "description": r["description"], "totalTopics": r["total_topics"]}
        for r in subj_rows
    }

    unit_rows = conn.execute("SELECT subject_key, unit_num, heading, raw_text, body_html FROM unit_notes").fetchall()
    unit_notes = {}
    for r in unit_rows:
        unit_notes.setdefault(r["subject_key"], {})[r["unit_num"]] = {
            "heading": r["heading"],
            "rawText": r["raw_text"],
            "bodyHtml": r["body_html"],
        }

    ann_rows = conn.execute("SELECT id, category, title, message, date_label FROM announcements ORDER BY id ASC").fetchall()
    announcements = [
        {"id": "ann_" + str(r["id"]), "dbId": r["id"], "category": r["category"], "title": r["title"], "message": r["message"], "date": r["date_label"]}
        for r in ann_rows
    ]

    tt_rows = conn.execute("SELECT time_slot, mon, tue, wed, thu, fri FROM timetable_rows ORDER BY sort_order ASC, id ASC").fetchall()
    timetable = {
        "pdfUrl": settings.get("timetablePdfUrl", DEFAULT_SITE_SETTINGS["timetablePdfUrl"]),
        "rows": [{"time": r["time_slot"], "mon": r["mon"], "tue": r["tue"], "wed": r["wed"], "thu": r["thu"], "fri": r["fri"]} for r in tt_rows],
    }

    note_rows = conn.execute("SELECT id, subject_key, title, summary, link, created_at FROM custom_notes ORDER BY id ASC").fetchall()
    custom_notes = [
        {"id": "note_" + str(r["id"]), "dbId": r["id"], "subject": r["subject_key"], "title": r["title"], "summary": r["summary"], "link": r["link"], "createdAt": r["created_at"]}
        for r in note_rows
    ]

    link_rows = conn.execute("SELECT id, category, title, description, url FROM custom_links ORDER BY id ASC").fetchall()
    custom_links = [
        {"id": "lnk_" + str(r["id"]), "dbId": r["id"], "category": r["category"], "title": r["title"], "description": r["description"], "url": r["url"]}
        for r in link_rows
    ]

    fee_row = conn.execute("SELECT sem1_tuition, sem1_other, sem2_tuition FROM fee_overrides WHERE id = 1").fetchone()
    fee = (
        {"sem1Tuition": fee_row["sem1_tuition"], "sem1Other": fee_row["sem1_other"], "sem2Tuition": fee_row["sem2_tuition"]}
        if fee_row
        else {"sem1Tuition": 25000, "sem1Other": 10000, "sem2Tuition": 25000}
    )

    progress = {}
    if user:
        prog_rows = conn.execute("SELECT subject_key, topic_id FROM user_progress WHERE user_id = ?", (user["id"],)).fetchall()
        for r in prog_rows:
            progress.setdefault(r["subject_key"], {})[r["topic_id"]] = True

    return {
        "siteSettings": {
            "brandName": settings.get("brandName", DEFAULT_SITE_SETTINGS["brandName"]),
            "brandMark": settings.get("brandMark", DEFAULT_SITE_SETTINGS["brandMark"]),
            "dashboardTitle": settings.get("dashboardTitle", DEFAULT_SITE_SETTINGS["dashboardTitle"]),
            "dashboardSubtitle": settings.get("dashboardSubtitle", DEFAULT_SITE_SETTINGS["dashboardSubtitle"]),
            "footerLeft": settings.get("footerLeft", DEFAULT_SITE_SETTINGS["footerLeft"]),
            "footerRight": settings.get("footerRight", DEFAULT_SITE_SETTINGS["footerRight"]),
        },
        "hideDefaultAnn": settings.get("hideDefaultAnn", "false") == "true",
        "subjects": subjects,
        "unitNotes": unit_notes,
        "announcements": announcements,
        "timetable": timetable,
        "customNotes": custom_notes,
        "customLinks": custom_links,
        "fee": fee,
        "user": user_to_dict(user) if user else None,
        "progress": progress,
    }


class PortalHandler(BaseHTTPRequestHandler):
    server_version = "BCADCSAClub/1.0"

    def log_message(self, format, *args):
        print("[%s] %s" % (datetime.datetime.now().strftime("%H:%M:%S"), format % args))

    def send_json(self, status, payload, extra_headers=None):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length"
        if length <= 0 or length > 2 * 1024 * 1024:
            return None, "Empty or oversized JSON body"
        try:
            return json.loads(self.rfile.read(length).decode("utf-8")), None
        except Exception:
            return None, "Invalid JSON"

    def get_session_token(self):
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            c = cookies.SimpleCookie()
            c.load(cookie_header)
            if "bca_sid" in c:
                return c["bca_sid"].value
        return None

    def get_current_user(self):
        token = self.get_session_token()
        if not token:
            return None
        now = int(time.time())
        with get_db() as conn:
            row = conn.execute(
                """
                SELECT u.* FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ? AND s.expires_at > ?
                """,
                (token, now),
            ).fetchone()
            return dict(row) if row else None

    def require_user(self, role=None):
        user = self.get_current_user()
        if not user:
            self.send_json(401, {"error": "Authentication required."})
            return None
        if role and user["role"] != role:
            self.send_json(403, {"error": "Employee/Admin access required."})
            return None
        return user

    def serve_static(self, rel_path):
        safe_path = os.path.normpath(rel_path).lstrip("/\\")
        if safe_path.startswith("..") or os.path.isabs(safe_path):
            self.send_json(403, {"error": "Forbidden"})
            return
        # Block direct access to SQLite database directory
        if safe_path == "data" or safe_path.startswith("data/") or safe_path.startswith("data\\") or safe_path == "server.py":
            self.send_json(403, {"error": "Forbidden"})
            return
        full_path = os.path.join(BASE_DIR, safe_path)
        if os.path.isdir(full_path):
            full_path = os.path.join(full_path, "index.html")
        if not os.path.isfile(full_path):
            self.send_json(404, {"error": "File not found"})
            return
        ctype, _ = mimetypes.guess_type(full_path)
        with open(full_path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ------------------------------------------------------------------
    # GET Routes
    # ------------------------------------------------------------------

    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/api/health":
            self.send_json(200, {"status": "ok", "db": "sqlite", "path": "data/bca.db"})
            return

        if path == "/api/auth/me":
            user = self.get_current_user()
            if not user:
                self.send_json(401, {"error": "Not signed in"})
                return
            self.send_json(200, {"user": user_to_dict(user)})
            return

        if path == "/api/bootstrap":
            user = self.get_current_user()
            with get_db() as conn:
                payload = build_bootstrap_payload(conn, user)
            self.send_json(200, payload)
            return

        if path == "/api/progress":
            user = self.require_user()
            if not user:
                return
            with get_db() as conn:
                rows = conn.execute("SELECT subject_key, topic_id FROM user_progress WHERE user_id = ?", (user["id"],)).fetchall()
                prog = {}
                for r in rows:
                    prog.setdefault(r["subject_key"], {})[r["topic_id"]] = True
            self.send_json(200, {"progress": prog})
            return

        if path == "/api/admin/users":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                rows = conn.execute("SELECT id, uid, name, roll_no, email, semester, role, created_at FROM users ORDER BY id ASC").fetchall()
                users = [user_to_dict(r) for r in rows]
            self.send_json(200, {"users": users})
            return

        if path == "/api/admin/backup":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                payload = build_bootstrap_payload(conn, None)
            payload.pop("user", None)
            payload.pop("progress", None)
            self.send_json(200, payload)
            return

        if path == "/" or path == "":
            self.serve_static("index.html")
            return

        self.serve_static(path.lstrip("/"))

    # ------------------------------------------------------------------
    # POST Routes
    # ------------------------------------------------------------------

    def do_POST(self):
        path = urlparse(self.path).path

        if path == "/api/auth/register":
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            name = (body.get("name") or "").strip()
            roll_no = (body.get("rollNo") or "").strip()
            email = (body.get("email") or "").strip().lower()
            semester = (body.get("semester") or "BCA 1st Semester (DCSA)").strip()
            password = body.get("password") or ""
            if not name or not roll_no or not email or len(password) < 6:
                self.send_json(400, {"error": "Name, roll number, email, and password (min 6 chars) required."})
                return

            uid = "u_" + secrets.token_hex(6)
            salt, pw_hash = hash_password(password)
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            try:
                with get_db() as conn:
                    cur = conn.execute(
                        """
                        INSERT INTO users (uid, name, roll_no, email, semester, role, salt, password_hash, created_at)
                        VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?)
                        """,
                        (uid, name, roll_no, email, semester, salt, pw_hash, now_iso),
                    )
                    user_id = cur.lastrowid
                    token = secrets.token_urlsafe(32)
                    conn.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", (token, user_id, int(time.time()) + SESSION_TTL_SECONDS))
                    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
                    conn.commit()
            except sqlite3.IntegrityError:
                self.send_json(409, {"error": "An account with this email or roll number already exists."})
                return

            cookie_val = f"bca_sid={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
            self.send_json(201, {"user": user_to_dict(row)}, [("Set-Cookie", cookie_val)])
            return

        if path == "/api/auth/login":
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            identifier = (body.get("identifier") or "").strip().lower()
            password = body.get("password") or ""
            remember = bool(body.get("remember", True))
            if not identifier or not password:
                self.send_json(400, {"error": "Email/ID and password are required."})
                return

            with get_db() as conn:
                row = conn.execute("SELECT * FROM users WHERE lower(email) = ? OR lower(roll_no) = ?", (identifier, identifier)).fetchone()
                if not row or not verify_password(password, row["salt"], row["password_hash"]):
                    self.send_json(401, {"error": "Invalid credentials."})
                    return
                token = secrets.token_urlsafe(32)
                conn.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", (token, row["id"], int(time.time()) + SESSION_TTL_SECONDS))
                conn.commit()

            max_age = f"; Max-Age={SESSION_TTL_SECONDS}" if remember else ""
            cookie_val = f"bca_sid={token}; Path=/; HttpOnly; SameSite=Lax{max_age}"
            self.send_json(200, {"user": user_to_dict(row)}, [("Set-Cookie", cookie_val)])
            return

        if path == "/api/auth/logout":
            token = self.get_session_token()
            if token:
                with get_db() as conn:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
            self.send_json(200, {"ok": True}, [("Set-Cookie", "bca_sid=; Path=/; HttpOnly; Max-Age=0")])
            return

        if path == "/api/auth/change-password":
            user = self.require_user()
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            cur_pw = body.get("currentPassword") or ""
            new_pw = body.get("newPassword") or ""
            if len(new_pw) < 6:
                self.send_json(400, {"error": "New password must be at least 6 characters."})
                return
            if not verify_password(cur_pw, user["salt"], user["password_hash"]):
                self.send_json(401, {"error": "Current password is incorrect."})
                return
            new_salt, new_hash = hash_password(new_pw)
            with get_db() as conn:
                conn.execute("UPDATE users SET salt = ?, password_hash = ? WHERE id = ?", (new_salt, new_hash, user["id"]))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/progress":
            user = self.require_user()
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            subject_key = (body.get("subjectKey") or "").strip()
            if not subject_key:
                self.send_json(400, {"error": "subjectKey required"})
                return
            with get_db() as conn:
                if body.get("reset"):
                    conn.execute("DELETE FROM user_progress WHERE user_id = ? AND subject_key = ?", (user["id"], subject_key))
                else:
                    topic_id = (body.get("topicId") or "").strip()
                    checked = bool(body.get("checked"))
                    if checked:
                        conn.execute("INSERT OR IGNORE INTO user_progress (user_id, subject_key, topic_id) VALUES (?, ?, ?)", (user["id"], subject_key, topic_id))
                    else:
                        conn.execute("DELETE FROM user_progress WHERE user_id = ? AND subject_key = ? AND topic_id = ?", (user["id"], subject_key, topic_id))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        # --- Admin POST routes ---
        if path == "/api/admin/announcements":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            category = (body.get("category") or "Important").strip()
            title = (body.get("title") or "").strip()
            message = (body.get("message") or "").strip()
            if not title or not message:
                self.send_json(400, {"error": "Title and message required."})
                return
            date_label = datetime.datetime.now().strftime("%-d %b")
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            with get_db() as conn:
                cur = conn.execute(
                    "INSERT INTO announcements (category, title, message, date_label, created_at) VALUES (?, ?, ?, ?, ?)",
                    (category, title, message, date_label, now_iso),
                )
                ann_id = cur.lastrowid
                conn.commit()
            self.send_json(201, {"id": "ann_" + str(ann_id), "dbId": ann_id, "date": date_label})
            return

        if path == "/api/admin/notes":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            subject_key = (body.get("subject") or "general").strip()
            title = (body.get("title") or "").strip()
            summary = (body.get("summary") or "").strip()
            link = (body.get("link") or "").strip()
            if not title or not summary:
                self.send_json(400, {"error": "Title and summary required."})
                return
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            with get_db() as conn:
                cur = conn.execute(
                    "INSERT INTO custom_notes (subject_key, title, summary, link, created_at) VALUES (?, ?, ?, ?, ?)",
                    (subject_key, title, summary, link, now_iso),
                )
                nid = cur.lastrowid
                conn.commit()
            self.send_json(201, {"id": "note_" + str(nid), "dbId": nid})
            return

        if path == "/api/admin/links":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            category = (body.get("category") or "Official Link").strip()
            title = (body.get("title") or "").strip()
            desc = (body.get("description") or "").strip()
            url = (body.get("url") or "").strip()
            if not title or not url:
                self.send_json(400, {"error": "Title and URL required."})
                return
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            with get_db() as conn:
                cur = conn.execute(
                    "INSERT INTO custom_links (category, title, description, url, created_at) VALUES (?, ?, ?, ?, ?)",
                    (category, title, desc, url, now_iso),
                )
                lid = cur.lastrowid
                conn.commit()
            self.send_json(201, {"id": "lnk_" + str(lid), "dbId": lid})
            return

        if path == "/api/admin/users":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            name = (body.get("name") or "").strip()
            roll_no = (body.get("rollNo") or "").strip()
            email = (body.get("email") or "").strip().lower()
            role = "employee" if body.get("role") == "employee" else "student"
            password = body.get("password") or ""
            if not name or not roll_no or not email or len(password) < 6:
                self.send_json(400, {"error": "All fields required (password min 6 chars)."})
                return
            uid = ("emp_" if role == "employee" else "u_") + secrets.token_hex(6)
            sem = "Department Staff / Admin" if role == "employee" else "BCA 1st Semester (DCSA)"
            salt, pw_hash = hash_password(password)
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            try:
                with get_db() as conn:
                    cur = conn.execute(
                        "INSERT INTO users (uid, name, roll_no, email, semester, role, salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (uid, name, roll_no, email, sem, role, salt, pw_hash, now_iso),
                    )
                    new_id = cur.lastrowid
                    row = conn.execute("SELECT * FROM users WHERE id = ?", (new_id,)).fetchone()
                    conn.commit()
            except sqlite3.IntegrityError:
                self.send_json(409, {"error": "Email or ID already exists."})
                return
            self.send_json(201, {"user": user_to_dict(row)})
            return

        if path == "/api/admin/restore":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            with get_db() as conn:
                if isinstance(body.get("siteSettings"), dict):
                    for k, v in body["siteSettings"].items():
                        conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)", (k, str(v)))
                if isinstance(body.get("subjects"), dict):
                    for k, info in body["subjects"].items():
                        conn.execute("UPDATE subjects SET code = ?, title = ?, description = ? WHERE subject_key = ?", (info.get("code", ""), info.get("title", ""), info.get("description", ""), k))
                if isinstance(body.get("fee"), dict):
                    f = body["fee"]
                    conn.execute("INSERT OR REPLACE INTO fee_overrides (id, sem1_tuition, sem1_other, sem2_tuition) VALUES (1, ?, ?, ?)", (int(f.get("sem1Tuition", 25000)), int(f.get("sem1Other", 10000)), int(f.get("sem2Tuition", 25000))))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/reset":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                for k, v in DEFAULT_SITE_SETTINGS.items():
                    conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)", (k, v))
                conn.execute("DELETE FROM subjects")
                conn.executemany("INSERT INTO subjects (subject_key, code, title, description, total_topics) VALUES (?, ?, ?, ?, ?)", DEFAULT_SUBJECTS)
                conn.execute("DELETE FROM unit_notes")
                conn.execute("DELETE FROM announcements")
                conn.execute("DELETE FROM timetable_rows")
                conn.executemany("INSERT INTO timetable_rows (sort_order, time_slot, mon, tue, wed, thu, fri) VALUES (?, ?, ?, ?, ?, ?, ?)", DEFAULT_TIMETABLE)
                conn.execute("DELETE FROM custom_notes")
                conn.execute("DELETE FROM custom_links")
                conn.execute("INSERT OR REPLACE INTO fee_overrides (id, sem1_tuition, sem1_other, sem2_tuition) VALUES (1, 25000, 10000, 25000)")
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"error": "Endpoint not found"})

    # ------------------------------------------------------------------
    # PUT / DELETE Routes
    # ------------------------------------------------------------------

    def do_PUT(self):
        path = urlparse(self.path).path

        if path == "/api/admin/settings":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            with get_db() as conn:
                for k in ("brandName", "brandMark", "dashboardTitle", "dashboardSubtitle", "footerLeft", "footerRight"):
                    if k in body and str(body[k]).strip():
                        conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)", (k, str(body[k]).strip()))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/announcements/defaults":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            val = "true" if body.get("hideDefaultAnn") else "false"
            with get_db() as conn:
                conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('hideDefaultAnn', ?)", (val,))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/subject":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            key = (body.get("subjectKey") or "").strip()
            if not key:
                self.send_json(400, {"error": "subjectKey required"})
                return
            with get_db() as conn:
                conn.execute(
                    "UPDATE subjects SET code = ?, title = ?, description = ? WHERE subject_key = ?",
                    (body.get("code", ""), body.get("title", ""), body.get("description", ""), key),
                )
                unit_num = str(body.get("unitNum") or "")
                heading = (body.get("unitHeading") or "").strip()
                raw_text = (body.get("unitBody") or "").strip()
                if unit_num in ("1", "2", "3", "4") and (heading or raw_text):
                    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
                    body_html = "<ul>" + "".join(f"<li>{escape_html(ln)}</li>" for ln in lines) + "</ul>" if lines else ""
                    conn.execute(
                        "INSERT OR REPLACE INTO unit_notes (subject_key, unit_num, heading, raw_text, body_html) VALUES (?, ?, ?, ?, ?)",
                        (key, unit_num, heading, raw_text, body_html),
                    )
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/timetable":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            pdf_url = (body.get("pdfUrl") or DEFAULT_SITE_SETTINGS["timetablePdfUrl"]).strip()
            rows = body.get("rows") or []
            with get_db() as conn:
                conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('timetablePdfUrl', ?)", (pdf_url,))
                conn.execute("DELETE FROM timetable_rows")
                for idx, r in enumerate(rows, start=1):
                    conn.execute(
                        "INSERT INTO timetable_rows (sort_order, time_slot, mon, tue, wed, thu, fri) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (idx, r.get("time", ""), r.get("mon", ""), r.get("tue", ""), r.get("wed", ""), r.get("thu", ""), r.get("fri", "")),
                    )
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/fees":
            user = self.require_user(role="employee")
            if not user:
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            s1t = int(body.get("sem1Tuition", 25000))
            s1o = int(body.get("sem1Other", 10000))
            s2t = int(body.get("sem2Tuition", 25000))
            if s1t < 0 or s1o < 0 or s2t < 0:
                self.send_json(400, {"error": "Negative fee not allowed."})
                return
            with get_db() as conn:
                conn.execute("INSERT OR REPLACE INTO fee_overrides (id, sem1_tuition, sem1_other, sem2_tuition) VALUES (1, ?, ?, ?)", (s1t, s1o, s2t))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        role_match = re.match(r"^/api/admin/users/([^/]+)/role$", path)
        if role_match:
            user = self.require_user(role="employee")
            if not user:
                return
            target_uid = role_match.group(1)
            if target_uid == user["uid"]:
                self.send_json(400, {"error": "Cannot change your own active role."})
                return
            body, err = self.read_json()
            if err:
                self.send_json(400, {"error": err})
                return
            new_role = "employee" if body.get("role") == "employee" else "student"
            with get_db() as conn:
                conn.execute("UPDATE users SET role = ? WHERE uid = ?", (new_role, target_uid))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"error": "Endpoint not found"})

    def do_DELETE(self):
        path = urlparse(self.path).path

        if path == "/api/admin/settings":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                for k in ("brandName", "brandMark", "dashboardTitle", "dashboardSubtitle", "footerLeft", "footerRight"):
                    conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES (?, ?)", (k, DEFAULT_SITE_SETTINGS[k]))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/subjects":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("DELETE FROM subjects")
                conn.executemany("INSERT INTO subjects (subject_key, code, title, description, total_topics) VALUES (?, ?, ?, ?, ?)", DEFAULT_SUBJECTS)
                conn.execute("DELETE FROM unit_notes")
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/timetable":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('timetablePdfUrl', ?)", (DEFAULT_SITE_SETTINGS["timetablePdfUrl"],))
                conn.execute("DELETE FROM timetable_rows")
                conn.executemany("INSERT INTO timetable_rows (sort_order, time_slot, mon, tue, wed, thu, fri) VALUES (?, ?, ?, ?, ?, ?, ?)", DEFAULT_TIMETABLE)
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        if path == "/api/admin/fees":
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("INSERT OR REPLACE INTO fee_overrides (id, sem1_tuition, sem1_other, sem2_tuition) VALUES (1, 25000, 10000, 25000)")
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        m_ann = re.match(r"^/api/admin/announcements/(\d+)$", path)
        if m_ann:
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("DELETE FROM announcements WHERE id = ?", (int(m_ann.group(1)),))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        m_note = re.match(r"^/api/admin/notes/(\d+)$", path)
        if m_note:
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("DELETE FROM custom_notes WHERE id = ?", (int(m_note.group(1)),))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        m_lnk = re.match(r"^/api/admin/links/(\d+)$", path)
        if m_lnk:
            user = self.require_user(role="employee")
            if not user:
                return
            with get_db() as conn:
                conn.execute("DELETE FROM custom_links WHERE id = ?", (int(m_lnk.group(1)),))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        m_usr = re.match(r"^/api/admin/users/([^/]+)$", path)
        if m_usr:
            user = self.require_user(role="employee")
            if not user:
                return
            target_uid = m_usr.group(1)
            if target_uid == user["uid"]:
                self.send_json(400, {"error": "Cannot delete your own active account."})
                return
            with get_db() as conn:
                conn.execute("DELETE FROM users WHERE uid = ?", (target_uid,))
                conn.commit()
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"error": "Endpoint not found"})


def run_server(port=None):
    init_db()
    listen_port = int(port or os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", listen_port), PortalHandler)
    print(f"BCA DCSA Club SQLite Portal Server running at http://localhost:{listen_port}/")
    server.serve_forever()


if __name__ == "__main__":
    run_server()
