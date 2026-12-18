/* ==========================================================================
   BCA DCSA Club - Website Interactivity, Auth, SQLite Sync & Admin Control
   ========================================================================== */

(function () {
  'use strict';

  const SUBJECT_TOTALS = {
    python: 28,
    'web-tech': 29,
    linux: 30,
    datascience: 32,
    statistics: 30
  };

  const DEFAULT_SUBJECTS = {
    python: {
      title: 'Computer Fundamentals & Problem Solving using Python',
      code: 'B25-CIL-101',
      description: 'Computer architecture, number systems, logic gates, algorithms, Python basics, and data structures.'
    },
    'web-tech': {
      title: 'Introduction to Web Technologies',
      code: 'B25-CIL-102',
      description: 'WWW & HTTP/HTTPS fundamentals, HTML forms and tables, CSS Box Model, Flexbox, Grid, and publishing.'
    },
    linux: {
      title: 'Linux and Shell Programming',
      code: 'Core Lab',
      description: 'Linux filesystem hierarchy, commands, permissions (`chmod`/`chown`), process control, and shell scripts.'
    },
    datascience: {
      title: 'Introduction to Data Science',
      code: 'B25-CIL-102',
      description: 'Data Science lifecycle, NumPy arrays and broadcasting, pandas DataFrames, merging, and cleaning.'
    },
    statistics: {
      title: 'Introduction to Statistics',
      code: 'Core Math',
      description: 'Data classification, mean/median/mode, dispersion, skewness, correlation, regression, and probability.'
    }
  };

  const SUBJECT_LABELS = {
    python: 'Python (B25-CIL-101)',
    'web-tech': 'Web Technologies (B25-CIL-102)',
    linux: 'Linux & Shell Programming',
    datascience: 'Data Science (B25-CIL-102)',
    statistics: 'Statistics (MDC1)',
    general: 'General BCA'
  };

  const USERS_KEY = 'bca-users';
  const SESSION_KEY = 'bca-session';
  const SITE_SETTINGS_KEY = 'bca-admin-site-settings';
  const SUBJECTS_KEY = 'bca-admin-subjects';
  const UNIT_NOTES_OVERRIDE_KEY = 'bca-admin-unit-notes';
  const ANNOUNCEMENTS_KEY = 'bca-custom-announcements';
  const HIDE_DEFAULT_ANN_KEY = 'bca-admin-hide-default-ann';
  const TIMETABLE_KEY = 'bca-custom-timetable';
  const NOTES_KEY = 'bca-custom-notes';
  const LINKS_KEY = 'bca-custom-links';
  const FEE_KEY = 'bca-custom-bca-fee';
  const ALL_FEES_KEY = 'bca-admin-all-fees';

  const DEFAULT_SITE_SETTINGS = {
    brandName: 'BCA DCSA Club',
    brandMark: 'BCA',
    dashboardTitle: 'BCA First Semester Study Portal',
    dashboardSubtitle: 'Access subject syllabi, class timetable, study notes, and revision tracking from one workspace.',
    footerLeft: '© 2026 BCA DCSA Club',
    footerRight: 'Notes • Timetable • Study Resources'
  };

  const DEFAULT_TIMETABLE = {
    pdfUrl: 'https://drive.google.com/file/d/1tBujPqeuj8Ui0qGdiboRKa9GwGtGh83J/view?usp=sharing',
    rows: [
      { time: '9:00–10:00', mon: 'BCA 1st', tue: 'BCA 1st', wed: 'BCA 1st', thu: 'BCA 1st', fri: 'BCA 1st' },
      { time: '10:00–11:00', mon: 'CIL101', tue: 'CIL101', wed: 'CIL101', thu: 'CIL101', fri: 'CIL101' },
      { time: '11:00–12:00', mon: 'CIL102', tue: 'CIL102', wed: 'CIL102', thu: 'CIL102', fri: 'CIL102' }
    ]
  };

  const DEFAULT_BCA_FEE = {
    sem1Tuition: 25000,
    sem1Other: 10000,
    sem2Tuition: 25000
  };

  let useDbBackend = false;
  let dbReadyPromise = null;

  function readStorage(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (e) {}
  }

  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function formatINR(num) {
    return '₹' + Number(num).toLocaleString('en-IN');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function dbFetch(path, method, body) {
    const opts = {
      method: method || 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    };
    if (body !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    const res = await fetch('.' + path, opts);
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) {
      throw new Error('Static hosting mode');
    }
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Request failed (' + res.status + ')');
    }
    return data;
  }

  // ========================================================================
  // Authentication Helpers & Role Control
  // ========================================================================

  function getUsers() {
    return readJsonStorage(USERS_KEY, []);
  }

  function saveUsers(users) {
    writeStorage(USERS_KEY, JSON.stringify(users));
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(user, remember) {
    const payload = JSON.stringify({
      userId: user.userId || user.id,
      name: user.name,
      rollNo: user.rollNo,
      email: user.email,
      semester: user.semester,
      role: user.role || 'student'
    });
    try {
      if (remember) {
        localStorage.setItem(SESSION_KEY, payload);
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        sessionStorage.setItem(SESSION_KEY, payload);
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (e) {}
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  async function hashPassword(password) {
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode('bca-dcsa:' + password);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map(function (b) {
          return b.toString(16).padStart(2, '0');
        })
        .join('');
    }
    let hash = 2166136261;
    const input = 'bca-dcsa:' + password;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'fnv-' + (hash >>> 0).toString(16);
  }

  async function ensureDefaultEmployee() {
    const users = getUsers();
    const hasEmployee = users.some(function (u) {
      return u.role === 'employee';
    });
    if (!hasEmployee) {
      const passwordHash = await hashPassword('admin123');
      users.push({
        id: 'emp_default',
        name: 'DCSA Staff Admin',
        rollNo: 'EMP-DCSA-01',
        email: 'admin@dcsa.kuk',
        semester: 'Department Staff / Admin',
        role: 'employee',
        passwordHash: passwordHash,
        createdAt: new Date().toISOString()
      });
      saveUsers(users);
    }
  }

  function getCurrentFile() {
    return window.location.pathname.split('/').pop() || 'index.html';
  }

  function getSafeNextUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const next = params.get('next') || 'index.html';
      if (/^[a-z0-9-]+\.html(?:[#?].*)?$/i.test(next) && !next.startsWith('login.html')) {
        return next;
      }
    } catch (e) {}
    return 'index.html';
  }

  function enforceAuthGate() {
    const file = getCurrentFile();
    if (file === 'login.html') return true;

    const session = getSession();
    if (!session || !session.userId) {
      const current = file + window.location.search;
      window.location.replace('login.html?next=' + encodeURIComponent(current));
      return false;
    }

    if (file === 'admin.html' && session.role !== 'employee') {
      window.location.replace('index.html');
      return false;
    }

    document.documentElement.style.visibility = '';
    return true;
  }

  if (!enforceAuthGate()) {
    return;
  }

  ensureDefaultEmployee();

  function getProgressStorageKey(subjectKey) {
    const session = getSession();
    if (session && session.userId) {
      return 'bca-progress-' + session.userId + '-' + subjectKey;
    }
    return 'bca-progress-' + subjectKey;
  }

  // ========================================================================
  // 1. Theme Toggle
  // ========================================================================

  const themeToggle = document.getElementById('themeToggle');
  const loginThemeToggle = document.getElementById('loginThemeToggle');
  const themeIcon = document.getElementById('themeIcon');
  const loginThemeIcon = document.getElementById('loginThemeIcon');
  const themeLabel = document.getElementById('themeLabel');

  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (themeIcon) themeIcon.textContent = '☀️';
      if (loginThemeIcon) loginThemeIcon.textContent = '☀️';
      if (themeLabel) themeLabel.textContent = 'Light';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = '🌙';
      if (loginThemeIcon) loginThemeIcon.textContent = '🌙';
      if (themeLabel) themeLabel.textContent = 'Dark';
    }
  }

  applyTheme(readStorage('bca-theme', 'light'));

  function handleThemeToggle() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const next = isDark ? 'light' : 'dark';
    applyTheme(next);
    writeStorage('bca-theme', next);
  }

  if (themeToggle) themeToggle.addEventListener('click', handleThemeToggle);
  if (loginThemeToggle) loginThemeToggle.addEventListener('click', handleThemeToggle);

  // ========================================================================
  // 2. Topbar Account Controls, Admin Links & Dashboard Greeting
  // ========================================================================

  function renderAuthControls() {
    const topbarRight = document.querySelector('.topbar-right');
    if (!topbarRight) return;

    let container = document.getElementById('authControls');
    if (!container) {
      container = document.createElement('div');
      container.id = 'authControls';
      container.className = 'auth-controls';
      topbarRight.insertBefore(container, themeToggle || null);
    }

    container.innerHTML = '';
    const session = getSession();

    if (session) {
      const firstName = session.name.trim().split(/\s+/)[0];
      const isEmployee = session.role === 'employee';

      if (isEmployee) {
        const adminBtn = document.createElement('a');
        adminBtn.href = 'admin.html';
        adminBtn.className = 'icon-btn';
        adminBtn.textContent = '🛡️ Admin';
        container.appendChild(adminBtn);

        const portalMenu = document.querySelector('.sidebar-menu');
        if (portalMenu && !portalMenu.querySelector('a[href="admin.html"]')) {
          const li = document.createElement('li');
          const a = document.createElement('a');
          a.href = 'admin.html';
          if (getCurrentFile() === 'admin.html') a.className = 'active';
          a.innerHTML = '<span class="sidebar-link-main"><span>🛡️</span><span>Admin Panel</span></span>';
          li.appendChild(a);
          portalMenu.appendChild(li);
        }
      }

      const profileLink = document.createElement('a');
      profileLink.href = 'login.html';
      profileLink.className = 'user-pill';
      profileLink.title = session.name + ' (' + session.rollNo + ')';
      profileLink.textContent = (isEmployee ? '🛡️ ' : '👤 ') + firstName;

      const signOutBtn = document.createElement('button');
      signOutBtn.type = 'button';
      signOutBtn.className = 'icon-btn';
      signOutBtn.textContent = 'Sign Out';
      signOutBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/auth/logout', 'POST', {}).catch(function () {});
        }
        clearSession();
        window.location.href = 'login.html';
      });

      container.appendChild(profileLink);
      container.appendChild(signOutBtn);
    } else {
      const signInLink = document.createElement('a');
      signInLink.href = 'login.html';
      signInLink.className = 'icon-btn';
      signInLink.textContent = 'Sign In';
      container.appendChild(signInLink);
    }

    const greeting = document.getElementById('dashboardGreeting');
    if (greeting && session) {
      const settings = readJsonStorage(SITE_SETTINGS_KEY, DEFAULT_SITE_SETTINGS);
      const baseSub = settings.dashboardSubtitle || DEFAULT_SITE_SETTINGS.dashboardSubtitle;
      greeting.textContent =
        'Welcome back, ' + session.name + ' (' + session.rollNo + ') — ' + baseSub;
    }
  }

  renderAuthControls();

  // ========================================================================
  // 3. Mobile Sidebar Drawer
  // ========================================================================

  const sidebarToggle = document.getElementById('sidebarToggle');
  const siteSidebar = document.getElementById('siteSidebar');

  if (sidebarToggle && siteSidebar) {
    sidebarToggle.addEventListener('click', function () {
      const isOpen = siteSidebar.classList.toggle('open');
      sidebarToggle.setAttribute('aria-expanded', String(isOpen));
    });

    document.addEventListener('click', function (e) {
      if (
        siteSidebar.classList.contains('open') &&
        !siteSidebar.contains(e.target) &&
        !sidebarToggle.contains(e.target)
      ) {
        siteSidebar.classList.remove('open');
        sidebarToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ========================================================================
  // 4. Global Search Filter on Page Cards
  // ========================================================================

  const globalSearch = document.getElementById('globalSearch');
  const subjectsEmpty = document.getElementById('subjectsEmpty');

  if (globalSearch) {
    globalSearch.addEventListener('input', function () {
      const query = globalSearch.value.trim().toLowerCase();
      const cards = document.querySelectorAll('.searchable-card');
      let visibleCount = 0;

      cards.forEach(function (card) {
        const text = (card.textContent + ' ' + (card.dataset.keywords || '')).toLowerCase();
        const matches = !query || text.includes(query);
        card.style.display = matches ? '' : 'none';
        if (matches) visibleCount++;
      });

      if (subjectsEmpty) {
        subjectsEmpty.hidden = visibleCount > 0;
      }
    });
  }

  // ========================================================================
  // 5. Live Site-Wide Admin Overrides
  // ========================================================================

  function clearInjectedNodes() {
    document.querySelectorAll('.custom-injected').forEach(function (el) {
      el.remove();
    });
  }

  function applyLiveSiteSettings() {
    const saved = readJsonStorage(SITE_SETTINGS_KEY, null);
    if (!saved) return;
    const s = Object.assign({}, DEFAULT_SITE_SETTINGS, saved);

    document.querySelectorAll('.brand-mark').forEach(function (el) {
      el.textContent = s.brandMark;
    });
    document.querySelectorAll('.brand span:last-child, .login-brand-title h1').forEach(function (el) {
      el.textContent = s.brandName;
    });
    if (document.title.includes('|')) {
      document.title = document.title.split('|')[0].trim() + ' | ' + s.brandName;
    }

    if (getCurrentFile() === 'index.html') {
      const h1 = document.querySelector('.page-header h1');
      if (h1) h1.textContent = s.dashboardTitle;
    }

    document.querySelectorAll('.site-footer').forEach(function (footer) {
      const spans = footer.querySelectorAll('span');
      if (spans[0] && s.footerLeft) spans[0].textContent = s.footerLeft;
      if (spans[1] && s.footerRight) spans[1].textContent = s.footerRight;
    });
  }

  function applyLiveSubjectOverrides() {
    const subjects = readJsonStorage(SUBJECTS_KEY, null);
    const unitNotes = readJsonStorage(UNIT_NOTES_OVERRIDE_KEY, null);

    if (subjects) {
      if (getCurrentFile() === 'index.html') {
        Object.keys(subjects).forEach(function (key) {
          const info = subjects[key];
          const link = document.querySelector('.card a[href="' + key + '.html"]');
          if (!link) return;
          const card = link.closest('.card');
          if (!card) return;
          const badge = card.querySelector('.badge');
          const h3 = card.querySelector('h3');
          const p = card.querySelector('p');
          if (badge && info.code) badge.textContent = info.code;
          if (h3 && info.title) h3.textContent = info.title;
          if (p && info.description) p.textContent = info.description;
        });
      }

      const progressContainer = document.querySelector('[data-subject-key]');
      if (progressContainer) {
        const key = progressContainer.dataset.subjectKey;
        const info = subjects[key];
        if (info) {
          const h1 = document.querySelector('.page-header h1');
          const sub = document.querySelector('.page-header p');
          if (h1 && info.title) h1.textContent = info.title;
          if (sub && info.code) sub.textContent = 'BCA First Semester • Course Code: ' + info.code + ' • 4 Units';
        }
      }
    }

    if (unitNotes) {
      const progressContainer = document.querySelector('[data-subject-key]');
      if (progressContainer) {
        const key = progressContainer.dataset.subjectKey;
        const overrides = unitNotes[key];
        if (overrides) {
          Object.keys(overrides).forEach(function (unitNum) {
            const entry = overrides[unitNum];
            const card = document.querySelector('.study-note-card[data-unit="' + unitNum + '"]');
            if (!card || !entry) return;
            if (entry.heading) {
              const h3 = card.querySelector('h3');
              if (h3) h3.textContent = entry.heading;
            }
            if (entry.bodyHtml) {
              const h3 = card.querySelector('h3');
              const headingText = h3 ? h3.outerHTML : '<h3>Unit ' + unitNum + '</h3>';
              card.innerHTML = headingText + entry.bodyHtml;
            }
          });
        }
      }
    }
  }

  function applyLiveTimetable() {
    const saved = readJsonStorage(TIMETABLE_KEY, null);
    const data = saved && Array.isArray(saved.rows) && saved.rows.length > 0 ? saved : DEFAULT_TIMETABLE;

    const timetableTable = document.getElementById('timetableTable');
    if (timetableTable) {
      const tbody = timetableTable.querySelector('tbody');
      if (tbody) {
        tbody.innerHTML = '';
        data.rows.forEach(function (row) {
          const tr = document.createElement('tr');
          const cells = [
            { cls: 'time-col', val: row.time },
            { day: '1', val: row.mon },
            { day: '2', val: row.tue },
            { day: '3', val: row.wed },
            { day: '4', val: row.thu },
            { day: '5', val: row.fri }
          ];
          cells.forEach(function (c) {
            const td = document.createElement('td');
            if (c.cls) td.className = c.cls;
            if (c.day) td.setAttribute('data-day', c.day);
            td.textContent = c.val;
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
      }
    }

    if (data.pdfUrl) {
      document.querySelectorAll('[data-timetable-pdf]').forEach(function (a) {
        a.href = data.pdfUrl;
      });
    }

    const todayLabel = document.getElementById('todayLabel');
    const todayScheduleValue = document.getElementById('todayScheduleValue');
    const todayScheduleSub = document.getElementById('todayScheduleSub');

    const day = new Date().getDay();
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayKeys = [null, 'mon', 'tue', 'wed', 'thu', 'fri'];

    if (todayScheduleValue && todayScheduleSub) {
      if (day >= 1 && day <= 5) {
        todayScheduleValue.textContent = dayNames[day];
        const key = dayKeys[day];
        const slots = data.rows.map(function (r) {
          return r.time.split('–')[0] + ' ' + r[key];
        });
        todayScheduleSub.textContent = slots.join(' • ');
      } else {
        todayScheduleValue.textContent = dayNames[day];
        todayScheduleSub.textContent = 'Weekend — no scheduled classes';
      }
    }

    if (timetableTable) {
      if (day >= 1 && day <= 5) {
        timetableTable.querySelectorAll('[data-day="' + day + '"]').forEach(function (cell) {
          cell.classList.add('today-col');
        });
        if (todayLabel) {
          todayLabel.textContent = 'Highlighted: ' + dayNames[day] + ' (Today)';
        }
      } else if (todayLabel) {
        todayLabel.textContent = 'Today is ' + dayNames[day] + ' — no scheduled classes.';
      }
    }
  }

  function applyLiveAnnouncements() {
    const hideDefaults = readStorage(HIDE_DEFAULT_ANN_KEY, 'false') === 'true';
    const custom = readJsonStorage(ANNOUNCEMENTS_KEY, []);

    document.querySelectorAll('[data-announcements-list]').forEach(function (list) {
      list.querySelectorAll('li.notice-item:not(.custom-injected)').forEach(function (li) {
        li.style.display = hideDefaults ? 'none' : '';
      });

      if (!Array.isArray(custom) || custom.length === 0) return;

      custom
        .slice()
        .reverse()
        .forEach(function (item) {
          const li = document.createElement('li');
          li.className = 'notice-item custom-notice custom-injected';

          const badge = document.createElement('span');
          badge.className =
            'badge ' +
            (item.category === 'Exam'
              ? 'badge-success'
              : item.category === 'Important'
              ? 'badge-warning'
              : '');
          badge.style.width = 'fit-content';
          badge.textContent = item.category + (item.date ? ' • ' + item.date : '');

          const h3 = document.createElement('h3');
          h3.textContent = item.title;

          const p = document.createElement('p');
          p.textContent = item.message;

          li.appendChild(badge);
          li.appendChild(h3);
          li.appendChild(p);
          list.insertBefore(li, list.firstChild);
        });
    });
  }

  function applyLiveCustomNotes() {
    const customNotes = readJsonStorage(NOTES_KEY, []);
    if (!Array.isArray(customNotes) || customNotes.length === 0) return;

    const notesGrid = document.getElementById('notesCardsGrid');
    if (notesGrid) {
      customNotes
        .slice()
        .reverse()
        .forEach(function (n) {
          const card = document.createElement('article');
          card.className = 'card searchable-card note-section-card custom-injected';
          card.dataset.category = n.subject === 'general' ? 'reference' : 'core';
          card.dataset.keywords = (n.subject + ' ' + n.title + ' ' + n.summary).toLowerCase();

          card.innerHTML =
            '<div class="card-top">' +
            '<span class="badge badge-success">Staff Note</span>' +
            '<span class="card-meta">' +
            escapeHtml(SUBJECT_LABELS[n.subject] || n.subject) +
            '</span>' +
            '</div>' +
            '<h3>' +
            escapeHtml(n.title) +
            '</h3>' +
            '<p>' +
            escapeHtml(n.summary) +
            '</p>' +
            (n.link
              ? '<div class="card-actions"><a href="' +
                escapeHtml(n.link) +
                '" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Open Material →</a></div>'
              : '');

          notesGrid.insertBefore(card, notesGrid.firstChild);
        });
    }

    const progressContainer = document.querySelector('[data-subject-key]');
    if (progressContainer) {
      const subjectKey = progressContainer.dataset.subjectKey;
      const matching = customNotes.filter(function (n) {
        return n.subject === subjectKey;
      });
      if (matching.length > 0) {
        const panel = document.createElement('section');
        panel.className = 'panel custom-injected';
        panel.setAttribute('aria-label', 'Staff added study notes');
        panel.innerHTML =
          '<div class="panel-header"><h2>Additional Department Notes</h2><span class="badge badge-success">Added by Staff</span></div>' +
          '<div class="study-notes-grid"></div>';
        const grid = panel.querySelector('.study-notes-grid');
        matching.forEach(function (n) {
          const art = document.createElement('article');
          art.className = 'study-note-card';
          art.innerHTML =
            '<h3>' +
            escapeHtml(n.title) +
            '</h3>' +
            '<p>' +
            escapeHtml(n.summary) +
            '</p>' +
            (n.link
              ? '<div class="card-actions"><a href="' +
                escapeHtml(n.link) +
                '" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Open Resource →</a></div>'
              : '');
          grid.appendChild(art);
        });
        const studyNotesSection = document.getElementById('study-notes');
        if (studyNotesSection && studyNotesSection.parentNode) {
          studyNotesSection.parentNode.insertBefore(panel, studyNotesSection);
        }
      }
    }
  }

  function applyLiveCustomLinks() {
    const customLinks = readJsonStorage(LINKS_KEY, []);
    const grid = document.getElementById('importantLinksGrid');
    if (!grid || !Array.isArray(customLinks) || customLinks.length === 0) return;

    customLinks
      .slice()
      .reverse()
      .forEach(function (item) {
        const card = document.createElement('article');
        card.className = 'card searchable-card custom-injected';
        card.dataset.keywords = (item.category + ' ' + item.title + ' ' + item.description).toLowerCase();
        card.innerHTML =
          '<div class="card-top"><span class="badge badge-success">' +
          escapeHtml(item.category || 'Staff Link') +
          '</span></div>' +
          '<h3>' +
          escapeHtml(item.title) +
          '</h3>' +
          '<p>' +
          escapeHtml(item.description) +
          '</p>' +
          '<div class="card-actions"><a href="' +
          escapeHtml(item.url) +
          '" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Open Link</a></div>';
        grid.insertBefore(card, grid.firstChild);
      });
  }

  function applyLiveFees() {
    const saved = readJsonStorage(FEE_KEY, null);
    if (!saved) return;

    const sem1Tuition = Number(saved.sem1Tuition || DEFAULT_BCA_FEE.sem1Tuition);
    const sem1Other = Number(saved.sem1Other || DEFAULT_BCA_FEE.sem1Other);
    const sem2Tuition = Number(saved.sem2Tuition || DEFAULT_BCA_FEE.sem2Tuition);
    const sem1Total = sem1Tuition + sem1Other;
    const annualTotal = sem1Total + sem2Tuition;

    const map = {
      'sem1-tuition': formatINR(sem1Tuition),
      'sem1-other': formatINR(sem1Other),
      'sem1-total': formatINR(sem1Total),
      'sem2-tuition': formatINR(sem2Tuition),
      'annual-total': formatINR(annualTotal),
      'kpi-pair': formatINR(sem1Total) + ' / ' + formatINR(annualTotal)
    };

    Object.keys(map).forEach(function (k) {
      document.querySelectorAll('[data-bca-fee="' + k + '"]').forEach(function (el) {
        el.textContent = map[k];
      });
    });
  }

  function applyAllLivePortalData() {
    clearInjectedNodes();
    applyLiveSiteSettings();
    applyLiveSubjectOverrides();
    applyLiveTimetable();
    applyLiveAnnouncements();
    applyLiveCustomNotes();
    applyLiveCustomLinks();
    applyLiveFees();
  }

  applyAllLivePortalData();

  // ========================================================================
  // 6. Sync Progress Across Sidebar, Dashboard Cards, and Overall KPI
  // ========================================================================

  function getSubjectDoneCount(key) {
    const state = readJsonStorage(getProgressStorageKey(key), {});
    return Object.keys(state).filter(function (k) {
      return Boolean(state[k]);
    }).length;
  }

  function syncAllProgressDisplays() {
    let totalDone = 0;
    let totalTopics = 0;

    Object.keys(SUBJECT_TOTALS).forEach(function (key) {
      const total = SUBJECT_TOTALS[key];
      const done = Math.min(getSubjectDoneCount(key), total);
      const pct = Math.round((done / total) * 100);
      totalDone += done;
      totalTopics += total;

      document.querySelectorAll('[data-sidebar-progress="' + key + '"]').forEach(function (el) {
        el.textContent = pct + '%';
      });

      document.querySelectorAll('[data-card-progress-bar="' + key + '"]').forEach(function (el) {
        el.style.width = pct + '%';
      });

      document.querySelectorAll('[data-card-progress-text="' + key + '"]').forEach(function (el) {
        el.textContent = done + ' / ' + total + ' topics (' + pct + '%)';
      });
    });

    const overallPct = totalTopics > 0 ? Math.round((totalDone / totalTopics) * 100) : 0;
    const overallValue = document.getElementById('overallProgressValue');
    const overallSub = document.getElementById('overallProgressSub');

    if (overallValue) overallValue.textContent = overallPct + '%';
    if (overallSub) overallSub.textContent = totalDone + ' of ' + totalTopics + ' topics covered';
  }

  // ========================================================================
  // 7. Subject Page Topic Checklists (Synced to SQLite)
  // ========================================================================

  const progressContainer = document.querySelector('[data-subject-key]');
  let reloadSubjectCheckboxes = null;

  if (progressContainer) {
    const subjectKey = progressContainer.dataset.subjectKey;
    const checkboxes = Array.from(progressContainer.querySelectorAll('.topic-item input[type="checkbox"]'));
    const progressText = document.getElementById('progressText');
    const progressFill = document.getElementById('progressFill');
    const resetBtn = document.getElementById('resetProgressBtn');

    let savedState = readJsonStorage(getProgressStorageKey(subjectKey), {});

    function updateSubjectUI() {
      const total = checkboxes.length;
      const done = checkboxes.filter(function (cb) {
        return cb.checked;
      }).length;
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;

      if (progressText) {
        progressText.textContent = done + ' of ' + total + ' topics covered (' + pct + '%)';
      }
      if (progressFill) {
        progressFill.style.width = pct + '%';
      }
      syncAllProgressDisplays();
    }

    reloadSubjectCheckboxes = function () {
      savedState = readJsonStorage(getProgressStorageKey(subjectKey), {});
      checkboxes.forEach(function (cb, idx) {
        const id = cb.dataset.topicId || String(idx);
        const checked = Boolean(savedState[id]);
        cb.checked = checked;
        cb.closest('.topic-item').classList.toggle('done', checked);
      });
      updateSubjectUI();
    };

    checkboxes.forEach(function (cb, idx) {
      const id = cb.dataset.topicId || String(idx);
      if (savedState[id]) {
        cb.checked = true;
        cb.closest('.topic-item').classList.add('done');
      }

      cb.addEventListener('change', function () {
        const storageKey = getProgressStorageKey(subjectKey);
        const item = cb.closest('.topic-item');
        if (cb.checked) {
          savedState[id] = true;
          item.classList.add('done');
        } else {
          delete savedState[id];
          item.classList.remove('done');
        }
        writeStorage(storageKey, JSON.stringify(savedState));
        updateSubjectUI();
        if (useDbBackend) {
          dbFetch('/api/progress', 'POST', {
            subjectKey: subjectKey,
            topicId: id,
            checked: cb.checked
          }).catch(function () {});
        }
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        const storageKey = getProgressStorageKey(subjectKey);
        savedState = {};
        checkboxes.forEach(function (cb) {
          cb.checked = false;
          cb.closest('.topic-item').classList.remove('done');
        });
        try {
          localStorage.removeItem(storageKey);
        } catch (e) {}
        updateSubjectUI();
        if (useDbBackend) {
          dbFetch('/api/progress', 'POST', { subjectKey: subjectKey, reset: true }).catch(function () {});
        }
      });
    }

    updateSubjectUI();
  } else {
    syncAllProgressDisplays();
  }

  // ========================================================================
  // 8. Notes Page Category Filter Tabs
  // ========================================================================

  const tabBtns = document.querySelectorAll('.tab-btn[data-tab-target]');
  if (tabBtns.length > 0) {
    tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.dataset.tabTarget;
        tabBtns.forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');

        document.querySelectorAll('.note-section-card').forEach(function (card) {
          const matches = target === 'all' || card.dataset.category === target;
          card.style.display = matches ? '' : 'none';
        });
      });
    });
  }

  // ========================================================================
  // 9. Fee Structure Table Filter & Search
  // ========================================================================

  const feeSearch = document.getElementById('feeSearch');
  const feeFilterBtns = document.querySelectorAll('.tab-btn[data-fee-filter]');
  const selfFinancingTable = document.getElementById('selfFinancingTable');
  const feeEmpty = document.getElementById('feeEmpty');

  if (selfFinancingTable) {
    let activeFeeGroup = 'all';

    function filterFeeRows() {
      const query = feeSearch ? feeSearch.value.trim().toLowerCase() : '';
      const rows = selfFinancingTable.querySelectorAll('tbody tr.fee-row');
      let visible = 0;

      rows.forEach(function (row) {
        const group = row.dataset.feeGroup || '';
        const groupMatch = activeFeeGroup === 'all' || group.split(' ').includes(activeFeeGroup);
        const textMatch = !query || row.textContent.toLowerCase().includes(query);
        const show = groupMatch && textMatch;
        row.style.display = show ? '' : 'none';
        if (show) visible++;
      });

      if (feeEmpty) {
        feeEmpty.hidden = visible > 0;
      }
    }

    if (feeSearch) {
      feeSearch.addEventListener('input', filterFeeRows);
    }

    feeFilterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeFeeGroup = btn.dataset.feeFilter || 'all';
        feeFilterBtns.forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        filterFeeRows();
      });
    });
  }

  // ========================================================================
  // 10. Login / Register / Profile Page Controller
  // ========================================================================

  const authCard = document.getElementById('authCard');
  const profileCard = document.getElementById('profileCard');
  let refreshAuthPageView = null;

  if (authCard && profileCard) {
    const authTabs = document.querySelectorAll('[data-auth-tab]');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const authMessage = document.getElementById('authMessage');
    const profileMessage = document.getElementById('profileMessage');
    const changePasswordForm = document.getElementById('changePasswordForm');
    const profileLogoutBtn = document.getElementById('profileLogoutBtn');

    function showFormMessage(el, text, type) {
      if (!el) return;
      el.textContent = text;
      el.className = 'form-message ' + type;
    }

    function clearFormMessage(el) {
      if (!el) return;
      el.textContent = '';
      el.className = 'form-message';
    }

    function switchAuthTab(tabName) {
      clearFormMessage(authMessage);
      authTabs.forEach(function (t) {
        t.classList.toggle('active', t.dataset.authTab === tabName);
      });
      if (loginForm) loginForm.hidden = tabName !== 'login';
      if (registerForm) registerForm.hidden = tabName !== 'register';
    }

    authTabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchAuthTab(btn.dataset.authTab);
      });
    });

    document.querySelectorAll('[data-switch-auth]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchAuthTab(btn.dataset.switchAuth);
      });
    });

    switchAuthTab('login');

    document.querySelectorAll('[data-toggle-pw]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = document.getElementById(btn.dataset.togglePw);
        if (!input) return;
        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        btn.textContent = isHidden ? 'Hide' : 'Show';
      });
    });

    refreshAuthPageView = function () {
      const session = getSession();
      if (session) {
        document.documentElement.removeAttribute('data-auth-view');
        authCard.hidden = true;
        profileCard.hidden = false;

        const nameEl = document.getElementById('profileName');
        const rollEl = document.getElementById('profileRoll');
        const emailEl = document.getElementById('profileEmail');
        const semEl = document.getElementById('profileSemester');
        const roleEl = document.getElementById('profileRole');
        const summaryEl = document.getElementById('profileProgressSummary');
        const adminShortcut = document.getElementById('profileAdminBtn');

        if (nameEl) nameEl.textContent = session.name;
        if (rollEl) rollEl.textContent = session.rollNo;
        if (emailEl) emailEl.textContent = session.email;
        if (semEl) semEl.textContent = session.semester;
        if (roleEl) roleEl.textContent = session.role === 'employee' ? 'Employee / Admin' : 'Student';
        if (adminShortcut) adminShortcut.hidden = session.role !== 'employee';

        if (summaryEl) {
          let done = 0;
          let total = 0;
          Object.keys(SUBJECT_TOTALS).forEach(function (k) {
            total += SUBJECT_TOTALS[k];
            done += Math.min(getSubjectDoneCount(k), SUBJECT_TOTALS[k]);
          });
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          summaryEl.textContent = done + ' / ' + total + ' topics covered (' + pct + '%)';
        }
      } else {
        document.documentElement.setAttribute('data-auth-view', 'login');
        authCard.hidden = false;
        profileCard.hidden = true;
      }
    };

    if (loginForm) {
      loginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        clearFormMessage(authMessage);
        if (dbReadyPromise) await dbReadyPromise;

        const identifier = document.getElementById('loginIdentifier').value.trim();
        const password = document.getElementById('loginPassword').value;
        const remember = document.getElementById('rememberMe').checked;

        if (!identifier || !password) {
          showFormMessage(authMessage, 'Please enter your email or roll/employee ID and password.', 'error');
          return;
        }

        if (useDbBackend) {
          try {
            const res = await dbFetch('/api/auth/login', 'POST', {
              identifier: identifier,
              password: password,
              remember: remember
            });
            setSession(res.user, remember);
            showFormMessage(authMessage, 'Signed in! Redirecting...', 'success');
            setTimeout(function () {
              window.location.href = getSafeNextUrl();
            }, 350);
          } catch (err) {
            showFormMessage(authMessage, err.message, 'error');
          }
          return;
        }

        await ensureDefaultEmployee();
        const lowerId = identifier.toLowerCase();
        const users = getUsers();
        const match = users.find(function (u) {
          return u.email.toLowerCase() === lowerId || u.rollNo.toLowerCase() === lowerId;
        });

        if (!match) {
          showFormMessage(authMessage, 'No account found with that email or ID.', 'error');
          return;
        }

        const enteredHash = await hashPassword(password);
        if (enteredHash !== match.passwordHash) {
          showFormMessage(authMessage, 'Incorrect password. Please try again.', 'error');
          return;
        }

        setSession(match, remember);
        showFormMessage(authMessage, 'Signed in! Redirecting...', 'success');
        setTimeout(function () {
          window.location.href = getSafeNextUrl();
        }, 400);
      });
    }

    if (registerForm) {
      registerForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        clearFormMessage(authMessage);
        if (dbReadyPromise) await dbReadyPromise;

        const name = document.getElementById('regName').value.trim();
        const rollNo = document.getElementById('regRoll').value.trim();
        const email = document.getElementById('regEmail').value.trim().toLowerCase();
        const semester = document.getElementById('regSemester').value;
        const password = document.getElementById('regPassword').value;
        const confirm = document.getElementById('regConfirmPassword').value;

        if (!name || !rollNo || !email || !password) {
          showFormMessage(authMessage, 'Please fill in all required fields.', 'error');
          return;
        }
        if (password.length < 6) {
          showFormMessage(authMessage, 'Password must be at least 6 characters long.', 'error');
          return;
        }
        if (password !== confirm) {
          showFormMessage(authMessage, 'Passwords do not match.', 'error');
          return;
        }

        if (useDbBackend) {
          try {
            const res = await dbFetch('/api/auth/register', 'POST', {
              name: name,
              rollNo: rollNo,
              email: email,
              semester: semester,
              password: password
            });
            setSession(res.user, true);
            showFormMessage(authMessage, 'Account created in database! Redirecting...', 'success');
            setTimeout(function () {
              window.location.href = getSafeNextUrl();
            }, 350);
          } catch (err) {
            showFormMessage(authMessage, err.message, 'error');
          }
          return;
        }

        const users = getUsers();
        const duplicate = users.some(function (u) {
          return u.email.toLowerCase() === email || u.rollNo.toLowerCase() === rollNo.toLowerCase();
        });

        if (duplicate) {
          showFormMessage(authMessage, 'An account with this email or roll number already exists.', 'error');
          return;
        }

        const passwordHash = await hashPassword(password);
        const newUser = {
          id: 'u_' + Date.now().toString(36),
          name: name,
          rollNo: rollNo,
          email: email,
          semester: semester,
          role: 'student',
          passwordHash: passwordHash,
          createdAt: new Date().toISOString()
        };

        users.push(newUser);
        saveUsers(users);
        setSession(newUser, true);
        showFormMessage(authMessage, 'Account created! Redirecting...', 'success');
        setTimeout(function () {
          window.location.href = getSafeNextUrl();
        }, 400);
      });
    }

    if (changePasswordForm) {
      changePasswordForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        clearFormMessage(profileMessage);

        const session = getSession();
        if (!session) return;

        const currentPw = document.getElementById('currentPassword').value;
        const newPw = document.getElementById('newPassword').value;

        if (newPw.length < 6) {
          showFormMessage(profileMessage, 'New password must be at least 6 characters.', 'error');
          return;
        }

        if (useDbBackend) {
          try {
            await dbFetch('/api/auth/change-password', 'POST', {
              currentPassword: currentPw,
              newPassword: newPw
            });
            changePasswordForm.reset();
            showFormMessage(profileMessage, 'Password updated in database.', 'success');
          } catch (err) {
            showFormMessage(profileMessage, err.message, 'error');
          }
          return;
        }

        const users = getUsers();
        const idx = users.findIndex(function (u) {
          return u.id === session.userId;
        });

        if (idx === -1) return;

        const currentHash = await hashPassword(currentPw);
        if (currentHash !== users[idx].passwordHash) {
          showFormMessage(profileMessage, 'Current password is incorrect.', 'error');
          return;
        }

        users[idx].passwordHash = await hashPassword(newPw);
        saveUsers(users);
        changePasswordForm.reset();
        showFormMessage(profileMessage, 'Password updated successfully.', 'success');
      });
    }

    if (profileLogoutBtn) {
      profileLogoutBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/auth/logout', 'POST', {}).catch(function () {});
        }
        clearSession();
        renderAuthControls();
        syncAllProgressDisplays();
        refreshAuthPageView();
      });
    }

    refreshAuthPageView();
  }

  // ========================================================================
  // 11. Unit-by-Unit Notes Drawer & Unit 1–4 Switcher (Subject Pages)
  // ========================================================================

  const toggleUnitNotesBtn = document.getElementById('toggleUnitNotesBtn');
  const unitNotesContainer = document.getElementById('unitNotesContainer');

  if (toggleUnitNotesBtn && unitNotesContainer) {
    const unitTabBtns = Array.from(unitNotesContainer.querySelectorAll('.tab-btn[data-unit-tab]'));
    const unitCards = Array.from(unitNotesContainer.querySelectorAll('.study-note-card[data-unit]'));
    const notesGrid = unitNotesContainer.querySelector('.study-notes-grid');
    const prevUnitBtn = document.getElementById('prevUnitBtn');
    const nextUnitBtn = document.getElementById('nextUnitBtn');
    let currentUnit = '1';

    function selectUnit(unitVal) {
      currentUnit = String(unitVal);
      unitTabBtns.forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.unitTab === currentUnit);
      });

      unitCards.forEach(function (card) {
        const show = currentUnit === 'all' || card.dataset.unit === currentUnit;
        card.style.display = show ? '' : 'none';
      });

      if (notesGrid) {
        notesGrid.classList.toggle('single-unit', currentUnit !== 'all');
      }

      if (prevUnitBtn && nextUnitBtn) {
        if (currentUnit === 'all') {
          prevUnitBtn.style.visibility = 'hidden';
          nextUnitBtn.style.visibility = 'hidden';
        } else {
          const num = parseInt(currentUnit, 10);
          prevUnitBtn.style.visibility = num > 1 ? 'visible' : 'hidden';
          nextUnitBtn.style.visibility = num < 4 ? 'visible' : 'hidden';
          if (num > 1) prevUnitBtn.textContent = '← Unit ' + (num - 1);
          if (num < 4) nextUnitBtn.textContent = 'Unit ' + (num + 1) + ' →';
        }
      }
    }

    function openNotesDrawer(unitVal) {
      unitNotesContainer.hidden = false;
      toggleUnitNotesBtn.textContent = 'Hide Unit Notes';
      toggleUnitNotesBtn.setAttribute('aria-expanded', 'true');
      selectUnit(unitVal || currentUnit || '1');
    }

    function closeNotesDrawer() {
      unitNotesContainer.hidden = true;
      toggleUnitNotesBtn.textContent = 'Open Unit-by-Unit Notes (Unit 1–4)';
      toggleUnitNotesBtn.setAttribute('aria-expanded', 'false');
    }

    toggleUnitNotesBtn.addEventListener('click', function () {
      if (unitNotesContainer.hidden) {
        openNotesDrawer(currentUnit);
      } else {
        closeNotesDrawer();
      }
    });

    unitTabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectUnit(btn.dataset.unitTab);
      });
    });

    if (prevUnitBtn) {
      prevUnitBtn.addEventListener('click', function () {
        const num = parseInt(currentUnit, 10);
        if (num > 1) selectUnit(String(num - 1));
      });
    }

    if (nextUnitBtn) {
      nextUnitBtn.addEventListener('click', function () {
        const num = parseInt(currentUnit, 10);
        if (num < 4) selectUnit(String(num + 1));
      });
    }

    document.querySelectorAll('a[href="#study-notes"]').forEach(function (link) {
      link.addEventListener('click', function () {
        openNotesDrawer(currentUnit);
      });
    });

    if (window.location.hash === '#study-notes') {
      openNotesDrawer('1');
    }
  }

  // ========================================================================
  // 12. Full Website Admin Panel Controller (admin.html)
  // ========================================================================

  const adminWorkspace = document.getElementById('adminWorkspace');
  let refreshAdminWorkspace = null;

  if (adminWorkspace) {
    const adminTabBtns = adminWorkspace.querySelectorAll('[data-admin-tab]');
    const adminPanels = adminWorkspace.querySelectorAll('.admin-tab-panel');
    const adminStatusMsg = document.getElementById('adminStatusMsg');

    function notifyAdmin(text, type) {
      if (!adminStatusMsg) return;
      adminStatusMsg.textContent = text;
      adminStatusMsg.className = 'form-message ' + (type || 'success');
      setTimeout(function () {
        adminStatusMsg.className = 'form-message';
      }, 3400);
    }

    function updateAdminKpis(usersCountOverride) {
      const users = getUsers();
      const anns = readJsonStorage(ANNOUNCEMENTS_KEY, []);
      const notes = readJsonStorage(NOTES_KEY, []);
      const links = readJsonStorage(LINKS_KEY, []);

      const uEl = document.getElementById('adminUsersCount');
      const aEl = document.getElementById('adminAnnouncementsCount');
      const nEl = document.getElementById('adminNotesCount');
      const lEl = document.getElementById('adminLinksCount');

      if (uEl) uEl.textContent = String(usersCountOverride !== undefined ? usersCountOverride : users.length);
      if (aEl) aEl.textContent = String(anns.length);
      if (nEl) nEl.textContent = String(notes.length);
      if (lEl) lEl.textContent = String(links.length);
    }

    adminTabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.dataset.adminTab;
        adminTabBtns.forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        adminPanels.forEach(function (p) {
          p.hidden = p.dataset.adminPanel !== target;
        });
      });
    });

    // --- 1. Site Settings & Branding ---
    const siteSettingsForm = document.getElementById('adminSiteSettingsForm');
    const resetSiteSettingsBtn = document.getElementById('resetSiteSettingsBtn');

    function populateSiteSettingsForm() {
      const saved = readJsonStorage(SITE_SETTINGS_KEY, DEFAULT_SITE_SETTINGS);
      const s = Object.assign({}, DEFAULT_SITE_SETTINGS, saved);
      if (document.getElementById('setBrandName')) document.getElementById('setBrandName').value = s.brandName;
      if (document.getElementById('setBrandMark')) document.getElementById('setBrandMark').value = s.brandMark;
      if (document.getElementById('setDashTitle')) document.getElementById('setDashTitle').value = s.dashboardTitle;
      if (document.getElementById('setDashSubtitle')) document.getElementById('setDashSubtitle').value = s.dashboardSubtitle;
      if (document.getElementById('setFooterLeft')) document.getElementById('setFooterLeft').value = s.footerLeft;
      if (document.getElementById('setFooterRight')) document.getElementById('setFooterRight').value = s.footerRight;
    }

    if (siteSettingsForm) {
      siteSettingsForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const next = {
          brandName: document.getElementById('setBrandName').value.trim() || DEFAULT_SITE_SETTINGS.brandName,
          brandMark: document.getElementById('setBrandMark').value.trim() || DEFAULT_SITE_SETTINGS.brandMark,
          dashboardTitle: document.getElementById('setDashTitle').value.trim() || DEFAULT_SITE_SETTINGS.dashboardTitle,
          dashboardSubtitle: document.getElementById('setDashSubtitle').value.trim() || DEFAULT_SITE_SETTINGS.dashboardSubtitle,
          footerLeft: document.getElementById('setFooterLeft').value.trim() || DEFAULT_SITE_SETTINGS.footerLeft,
          footerRight: document.getElementById('setFooterRight').value.trim() || DEFAULT_SITE_SETTINGS.footerRight
        };
        if (useDbBackend) {
          await dbFetch('/api/admin/settings', 'PUT', next).catch(function () {});
        }
        writeStorage(SITE_SETTINGS_KEY, JSON.stringify(next));
        applyAllLivePortalData();
        notifyAdmin('Site branding, title, and footer updated.');
      });
    }

    if (resetSiteSettingsBtn) {
      resetSiteSettingsBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/admin/settings', 'DELETE').catch(function () {});
        }
        try {
          localStorage.removeItem(SITE_SETTINGS_KEY);
        } catch (e) {}
        populateSiteSettingsForm();
        applyAllLivePortalData();
        notifyAdmin('Site branding reset to defaults.');
      });
    }

    // --- 2. Subjects & Unit Notes Editor ---
    const subjectEditForm = document.getElementById('adminSubjectEditForm');
    const editSubjSelect = document.getElementById('editSubjKey');
    const editUnitSelect = document.getElementById('editUnitNum');
    const resetSubjectsBtn = document.getElementById('resetSubjectsBtn');

    function populateSubjectEditor() {
      if (!editSubjSelect || !editUnitSelect) return;
      const key = editSubjSelect.value;
      const unitNum = editUnitSelect.value;

      const subjects = readJsonStorage(SUBJECTS_KEY, DEFAULT_SUBJECTS);
      const info = subjects[key] || DEFAULT_SUBJECTS[key];

      document.getElementById('editSubjTitle').value = info.title;
      document.getElementById('editSubjCode').value = info.code;
      document.getElementById('editSubjDesc').value = info.description;

      const unitNotes = readJsonStorage(UNIT_NOTES_OVERRIDE_KEY, {});
      const entry = (unitNotes[key] && unitNotes[key][unitNum]) || {};
      document.getElementById('editUnitHeading').value = entry.heading || '';
      document.getElementById('editUnitBody').value = entry.rawText || '';
    }

    if (editSubjSelect) editSubjSelect.addEventListener('change', populateSubjectEditor);
    if (editUnitSelect) editUnitSelect.addEventListener('change', populateSubjectEditor);

    if (subjectEditForm) {
      subjectEditForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const key = editSubjSelect.value;
        const unitNum = editUnitSelect.value;
        const title = document.getElementById('editSubjTitle').value.trim() || DEFAULT_SUBJECTS[key].title;
        const code = document.getElementById('editSubjCode').value.trim() || DEFAULT_SUBJECTS[key].code;
        const description = document.getElementById('editSubjDesc').value.trim() || DEFAULT_SUBJECTS[key].description;
        const heading = document.getElementById('editUnitHeading').value.trim();
        const rawText = document.getElementById('editUnitBody').value.trim();

        if (useDbBackend) {
          await dbFetch('/api/admin/subject', 'PUT', {
            subjectKey: key,
            title: title,
            code: code,
            description: description,
            unitNum: unitNum,
            unitHeading: heading,
            unitBody: rawText
          }).catch(function () {});
        }

        const subjects = readJsonStorage(SUBJECTS_KEY, Object.assign({}, DEFAULT_SUBJECTS));
        subjects[key] = { title: title, code: code, description: description };
        writeStorage(SUBJECTS_KEY, JSON.stringify(subjects));

        if (heading || rawText) {
          const unitNotes = readJsonStorage(UNIT_NOTES_OVERRIDE_KEY, {});
          if (!unitNotes[key]) unitNotes[key] = {};
          const lines = rawText
            ? rawText
                .split('\n')
                .map(function (l) {
                  return l.trim();
                })
                .filter(Boolean)
            : [];
          const bodyHtml = lines.length
            ? '<ul>' +
              lines
                .map(function (l) {
                  return '<li>' + escapeHtml(l) + '</li>';
                })
                .join('') +
              '</ul>'
            : '';
          unitNotes[key][unitNum] = { heading: heading, rawText: rawText, bodyHtml: bodyHtml };
          writeStorage(UNIT_NOTES_OVERRIDE_KEY, JSON.stringify(unitNotes));
        }

        notifyAdmin('Updated ' + key + ' metadata & Unit ' + unitNum + ' notes.');
      });
    }

    if (resetSubjectsBtn) {
      resetSubjectsBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/admin/subjects', 'DELETE').catch(function () {});
        }
        try {
          localStorage.removeItem(SUBJECTS_KEY);
          localStorage.removeItem(UNIT_NOTES_OVERRIDE_KEY);
        } catch (e) {}
        populateSubjectEditor();
        notifyAdmin('All subject titles and unit notes reset to defaults.');
      });
    }

    // --- 3. Announcements CRUD + Hide Defaults Toggle ---
    const annForm = document.getElementById('adminAnnouncementForm');
    const annListEl = document.getElementById('adminAnnouncementsList');
    const hideDefaultAnnToggle = document.getElementById('hideDefaultAnnToggle');

    if (hideDefaultAnnToggle) {
      hideDefaultAnnToggle.checked = readStorage(HIDE_DEFAULT_ANN_KEY, 'false') === 'true';
      hideDefaultAnnToggle.addEventListener('change', async function () {
        writeStorage(HIDE_DEFAULT_ANN_KEY, String(hideDefaultAnnToggle.checked));
        if (useDbBackend) {
          await dbFetch('/api/admin/announcements/defaults', 'PUT', {
            hideDefaultAnn: hideDefaultAnnToggle.checked
          }).catch(function () {});
        }
        notifyAdmin(
          hideDefaultAnnToggle.checked
            ? 'Default announcements hidden across portal.'
            : 'Default announcements restored.'
        );
      });
    }

    function renderAdminAnnouncements() {
      if (!annListEl) return;
      const items = readJsonStorage(ANNOUNCEMENTS_KEY, []);
      annListEl.innerHTML = '';

      if (items.length === 0) {
        annListEl.innerHTML = '<li class="notice-item"><p>No custom announcements added yet.</p></li>';
        return;
      }

      items
        .slice()
        .reverse()
        .forEach(function (item) {
          const li = document.createElement('li');
          li.className = 'notice-item';
          li.innerHTML =
            '<div class="card-top"><span class="badge">' +
            escapeHtml(item.category + (item.date ? ' • ' + item.date : '')) +
            '</span><button type="button" class="btn btn-danger btn-sm">Delete</button></div>' +
            '<h3>' +
            escapeHtml(item.title) +
            '</h3><p>' +
            escapeHtml(item.message) +
            '</p>';
          li.querySelector('button').addEventListener('click', async function () {
            if (useDbBackend && item.dbId) {
              await dbFetch('/api/admin/announcements/' + item.dbId, 'DELETE').catch(function () {});
            }
            const next = readJsonStorage(ANNOUNCEMENTS_KEY, []).filter(function (x) {
              return x.id !== item.id;
            });
            writeStorage(ANNOUNCEMENTS_KEY, JSON.stringify(next));
            renderAdminAnnouncements();
            updateAdminKpis();
            notifyAdmin('Announcement deleted.');
          });
          annListEl.appendChild(li);
        });
    }

    if (annForm) {
      annForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const category = document.getElementById('annCategory').value;
        const title = document.getElementById('annTitle').value.trim();
        const message = document.getElementById('annMessage').value.trim();
        if (!title || !message) {
          notifyAdmin('Please enter announcement title and message.', 'error');
          return;
        }
        const items = readJsonStorage(ANNOUNCEMENTS_KEY, []);
        if (useDbBackend) {
          try {
            const res = await dbFetch('/api/admin/announcements', 'POST', {
              category: category,
              title: title,
              message: message
            });
            items.push({ id: res.id, dbId: res.dbId, category: category, title: title, message: message, date: res.date });
          } catch (err) {
            notifyAdmin(err.message, 'error');
            return;
          }
        } else {
          items.push({
            id: 'ann_' + Date.now(),
            category: category,
            title: title,
            message: message,
            date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
          });
        }
        writeStorage(ANNOUNCEMENTS_KEY, JSON.stringify(items));
        annForm.reset();
        renderAdminAnnouncements();
        updateAdminKpis();
        notifyAdmin('Announcement published to Dashboard & Resources.');
      });
    }

    // --- 4. Timetable Editor ---
    const adminTimetableBody = document.getElementById('adminTimetableBody');
    const adminTimetablePdf = document.getElementById('adminTimetablePdf');
    const addTimetableRowBtn = document.getElementById('addTimetableRowBtn');
    const saveTimetableBtn = document.getElementById('saveTimetableBtn');
    const resetTimetableBtn = document.getElementById('resetTimetableBtn');

    function renderAdminTimetable() {
      if (!adminTimetableBody) return;
      const saved = readJsonStorage(TIMETABLE_KEY, null);
      const data = saved && Array.isArray(saved.rows) && saved.rows.length > 0 ? saved : DEFAULT_TIMETABLE;
      if (adminTimetablePdf) adminTimetablePdf.value = data.pdfUrl || DEFAULT_TIMETABLE.pdfUrl;

      adminTimetableBody.innerHTML = '';
      data.rows.forEach(function (row) {
        appendTimetableEditorRow(row);
      });
    }

    function appendTimetableEditorRow(row) {
      const tr = document.createElement('tr');
      const fields = ['time', 'mon', 'tue', 'wed', 'thu', 'fri'];
      fields.forEach(function (f) {
        const td = document.createElement('td');
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'table-input';
        input.dataset.col = f;
        input.value = row[f] || '';
        td.appendChild(input);
        tr.appendChild(td);
      });
      const actionTd = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', function () {
        tr.remove();
      });
      actionTd.appendChild(delBtn);
      tr.appendChild(actionTd);
      adminTimetableBody.appendChild(tr);
    }

    if (addTimetableRowBtn) {
      addTimetableRowBtn.addEventListener('click', function () {
        appendTimetableEditorRow({ time: '12:00–1:00', mon: 'Lab', tue: 'Lab', wed: 'Lab', thu: 'Lab', fri: 'Lab' });
      });
    }

    if (saveTimetableBtn) {
      saveTimetableBtn.addEventListener('click', async function () {
        const rows = [];
        adminTimetableBody.querySelectorAll('tr').forEach(function (tr) {
          const obj = {};
          tr.querySelectorAll('input[data-col]').forEach(function (inp) {
            obj[inp.dataset.col] = inp.value.trim();
          });
          if (obj.time) rows.push(obj);
        });
        const payload = {
          pdfUrl: (adminTimetablePdf && adminTimetablePdf.value.trim()) || DEFAULT_TIMETABLE.pdfUrl,
          rows: rows
        };
        if (useDbBackend) {
          await dbFetch('/api/admin/timetable', 'PUT', payload).catch(function () {});
        }
        writeStorage(TIMETABLE_KEY, JSON.stringify(payload));
        notifyAdmin('Timetable updated across Dashboard and Timetable page.');
      });
    }

    if (resetTimetableBtn) {
      resetTimetableBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/admin/timetable', 'DELETE').catch(function () {});
        }
        try {
          localStorage.removeItem(TIMETABLE_KEY);
        } catch (e) {}
        renderAdminTimetable();
        notifyAdmin('Timetable reset to default schedule.');
      });
    }

    // --- 5. Study Notes Manager ---
    const noteForm = document.getElementById('adminNoteForm');
    const adminNotesList = document.getElementById('adminNotesList');

    function renderAdminNotes() {
      if (!adminNotesList) return;
      const notes = readJsonStorage(NOTES_KEY, []);
      adminNotesList.innerHTML = '';

      if (notes.length === 0) {
        adminNotesList.innerHTML = '<li class="notice-item"><p>No staff study notes added yet.</p></li>';
        return;
      }

      notes
        .slice()
        .reverse()
        .forEach(function (n) {
          const li = document.createElement('li');
          li.className = 'notice-item';
          li.innerHTML =
            '<div class="card-top"><span class="badge">' +
            escapeHtml(SUBJECT_LABELS[n.subject] || n.subject) +
            '</span><button type="button" class="btn btn-danger btn-sm">Delete</button></div>' +
            '<h3>' +
            escapeHtml(n.title) +
            '</h3><p>' +
            escapeHtml(n.summary) +
            '</p>' +
            (n.link ? '<p class="card-meta">Link: ' + escapeHtml(n.link) + '</p>' : '');
          li.querySelector('button').addEventListener('click', async function () {
            if (useDbBackend && n.dbId) {
              await dbFetch('/api/admin/notes/' + n.dbId, 'DELETE').catch(function () {});
            }
            const next = readJsonStorage(NOTES_KEY, []).filter(function (x) {
              return x.id !== n.id;
            });
            writeStorage(NOTES_KEY, JSON.stringify(next));
            renderAdminNotes();
            updateAdminKpis();
            notifyAdmin('Study note removed.');
          });
          adminNotesList.appendChild(li);
        });
    }

    if (noteForm) {
      noteForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const subject = document.getElementById('noteSubject').value;
        const title = document.getElementById('noteTitle').value.trim();
        const summary = document.getElementById('noteSummary').value.trim();
        const link = document.getElementById('noteLink').value.trim();

        if (!title || !summary) {
          notifyAdmin('Please enter note title and summary.', 'error');
          return;
        }
        const notes = readJsonStorage(NOTES_KEY, []);
        if (useDbBackend) {
          try {
            const res = await dbFetch('/api/admin/notes', 'POST', {
              subject: subject,
              title: title,
              summary: summary,
              link: link
            });
            notes.push({ id: res.id, dbId: res.dbId, subject: subject, title: title, summary: summary, link: link });
          } catch (err) {
            notifyAdmin(err.message, 'error');
            return;
          }
        } else {
          notes.push({
            id: 'note_' + Date.now(),
            subject: subject,
            title: title,
            summary: summary,
            link: link,
            createdAt: new Date().toISOString()
          });
        }
        writeStorage(NOTES_KEY, JSON.stringify(notes));
        noteForm.reset();
        renderAdminNotes();
        updateAdminKpis();
        notifyAdmin('Study note added to Notes & subject page.');
      });
    }

    // --- 6. Resources & Links Manager ---
    const linkForm = document.getElementById('adminLinkForm');
    const adminLinksList = document.getElementById('adminLinksList');

    function renderAdminLinks() {
      if (!adminLinksList) return;
      const links = readJsonStorage(LINKS_KEY, []);
      adminLinksList.innerHTML = '';

      if (links.length === 0) {
        adminLinksList.innerHTML = '<li class="notice-item"><p>No custom links added yet.</p></li>';
        return;
      }

      links
        .slice()
        .reverse()
        .forEach(function (item) {
          const li = document.createElement('li');
          li.className = 'notice-item';
          li.innerHTML =
            '<div class="card-top"><span class="badge">' +
            escapeHtml(item.category) +
            '</span><button type="button" class="btn btn-danger btn-sm">Delete</button></div>' +
            '<h3>' +
            escapeHtml(item.title) +
            '</h3><p>' +
            escapeHtml(item.description) +
            '</p><p class="card-meta">' +
            escapeHtml(item.url) +
            '</p>';
          li.querySelector('button').addEventListener('click', async function () {
            if (useDbBackend && item.dbId) {
              await dbFetch('/api/admin/links/' + item.dbId, 'DELETE').catch(function () {});
            }
            const next = readJsonStorage(LINKS_KEY, []).filter(function (x) {
              return x.id !== item.id;
            });
            writeStorage(LINKS_KEY, JSON.stringify(next));
            renderAdminLinks();
            updateAdminKpis();
            notifyAdmin('Link removed.');
          });
          adminLinksList.appendChild(li);
        });
    }

    if (linkForm) {
      linkForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const category = document.getElementById('linkCategory').value.trim() || 'Official Link';
        const title = document.getElementById('linkTitle').value.trim();
        const description = document.getElementById('linkDesc').value.trim();
        const url = document.getElementById('linkUrl').value.trim();

        if (!title || !url) {
          notifyAdmin('Please enter link title and URL.', 'error');
          return;
        }
        const links = readJsonStorage(LINKS_KEY, []);
        if (useDbBackend) {
          try {
            const res = await dbFetch('/api/admin/links', 'POST', {
              category: category,
              title: title,
              description: description,
              url: url
            });
            links.push({ id: res.id, dbId: res.dbId, category: category, title: title, description: description, url: url });
          } catch (err) {
            notifyAdmin(err.message, 'error');
            return;
          }
        } else {
          links.push({ id: 'lnk_' + Date.now(), category: category, title: title, description: description, url: url });
        }
        writeStorage(LINKS_KEY, JSON.stringify(links));
        linkForm.reset();
        renderAdminLinks();
        updateAdminKpis();
        notifyAdmin('Resource link published to Resources page.');
      });
    }

    // --- 7. Fee Structure Control ---
    const feeForm = document.getElementById('adminFeeForm');
    const resetFeeBtn = document.getElementById('resetFeeBtn');

    function populateFeeForm() {
      const saved = readJsonStorage(FEE_KEY, DEFAULT_BCA_FEE);
      const s1t = document.getElementById('feeSem1Tuition');
      const s1o = document.getElementById('feeSem1Other');
      const s2t = document.getElementById('feeSem2Tuition');
      if (s1t) s1t.value = saved.sem1Tuition;
      if (s1o) s1o.value = saved.sem1Other;
      if (s2t) s2t.value = saved.sem2Tuition;
    }

    if (feeForm) {
      feeForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const sem1Tuition = Number(document.getElementById('feeSem1Tuition').value);
        const sem1Other = Number(document.getElementById('feeSem1Other').value);
        const sem2Tuition = Number(document.getElementById('feeSem2Tuition').value);

        if (sem1Tuition < 0 || sem1Other < 0 || sem2Tuition < 0) {
          notifyAdmin('Fee amounts must be zero or positive.', 'error');
          return;
        }

        const payload = { sem1Tuition: sem1Tuition, sem1Other: sem1Other, sem2Tuition: sem2Tuition };
        if (useDbBackend) {
          await dbFetch('/api/admin/fees', 'PUT', payload).catch(function () {});
        }
        writeStorage(FEE_KEY, JSON.stringify(payload));
        applyLiveFees();
        notifyAdmin('BCA Fee Structure updated on Dashboard and Fee Structure page.');
      });
    }

    if (resetFeeBtn) {
      resetFeeBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/admin/fees', 'DELETE').catch(function () {});
        }
        try {
          localStorage.removeItem(FEE_KEY);
          localStorage.removeItem(ALL_FEES_KEY);
        } catch (e) {}
        populateFeeForm();
        notifyAdmin('Fee Structure reset to 2026–27 default values.');
      });
    }

    // --- 8. Users & Employees Control ---
    const addUserForm = document.getElementById('adminAddUserForm');
    const adminUsersBody = document.getElementById('adminUsersBody');

    async function renderAdminUsers() {
      if (!adminUsersBody) return;
      let users = getUsers();
      if (useDbBackend) {
        try {
          const res = await dbFetch('/api/admin/users', 'GET');
          users = res.users || [];
        } catch (e) {}
      }

      const currentSession = getSession();
      adminUsersBody.innerHTML = '';
      updateAdminKpis(users.length);

      users.forEach(function (u) {
        const uid = u.userId || u.id;
        const tr = document.createElement('tr');
        const isSelf = currentSession && currentSession.userId === uid;
        const roleLabel = u.role === 'employee' ? 'Employee' : 'Student';
        const roleBadge = u.role === 'employee' ? 'badge-warning' : 'badge';

        tr.innerHTML =
          '<td><strong>' +
          escapeHtml(u.name) +
          '</strong>' +
          (isSelf ? ' <span class="card-meta">(You)</span>' : '') +
          '</td>' +
          '<td>' +
          escapeHtml(u.rollNo) +
          '</td>' +
          '<td>' +
          escapeHtml(u.email) +
          '</td>' +
          '<td><span class="badge ' +
          roleBadge +
          '">' +
          roleLabel +
          '</span></td>' +
          '<td style="display:flex;gap:6px;flex-wrap:wrap;"></td>';

        const actionsCell = tr.lastElementChild;

        if (!isSelf) {
          const toggleRoleBtn = document.createElement('button');
          toggleRoleBtn.type = 'button';
          toggleRoleBtn.className = 'btn btn-outline btn-sm';
          toggleRoleBtn.textContent = u.role === 'employee' ? 'Make Student' : 'Make Employee';
          toggleRoleBtn.addEventListener('click', async function () {
            const nextRole = u.role === 'employee' ? 'student' : 'employee';
            if (useDbBackend) {
              await dbFetch('/api/admin/users/' + encodeURIComponent(uid) + '/role', 'PUT', { role: nextRole }).catch(function () {});
            } else {
              const list = getUsers();
              const idx = list.findIndex(function (x) {
                return x.id === uid;
              });
              if (idx !== -1) {
                list[idx].role = nextRole;
                saveUsers(list);
              }
            }
            await renderAdminUsers();
            notifyAdmin('Updated role for ' + u.name + '.');
          });

          const deleteBtn = document.createElement('button');
          deleteBtn.type = 'button';
          deleteBtn.className = 'btn btn-danger btn-sm';
          deleteBtn.textContent = 'Remove';
          deleteBtn.addEventListener('click', async function () {
            if (useDbBackend) {
              await dbFetch('/api/admin/users/' + encodeURIComponent(uid), 'DELETE').catch(function () {});
            } else {
              const next = getUsers().filter(function (x) {
                return x.id !== uid;
              });
              saveUsers(next);
            }
            await renderAdminUsers();
            notifyAdmin('Removed account ' + u.name + '.', 'error');
          });

          actionsCell.appendChild(toggleRoleBtn);
          actionsCell.appendChild(deleteBtn);
        } else {
          actionsCell.innerHTML = '<span class="card-meta">Active admin</span>';
        }

        adminUsersBody.appendChild(tr);
      });
    }

    if (addUserForm) {
      addUserForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const name = document.getElementById('admUserName').value.trim();
        const rollNo = document.getElementById('admUserId').value.trim();
        const email = document.getElementById('admUserEmail').value.trim().toLowerCase();
        const role = document.getElementById('admUserRole').value;
        const password = document.getElementById('admUserPassword').value;

        if (!name || !rollNo || !email || password.length < 6) {
          notifyAdmin('Fill all fields (password min. 6 characters).', 'error');
          return;
        }

        if (useDbBackend) {
          try {
            await dbFetch('/api/admin/users', 'POST', {
              name: name,
              rollNo: rollNo,
              email: email,
              role: role,
              password: password
            });
          } catch (err) {
            notifyAdmin(err.message, 'error');
            return;
          }
        } else {
          const users = getUsers();
          if (
            users.some(function (u) {
              return u.email.toLowerCase() === email || u.rollNo.toLowerCase() === rollNo.toLowerCase();
            })
          ) {
            notifyAdmin('Email or ID already exists.', 'error');
            return;
          }

          users.push({
            id: (role === 'employee' ? 'emp_' : 'u_') + Date.now().toString(36),
            name: name,
            rollNo: rollNo,
            email: email,
            semester: role === 'employee' ? 'Department Staff / Admin' : 'BCA 1st Semester (DCSA)',
            role: role,
            passwordHash: await hashPassword(password),
            createdAt: new Date().toISOString()
          });
          saveUsers(users);
        }

        addUserForm.reset();
        await renderAdminUsers();
        notifyAdmin('Created ' + role + ' account for ' + name + '.');
      });
    }

    // --- 9. Export / Import / Factory Reset ---
    const exportConfigBtn = document.getElementById('exportConfigBtn');
    const importConfigFile = document.getElementById('importConfigFile');
    const factoryResetBtn = document.getElementById('factoryResetBtn');

    const CONFIG_KEYS = [
      SITE_SETTINGS_KEY,
      SUBJECTS_KEY,
      UNIT_NOTES_OVERRIDE_KEY,
      ANNOUNCEMENTS_KEY,
      HIDE_DEFAULT_ANN_KEY,
      TIMETABLE_KEY,
      NOTES_KEY,
      LINKS_KEY,
      FEE_KEY,
      ALL_FEES_KEY
    ];

    if (exportConfigBtn) {
      exportConfigBtn.addEventListener('click', async function () {
        let bundle = {};
        if (useDbBackend) {
          bundle = await dbFetch('/api/admin/backup', 'GET').catch(function () {
            return {};
          });
        } else {
          CONFIG_KEYS.forEach(function (k) {
            const val = readStorage(k, null);
            if (val !== null) bundle[k] = val;
          });
        }
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'bca-dcsa-site-backup.json';
        a.click();
        URL.revokeObjectURL(url);
        notifyAdmin('Exported website configuration JSON.');
      });
    }

    if (importConfigFile) {
      importConfigFile.addEventListener('change', function () {
        const file = importConfigFile.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async function () {
          try {
            const parsed = JSON.parse(reader.result);
            if (useDbBackend) {
              await dbFetch('/api/admin/restore', 'POST', parsed);
            } else {
              CONFIG_KEYS.forEach(function (k) {
                if (Object.prototype.hasOwnProperty.call(parsed, k)) {
                  writeStorage(k, String(parsed[k]));
                }
              });
            }
            notifyAdmin('Backup imported! Reloading...');
            setTimeout(function () {
              window.location.reload();
            }, 600);
          } catch (e) {
            notifyAdmin('Invalid backup JSON file.', 'error');
          }
        };
        reader.readAsText(file);
      });
    }

    if (factoryResetBtn) {
      factoryResetBtn.addEventListener('click', async function () {
        if (useDbBackend) {
          await dbFetch('/api/admin/reset', 'POST', {}).catch(function () {});
        }
        CONFIG_KEYS.forEach(function (k) {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
        });
        notifyAdmin('All website customizations reset! Reloading...');
        setTimeout(function () {
          window.location.reload();
        }, 600);
      });
    }

    refreshAdminWorkspace = function () {
      populateSiteSettingsForm();
      populateSubjectEditor();
      if (hideDefaultAnnToggle) {
        hideDefaultAnnToggle.checked = readStorage(HIDE_DEFAULT_ANN_KEY, 'false') === 'true';
      }
      renderAdminAnnouncements();
      renderAdminTimetable();
      renderAdminNotes();
      renderAdminLinks();
      populateFeeForm();
      renderAdminUsers();
      updateAdminKpis();
    };

    refreshAdminWorkspace();
  }

  // ========================================================================
  // 13. SQLite Database Bootstrap & Sync
  // ========================================================================

  dbReadyPromise = (async function syncFromDatabase() {
    try {
      const data = await dbFetch('/api/bootstrap', 'GET');
      useDbBackend = true;

      if (data.siteSettings) writeStorage(SITE_SETTINGS_KEY, JSON.stringify(data.siteSettings));
      if (data.subjects) writeStorage(SUBJECTS_KEY, JSON.stringify(data.subjects));
      if (data.unitNotes) writeStorage(UNIT_NOTES_OVERRIDE_KEY, JSON.stringify(data.unitNotes));
      if (data.announcements) writeStorage(ANNOUNCEMENTS_KEY, JSON.stringify(data.announcements));
      writeStorage(HIDE_DEFAULT_ANN_KEY, String(Boolean(data.hideDefaultAnn)));
      if (data.timetable) writeStorage(TIMETABLE_KEY, JSON.stringify(data.timetable));
      if (data.customNotes) writeStorage(NOTES_KEY, JSON.stringify(data.customNotes));
      if (data.customLinks) writeStorage(LINKS_KEY, JSON.stringify(data.customLinks));
      if (data.fee) writeStorage(FEE_KEY, JSON.stringify(data.fee));

      // Keep client session & progress in sync with SQLite session
      if (data.user) {
        setSession(data.user, true);
        Object.keys(SUBJECT_TOTALS).forEach(function (subjKey) {
          const serverMap = (data.progress && data.progress[subjKey]) || {};
          writeStorage('bca-progress-' + data.user.userId + '-' + subjKey, JSON.stringify(serverMap));
        });
      } else if (getSession() && getCurrentFile() !== 'login.html') {
        clearSession();
        window.location.replace('login.html?next=' + encodeURIComponent(getCurrentFile()));
        return;
      }

      applyAllLivePortalData();
      renderAuthControls();
      if (reloadSubjectCheckboxes) reloadSubjectCheckboxes();
      else syncAllProgressDisplays();
      if (refreshAuthPageView) refreshAuthPageView();
      if (refreshAdminWorkspace) refreshAdminWorkspace();
    } catch (e) {
      useDbBackend = false;
    }
  })();

  // ========================================================================
  // 14. Back-to-Top Button
  // ========================================================================

  const backToTop = document.getElementById('backToTop');
  if (backToTop) {
    window.addEventListener('scroll', function () {
      if (window.scrollY > 300) {
        backToTop.classList.add('visible');
      } else {
        backToTop.classList.remove('visible');
      }
    });

    backToTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
})();
