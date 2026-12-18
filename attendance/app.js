(function () {
  'use strict';

  let currentUser = null;
  let classesList = [];
  let currentGps = null; // { lat, lng, accuracy, distance, inside }
  let capturedPhotoUrl = null;
  let cameraStream = null;
  let useLocalMode = false;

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
          roll_no: 'EMP-DCSA-01',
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
        { id: 1, course_code: 'B25-CIL-101', title: 'Computer Fundamentals & Python', teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 101', classroom_lat: 29.9565, classroom_lng: 76.8170, radius_meters: 50, active: 1, session_pin: '' },
        { id: 2, course_code: 'B25-CIL-102', title: 'Introduction to Web Technologies', teacher_name: 'Prof. DCSA', room_name: 'DCSA Lab 1', classroom_lat: 29.9565, classroom_lng: 76.8170, radius_meters: 50, active: 1, session_pin: '' },
        { id: 3, course_code: 'B25-CIL-102', title: 'Linux and Shell Programming', teacher_name: 'Prof. DCSA', room_name: 'DCSA Lab 2', classroom_lat: 29.9565, classroom_lng: 76.8170, radius_meters: 50, active: 1, session_pin: '' },
        { id: 4, course_code: 'B25-CIL-102', title: 'Introduction to Data Science', teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 102', classroom_lat: 29.9565, classroom_lng: 76.8170, radius_meters: 50, active: 1, session_pin: '' },
        { id: 5, course_code: 'MDC1', title: 'Introduction to Statistics', teacher_name: 'Prof. DCSA', room_name: 'DCSA Room 103', classroom_lat: 29.9565, classroom_lng: 76.8170, radius_meters: 50, active: 1, session_pin: '' }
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
      localStorage.removeItem(L_SESSION);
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
      const out = classes.map(function (c) {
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const classes = readJson(L_CLASSES, []);
      const nextId = classes.reduce(function (m, c) { return Math.max(m, c.id); }, 0) + 1;
      classes.push({
        id: nextId,
        course_code: body.course_code,
        title: body.title,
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const classes = readJson(L_CLASSES, []).map(function (c) {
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const cid = Number(locMatch[1]);
      const classes = readJson(L_CLASSES, []).map(function (c) {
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const cid = Number(sessMatch[1]);
      const active = body.active ? 1 : 0;
      const pin = body.generate_pin ? String(Math.floor(1000 + Math.random() * 9000)) : (body.session_pin || '');
      const classes = readJson(L_CLASSES, []).map(function (c) {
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const cid = Number(delClsMatch[1]);
      writeJson(L_CLASSES, readJson(L_CLASSES, []).filter(function (c) { return c.id !== cid; }));
      return { ok: true };
    }

    if (cleanPath === '/api/attendance/mark' && method === 'POST') {
      const cid = Number(body.class_id);
      const cls = readJson(L_CLASSES, []).find(function (c) { return c.id === cid; });
      if (!cls) throw new Error('Class not found.');
      if (!cls.active) throw new Error('Attendance is currently closed for this class.');
      if (cls.session_pin && String(body.session_pin || '').trim() !== cls.session_pin) {
        throw new Error('Invalid classroom PIN. Ask your teacher for today\'s live class PIN.');
      }
      const dist = haversineMeters(Number(body.lat), Number(body.lng), cls.classroom_lat, cls.classroom_lng);
      if (dist > cls.radius_meters) {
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

    if (cleanPath === '/api/attendance/all') {
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const cid = urlObj.searchParams.get('class_id');
      const d = urlObj.searchParams.get('date');
      const q = (urlObj.searchParams.get('search') || '').trim().toLowerCase();
      const users = readJson(L_USERS, []);
      const classes = readJson(L_CLASSES, []);
      const records = readJson(L_RECORDS, [])
        .slice()
        .reverse()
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
      if (user.role !== 'teacher') throw new Error('Teacher access required.');
      const rid = Number(delRecMatch[1]);
      const records = readJson(L_RECORDS, []);
      const target = records.find(function (r) { return r.id === rid; });
      if (target) await deletePhotoLocal(target.photo_filename);
      writeJson(L_RECORDS, records.filter(function (r) { return r.id !== rid; }));
      return { ok: true };
    }

    throw new Error('Unknown local API endpoint: ' + cleanPath);
  }

  async function api(path, options) {
    if (useLocalMode) {
      return localApi(path, options);
    }
    const clean = path.startsWith('/') ? '.' + path : path;
    const res = await fetch(clean, Object.assign({ credentials: 'same-origin' }, options || {}));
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

  document.getElementById('logoutBtn').addEventListener('click', async function () {
    stopCamera();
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
      const target = btn.dataset.viewTab;
      document.querySelectorAll('[data-view-tab]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      document.querySelectorAll('[data-view-panel]').forEach(function (p) {
        p.hidden = p.dataset.viewPanel !== target;
      });
      if (target === 'history') loadMyAttendance();
      if (target === 'teacher') loadAllAttendance();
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

    studentRoomMapLink.href =
      'https://www.google.com/maps?q=' + cls.classroom_lat + ',' + cls.classroom_lng;
    studentRoomMapLink.hidden = false;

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
    currentGps.distance = dist;
    currentGps.inside = dist <= cls.radius_meters;
    const accText = currentGps.accuracy ? ' (±' + Math.round(currentGps.accuracy) + 'm GPS)' : '';

    if (currentGps.inside) {
      gpsBadge.textContent = 'Inside Classroom ✅';
      gpsBadge.className = 'badge badge-ok';
      gpsDetails.textContent =
        'Distance: ' + dist.toFixed(1) + 'm from ' + cls.room_name + ' (allowed: ' + cls.radius_meters + 'm)' + accText;
    } else {
      gpsBadge.textContent = 'Outside Classroom ❌';
      gpsBadge.className = 'badge badge-err';
      gpsDetails.textContent =
        'You are ' + dist.toFixed(1) + 'm away from ' + cls.room_name + ' (allowed: ' + cls.radius_meters + 'm)' + accText;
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
      submitHint.textContent = 'Attendance is currently closed by the teacher for this class.';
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
      submitHint.textContent = 'Enter the live classroom PIN displayed by your teacher.';
    }
  }

  classSelect.addEventListener('change', function () {
    hideAlert(markMsg);
    updateClassDetailsUI();
  });
  sessionPinInput.addEventListener('input', updateSubmitState);

  checkGpsBtn.addEventListener('click', async function () {
    hideAlert(markMsg);
    gpsBadge.textContent = 'Locating...';
    gpsBadge.className = 'badge badge-neutral';
    try {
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
  const modalCaption = document.getElementById('modalCaption');
  document.getElementById('closeModalBtn').addEventListener('click', function () {
    photoModal.hidden = true;
  });
  photoModal.addEventListener('click', function (e) {
    if (e.target === photoModal) photoModal.hidden = true;
  });

  async function resolvePhotoSrc(filename) {
    if (useLocalMode) {
      return await loadPhotoLocal(filename);
    }
    return './uploads/' + encodeURIComponent(filename);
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
      const imgUrl = await resolvePhotoSrc(r.photo_filename);
      const mapUrl = 'https://www.google.com/maps?q=' + r.student_lat + ',' + r.student_lng;
      const titleText = isTeacherView
        ? r.student_name + ' (' + r.roll_no + ')'
        : r.course_code + ' • ' + r.class_title;

      card.innerHTML =
        '<img src="' +
        imgUrl +
        '" alt="Attendance photo">' +
        '<div class="record-body">' +
        '<strong>' +
        escapeHtml(titleText) +
        '</strong>' +
        (isTeacherView ? '<span class="muted">' + escapeHtml(r.course_code + ' • ' + r.class_title) + '</span>' : '') +
        '<span class="muted">🕒 ' +
        escapeHtml(r.marked_at) +
        '</span>' +
        '<span class="muted">📍 ' +
        escapeHtml(r.room_name) +
        ' (' +
        Number(r.distance_meters).toFixed(1) +
        'm)</span>' +
        '<div class="record-actions">' +
        '<span class="badge badge-ok">' +
        escapeHtml(r.status) +
        '</span>' +
        '<div class="btn-row">' +
        '<a href="' +
        mapUrl +
        '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">🗺️ Map</a>' +
        (isTeacherView ? '<button type="button" class="btn btn-outline btn-sm del-rec-btn">🗑️</button>' : '') +
        '</div>' +
        '</div>' +
        '</div>';

      card.querySelector('img').addEventListener('click', function () {
        modalImg.src = imgUrl;
        modalCaption.textContent = titleText + ' — ' + r.marked_at;
        photoModal.hidden = false;
      });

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
    hideAlert(teacherMsg);
    const id = Number(geoClassSelect.value);
    if (!id) return;
    try {
      const res = await api('/api/classes/' + id + '/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: active, generate_pin: generatePin, session_pin: '' })
      });
      await loadClasses();
      showAlert(
        teacherMsg,
        active
          ? res.session_pin
            ? 'Session opened! Live Classroom PIN: ' + res.session_pin
            : 'Class session opened (no PIN required).'
          : 'Class attendance closed.',
        'ok'
      );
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
      await loadClasses();
      showAlert(teacherMsg, 'Classroom geofence saved!', 'ok');
    } catch (err) {
      showAlert(teacherMsg, err.message, 'err');
    }
  });

  document.getElementById('addClassForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    hideAlert(teacherMsg);
    try {
      await api('/api/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course_code: document.getElementById('newCourseCode').value.trim(),
          title: document.getElementById('newClassTitle').value.trim(),
          room_name: document.getElementById('newRoomName').value.trim(),
          classroom_lat: Number(document.getElementById('geoLat').value || 29.9565),
          classroom_lng: Number(document.getElementById('geoLng').value || 76.8170),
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

  exportCsvLink.addEventListener('click', async function (e) {
    if (!useLocalMode) return;
    e.preventDefault();
    const res = await localApi('/api/attendance/all' + (exportCsvLink.search || ''), { method: 'GET' });
    const rows = [['Date', 'Marked At', 'Roll No', 'Student Name', 'Course Code', 'Subject', 'Room', 'Distance (m)', 'Status']];
    res.records.forEach(function (r) {
      rows.push([r.date_str, r.marked_at, r.roll_no, r.student_name, r.course_code, r.class_title, r.room_name, r.distance_meters, r.status]);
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

  async function loadAllAttendance() {
    if (!currentUser || currentUser.role !== 'teacher') return;
    const params = new URLSearchParams();
    if (filterClassSelect.value) params.set('class_id', filterClassSelect.value);
    if (filterDateInput.value) params.set('date', filterDateInput.value);
    if (filterSearchInput.value.trim()) params.set('search', filterSearchInput.value.trim());

    const exportParams = new URLSearchParams();
    if (filterClassSelect.value) exportParams.set('class_id', filterClassSelect.value);
    if (filterDateInput.value) exportParams.set('date', filterDateInput.value);
    exportCsvLink.href = './api/attendance/export' + (exportParams.toString() ? '?' + exportParams.toString() : '');

    const res = await api('/api/attendance/all?' + params.toString());
    await renderRecordCards(document.getElementById('allRecordsGrid'), res.records, true);
  }

  document.getElementById('loadAllLogsBtn').addEventListener('click', loadAllAttendance);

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
    geoClassSelect.innerHTML = '';
    filterClassSelect.innerHTML = '<option value="">All Classes</option>';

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

      const gOpt = document.createElement('option');
      gOpt.value = c.id;
      gOpt.textContent = c.course_code + ' • ' + c.title;
      geoClassSelect.appendChild(gOpt);

      const fOpt = document.createElement('option');
      fOpt.value = c.id;
      fOpt.textContent = c.course_code + ' • ' + c.title;
      filterClassSelect.appendChild(fOpt);
    });

    if (prevSelected) classSelect.value = prevSelected;
    if (prevGeo) geoClassSelect.value = prevGeo;
    populateGeoFields();
    updateClassDetailsUI();
  }

  async function enterApp(user) {
    currentUser = user;
    authScreen.hidden = true;
    appTopbar.hidden = false;
    appWorkspace.hidden = false;
    document.getElementById('userBadgeSub').textContent =
      user.name +
      ' (' +
      user.roll_no +
      ') • ' +
      (user.role === 'teacher' ? 'Teacher/Admin' : 'Student') +
      (useLocalMode ? ' [Browser Mode]' : '');
    document.getElementById('teacherTabBtn').hidden = user.role !== 'teacher';
    await loadClasses();
    await loadMyAttendance();
  }

  async function detectBackend() {
    try {
      const res = await fetch('./api/health', { cache: 'no-store' });
      const ctype = res.headers.get('content-type') || '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        if (data && data.status === 'ok') {
          useLocalMode = false;
          return;
        }
      }
    } catch (e) {}
    useLocalMode = true;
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
