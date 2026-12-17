/* ==========================================================================
   BCA First Semester Study Portal - Website Interactivity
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

  // 1. Theme Toggle
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = document.getElementById('themeIcon');
  const themeLabel = document.getElementById('themeLabel');

  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (themeIcon) themeIcon.textContent = '☀️';
      if (themeLabel) themeLabel.textContent = 'Light';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = '🌙';
      if (themeLabel) themeLabel.textContent = 'Dark';
    }
  }

  applyTheme(readStorage('bca-theme', 'light'));

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const next = isDark ? 'light' : 'dark';
      applyTheme(next);
      writeStorage('bca-theme', next);
    });
  }

  // 2. Mobile Sidebar Drawer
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

  // 3. Global Search Filter on Page Cards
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

  // 4. Timetable Day Highlight & Today KPI
  const timetableTable = document.getElementById('timetableTable');
  const todayLabel = document.getElementById('todayLabel');
  const todayScheduleValue = document.getElementById('todayScheduleValue');
  const todayScheduleSub = document.getElementById('todayScheduleSub');

  const now = new Date();
  const day = now.getDay();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  if (todayScheduleValue && todayScheduleSub) {
    if (day >= 1 && day <= 5) {
      todayScheduleValue.textContent = dayNames[day];
      todayScheduleSub.textContent = '9:00 BCA 1st • 10:00 CIL101 • 11:00 CIL102';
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

  // 5. Sync Progress Across Sidebar, Dashboard Cards, and Overall KPI
  function getSubjectDoneCount(key) {
    try {
      const state = JSON.parse(readStorage('bca-progress-' + key, '{}'));
      return Object.keys(state).filter(function (k) {
        return Boolean(state[k]);
      }).length;
    } catch (e) {
      return 0;
    }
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

  // 6. Subject Page Topic Checklists
  const progressContainer = document.querySelector('[data-subject-key]');
  if (progressContainer) {
    const subjectKey = progressContainer.dataset.subjectKey;
    const storageKey = 'bca-progress-' + subjectKey;
    const checkboxes = Array.from(progressContainer.querySelectorAll('.topic-item input[type="checkbox"]'));
    const progressText = document.getElementById('progressText');
    const progressFill = document.getElementById('progressFill');
    const resetBtn = document.getElementById('resetProgressBtn');

    let savedState = {};
    try {
      savedState = JSON.parse(readStorage(storageKey, '{}'));
    } catch (e) {
      savedState = {};
    }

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

    checkboxes.forEach(function (cb, idx) {
      const id = cb.dataset.topicId || String(idx);
      if (savedState[id]) {
        cb.checked = true;
        cb.closest('.topic-item').classList.add('done');
      }

      cb.addEventListener('change', function () {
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
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        savedState = {};
        checkboxes.forEach(function (cb) {
          cb.checked = false;
          cb.closest('.topic-item').classList.remove('done');
        });
        try {
          localStorage.removeItem(storageKey);
        } catch (e) {}
        updateSubjectUI();
      });
    }

    updateSubjectUI();
  } else {
    syncAllProgressDisplays();
  }

  // 7. Notes Page Category Filter Tabs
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

  // 8. Fee Structure Table Filter & Search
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

  // 9. Back-to-Top Button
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
