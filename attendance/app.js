(function () {
  'use strict';

  let currentUser = null;
  let classesList = [];
  let currentGps = null; // { lat, lng, accuracy, distance, inside }
  let capturedPhotoUrl = null;
  let cameraStream = null;
  let backendMode = 'local'; // 'sqlite' | 'supabase' | 'local'

  // Theme Toggle
  const themeToggle = document.getElementById('themeToggle');
  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (themeToggle) themeToggle.textContent = '☀️ Light';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (themeToggle) themeToggle.textContent = '🌙 Dark';
    }
  }
  applyTheme(localStorage.getItem('att-theme') || 'light');
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem('att-theme', next);
      applyTheme(next);
    });
  }

  // ======================================================================
  // Static GitHub Pages Storage Engine (IndexedDB + localStorage)
  // ======================================================================

  const L_USERS = 'att-gh-users';
  const L_SESSION = 'att-gh-session';
  const L_CLASSES = 'att-gh-classes';
  const L_SESSIONS = 'att-gh-class-sessions';
  const L_RECORDS = 'att-gh-records';

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  async function hashPw(pw) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode('att-gh:' + pw));
      return Array.from(new Uint8Array(buf))
        .map(function (b) {
          return b.toString(16).padStart(2, '0');
        })
        .join('');
    }
    return 'plain:' + pw;
  }

  function openPhotoDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('No IndexedDB'));
        return;
      }
      const req = indexedDB.open('SmartAttendancePhotos', 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains('photos')) {
          req.result.createObjectStore('photos');
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
  }

  async function savePhotoLocal(filename, dataUrl) {
    try {
      const db = await openPhotoDb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction('photos', 'readwrite');
        tx.objectStore('photos').put(dataUrl, filename);
        tx.oncomplete = resolve;
        tx.onerror = function () {
          reject(tx.error);
        };
      });
    } catch (e) {
      writeJson('att-gh-photo-' + filename, dataUrl);
    }
  }

  async function loadPhotoLocal(filename) {
    try {
      const db = await openPhotoDb();
      const val = await new Promise(function (resolve) {
        const tx = db.transaction('photos', 'readonly');
        const req = tx.objectStore('photos').get(filename);
        req.onsuccess = function () {
          resolve(req.result || '');
        };
        req.onerror = function () {
          resolve('');
        };
      });
      if (val) return val;
    } catch (e) {}
    return readJson('att-gh-photo-' + filename, '');
  }

  async function deletePhotoLocal(filename) {
    try {
      const db = await openPhotoDb();
      await new Promise(function (resolve) {
        const tx = db.transaction('photos', 'readwrite');
        tx.objectStore('photos').delete(filename);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
      });
    } catch (e) {}
    try {
      localStorage.removeItem('att-gh-photo-' + filename);
    } catch (e) {}
  }

  async function ensureLocalSeed() {
    let users = readJson(L_USERS, null);
    if (!users || users.length === 0) {
      users = [
        {
          id: 1,
          name: 'DCSA Faculty Admin',
          roll_no: '22',
          email: 'teacher@dcsa.kuk',
          role: 'teacher',
          pwHash: await hashPw('teacher123')
        },
        {
          id: 2,
          name: 'Aarav Sharma',
          roll_no: 'BCA-2026-01',
          email: 'student@dcsa.kuk',
          role: 'student',
          pwHash: await hashPw('student123')
        }
      ];
      writeJson(L_USERS, users);
    }

    let classes = readJson(L_CLASSES, null);
    if (!classes || classes.length === 0) {
      classes = [
        { id: 1, course_code: 'B25-CIL-101', title: 'Computer Fundamentals & Python', teacher_id: 1, teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 101', classroom_lat: 29.9594375, classroom_lng: 76.8174375, radius_meters: 50, active: 1, session_pin: '' },
        { id: 2, course_code: 'B25-CIL-102', title: 'Introduction to Web Technologies', teacher_id: 1, teacher_name: 'Prof. DCSA', room_name: 'DCSA Lab 1', classroom_lat: 29.9594375, classroom_lng: 76.8174375, radius_meters: 50, active: 1, session_pin: '' },
        { id: 3, course_code: 'B25-CIL-102', title: 'Linux and Shell Programming', teacher_id: 1, teacher_name: 'Prof. DCSA', room_name: 'DCSA Lab 2', classroom_lat: 29.9594375, classroom_lng: 76.8174375, radius_meters: 50, active: 1, session_pin: '' },
        { id: 4, course_code: 'B25-CIL-102', title: 'Introduction to Data Science', teacher_id: 1, teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 102', classroom_lat: 29.9594375, classroom_lng: 76.8174375, radius_meters: 50, active: 1, session_pin: '' },
        { id: 5, course_code: 'MDC1', title: 'Introduction to Statistics', teacher_id: 1, teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 103', classroom_lat: 29.9594375, classroom_lng: 76.8174375, radius_meters: 50, active: 1, session_pin: '' }
      ];
      writeJson(L_CLASSES, classes);
    }
  }

  function getLocalSessionUser() {
    const sess = readJson(L_SESSION, null);
    if (!sess) return null;
    const users = readJson(L_USERS, []);
    const u = users.find(function (x) {
      return x.id === sess.userId;
    });
    if (!u) return null;
    return { id: u.id, name: u.name, roll_no: u.roll_no, email: u.email, role: u.role };
  }

  async function localApi(path, options) {
    await ensureLocalSeed();
    const method = ((options && options.method) || 'GET').toUpperCase();
    const body = options && options.body ? JSON.parse(options.body) : {};
    const urlObj = new URL(path, 'http://local');
    const cleanPath = urlObj.pathname;
    const today = todayStr();

    if (cleanPath === '/api/auth/me') {
      const u = getLocalSessionUser();
      if (!u) throw new Error('Not signed in');
      return { user: u };
    }

    if (cleanPath === '/api/auth/login' && method === 'POST') {
      const iden = (body.identifier || '').trim().toLowerCase();
      const pw = body.password || '';
      const users = readJson(L_USERS, []);
      const match = users.find(function (u) {
        return u.email.toLowerCase() === iden || u.roll_no.toLowerCase() === iden;
      });
      if (!match || (await hashPw(pw)) !== match.pwHash) {
        throw new Error('Invalid credentials.');
      }
      if (match.role === 'student' && iden !== String(match.roll_no || '').trim().toLowerCase()) {
        throw new Error('Students must sign in using their Roll Number (e.g. BCA-2026-01).');
      }
      writeJson(L_SESSION, { userId: match.id });
      return { user: { id: match.id, name: match.name, roll_no: match.roll_no, email: match.email, role: match.role } };
    }

    if (cleanPath === '/api/auth/register' && method === 'POST') {
      const name = (body.name || '').trim();
      const roll = (body.roll_no || '').trim();
      const email = (body.email || '').trim().toLowerCase();
      const pw = body.password || '';
      if (!name || !roll || !email || pw.length < 6) {
        throw new Error('Name, roll number, email, and password (min 6 chars) are required.');
      }
      const users = readJson(L_USERS, []);
      if (users.some(function (u) { return u.email.toLowerCase() === email || u.roll_no.toLowerCase() === roll.toLowerCase(); })) {
        throw new Error('Email or roll number already registered.');
      }
      const nextId = users.reduce(function (m, u) { return Math.max(m, u.id); }, 0) + 1;
      const newUser = { id: nextId, name: name, roll_no: roll, email: email, role: 'student', pwHash: await hashPw(pw) };
      users.push(newUser);
      writeJson(L_USERS, users);
      writeJson(L_SESSION, { userId: newUser.id });
      return { user: { id: newUser.id, name: name, roll_no: roll, email: email, role: 'student' } };
    }

    if (cleanPath === '/api/auth/logout' && method === 'POST') {
      const u = getLocalSessionUser();
      if (u) {
        const users = readJson(L_USERS, []).map(function (x) {
          return x.id === u.id ? Object.assign({}, x, { last_seen_at: null }) : x;
        });
        writeJson(L_USERS, users);
      }
      localStorage.removeItem(L_SESSION);
      return { ok: true };
    }

    if (cleanPath === '/api/auth/heartbeat' && method === 'POST') {
      const u = getLocalSessionUser();
      if (!u) throw new Error('Authentication required.');
      const nowIso = new Date().toISOString();
      const users = readJson(L_USERS, []).map(function (x) {
        return x.id === u.id ? Object.assign({}, x, { last_seen_at: nowIso }) : x;
      });
      writeJson(L_USERS, users);
      return { ok: true };
    }

    if (cleanPath === '/api/auth/change-password' && method === 'POST') {
      const u = getLocalSessionUser();
      if (!u) throw new Error('Authentication required.');
      if ((body.new_password || '').length < 6) throw new Error('New password must be at least 6 characters.');
      const users = readJson(L_USERS, []);
      const idx = users.findIndex(function (x) { return x.id === u.id; });
      if (idx === -1 || (await hashPw(body.current_password || '')) !== users[idx].pwHash) {
        throw new Error('Current password is incorrect.');
      }
      users[idx].pwHash = await hashPw(body.new_password);
      writeJson(L_USERS, users);
      return { ok: true };
    }

    const user = getLocalSessionUser();
    if (!user) throw new Error('Authentication required.');

    if (cleanPath === '/api/classes' && method === 'GET') {
      const classes = readJson(L_CLASSES, []);
      const records = readJson(L_RECORDS, []);
      const visibleClasses = classes;
      const out = visibleClasses.map(function (c) {
        const copy = Object.assign({}, c);
        copy.pin_required = Boolean(c.session_pin);
        if (user.role !== 'teacher') delete copy.session_pin;
        const m = records.find(function (r) {
          return r.user_id === user.id && r.class_id === c.id && r.date_str === today;
        });
        copy.marked_today = m || null;
        return copy;
      });
      return { classes: out, today: today };
    }

    if (cleanPath === '/api/classes' && method === 'POST') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const classes = readJson(L_CLASSES, []);
      const nextId = classes.reduce(function (m, c) { return Math.max(m, c.id); }, 0) + 1;
      classes.push({
        id: nextId,
        course_code: body.course_code,
        title: body.title,
        teacher_id: user.id,
        teacher_name: user.name,
        room_name: body.room_name || 'Classroom',
        classroom_lat: Number(body.classroom_lat),
        classroom_lng: Number(body.classroom_lng),
        radius_meters: Number(body.radius_meters || 50),
        active: 1,
        session_pin: ''
      });
      writeJson(L_CLASSES, classes);
      return { id: nextId, ok: true };
    }

    if (cleanPath === '/api/classes/set-all-location' && method === 'PUT') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const classes = readJson(L_CLASSES, []).map(function (c) {
        if ((c.teacher_id || 1) !== user.id) return c;
        return Object.assign({}, c, {
          classroom_lat: Number(body.classroom_lat),
          classroom_lng: Number(body.classroom_lng),
          radius_meters: Number(body.radius_meters || 50)
        });
      });
      writeJson(L_CLASSES, classes);
      return { ok: true };
    }

    const locMatch = cleanPath.match(/^\/api\/classes\/(\d+)\/location$/);
    if (locMatch && method === 'PUT') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = Number(locMatch[1]);
      const allCls = readJson(L_CLASSES, []);
      const targetCls = allCls.find(function (c) { return c.id === cid; });
      if (!targetCls) throw new Error('Class not found.');
      if ((targetCls.teacher_id || 1) !== user.id) throw new Error('You can only change the location of your own assigned subject.');
      const classes = allCls.map(function (c) {
        if (c.id !== cid) return c;
        return Object.assign({}, c, {
          classroom_lat: Number(body.classroom_lat),
          classroom_lng: Number(body.classroom_lng),
          radius_meters: Number(body.radius_meters || 50),
          room_name: body.room_name || c.room_name,
          active: body.active ? 1 : 0
        });
      });
      writeJson(L_CLASSES, classes);
      return { ok: true };
    }

    const sessMatch = cleanPath.match(/^\/api\/classes\/(\d+)\/session$/);
    if (sessMatch && method === 'POST') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = Number(sessMatch[1]);
      const allCls = readJson(L_CLASSES, []);
      const targetCls = allCls.find(function (c) { return c.id === cid; });
      if (!targetCls) throw new Error('Class not found.');
      if ((targetCls.teacher_id || 1) !== user.id) throw new Error('You can only manage your own assigned subject.');
      const active = body.active ? 1 : 0;
      const pin = body.generate_pin ? String(Math.floor(1000 + Math.random() * 9000)) : (body.session_pin || '');
      const classes = allCls.map(function (c) {
        return c.id === cid ? Object.assign({}, c, { active: active, session_pin: pin }) : c;
      });
      writeJson(L_CLASSES, classes);
      if (active) {
        const sessions = readJson(L_SESSIONS, []);
        if (!sessions.some(function (s) { return s.class_id === cid && s.date_str === today; })) {
          sessions.push({ class_id: cid, date_str: today });
          writeJson(L_SESSIONS, sessions);
        }
      }
      return { ok: true, active: Boolean(active), session_pin: pin };
    }

    const delClsMatch = cleanPath.match(/^\/api\/classes\/(\d+)$/);
    if (delClsMatch && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = Number(delClsMatch[1]);
      const allCls = readJson(L_CLASSES, []);
      const targetCls = allCls.find(function (c) { return c.id === cid; });
      if (!targetCls) throw new Error('Class not found.');
      if ((targetCls.teacher_id || 1) !== user.id) throw new Error('You can only delete your own assigned subject.');
      writeJson(L_CLASSES, allCls.filter(function (c) { return c.id !== cid; }));
      return { ok: true };
    }

    if (cleanPath === '/api/attendance/mark' && method === 'POST') {
      const cid = Number(body.class_id);
      const cls = readJson(L_CLASSES, []).find(function (c) { return c.id === cid; });
      if (!cls) throw new Error('Class not found.');
      if (!cls.active) throw new Error('Attendance is currently closed for this class.');
      if (cls.session_pin && String(body.session_pin || '').trim() !== cls.session_pin) {
        throw new Error('Invalid classroom PIN. Ask the admin for today\'s live class PIN.');
      }
      const dist = haversineMeters(Number(body.lat), Number(body.lng), cls.classroom_lat, cls.classroom_lng);
      const effAllowed = cls.radius_meters + Math.min(Math.max(Number(body.accuracy || 0), 0), 75);
      if (dist > effAllowed) {
        throw new Error('Outside classroom! You are ' + dist.toFixed(1) + 'm away from ' + cls.room_name + ' (allowed: ' + cls.radius_meters + 'm).');
      }
      if (!body.photo_data_url || !body.photo_data_url.startsWith('data:image/')) {
        throw new Error('Live camera photo is required.');
      }
      const records = readJson(L_RECORDS, []);
      if (records.some(function (r) { return r.user_id === user.id && r.class_id === cid && r.date_str === today; })) {
        throw new Error('Attendance already marked for this class today.');
      }
      const filename = 'att_u' + user.id + '_c' + cid + '_' + Date.now() + '.jpg';
      await savePhotoLocal(filename, body.photo_data_url);

      const sessions = readJson(L_SESSIONS, []);
      if (!sessions.some(function (s) { return s.class_id === cid && s.date_str === today; })) {
        sessions.push({ class_id: cid, date_str: today });
        writeJson(L_SESSIONS, sessions);
      }

      const nextId = records.reduce(function (m, r) { return Math.max(m, r.id); }, 0) + 1;
      const markedAt = new Date().toLocaleString();
      const rec = {
        id: nextId,
        user_id: user.id,
        class_id: cid,
        date_str: today,
        marked_at: markedAt,
        student_lat: Number(body.lat),
        student_lng: Number(body.lng),
        distance_meters: Number(dist.toFixed(1)),
        photo_filename: filename,
        status: 'Present'
      };
      records.push(rec);
      writeJson(L_RECORDS, records);
      return { ok: true, record: rec };
    }

    if (cleanPath === '/api/attendance/my') {
      const classes = readJson(L_CLASSES, []);
      const records = readJson(L_RECORDS, [])
        .filter(function (r) { return r.user_id === user.id; })
        .slice()
        .reverse()
        .map(function (r) {
          const c = classes.find(function (x) { return x.id === r.class_id; }) || {};
          return Object.assign({}, r, {
            course_code: c.course_code || '',
            class_title: c.title || '',
            room_name: c.room_name || ''
          });
        });
      return { records: records };
    }

    if (cleanPath === '/api/attendance/stats') {
      const classes = readJson(L_CLASSES, []);
      const sessions = readJson(L_SESSIONS, []);
      const records = readJson(L_RECORDS, []);
      let totalAtt = 0;
      let totalCond = 0;
      const subjects = classes.map(function (c) {
        const dates = new Set();
        sessions.filter(function (s) { return s.class_id === c.id; }).forEach(function (s) { dates.add(s.date_str); });
        records.filter(function (r) { return r.class_id === c.id; }).forEach(function (r) { dates.add(r.date_str); });
        const conducted = dates.size;
        const attended = records.filter(function (r) { return r.user_id === user.id && r.class_id === c.id; }).length;
        const pct = conducted > 0 ? Math.round((attended / conducted) * 1000) / 10 : 100;
        const needed = conducted > 0 && pct < 75 ? Math.max(0, 3 * conducted - 4 * attended) : 0;
        totalAtt += attended;
        totalCond += conducted;
        return {
          class_id: c.id,
          course_code: c.course_code,
          title: c.title,
          room_name: c.room_name,
          attended: attended,
          conducted: conducted,
          percentage: pct,
          eligible: conducted === 0 || pct >= 75,
          needed_for_75: needed
        };
      });
      const overallPct = totalCond > 0 ? Math.round((totalAtt / totalCond) * 1000) / 10 : 100;
      return {
        overall: { attended: totalAtt, conducted: totalCond, percentage: overallPct, eligible: totalCond === 0 || overallPct >= 75 },
        subjects: subjects
      };
    }

    if (cleanPath === '/api/admin/students' && method === 'GET') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cutoffMs = Date.now() - 90 * 1000;
      const students = readJson(L_USERS, [])
        .filter(function (u) { return u.role === 'student'; })
        .sort(function (a, b) { return String(a.roll_no || '').localeCompare(String(b.roll_no || '')); })
        .map(function (u) {
          const online = Boolean(u.last_seen_at && new Date(u.last_seen_at).getTime() >= cutoffMs);
          return { id: u.id, name: u.name, roll_no: u.roll_no, email: u.email, online: online, last_seen_at: u.last_seen_at || null };
        });
      return {
        total_students: students.length,
        online_count: students.filter(function (s) { return s.online; }).length,
        students: students
      };
    }

    const delStuLocal = cleanPath.match(/^\/api\/admin\/students\/(\d+)$/);
    if (delStuLocal && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const sid = Number(delStuLocal[1]);
      writeJson(L_USERS, readJson(L_USERS, []).filter(function (u) { return !(u.id === sid && u.role === 'student'); }));
      return { ok: true };
    }

    if (cleanPath === '/api/admin/online-students') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cutoffMs = Date.now() - 90 * 1000;
      const allStudents = readJson(L_USERS, []).filter(function (u) { return u.role === 'student'; });
      const online = allStudents.filter(function (u) {
        return u.last_seen_at && new Date(u.last_seen_at).getTime() >= cutoffMs;
      }).map(function (u) {
        return { id: u.id, name: u.name, roll_no: u.roll_no, email: u.email, last_seen_at: u.last_seen_at };
      });
      return { online_count: online.length, total_students: allStudents.length, window_seconds: 90, students: online };
    }

    if (cleanPath === '/api/attendance/all') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = urlObj.searchParams.get('class_id');
      const d = urlObj.searchParams.get('date');
      const q = (urlObj.searchParams.get('search') || '').trim().toLowerCase();
      const users = readJson(L_USERS, []);
      const classes = readJson(L_CLASSES, []);
      const myClassIds = new Set(classes.map(function (c) { return c.id; }));
      const records = readJson(L_RECORDS, [])
        .slice()
        .reverse()
        .filter(function (r) { return myClassIds.has(r.class_id); })
        .map(function (r) {
          const u = users.find(function (x) { return x.id === r.user_id; }) || {};
          const c = classes.find(function (x) { return x.id === r.class_id; }) || {};
          return Object.assign({}, r, {
            student_name: u.name || 'Student',
            roll_no: u.roll_no || '',
            email: u.email || '',
            course_code: c.course_code || '',
            class_title: c.title || '',
            room_name: c.room_name || ''
          });
        })
        .filter(function (r) {
          if (cid && r.class_id !== Number(cid)) return false;
          if (d && r.date_str !== d) return false;
          if (q && !(r.student_name.toLowerCase().includes(q) || r.roll_no.toLowerCase().includes(q))) return false;
          return true;
        });
      return { records: records };
    }

    const delRecMatch = cleanPath.match(/^\/api\/attendance\/(\d+)$/);
    if (delRecMatch && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const rid = Number(delRecMatch[1]);
      const records = readJson(L_RECORDS, []);
      const classes = readJson(L_CLASSES, []);
      const target = records.find(function (r) { return r.id === rid; });
      if (target) {
        const cls = classes.find(function (c) { return c.id === target.class_id; });
        if (cls && (cls.teacher_id || 1) !== user.id) throw new Error('You can only delete attendance for your own assigned subject.');
        await deletePhotoLocal(target.photo_filename);
      }
      writeJson(L_RECORDS, records.filter(function (r) { return r.id !== rid; }));
      return { ok: true };
    }

    throw new Error('Unknown local API endpoint: ' + cleanPath);
  }

  // ======================================================================
  // Supabase Cloud Database Engine (PostgreSQL + Storage)
  // ======================================================================

  const CLOUD_CFG_KEY = 'att-supabase-cfg';
  const CLOUD_SESS_KEY = 'att-supabase-session';

  function getCloudConfig() {
    const globalCfg = window.ATTENDANCE_CLOUD_CONFIG || {};
    const hasGlobal = Boolean(globalCfg.supabaseUrl && globalCfg.supabaseAnonKey);
    const saved = readJson(CLOUD_CFG_KEY, null);
    if (saved && saved.supabaseUrl && saved.supabaseAnonKey) {
      const savedUrl = String(saved.supabaseUrl).trim().replace(/\/+$/, '');
      const isBadSaved = savedUrl.includes('mcp.supabase.com') || !/^https:\/\/.+\.supabase\.co$/i.test(savedUrl);
      if (isBadSaved) {
        try { localStorage.removeItem(CLOUD_CFG_KEY); } catch (e) {}
      } else if (!hasGlobal) {
        return {
          supabaseUrl: savedUrl,
          supabaseAnonKey: String(saved.supabaseAnonKey).trim()
        };
      }
    }
    if (hasGlobal) {
      return {
        supabaseUrl: String(globalCfg.supabaseUrl).trim().replace(/\/+$/, ''),
        supabaseAnonKey: String(globalCfg.supabaseAnonKey).trim()
      };
    }
    return null;
  }

  async function sbFetch(relPath, options) {
    const cfg = getCloudConfig();
    if (!cfg) throw new Error('Supabase is not configured.');
    const opts = options || {};
    const headers = Object.assign(
      {
        apikey: cfg.supabaseAnonKey,
        Authorization: 'Bearer ' + cfg.supabaseAnonKey
      },
      opts.body ? { 'Content-Type': 'application/json' } : {},
      opts.headers || {}
    );
    let res;
    try {
      res = await fetch(cfg.supabaseUrl + relPath, Object.assign({ cache: 'no-store' }, opts, { headers: headers }));
    } catch (netErr) {
      throw new Error('Could not reach database server (' + cfg.supabaseUrl + '). Check your internet connection or try refreshing.');
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && (data.message || data.error || data.hint)) || text || 'Supabase request failed (' + res.status + ')';
      throw new Error(msg);
    }
    return data;
  }

  async function uploadPhotoToSupabase(filename, dataUrl) {
    const cfg = getCloudConfig();
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binStr = atob(parts[1]);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });

    const uploadRes = await fetch(cfg.supabaseUrl + '/storage/v1/object/attendance-photos/' + encodeURIComponent(filename), {
      method: 'POST',
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: 'Bearer ' + cfg.supabaseAnonKey,
        'Content-Type': mime,
        'x-upsert': 'true'
      },
      body: blob
    });
    if (uploadRes.ok) {
      return cfg.supabaseUrl + '/storage/v1/object/public/attendance-photos/' + encodeURIComponent(filename);
    }
    // Fallback: store compact data URL directly if bucket permissions were skipped
    return dataUrl;
  }

  function getCloudSessionUser() {
    return readJson(CLOUD_SESS_KEY, null);
  }

  async function supabaseApi(path, options) {
    const method = ((options && options.method) || 'GET').toUpperCase();
    const body = options && options.body ? JSON.parse(options.body) : {};
    const urlObj = new URL(path, 'http://cloud');
    const cleanPath = urlObj.pathname;
    const today = todayStr();

    if (cleanPath === '/api/auth/me') {
      const u = getCloudSessionUser();
      if (!u) throw new Error('Not signed in');
      return { user: u };
    }

    if (cleanPath === '/api/auth/login' && method === 'POST') {
      const iden = (body.identifier || '').trim().toLowerCase();
      const pwHash = await hashPw(body.password || '');
      const rows = await sbFetch(
        '/rest/v1/att_users?or=(email.ilike.' + encodeURIComponent(iden) + ',roll_no.ilike.' + encodeURIComponent(iden) + ')&select=id,name,roll_no,email,role,password_hash'
      );
      const match = Array.isArray(rows) ? rows[0] : null;
      if (!match || match.password_hash !== pwHash) {
        throw new Error('Invalid credentials.');
      }
      if (match.role === 'student' && iden !== String(match.roll_no || '').trim().toLowerCase()) {
        throw new Error('Students must sign in using their Roll Number (e.g. BCA-2026-01).');
      }
      const userObj = { id: match.id, name: match.name, roll_no: match.roll_no, email: match.email, role: match.role };
      writeJson(CLOUD_SESS_KEY, userObj);
      return { user: userObj };
    }

    if (cleanPath === '/api/auth/register' && method === 'POST') {
      const name = (body.name || '').trim();
      const roll = (body.roll_no || '').trim();
      const email = (body.email || '').trim().toLowerCase();
      const pw = body.password || '';
      if (!name || !roll || !email || pw.length < 6) {
        throw new Error('Name, roll number, email, and password (min 6 chars) are required.');
      }
      const pwHash = await hashPw(pw);
      const inserted = await sbFetch('/rest/v1/att_users', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ name: name, roll_no: roll, email: email, role: 'student', password_hash: pwHash })
      });
      const created = Array.isArray(inserted) ? inserted[0] : inserted;
      const userObj = { id: created.id, name: created.name, roll_no: created.roll_no, email: created.email, role: created.role };
      writeJson(CLOUD_SESS_KEY, userObj);
      return { user: userObj };
    }

    if (cleanPath === '/api/auth/logout' && method === 'POST') {
      const u = getCloudSessionUser();
      if (u) {
        await sbFetch('/rest/v1/att_users?id=eq.' + u.id, {
          method: 'PATCH',
          body: JSON.stringify({ last_seen_at: null })
        }).catch(function () {});
      }
      localStorage.removeItem(CLOUD_SESS_KEY);
      return { ok: true };
    }

    if (cleanPath === '/api/auth/heartbeat' && method === 'POST') {
      const u = getCloudSessionUser();
      if (!u) throw new Error('Authentication required.');
      await sbFetch('/rest/v1/att_users?id=eq.' + u.id, {
        method: 'PATCH',
        body: JSON.stringify({ last_seen_at: new Date().toISOString() })
      });
      return { ok: true };
    }

    if (cleanPath === '/api/auth/change-password' && method === 'POST') {
      const u = getCloudSessionUser();
      if (!u) throw new Error('Authentication required.');
      if ((body.new_password || '').length < 6) throw new Error('New password must be at least 6 characters.');
      const curHash = await hashPw(body.current_password || '');
      const rows = await sbFetch('/rest/v1/att_users?id=eq.' + u.id + '&select=id,password_hash');
      if (!rows || !rows[0] || rows[0].password_hash !== curHash) {
        throw new Error('Current password is incorrect.');
      }
      const newHash = await hashPw(body.new_password);
      await sbFetch('/rest/v1/att_users?id=eq.' + u.id, {
        method: 'PATCH',
        body: JSON.stringify({ password_hash: newHash })
      });
      return { ok: true };
    }

    const user = getCloudSessionUser();
    if (!user) throw new Error('Authentication required.');

    if (cleanPath === '/api/classes' && method === 'GET') {
      const [classes, myToday] = await Promise.all([
        sbFetch('/rest/v1/att_classes?order=id.asc'),
        sbFetch('/rest/v1/att_records?user_id=eq.' + user.id + '&date_str=eq.' + encodeURIComponent(today) + '&select=class_id,marked_at,distance_meters,photo_url')
      ]);
      const out = (classes || []).map(function (c) {
        const copy = Object.assign({}, c);
        copy.pin_required = Boolean(c.session_pin);
        if (user.role !== 'teacher') delete copy.session_pin;
        copy.marked_today = (myToday || []).find(function (m) { return m.class_id === c.id; }) || null;
        return copy;
      });
      return { classes: out, today: today };
    }

    if (cleanPath === '/api/classes' && method === 'POST') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const inserted = await sbFetch('/rest/v1/att_classes', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          course_code: body.course_code,
          title: body.title,
          teacher_id: user.id,
          teacher_name: user.name,
          room_name: body.room_name || 'Classroom',
          classroom_lat: Number(body.classroom_lat),
          classroom_lng: Number(body.classroom_lng),
          radius_meters: Number(body.radius_meters || 50),
          active: true,
          session_pin: ''
        })
      });
      return { id: inserted[0].id, ok: true };
    }

    if (cleanPath === '/api/classes/set-all-location' && method === 'PUT') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      await sbFetch('/rest/v1/att_classes?id=gt.0', {
        method: 'PATCH',
        body: JSON.stringify({
          classroom_lat: Number(body.classroom_lat),
          classroom_lng: Number(body.classroom_lng),
          radius_meters: Number(body.radius_meters || 50)
        })
      });
      return { ok: true };
    }

    const locMatch = cleanPath.match(/^\/api\/classes\/(\d+)\/location$/);
    if (locMatch && method === 'PUT') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const ownRows = await sbFetch('/rest/v1/att_classes?id=eq.' + locMatch[1] + '&select=id,teacher_id');
      if (!ownRows || !ownRows[0]) throw new Error('Class not found.');
      if (Number(ownRows[0].teacher_id) !== Number(user.id)) throw new Error('You can only change the location of your own assigned subject.');
      await sbFetch('/rest/v1/att_classes?id=eq.' + locMatch[1] + '&teacher_id=eq.' + user.id, {
        method: 'PATCH',
        body: JSON.stringify({
          classroom_lat: Number(body.classroom_lat),
          classroom_lng: Number(body.classroom_lng),
          radius_meters: Number(body.radius_meters || 50),
          room_name: body.room_name,
          active: Boolean(body.active)
        })
      });
      return { ok: true };
    }

    const sessMatch = cleanPath.match(/^\/api\/classes\/(\d+)\/session$/);
    if (sessMatch && method === 'POST') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = Number(sessMatch[1]);
      const ownRows = await sbFetch('/rest/v1/att_classes?id=eq.' + cid + '&select=id,teacher_id');
      if (!ownRows || !ownRows[0]) throw new Error('Class not found.');
      if (Number(ownRows[0].teacher_id) !== Number(user.id)) throw new Error('You can only manage your own assigned subject.');
      const active = Boolean(body.active);
      const pin = body.generate_pin ? String(Math.floor(1000 + Math.random() * 9000)) : (body.session_pin || '');
      await sbFetch('/rest/v1/att_classes?id=eq.' + cid + '&teacher_id=eq.' + user.id, {
        method: 'PATCH',
        body: JSON.stringify({ active: active, session_pin: pin })
      });
      if (active) {
        await sbFetch('/rest/v1/att_class_sessions?on_conflict=class_id,date_str', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates' },
          body: JSON.stringify({ class_id: cid, date_str: today })
        }).catch(function () {});
      }
      return { ok: true, active: active, session_pin: pin };
    }

    const delClsMatch = cleanPath.match(/^\/api\/classes\/(\d+)$/);
    if (delClsMatch && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const ownRows = await sbFetch('/rest/v1/att_classes?id=eq.' + delClsMatch[1] + '&select=id,teacher_id');
      if (!ownRows || !ownRows[0]) throw new Error('Class not found.');
      if (Number(ownRows[0].teacher_id) !== Number(user.id)) throw new Error('You can only delete your own assigned subject.');
      await sbFetch('/rest/v1/att_classes?id=eq.' + delClsMatch[1] + '&teacher_id=eq.' + user.id, { method: 'DELETE' });
      return { ok: true };
    }

    if (cleanPath === '/api/attendance/mark' && method === 'POST') {
      const cid = Number(body.class_id);
      if (!body.photo_data_url || !body.photo_data_url.startsWith('data:image/')) {
        throw new Error('Live camera photo is required.');
      }
      const filename = 'att_u' + user.id + '_c' + cid + '_' + Date.now() + '.jpg';
      const photoUrl = await uploadPhotoToSupabase(filename, body.photo_data_url);
      const markedAt = new Date().toLocaleString();

      const rec = await sbFetch('/rest/v1/rpc/mark_attendance_geofenced', {
        method: 'POST',
        body: JSON.stringify({
          p_user_id: user.id,
          p_class_id: cid,
          p_lat: Number(body.lat),
          p_lng: Number(body.lng),
          p_accuracy: Number(body.accuracy || 0),
          p_pin: String(body.session_pin || ''),
          p_photo_url: photoUrl,
          p_date_str: today,
          p_marked_at: markedAt
        })
      });
      return { ok: true, record: rec };
    }

    if (cleanPath === '/api/attendance/my') {
      const [records, classes] = await Promise.all([
        sbFetch('/rest/v1/att_records?user_id=eq.' + user.id + '&order=id.desc'),
        sbFetch('/rest/v1/att_classes?select=id,course_code,title,room_name,classroom_lat,classroom_lng')
      ]);
      const out = (records || []).map(function (r) {
        const c = (classes || []).find(function (x) { return x.id === r.class_id; }) || {};
        return Object.assign({}, r, { course_code: c.course_code || '', class_title: c.title || '', room_name: c.room_name || '' });
      });
      return { records: out };
    }

    if (cleanPath === '/api/attendance/stats') {
      const [classes, sessions, records] = await Promise.all([
        sbFetch('/rest/v1/att_classes?order=id.asc&select=id,course_code,title,room_name'),
        sbFetch('/rest/v1/att_class_sessions?select=class_id,date_str'),
        sbFetch('/rest/v1/att_records?select=user_id,class_id,date_str')
      ]);
      let totalAtt = 0;
      let totalCond = 0;
      const subjects = (classes || []).map(function (c) {
        const dates = new Set();
        (sessions || []).filter(function (s) { return s.class_id === c.id; }).forEach(function (s) { dates.add(s.date_str); });
        (records || []).filter(function (r) { return r.class_id === c.id; }).forEach(function (r) { dates.add(r.date_str); });
        const conducted = dates.size;
        const attended = (records || []).filter(function (r) { return r.user_id === user.id && r.class_id === c.id; }).length;
        const pct = conducted > 0 ? Math.round((attended / conducted) * 1000) / 10 : 100;
        const needed = conducted > 0 && pct < 75 ? Math.max(0, 3 * conducted - 4 * attended) : 0;
        totalAtt += attended;
        totalCond += conducted;
        return {
          class_id: c.id,
          course_code: c.course_code,
          title: c.title,
          room_name: c.room_name,
          attended: attended,
          conducted: conducted,
          percentage: pct,
          eligible: conducted === 0 || pct >= 75,
          needed_for_75: needed
        };
      });
      const overallPct = totalCond > 0 ? Math.round((totalAtt / totalCond) * 1000) / 10 : 100;
      return {
        overall: { attended: totalAtt, conducted: totalCond, percentage: overallPct, eligible: totalCond === 0 || overallPct >= 75 },
        subjects: subjects
      };
    }

    if (cleanPath === '/api/admin/students' && method === 'GET') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cutoffIso = new Date(Date.now() - 90 * 1000).toISOString();
      const rows = await sbFetch('/rest/v1/att_users?role=eq.student&select=id,name,roll_no,email,last_seen_at,created_at&order=roll_no.asc,id.asc');
      const students = (Array.isArray(rows) ? rows : []).map(function (u) {
        return {
          id: u.id,
          name: u.name,
          roll_no: u.roll_no,
          email: u.email,
          online: Boolean(u.last_seen_at && u.last_seen_at >= cutoffIso),
          last_seen_at: u.last_seen_at || null,
          created_at: u.created_at || null
        };
      });
      return {
        total_students: students.length,
        online_count: students.filter(function (s) { return s.online; }).length,
        students: students
      };
    }

    const delStuSb = cleanPath.match(/^\/api\/admin\/students\/(\d+)$/);
    if (delStuSb && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      await sbFetch('/rest/v1/att_users?id=eq.' + delStuSb[1] + '&role=eq.student', { method: 'DELETE' });
      return { ok: true };
    }

    if (cleanPath === '/api/admin/online-students') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cutoffIso = new Date(Date.now() - 90 * 1000).toISOString();
      const rows = await sbFetch('/rest/v1/att_users?role=eq.student&select=id,name,roll_no,email,last_seen_at&order=last_seen_at.desc.nullslast');
      const allStudents = Array.isArray(rows) ? rows : [];
      const online = allStudents.filter(function (u) {
        return u.last_seen_at && u.last_seen_at >= cutoffIso;
      });
      return { online_count: online.length, total_students: allStudents.length, window_seconds: 90, students: online };
    }

    if (cleanPath === '/api/attendance/all') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const cid = urlObj.searchParams.get('class_id');
      const d = urlObj.searchParams.get('date');
      const q = (urlObj.searchParams.get('search') || '').trim().toLowerCase();

      let recUrl = '/rest/v1/att_records?order=id.desc';
      if (cid) recUrl += '&class_id=eq.' + Number(cid);
      if (d) recUrl += '&date_str=eq.' + encodeURIComponent(d);

      const [records, users, classes] = await Promise.all([
        sbFetch(recUrl),
        sbFetch('/rest/v1/att_users?select=id,name,roll_no,email'),
        sbFetch('/rest/v1/att_classes?select=id,course_code,title,room_name,classroom_lat,classroom_lng,teacher_id')
      ]);
      const myClassIds = new Set((classes || []).map(function (c) { return c.id; }));

      const out = (records || [])
        .filter(function (r) { return myClassIds.has(r.class_id); })
        .map(function (r) {
          const u = (users || []).find(function (x) { return x.id === r.user_id; }) || {};
          const c = (classes || []).find(function (x) { return x.id === r.class_id; }) || {};
          return Object.assign({}, r, {
            student_name: u.name || 'Student',
            roll_no: u.roll_no || '',
            email: u.email || '',
            course_code: c.course_code || '',
            class_title: c.title || '',
            room_name: c.room_name || ''
          });
        })
        .filter(function (r) {
          if (q && !(r.student_name.toLowerCase().includes(q) || r.roll_no.toLowerCase().includes(q))) return false;
          return true;
        });
      return { records: out };
    }

    const delRecMatch = cleanPath.match(/^\/api\/attendance\/(\d+)$/);
    if (delRecMatch && method === 'DELETE') {
      if (user.role !== 'teacher') throw new Error('Admin access required.');
      const recRows = await sbFetch('/rest/v1/att_records?id=eq.' + delRecMatch[1] + '&select=id,class_id');
      if (recRows && recRows[0]) {
        const clsRows = await sbFetch('/rest/v1/att_classes?id=eq.' + recRows[0].class_id + '&select=id,teacher_id');
        if (!clsRows || !clsRows[0] || Number(clsRows[0].teacher_id) !== Number(user.id)) {
          throw new Error('You can only delete attendance for your own assigned subject.');
        }
        await sbFetch('/rest/v1/att_records?id=eq.' + delRecMatch[1], { method: 'DELETE' });
      }
      return { ok: true };
    }

    throw new Error('Unknown Supabase API endpoint: ' + cleanPath);
  }

  async function api(path, options) {
    if (backendMode === 'supabase') {
      return supabaseApi(path, options);
    }
    if (backendMode === 'local') {
      return localApi(path, options);
    }
    const clean = path.startsWith('/') ? '.' + path : path;
    const res = await fetch(clean, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, options || {}));
    const data = await res.json().catch(function () {
      return {};
    });
    if (!res.ok) {
      throw new Error(data.error || 'Request failed (' + res.status + ')');
    }
    return data;
  }

  function showAlert(el, msg, type) {
    if (!el) return;
    el.textContent = msg;
    el.className = 'alert ' + (type === 'ok' ? 'ok' : 'err');
    el.hidden = false;
  }

  function hideAlert(el) {
    if (el) el.hidden = true;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = function (deg) {
      return (deg * Math.PI) / 180;
    };
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getBrowserGps() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy || 0
          });
        },
        function (err) {
          reject(new Error('GPS error: ' + err.message + '. Allow location access.'));
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  // ======================================================================
  // Auth UI & Password Change
  // ======================================================================

  const authScreen = document.getElementById('authScreen');
  const appWorkspace = document.getElementById('appWorkspace');
  const appTopbar = document.getElementById('appTopbar');
  const authMsg = document.getElementById('authMsg');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');

  document.querySelectorAll('[data-auth-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      loginForm.hidden = target !== 'login';
      registerForm.hidden = target !== 'register';
      hideAlert(authMsg);
    });
  });

  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    hideAlert(authMsg);
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: document.getElementById('loginIdentifier').value.trim(),
          password: document.getElementById('loginPassword').value
        })
      });
      await enterApp(res.user);
    } catch (err) {
      showAlert(authMsg, err.message, 'err');
    }
  });

  registerForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    hideAlert(authMsg);
    try {
      const res = await api('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: document.getElementById('regName').value.trim(),
          roll_no: document.getElementById('regRoll').value.trim(),
          email: document.getElementById('regEmail').value.trim(),
          password: document.getElementById('regPassword').value
        })
      });
      await enterApp(res.user);
    } catch (err) {
      showAlert(authMsg, err.message, 'err');
    }
  });

  let teacherRefreshTimer = null;
  let studentHeartbeatTimer = null;

  function stopStudentHeartbeat() {
    if (studentHeartbeatTimer) {
      clearInterval(studentHeartbeatTimer);
      studentHeartbeatTimer = null;
    }
  }

  function sendHeartbeat() {
    if (!currentUser) return;
    api('/api/auth/heartbeat', { method: 'POST' }).catch(function () {});
  }

  function startStudentHeartbeat() {
    stopStudentHeartbeat();
    if (!currentUser || currentUser.role !== 'student') return;
    sendHeartbeat();
    studentHeartbeatTimer = setInterval(function () {
      if (currentUser && currentUser.role === 'student' && !document.hidden) {
        sendHeartbeat();
      }
    }, 20000);
  }

  function stopTeacherAutoRefresh() {
    if (teacherRefreshTimer) {
      clearInterval(teacherRefreshTimer);
      teacherRefreshTimer = null;
    }
  }

  function startTeacherAutoRefresh() {
    stopTeacherAutoRefresh();
    if (!currentUser || currentUser.role !== 'teacher') return;
    teacherRefreshTimer = setInterval(function () {
      const teacherPanel = document.querySelector('[data-view-panel="teacher"]');
      if (teacherPanel && !teacherPanel.hidden) {
        loadAllAttendance();
      }
    }, 15000);
  }

  function isTeacher() {
    return Boolean(currentUser && currentUser.role === 'teacher');
  }

  function clearTeacherState() {
    stopTeacherAutoRefresh();
    const onlineEl = document.getElementById('tOnlineCount');
    if (onlineEl) onlineEl.textContent = '0 / 0';
    const onlinePanel = document.getElementById('onlineStudentsPanel');
    if (onlinePanel) onlinePanel.hidden = true;
    const onlineList = document.getElementById('onlineStudentsList');
    if (onlineList) onlineList.innerHTML = '';
    const regBody = document.getElementById('regStudentsBody');
    if (regBody) regBody.innerHTML = '';
    const regBadge = document.getElementById('regStudentsBadge');
    if (regBadge) regBadge.textContent = '0 registered';
    const teacherPanel = document.querySelector('[data-view-panel="teacher"]');
    if (teacherPanel) teacherPanel.hidden = true;
    const teacherTab = document.getElementById('teacherTabBtn');
    if (teacherTab) teacherTab.hidden = true;
    const cloudBtn = document.getElementById('cloudDbTopBtn');
    if (cloudBtn) cloudBtn.hidden = true;
    const gSelect = document.getElementById('geoClassSelect');
    if (gSelect) gSelect.innerHTML = '';
    const fSelect = document.getElementById('filterClassSelect');
    if (fSelect) fSelect.innerHTML = '';
    ['geoLat', 'geoLng', 'geoRadius', 'geoRoom'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const pinDisp = document.getElementById('teacherPinDisplay');
    if (pinDisp) pinDisp.textContent = '';
    const recGrid = document.getElementById('allRecordsGrid');
    if (recGrid) recGrid.innerHTML = '';
    ['tRecCount', 'tStudentCount', 'tPhotoCount'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.textContent = '0';
    });
    const avgEl = document.getElementById('tAvgDist');
    if (avgEl) avgEl.textContent = '—';
    const roomLink = document.getElementById('studentRoomMapLink');
    if (roomLink) {
      roomLink.href = '#';
      roomLink.hidden = true;
    }
  }

  function switchWorkspaceTab(target) {
    if (target === 'teacher' && !isTeacher()) {
      target = 'mark';
    }
    document.querySelectorAll('[data-view-tab]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.viewTab === target);
    });
    document.querySelectorAll('[data-view-panel]').forEach(function (p) {
      p.hidden = p.dataset.viewPanel !== target;
    });
    if (target === 'mark') loadClasses();
    if (target === 'history') loadMyAttendance();
    if (target === 'teacher' && isTeacher()) {
      loadAllAttendance();
      startTeacherAutoRefresh();
    } else {
      stopTeacherAutoRefresh();
    }
  }

  document.getElementById('logoutBtn').addEventListener('click', async function () {
    stopCamera();
    stopStudentHeartbeat();
    clearTeacherState();
    await api('/api/auth/logout', { method: 'POST' }).catch(function () {});
    currentUser = null;
    appTopbar.hidden = true;
    appWorkspace.hidden = true;
    authScreen.hidden = false;
  });

  // Password Change Modal
  const passwordModal = document.getElementById('passwordModal');
  const changePwForm = document.getElementById('changePwForm');
  const pwMsg = document.getElementById('pwMsg');

  document.getElementById('changePwOpenBtn').addEventListener('click', function () {
    hideAlert(pwMsg);
    changePwForm.reset();
    passwordModal.hidden = false;
  });
  document.getElementById('closePwModalBtn').addEventListener('click', function () {
    passwordModal.hidden = true;
  });
  passwordModal.addEventListener('click', function (e) {
    if (e.target === passwordModal) passwordModal.hidden = true;
  });

  changePwForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    hideAlert(pwMsg);
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: document.getElementById('curPwInput').value,
          new_password: document.getElementById('newPwInput').value
        })
      });
      changePwForm.reset();
      showAlert(pwMsg, 'Password updated successfully!', 'ok');
    } catch (err) {
      showAlert(pwMsg, err.message, 'err');
    }
  });

  // ======================================================================
  // Workspace Navigation Tabs
  // ======================================================================

  document.querySelectorAll('[data-view-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      switchWorkspaceTab(btn.dataset.viewTab);
    });
  });

  // ======================================================================
  // Classes, GPS Geofence, PIN & Live Camera
  // ======================================================================

  const classSelect = document.getElementById('classSelect');
  const pinFieldWrap = document.getElementById('pinFieldWrap');
  const sessionPinInput = document.getElementById('sessionPinInput');
  const studentRoomMapLink = document.getElementById('studentRoomMapLink');
  const gpsBadge = document.getElementById('gpsBadge');
  const gpsDetails = document.getElementById('gpsDetails');
  const checkGpsBtn = document.getElementById('checkGpsBtn');
  const submitAttendanceBtn = document.getElementById('submitAttendanceBtn');
  const submitHint = document.getElementById('submitHint');
  const markMsg = document.getElementById('markMsg');

  function getSelectedClass() {
    const id = Number(classSelect.value);
    return classesList.find(function (c) {
      return c.id === id;
    });
  }

  function updateClassDetailsUI() {
    const cls = getSelectedClass();
    if (!cls) return;

    pinFieldWrap.hidden = !cls.pin_required;
    if (!cls.pin_required) sessionPinInput.value = '';

    if (isTeacher()) {
      studentRoomMapLink.href =
        'https://www.google.com/maps?q=' + cls.classroom_lat + ',' + cls.classroom_lng;
      studentRoomMapLink.hidden = false;
    } else {
      studentRoomMapLink.href = '#';
      studentRoomMapLink.hidden = true;
    }

    if (currentGps) {
      evaluateGpsAgainstSelectedClass();
    } else {
      updateSubmitState();
    }
  }

  function evaluateGpsAgainstSelectedClass() {
    const cls = getSelectedClass();
    if (!cls || !currentGps) return;
    const dist = haversineMeters(currentGps.lat, currentGps.lng, cls.classroom_lat, cls.classroom_lng);
    const accBuffer = Math.min(Math.max(Number(currentGps.accuracy || 0), 0), 75);
    const effAllowed = Number(cls.radius_meters || 50) + accBuffer;
    currentGps.distance = dist;
    currentGps.inside = dist <= effAllowed;
    const accText = currentGps.accuracy ? ' (±' + Math.round(currentGps.accuracy) + 'm GPS)' : '';

    if (currentGps.inside) {
      gpsBadge.textContent = 'Inside Classroom ✅';
      gpsBadge.className = 'badge badge-ok';
      gpsDetails.textContent = isTeacher()
        ? 'Distance: ' + dist.toFixed(1) + 'm from ' + cls.room_name + ' (allowed: ' + cls.radius_meters + 'm)' + accText
        : 'Classroom location verified for ' + cls.room_name + '.' + accText;
    } else {
      gpsBadge.textContent = 'Outside Classroom ❌';
      gpsBadge.className = 'badge badge-err';
      gpsDetails.textContent = isTeacher()
        ? 'You are ' + dist.toFixed(1) + 'm away from ' + cls.room_name + ' (allowed: ' + cls.radius_meters + 'm)' + accText
        : 'You are outside ' + cls.room_name + ' (' + dist.toFixed(1) + 'm away).' + accText;
    }
    updateSubmitState();
  }

  function updateSubmitState() {
    const cls = getSelectedClass();
    if (!cls) {
      submitAttendanceBtn.disabled = true;
      return;
    }
    if (!cls.active) {
      submitAttendanceBtn.disabled = true;
      submitHint.textContent = 'Attendance is currently closed by the admin for this class.';
      return;
    }
    if (cls.marked_today) {
      submitAttendanceBtn.disabled = true;
      submitHint.textContent = 'Already marked Present today at ' + cls.marked_today.marked_at + '.';
      return;
    }
    const gpsOk = Boolean(currentGps && currentGps.inside);
    const photoOk = Boolean(capturedPhotoUrl);
    const pinOk = !cls.pin_required || Boolean(sessionPinInput.value.trim());
    submitAttendanceBtn.disabled = !(gpsOk && photoOk && pinOk);

    if (gpsOk && photoOk && pinOk) {
      submitHint.textContent = 'Classroom GPS verified & live photo ready. Click Mark Present!';
    } else if (!gpsOk) {
      submitHint.textContent = 'Step 1 required: Verify you are inside the classroom via GPS.';
    } else if (!photoOk) {
      submitHint.textContent = 'Step 2 required: Capture your live photo from the camera.';
    } else {
      submitHint.textContent = 'Enter the live classroom PIN displayed by admin.';
    }
  }

  classSelect.addEventListener('change', function () {
    hideAlert(markMsg);
    updateClassDetailsUI();
  });
  sessionPinInput.addEventListener('input', updateSubmitState);

  checkGpsBtn.addEventListener('click', async function () {
    hideAlert(markMsg);
    gpsBadge.textContent = 'Syncing & Locating...';
    gpsBadge.className = 'badge badge-neutral';
    try {
      // Always pull the latest teacher-saved classroom location before checking GPS
      await loadClasses();
      const pos = await getBrowserGps();
      currentGps = pos;
      evaluateGpsAgainstSelectedClass();
    } catch (err) {
      currentGps = null;
      gpsBadge.textContent = 'GPS Failed';
      gpsBadge.className = 'badge badge-err';
      gpsDetails.textContent = err.message;
      updateSubmitState();
    }
  });

  // Automatically refresh classroom location when student returns to this tab
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && currentUser) {
      if (currentUser.role === 'student') sendHeartbeat();
      loadClasses().catch(function () {});
    }
  });

  // Live Camera Controls
  const videoEl = document.getElementById('cameraVideo');
  const canvasEl = document.getElementById('photoCanvas');
  const previewEl = document.getElementById('capturedPreview');
  const placeholderEl = document.getElementById('cameraPlaceholder');
  const camBadge = document.getElementById('camBadge');
  const startCameraBtn = document.getElementById('startCameraBtn');
  const capturePhotoBtn = document.getElementById('capturePhotoBtn');
  const retakePhotoBtn = document.getElementById('retakePhotoBtn');

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach(function (t) {
        t.stop();
      });
      cameraStream = null;
    }
  }

  startCameraBtn.addEventListener('click', async function () {
    hideAlert(markMsg);
    try {
      stopCamera();
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      videoEl.srcObject = cameraStream;
      videoEl.hidden = false;
      previewEl.hidden = true;
      placeholderEl.hidden = true;
      capturePhotoBtn.disabled = false;
      retakePhotoBtn.hidden = true;
      capturedPhotoUrl = null;
      camBadge.textContent = 'Live Camera Ready';
      camBadge.className = 'badge badge-ok';
      updateSubmitState();
    } catch (err) {
      camBadge.textContent = 'Camera Blocked';
      camBadge.className = 'badge badge-err';
      showAlert(markMsg, 'Camera permission required to take a live attendance photo: ' + err.message, 'err');
    }
  });

  capturePhotoBtn.addEventListener('click', function () {
    if (!cameraStream || !videoEl.videoWidth) return;
    canvasEl.width = videoEl.videoWidth;
    canvasEl.height = videoEl.videoHeight;
    const ctx = canvasEl.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);

    const stamp =
      (currentUser ? currentUser.roll_no : '') +
      ' | ' +
      new Date().toLocaleString() +
      (currentGps ? ' | ' + currentGps.distance.toFixed(1) + 'm' : '');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, canvasEl.height - 32, canvasEl.width, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(stamp, 10, canvasEl.height - 11);

    capturedPhotoUrl = canvasEl.toDataURL('image/jpeg', 0.85);
    previewEl.src = capturedPhotoUrl;
    previewEl.hidden = false;
    videoEl.hidden = true;
    retakePhotoBtn.hidden = false;
    capturePhotoBtn.disabled = true;
    stopCamera();

    camBadge.textContent = 'Live Pic Captured ✅';
    camBadge.className = 'badge badge-ok';
    updateSubmitState();
  });

  retakePhotoBtn.addEventListener('click', function () {
    capturedPhotoUrl = null;
    startCameraBtn.click();
  });

  submitAttendanceBtn.addEventListener('click', async function () {
    hideAlert(markMsg);
    const cls = getSelectedClass();
    if (!cls || !currentGps || !capturedPhotoUrl) return;

    submitAttendanceBtn.disabled = true;
    try {
      const res = await api('/api/attendance/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_id: cls.id,
          lat: currentGps.lat,
          lng: currentGps.lng,
          accuracy: currentGps.accuracy,
          session_pin: sessionPinInput.value.trim(),
          photo_data_url: capturedPhotoUrl
        })
      });
      showAlert(
        markMsg,
        'Attendance marked Present for ' + cls.title + ' (' + res.record.distance_meters + 'm from classroom).',
        'ok'
      );
      capturedPhotoUrl = null;
      sessionPinInput.value = '';
      previewEl.hidden = true;
      placeholderEl.hidden = false;
      retakePhotoBtn.hidden = true;
      camBadge.textContent = 'Saved';
      await loadClasses();
      await loadMyAttendance();
    } catch (err) {
      showAlert(markMsg, err.message, 'err');
      updateSubmitState();
    }
  });

  // ======================================================================
  // History, Subject Stats & Photo Modal
  // ======================================================================

  const photoModal = document.getElementById('photoModal');
  const modalImg = document.getElementById('modalImg');
  const modalPhotoFallback = document.getElementById('modalPhotoFallback');
  const modalCaption = document.getElementById('modalCaption');
  const modalMapFrame = document.getElementById('modalMapFrame');
  const modalMeta = document.getElementById('modalMeta');
  const modalMapLink = document.getElementById('modalMapLink');

  function closePhotoModal() {
    photoModal.hidden = true;
    modalMapFrame.src = 'about:blank';
  }

  document.getElementById('closeModalBtn').addEventListener('click', closePhotoModal);
  photoModal.addEventListener('click', function (e) {
    if (e.target === photoModal) closePhotoModal();
  });

  function openProofModal(r, imgUrl, titleText) {
    const latNum = Number(r.student_lat);
    const lngNum = Number(r.student_lng);
    const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
    const coordsText = hasCoords ? latNum.toFixed(6) + ', ' + lngNum.toFixed(6) : 'Unavailable';
    const accText = Number(r.accuracy_meters) > 0 ? '±' + Math.round(Number(r.accuracy_meters)) + 'm' : 'N/A';
    const mapUrl = hasCoords ? 'https://www.google.com/maps?q=' + latNum + ',' + lngNum : '#';
    const embedUrl = hasCoords ? 'https://maps.google.com/maps?q=' + latNum + ',' + lngNum + '&z=18&output=embed' : 'about:blank';

    modalCaption.textContent = titleText + ' — ' + r.marked_at;
    modalPhotoFallback.hidden = !imgUrl ? false : true;
    modalImg.hidden = !imgUrl;
    if (imgUrl) {
      modalImg.src = imgUrl;
      modalImg.onerror = function () {
        modalImg.hidden = true;
        modalPhotoFallback.hidden = false;
      };
    }

    modalMapFrame.src = isTeacher() ? embedUrl : 'about:blank';
    modalMapFrame.hidden = !isTeacher();
    modalMapLink.href = isTeacher() ? mapUrl : '#';
    modalMapLink.hidden = !isTeacher();
    modalMeta.innerHTML = isTeacher()
      ? '<div><strong>Subject:</strong> ' + escapeHtml((r.course_code || '') + ' • ' + (r.class_title || '')) + '</div>' +
        '<div><strong>Classroom:</strong> ' + escapeHtml(r.room_name || '') + ' (' + Number(r.distance_meters).toFixed(1) + 'm away)</div>' +
        '<div><strong>GPS Coordinates:</strong> <code>' + escapeHtml(coordsText) + '</code> (Accuracy: ' + escapeHtml(accText) + ')</div>' +
        '<div><strong>Marked At:</strong> ' + escapeHtml(r.marked_at || '') + ' • <strong>Status:</strong> ' + escapeHtml(r.status || 'Present') + '</div>'
      : '<div><strong>Subject:</strong> ' + escapeHtml((r.course_code || '') + ' • ' + (r.class_title || '')) + '</div>' +
        '<div><strong>Room:</strong> ' + escapeHtml(r.room_name || '') + '</div>' +
        '<div><strong>Marked At:</strong> ' + escapeHtml(r.marked_at || '') + ' • <strong>Status:</strong> ' + escapeHtml(r.status || 'Present') + '</div>';
    photoModal.hidden = false;
  }

  async function resolvePhotoSrc(record) {
    if (record.photo_url) {
      return record.photo_url;
    }
    if (backendMode === 'local') {
      return await loadPhotoLocal(record.photo_filename);
    }
    return './uploads/' + encodeURIComponent(record.photo_filename);
  }

  async function renderRecordCards(container, records, isTeacherView) {
    container.innerHTML = '';
    if (!records || records.length === 0) {
      container.innerHTML = '<p class="muted">No attendance records found.</p>';
      return;
    }

    for (const r of records) {
      const card = document.createElement('article');
      card.className = 'record-card';
      const imgUrl = await resolvePhotoSrc(r);
      const latNum = Number(r.student_lat);
      const lngNum = Number(r.student_lng);
      const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
      const coordsLabel = hasCoords ? latNum.toFixed(6) + ', ' + lngNum.toFixed(6) : 'Unavailable';
      const accLabel = Number(r.accuracy_meters) > 0 ? ' (±' + Math.round(Number(r.accuracy_meters)) + 'm)' : '';
      const mapUrl = hasCoords ? 'https://www.google.com/maps?q=' + latNum + ',' + lngNum : '#';
      const titleText = isTeacherView
        ? r.student_name + ' (' + r.roll_no + ')'
        : r.course_code + ' • ' + r.class_title;

      card.innerHTML =
        (imgUrl
          ? '<img src="' + imgUrl + '" alt="Attendance photo" loading="lazy">'
          : '<div class="photo-missing">📷 Photo unavailable on this device</div>') +
        '<div class="record-body">' +
        '<strong>' +
        escapeHtml(titleText) +
        '</strong>' +
        (isTeacherView ? '<span class="muted">' + escapeHtml(r.course_code + ' • ' + r.class_title) + '</span>' : '') +
        '<span class="muted">🕒 ' +
        escapeHtml(r.marked_at) +
        '</span>' +
        (isTeacherView
          ? '<span class="muted">📍 ' + escapeHtml(r.room_name) + ' (' + Number(r.distance_meters).toFixed(1) + 'm away)</span>' +
            '<span class="gps-chip">🛰️ ' + escapeHtml(coordsLabel + accLabel) + '</span>'
          : '<span class="muted">📍 ' + escapeHtml(r.room_name) + '</span>') +
        '<div class="record-actions">' +
        '<span class="badge badge-ok">' +
        escapeHtml(r.status) +
        '</span>' +
        '<div class="btn-row">' +
        (isTeacherView
          ? '<button type="button" class="btn btn-outline btn-sm inspect-rec-btn">🔍 Proof</button>' +
            '<a href="' + mapUrl + '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">🗺️ Map</a>' +
            '<button type="button" class="btn btn-outline btn-sm del-rec-btn">🗑️</button>'
          : '') +
        '</div>' +
        '</div>' +
        '</div>';

      const cardImg = card.querySelector('img');
      if (cardImg) {
        cardImg.addEventListener('error', function () {
          const fallbackDiv = document.createElement('div');
          fallbackDiv.className = 'photo-missing';
          fallbackDiv.textContent = '📷 Live photo failed to load';
          cardImg.replaceWith(fallbackDiv);
        });
        cardImg.addEventListener('click', function () {
          openProofModal(r, imgUrl, titleText);
        });
      }

      const inspectBtn = card.querySelector('.inspect-rec-btn');
      if (inspectBtn) {
        inspectBtn.addEventListener('click', function () {
          openProofModal(r, imgUrl, titleText);
        });
      }

      const delBtn = card.querySelector('.del-rec-btn');
      if (delBtn) {
        delBtn.addEventListener('click', async function () {
          await api('/api/attendance/' + r.id, { method: 'DELETE' });
          await loadAllAttendance();
        });
      }

      container.appendChild(card);
    }
  }

  async function loadMyAttendance() {
    const [myRes, statsRes] = await Promise.all([api('/api/attendance/my'), api('/api/attendance/stats')]);
    await renderRecordCards(document.getElementById('myRecordsGrid'), myRes.records, false);

    const overall = statsRes.overall;
    document.getElementById('overallPctVal').textContent = overall.percentage + '%';
    document.getElementById('overallCountVal').textContent = overall.attended + ' / ' + overall.conducted;
    const eligEl = document.getElementById('overallEligVal');
    eligEl.textContent = overall.eligible ? 'Eligible ✅' : 'Below 75% ⚠️';
    eligEl.style.color = overall.eligible ? 'var(--success)' : 'var(--danger)';

    const tbody = document.getElementById('subjectStatsBody');
    tbody.innerHTML = '';
    statsRes.subjects.forEach(function (s) {
      const tr = document.createElement('tr');
      const statusBadge = s.eligible
        ? '<span class="badge badge-ok">75%+ OK</span>'
        : '<span class="badge badge-err">Need ' + s.needed_for_75 + ' more</span>';
      tr.innerHTML =
        '<td><strong>' +
        escapeHtml(s.course_code) +
        '</strong></td>' +
        '<td>' +
        escapeHtml(s.title) +
        '</td>' +
        '<td>' +
        s.attended +
        ' / ' +
        s.conducted +
        '</td>' +
        '<td><strong>' +
        s.percentage +
        '%</strong></td>' +
        '<td>' +
        statusBadge +
        '</td>';
      tbody.appendChild(tr);
    });
  }

  document.getElementById('refreshMyBtn').addEventListener('click', loadMyAttendance);

  // ======================================================================
  // Teacher / Admin Controls
  // ======================================================================

  const teacherMsg = document.getElementById('teacherMsg');
  const geoClassSelect = document.getElementById('geoClassSelect');
  const filterClassSelect = document.getElementById('filterClassSelect');
  const filterSearchInput = document.getElementById('filterSearchInput');
  const filterDateInput = document.getElementById('filterDateInput');
  const exportCsvLink = document.getElementById('exportCsvLink');
  const teacherSessionBadge = document.getElementById('teacherSessionBadge');
  const teacherPinDisplay = document.getElementById('teacherPinDisplay');

  function populateGeoFields() {
    if (!isTeacher()) return;
    const id = Number(geoClassSelect.value);
    const cls = classesList.find(function (c) {
      return c.id === id;
    });
    if (!cls) return;
    document.getElementById('geoLat').value = cls.classroom_lat;
    document.getElementById('geoLng').value = cls.classroom_lng;
    document.getElementById('geoRadius').value = cls.radius_meters;
    document.getElementById('geoRoom').value = cls.room_name;

    teacherSessionBadge.textContent = cls.active ? 'Open' : 'Closed';
    teacherSessionBadge.className = 'badge ' + (cls.active ? 'badge-ok' : 'badge-err');
    teacherPinDisplay.textContent = cls.session_pin
      ? 'Live Classroom PIN: ' + cls.session_pin + ' (share with students inside room)'
      : 'No PIN required (GPS geofence check only).';
  }

  geoClassSelect.addEventListener('change', populateGeoFields);

  async function updateClassSession(active, generatePin) {
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    const id = Number(geoClassSelect.value);
    if (!id) return;
    try {
      const cls = classesList.find(function (c) {
        return c.id === id;
      });
      const res = await api('/api/classes/' + id + '/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: active, generate_pin: generatePin, session_pin: '' })
      });
      await loadClasses();
      if (!active) {
        const clsSlug = cls && cls.course_code ? cls.course_code.replace(/[^A-Za-z0-9_-]+/g, '_') : 'class_' + id;
        const bundle = await buildAttendanceExcelBundle(id, todayStr(), '', clsSlug + '_attendance_' + todayStr(), cls);
        triggerBlobDownload(bundle.blob, bundle.fileName);
        await sendBundleToWhatsApp(bundle, false);
        showAlert(
          teacherMsg,
          'Class closed! Excel downloaded (' + bundle.records.length + ' student' + (bundle.records.length === 1 ? '' : 's') + ' present) & WhatsApp opened for +91 9485676566. Attach ' + bundle.fileName + ' if on desktop.',
          'ok'
        );
      } else {
        showAlert(
          teacherMsg,
          res.session_pin
            ? 'Session opened! Live Classroom PIN: ' + res.session_pin
            : 'Class session opened (no PIN required).',
          'ok'
        );
      }
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  }

  document.getElementById('openPinSessionBtn').addEventListener('click', function () {
    updateClassSession(true, true);
  });
  document.getElementById('openNoPinSessionBtn').addEventListener('click', function () {
    updateClassSession(true, false);
  });
  document.getElementById('closeSessionBtn').addEventListener('click', function () {
    updateClassSession(false, false);
  });

  document.getElementById('deleteClassBtn').addEventListener('click', async function () {
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    const id = Number(geoClassSelect.value);
    if (!id) return;
    try {
      await api('/api/classes/' + id, { method: 'DELETE' });
      await loadClasses();
      showAlert(teacherMsg, 'Class deleted.', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('fillMyGpsBtn').addEventListener('click', async function () {
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    try {
      const pos = await getBrowserGps();
      document.getElementById('geoLat').value = pos.lat.toFixed(6);
      document.getElementById('geoLng').value = pos.lng.toFixed(6);
      showAlert(teacherMsg, 'Filled your current GPS coordinates. Click Save Classroom GPS to apply.', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('setAllHereBtn').addEventListener('click', async function () {
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    try {
      const pos = await getBrowserGps();
      const radius = Number(document.getElementById('geoRadius').value || 50);
      await api('/api/classes/set-all-location', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classroom_lat: pos.lat, classroom_lng: pos.lng, radius_meters: radius })
      });
      await loadClasses();
      showAlert(teacherMsg, 'All classes updated to your current classroom GPS (' + radius + 'm radius).', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('updateGeoForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    const id = Number(geoClassSelect.value);
    try {
      await api('/api/classes/' + id + '/location', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classroom_lat: Number(document.getElementById('geoLat').value),
          classroom_lng: Number(document.getElementById('geoLng').value),
          radius_meters: Number(document.getElementById('geoRadius').value),
          room_name: document.getElementById('geoRoom').value.trim(),
          active: true
        })
      });
      const roomLabel = document.getElementById('geoRoom').value.trim();
      await loadClasses();
      showAlert(teacherMsg, 'Classroom geofence saved for ' + roomLabel + '! (Tip: use "Set ALL Classes" to move other classes too.)', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('addClassForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!isTeacher()) return;
    hideAlert(teacherMsg);
    try {
      await api('/api/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_code: document.getElementById('newCourseCode').value.trim(),
          title: document.getElementById('newClassTitle').value.trim(),
          room_name: document.getElementById('newRoomName').value.trim(),
          classroom_lat: Number(document.getElementById('geoLat').value || 29.9594375),
          classroom_lng: Number(document.getElementById('geoLng').value || 76.8174375),
          radius_meters: Number(document.getElementById('newClassRadius').value || 50)
        })
      });
      document.getElementById('addClassForm').reset();
      await loadClasses();
      showAlert(teacherMsg, 'New class added!', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  // Zero-dependency genuine .xlsx (OOXML ZIP) generator for Excel / Sheets / Numbers
  function xmlEsc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function excelColName(indexZeroBased) {
    let n = indexZeroBased + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function crc32Bytes(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoredZip(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    function pushU16(arr, pos, v) {
      arr[pos] = v & 0xff;
      arr[pos + 1] = (v >>> 8) & 0xff;
    }
    function pushU32(arr, pos, v) {
      arr[pos] = v & 0xff;
      arr[pos + 1] = (v >>> 8) & 0xff;
      arr[pos + 2] = (v >>> 16) & 0xff;
      arr[pos + 3] = (v >>> 24) & 0xff;
    }

    files.forEach(function (f) {
      const nameBytes = encoder.encode(f.name);
      const dataBytes = encoder.encode(f.content);
      const crc = crc32Bytes(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      pushU32(lh, 0, 0x04034b50);
      pushU16(lh, 4, 20);
      pushU16(lh, 6, 0);
      pushU16(lh, 8, 0);
      pushU16(lh, 10, 0);
      pushU16(lh, 12, 0);
      pushU32(lh, 14, crc);
      pushU32(lh, 18, dataBytes.length);
      pushU32(lh, 22, dataBytes.length);
      pushU16(lh, 26, nameBytes.length);
      pushU16(lh, 28, 0);
      lh.set(nameBytes, 30);
      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      pushU32(ch, 0, 0x02014b50);
      pushU16(ch, 4, 20);
      pushU16(ch, 6, 20);
      pushU16(ch, 8, 0);
      pushU16(ch, 10, 0);
      pushU16(ch, 12, 0);
      pushU16(ch, 14, 0);
      pushU32(ch, 16, crc);
      pushU32(ch, 20, dataBytes.length);
      pushU32(ch, 24, dataBytes.length);
      pushU16(ch, 28, nameBytes.length);
      pushU16(ch, 30, 0);
      pushU16(ch, 32, 0);
      pushU16(ch, 34, 0);
      pushU16(ch, 36, 0);
      pushU32(ch, 38, 0);
      pushU32(ch, 42, offset);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + dataBytes.length;
    });

    let centralSize = 0;
    centralParts.forEach(function (p) { centralSize += p.length; });

    const eocd = new Uint8Array(22);
    pushU32(eocd, 0, 0x06054b50);
    pushU16(eocd, 4, 0);
    pushU16(eocd, 6, 0);
    pushU16(eocd, 8, files.length);
    pushU16(eocd, 10, files.length);
    pushU32(eocd, 12, centralSize);
    pushU32(eocd, 16, offset);
    pushU16(eocd, 20, 0);

    return new Blob(localParts.concat(centralParts, [eocd]), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function buildXlsxBlob(sheetName, headers, rows, colWidths) {
    const safeSheet = xmlEsc(String(sheetName || 'Attendance').slice(0, 31));
    const lastCol = excelColName(headers.length - 1);
    const totalRows = rows.length + 1;

    const colsXml = '<cols>' + headers.map(function (_, i) {
      const w = (colWidths && colWidths[i]) || 18;
      return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    }).join('') + '</cols>';

    let sheetRows = '<row r="1">';
    headers.forEach(function (h, cIdx) {
      const ref = excelColName(cIdx) + '1';
      sheetRows += '<c r="' + ref + '" s="1" t="inlineStr"><is><t>' + xmlEsc(h) + '</t></is></c>';
    });
    sheetRows += '</row>';

    rows.forEach(function (row, rIdx) {
      const rNum = rIdx + 2;
      sheetRows += '<row r="' + rNum + '">';
      row.forEach(function (cell, cIdx) {
        const ref = excelColName(cIdx) + rNum;
        if (typeof cell === 'number' && Number.isFinite(cell)) {
          sheetRows += '<c r="' + ref + '" s="2"><v>' + cell + '</v></c>';
        } else {
          sheetRows += '<c r="' + ref + '" s="2" t="inlineStr"><is><t>' + xmlEsc(cell) + '</t></is></c>';
        }
      });
      sheetRows += '</row>';
    });

    const files = [
      {
        name: '[Content_Types].xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          '</Types>'
      },
      {
        name: '_rels/.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/workbook.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="' + safeSheet + '" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>'
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          '</Relationships>'
      },
      {
        name: 'xl/styles.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<fonts count="2">' +
          '<font><sz val="11"/><name val="Calibri"/></font>' +
          '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
          '</fonts>' +
          '<fills count="3">' +
          '<fill><patternFill patternType="none"/></fill>' +
          '<fill><patternFill patternType="gray125"/></fill>' +
          '<fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill>' +
          '</fills>' +
          '<borders count="2">' +
          '<border><left/><right/><top/><bottom/><diagonal/></border>' +
          '<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>' +
          '</borders>' +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="3">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
          '</cellXfs>' +
          '</styleSheet>'
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          colsXml +
          '<sheetData>' + sheetRows + '</sheetData>' +
          '<autoFilter ref="A1:' + lastCol + totalRows + '"/>' +
          '</worksheet>'
      }
    ];

    return buildStoredZip(files);
  }

  const ADMIN_WHATSAPP = '919485676566';

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  async function buildAttendanceExcelBundle(classId, dateFilter, searchFilter, filePrefix, clsMeta) {
    const params = new URLSearchParams();
    if (classId) params.set('class_id', classId);
    if (dateFilter) params.set('date', dateFilter);
    if (searchFilter) params.set('search', searchFilter);

    const res = await api('/api/attendance/all?' + params.toString(), { method: 'GET' });
    const records = (res.records || []).slice().sort(function (a, b) {
      return String(a.roll_no || '').localeCompare(String(b.roll_no || ''));
    });

    const headers = [
      'Sr No',
      'Roll No',
      'Student Name',
      'Status',
      'Date',
      'Marked At',
      'Course Code',
      'Subject',
      'Room',
      'Distance (m)'
    ];
    const colWidths = [8, 18, 28, 12, 14, 22, 16, 30, 18, 14];
    const rows = records.map(function (r, idx) {
      return [
        idx + 1,
        r.roll_no || '',
        r.student_name || '',
        r.status || 'Present',
        r.date_str || '',
        r.marked_at || '',
        r.course_code || '',
        r.class_title || '',
        r.room_name || '',
        Number(r.distance_meters || 0)
      ];
    });

    const fileName = (filePrefix || 'attendance_' + todayStr()) + '.xlsx';
    const blob = buildXlsxBlob('Attendance', headers, rows, colWidths);

    const classLabel = clsMeta
      ? clsMeta.course_code + ' - ' + clsMeta.title
      : records[0]
        ? records[0].course_code + ' - ' + records[0].class_title
        : 'All Classes';
    const dateLabel = dateFilter || todayStr();
    const lines = [
      '*Attendance Report*',
      'Class: ' + classLabel,
      'Date: ' + dateLabel,
      'Total Present: ' + records.length,
      ''
    ];
    if (records.length === 0) {
      lines.push('No students marked present.');
    } else {
      records.forEach(function (r, idx) {
        lines.push((idx + 1) + '. ' + (r.roll_no || '-') + ' - ' + (r.student_name || 'Student'));
      });
    }
    lines.push('');
    lines.push('Excel file: ' + fileName + ' (attach downloaded .xlsx)');
    const summaryText = lines.join('\n');
    const waUrl = 'https://wa.me/' + ADMIN_WHATSAPP + '?text=' + encodeURIComponent(summaryText);

    return { blob: blob, fileName: fileName, records: records, summaryText: summaryText, waUrl: waUrl };
  }

  async function sendBundleToWhatsApp(bundle, preferNativeFileShare) {
    if (preferNativeFileShare && navigator.share && typeof File !== 'undefined') {
      try {
        const xlsxFile = new File([bundle.blob], bundle.fileName, {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        if (!navigator.canShare || navigator.canShare({ files: [xlsxFile] })) {
          await navigator.share({
            title: bundle.fileName,
            text: bundle.summaryText,
            files: [xlsxFile]
          });
          return 'shared';
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }
    window.open(bundle.waUrl, '_blank', 'noopener,noreferrer');
    return 'whatsapp_link';
  }

  async function downloadAttendanceExcel(classId, dateFilter, searchFilter, filePrefix) {
    if (!isTeacher()) return 0;
    const cls = classId ? classesList.find(function (c) { return String(c.id) === String(classId); }) : null;
    const bundle = await buildAttendanceExcelBundle(classId, dateFilter, searchFilter, filePrefix, cls);
    triggerBlobDownload(bundle.blob, bundle.fileName);
    return bundle.records.length;
  }

  document.getElementById('sendWhatsAppBtn').addEventListener('click', async function () {
    if (!isTeacher()) return;
    try {
      const clsId = filterClassSelect.value || '';
      const dateVal = filterDateInput.value || todayStr();
      const searchVal = filterSearchInput.value.trim();
      const cls = clsId ? classesList.find(function (c) { return String(c.id) === String(clsId); }) : null;
      const prefix = (cls && cls.course_code ? cls.course_code.replace(/[^A-Za-z0-9_-]+/g, '_') + '_' : '') +
        'attendance_' + dateVal;
      const bundle = await buildAttendanceExcelBundle(clsId, dateVal, searchVal, prefix, cls);
      triggerBlobDownload(bundle.blob, bundle.fileName);
      const mode = await sendBundleToWhatsApp(bundle, true);
      showAlert(
        teacherMsg,
        mode === 'shared'
          ? 'Excel file shared via device share sheet!'
          : 'Excel downloaded & WhatsApp opened for +91 9485676566. Attach ' + bundle.fileName + ' if needed.',
        'ok'
      );
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('exportExcelBtn').addEventListener('click', async function () {
    if (!isTeacher()) return;
    try {
      const clsId = filterClassSelect.value || '';
      const dateVal = filterDateInput.value || '';
      const searchVal = filterSearchInput.value.trim();
      const cls = clsId ? classesList.find(function (c) { return String(c.id) === String(clsId); }) : null;
      const prefix = (cls && cls.course_code ? cls.course_code.replace(/[^A-Za-z0-9_-]+/g, '_') + '_' : '') +
        'attendance_' + (dateVal || 'all_dates');
      const count = await downloadAttendanceExcel(clsId, dateVal, searchVal, prefix);
      showAlert(teacherMsg, 'Excel sheet downloaded (' + count + ' record' + (count === 1 ? '' : 's') + ').', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  exportCsvLink.addEventListener('click', async function (e) {
    if (backendMode === 'sqlite') return;
    e.preventDefault();
    const res = await api('/api/attendance/all' + (exportCsvLink.search || ''), { method: 'GET' });
    const rows = [['Date', 'Marked At', 'Roll No', 'Student Name', 'Course Code', 'Subject', 'Room', 'Distance (m)', 'GPS Latitude', 'GPS Longitude', 'Accuracy (m)', 'Status', 'Photo URL']];
    res.records.forEach(function (r) {
      rows.push([
        r.date_str,
        r.marked_at,
        r.roll_no,
        r.student_name,
        r.course_code,
        r.class_title,
        r.room_name,
        r.distance_meters,
        r.student_lat,
        r.student_lng,
        r.accuracy_meters,
        r.status,
        r.photo_url || r.photo_filename || ''
      ]);
    });
    const csvContent = rows
      .map(function (row) {
        return row
          .map(function (cell) {
            return '"' + String(cell || '').replace(/"/g, '""') + '"';
          })
          .join(',');
      })
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'attendance_' + todayStr() + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  async function loadOnlineStudents() {
    if (!isTeacher()) return;
    try {
      const res = await api('/api/admin/online-students');
      const countEl = document.getElementById('tOnlineCount');
      const listEl = document.getElementById('onlineStudentsList');
      if (countEl) {
        countEl.textContent = (res.online_count || 0) + ' / ' + (res.total_students || 0);
      }
      if (listEl) {
        const list = res.students || [];
        if (list.length === 0) {
          listEl.innerHTML = '<span class="muted">No students online right now.</span>';
        } else {
          listEl.innerHTML = list.map(function (s) {
            return '<span class="online-chip">🟢 ' + escapeHtml(s.name) + ' (' + escapeHtml(s.roll_no) + ')</span>';
          }).join('');
        }
      }
    } catch (e) {}
  }

  const onlineStudentsCard = document.getElementById('onlineStudentsCard');
  if (onlineStudentsCard) {
    onlineStudentsCard.addEventListener('click', function () {
      if (!isTeacher()) return;
      const panel = document.getElementById('onlineStudentsPanel');
      if (panel) panel.hidden = !panel.hidden;
    });
  }

  let allRegisteredStudents = [];

  function renderRegisteredStudents() {
    const tbody = document.getElementById('regStudentsBody');
    const badge = document.getElementById('regStudentsBadge');
    const searchEl = document.getElementById('regStudentSearch');
    if (!tbody) return;
    const q = (searchEl && searchEl.value || '').trim().toLowerCase();
    const list = allRegisteredStudents.filter(function (s) {
      if (!q) return true;
      return (
        String(s.id).includes(q) ||
        String(s.roll_no || '').toLowerCase().includes(q) ||
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.email || '').toLowerCase().includes(q)
      );
    });
    if (badge) {
      badge.textContent = list.length + ' of ' + allRegisteredStudents.length + ' registered';
    }
    tbody.innerHTML = '';
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">No registered students found.</td></tr>';
      return;
    }
    list.forEach(function (s) {
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><code>#' + escapeHtml(s.id) + '</code></td>' +
        '<td><strong>' + escapeHtml(s.roll_no || '') + '</strong></td>' +
        '<td>' + escapeHtml(s.name || '') + '</td>' +
        '<td>' + escapeHtml(s.email || '') + '</td>' +
        '<td>' + (s.online ? '<span class="badge badge-ok">🟢 Online</span>' : '<span class="badge badge-neutral">Offline</span>') + '</td>' +
        '<td><button type="button" class="btn btn-outline btn-sm del-stu-btn">🗑️</button></td>';
      tr.querySelector('.del-stu-btn').addEventListener('click', async function () {
        if (!isTeacher()) return;
        await api('/api/admin/students/' + s.id, { method: 'DELETE' });
        await loadRegisteredStudents();
        await loadOnlineStudents();
      });
      tbody.appendChild(tr);
    });
  }

  async function loadRegisteredStudents() {
    if (!isTeacher()) return;
    try {
      const res = await api('/api/admin/students');
      allRegisteredStudents = res.students || [];
      renderRegisteredStudents();
    } catch (e) {}
  }

  const regStudentSearch = document.getElementById('regStudentSearch');
  if (regStudentSearch) regStudentSearch.addEventListener('input', renderRegisteredStudents);
  const refreshStudentsBtn = document.getElementById('refreshStudentsBtn');
  if (refreshStudentsBtn) refreshStudentsBtn.addEventListener('click', loadRegisteredStudents);

  async function loadAllAttendance() {
    if (!currentUser || currentUser.role !== 'teacher') return;
    loadOnlineStudents();
    loadRegisteredStudents();
    const params = new URLSearchParams();
    if (filterClassSelect.value) params.set('class_id', filterClassSelect.value);
    if (filterDateInput.value) params.set('date', filterDateInput.value);
    if (filterSearchInput.value.trim()) params.set('search', filterSearchInput.value.trim());

    const exportParams = new URLSearchParams();
    if (filterClassSelect.value) exportParams.set('class_id', filterClassSelect.value);
    if (filterDateInput.value) exportParams.set('date', filterDateInput.value);
    exportCsvLink.href = './api/attendance/export' + (exportParams.toString() ? '?' + exportParams.toString() : '');

    const res = await api('/api/attendance/all?' + params.toString());
    const records = res.records || [];

    const uniqueStudents = new Set();
    let photoCount = 0;
    let distSum = 0;
    records.forEach(function (r) {
      uniqueStudents.add(r.roll_no || r.user_id);
      if (r.photo_url || r.photo_filename) photoCount++;
      distSum += Number(r.distance_meters || 0);
    });
    const avgDist = records.length ? (distSum / records.length).toFixed(1) + 'm' : '—';

    document.getElementById('tRecCount').textContent = String(records.length);
    document.getElementById('tStudentCount').textContent = String(uniqueStudents.size);
    document.getElementById('tPhotoCount').textContent = String(photoCount);
    document.getElementById('tAvgDist').textContent = avgDist;
    const syncEl = document.getElementById('teacherSyncStatus');
    if (syncEl) syncEl.textContent = 'Live synced at ' + new Date().toLocaleTimeString();

    await renderRecordCards(document.getElementById('allRecordsGrid'), records, true);
  }

  let searchFilterDebounce = null;
  document.getElementById('loadAllLogsBtn').addEventListener('click', loadAllAttendance);
  filterClassSelect.addEventListener('change', loadAllAttendance);
  filterDateInput.addEventListener('change', loadAllAttendance);
  filterSearchInput.addEventListener('input', function () {
    clearTimeout(searchFilterDebounce);
    searchFilterDebounce = setTimeout(loadAllAttendance, 200);
  });
  document.getElementById('filterTodayBtn').addEventListener('click', function () {
    filterDateInput.value = todayStr();
    loadAllAttendance();
  });
  document.getElementById('filterAllDatesBtn').addEventListener('click', function () {
    filterDateInput.value = '';
    loadAllAttendance();
  });

  // ======================================================================
  // Initialization & Backend Auto-Detection
  // ======================================================================

  async function loadClasses() {
    const res = await api('/api/classes');
    classesList = res.classes || [];
    document.getElementById('todayDatePill').textContent = 'Date: ' + res.today;

    const prevSelected = classSelect.value;
    const prevGeo = geoClassSelect.value;
    classSelect.innerHTML = '';
    if (isTeacher()) {
      geoClassSelect.innerHTML = '';
      filterClassSelect.innerHTML = '<option value="">All Classes</option>';
    }

    classesList.forEach(function (c) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent =
        c.course_code +
        ' • ' +
        c.title +
        ' (' +
        c.room_name +
        ')' +
        (!c.active ? ' 🔒' : c.marked_today ? ' ✅' : '');
      classSelect.appendChild(opt);

      if (isTeacher()) {
        const gOpt = document.createElement('option');
        gOpt.value = c.id;
        gOpt.textContent = c.course_code + ' • ' + c.title;
        geoClassSelect.appendChild(gOpt);

        const fOpt = document.createElement('option');
        fOpt.value = c.id;
        fOpt.textContent = c.course_code + ' • ' + c.title;
        filterClassSelect.appendChild(fOpt);
      }
    });

    if (prevSelected) classSelect.value = prevSelected;
    if (isTeacher()) {
      if (prevGeo) geoClassSelect.value = prevGeo;
      populateGeoFields();
    }
    updateClassDetailsUI();
  }

  async function enterApp(user) {
    currentUser = user;
    authScreen.hidden = true;
    appTopbar.hidden = false;
    appWorkspace.hidden = false;
    const modeTag =
      backendMode === 'supabase' ? ' [Cloud DB]' : backendMode === 'local' ? ' [Browser Mode]' : ' [SQLite]';
    document.getElementById('userBadgeSub').textContent =
      user.name +
      ' (' +
      user.roll_no +
      ') • ' +
      (user.role === 'teacher' ? 'Admin' : 'Student') +
      modeTag;
    const teacherAllowed = isTeacher();
    document.getElementById('teacherTabBtn').hidden = !teacherAllowed;
    document.getElementById('cloudDbTopBtn').hidden = !teacherAllowed;
    if (!teacherAllowed) {
      clearTeacherState();
    }
    await loadClasses();
    await loadMyAttendance();
    if (teacherAllowed) {
      stopStudentHeartbeat();
      switchWorkspaceTab('teacher');
    } else {
      startStudentHeartbeat();
      switchWorkspaceTab('mark');
    }
  }

  // Cloud DB Setup Modal Wiring
  const cloudDbModal = document.getElementById('cloudDbModal');
  const cloudDbForm = document.getElementById('cloudDbForm');
  const cloudMsg = document.getElementById('cloudMsg');
  const dbModeLabel = document.getElementById('dbModeLabel');

  function updateDbModeBadge() {
    if (!dbModeLabel) return;
    const authCloudBtn = document.getElementById('cloudDbAuthBtn');
    if (backendMode === 'sqlite') {
      dbModeLabel.textContent = 'DB: Python SQLite (localhost)';
      if (authCloudBtn) authCloudBtn.hidden = true;
    } else if (backendMode === 'supabase') {
      dbModeLabel.textContent = 'DB: Supabase Cloud ✅';
      if (authCloudBtn) authCloudBtn.hidden = true;
    } else {
      dbModeLabel.textContent = 'DB: Browser Storage (local)';
      if (authCloudBtn) authCloudBtn.hidden = false;
    }
  }

  function openCloudModal() {
    if (currentUser && !isTeacher()) return;
    hideAlert(cloudMsg);
    const cfg = getCloudConfig();
    document.getElementById('sbUrlInput').value = (cfg && cfg.supabaseUrl) || '';
    document.getElementById('sbKeyInput').value = (cfg && cfg.supabaseAnonKey) || '';
    cloudDbModal.hidden = false;
  }

  const authCloudBtnEl = document.getElementById('cloudDbAuthBtn');
  if (authCloudBtnEl) authCloudBtnEl.addEventListener('click', openCloudModal);
  document.getElementById('cloudDbTopBtn').addEventListener('click', openCloudModal);
  document.getElementById('closeCloudModalBtn').addEventListener('click', function () {
    cloudDbModal.hidden = true;
  });
  cloudDbModal.addEventListener('click', function (e) {
    if (e.target === cloudDbModal) cloudDbModal.hidden = true;
  });

  cloudDbForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (currentUser && !isTeacher()) return;
    hideAlert(cloudMsg);
    const url = document.getElementById('sbUrlInput').value.trim().replace(/\/+$/, '');
    const key = document.getElementById('sbKeyInput').value.trim();
    try {
      const testRes = await fetch(url + '/rest/v1/att_classes?select=id&limit=1', {
        headers: { apikey: key, Authorization: 'Bearer ' + key }
      });
      if (!testRes.ok) {
        throw new Error('Connection failed (' + testRes.status + '). Did you run supabase_schema.sql?');
      }
      writeJson(CLOUD_CFG_KEY, { supabaseUrl: url, supabaseAnonKey: key });
      showAlert(cloudMsg, 'Connected to Supabase Cloud DB! Reloading...', 'ok');
      setTimeout(function () {
        window.location.reload();
      }, 600);
    } catch (err) {
      showAlert(cloudMsg, err.message, 'err');
    }
  });

  document.getElementById('disconnectCloudBtn').addEventListener('click', function () {
    if (currentUser && !isTeacher()) return;
    localStorage.removeItem(CLOUD_CFG_KEY);
    localStorage.removeItem(CLOUD_SESS_KEY);
    showAlert(cloudMsg, 'Disconnected Supabase Cloud DB. Reloading...', 'ok');
    setTimeout(function () {
      window.location.reload();
    }, 500);
  });

  async function detectBackend() {
    try {
      const res = await fetch('./api/health', { cache: 'no-store' });
      const ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        if (data && data.status === 'ok') {
          backendMode = 'sqlite';
          updateDbModeBadge();
          return;
        }
      }
    } catch (e) {}

    if (getCloudConfig()) {
      backendMode = 'supabase';
    } else {
      backendMode = 'local';
    }
    updateDbModeBadge();
  }

  (async function boot() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }

    let deferredPrompt = null;
    const installBtn = document.getElementById('installAppBtn');
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      if (installBtn) installBtn.hidden = false;
    });

    if (installBtn) {
      installBtn.addEventListener('click', async function () {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    }

    await detectBackend();

    try {
      const res = await api('/api/auth/me');
      await enterApp(res.user);
    } catch (e) {
      authScreen.hidden = false;
    }
  })();
})();
