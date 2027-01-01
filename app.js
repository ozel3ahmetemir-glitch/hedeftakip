(function () {
  'use strict';

  const STORAGE_KEY = 'hedeftakip_data_v1';
  const BACKUP_STORAGE_KEY = 'hedeftakip_autobackup_v1';
  const DONUT_RADIUS = 88;
  const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
  const FX = window.HedefFX || {
    setSoundGetter() {},
    play() {},
    spawnRipple() {},
    launchConfetti() {}
  };
  const I18N = window.HedefI18N;
  const SYNC = window.HedefSync || null;
  const tr = (key, vars) => (I18N ? I18N.t(key, vars) : key);

  const TIMEFRAME_ORDER = ['daily', 'weekly', 'monthly', 'yearly'];
  const CATEGORY_CSS = {
    genel: 'cat-genel',
    is: 'cat-is',
    saglik: 'cat-saglik',
    kisisel: 'cat-kisisel',
    finans: 'cat-finans'
  };

  function getTimeframeMeta(tf) {
    return {
      name: tr(`tf_${tf}`),
      badge: tr(`tfBadge_${tf}`),
      placeholder: tr(`tfPlaceholder_${tf}`),
      recurringLabel: tr(`tfRec_${tf}`),
      unitShort: tr(`tfUnit_${tf}`),
      goTodayLabel: tr(`goToday_${tf}`)
    };
  }

  function getRecurrenceOptions(tf) {
    if (tf === 'daily') {
      return [
        { value: 'every', label: tr('rec_every_daily') },
        { value: 'weekdays', label: tr('rec_weekdays') },
        { value: 'weekends', label: tr('rec_weekends') },
        { value: 'custom_days', label: tr('rec_custom_days') }
      ];
    }
    if (tf === 'weekly') {
      return [
        { value: 'every', label: tr('rec_every_weekly') },
        { value: 'biweekly', label: tr('rec_biweekly') }
      ];
    }
    if (tf === 'monthly') {
      return [
        { value: 'every', label: tr('rec_every_monthly') },
        { value: 'quarterly', label: tr('rec_quarterly') }
      ];
    }
    return [{ value: 'every', label: tr('rec_every_yearly') }];
  }

  function getCategoryInfo(catKey) {
    const key = CATEGORY_CSS[catKey] ? catKey : 'genel';
    return { label: tr(`cat_${key}`), css: CATEGORY_CSS[key] };
  }

  // --- Tarih & Dönem Yardımcıları ---
  function makeNoonDate(year, monthIndex, day) {
    return new Date(year, monthIndex, day, 12, 0, 0, 0);
  }

  function todayNoon() {
    const now = new Date();
    return makeNoonDate(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function pad2(n) {
    return String(Math.floor(n)).padStart(2, '0');
  }

  function roundClean(num) {
    return Math.round(num * 1000) / 1000;
  }

  function formatFullDate(date) {
    const months = tr('months');
    const isEn = I18N && I18N.getLang() === 'en';
    return isEn
      ? `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
      : `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
  }

  function formatShortDate(date) {
    const monthsShort = tr('monthsShort');
    const isEn = I18N && I18N.getLang() === 'en';
    return isEn
      ? `${monthsShort[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
      : `${date.getDate()} ${monthsShort[date.getMonth()]} ${date.getFullYear()}`;
  }

  function getISOWeekInfo(date) {
    const d = makeNoonDate(date.getFullYear(), date.getMonth(), date.getDate());
    const dayNum = d.getDay() || 7;
    const monday = new Date(d);
    monday.setDate(d.getDate() - (dayNum - 1));

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const thursday = new Date(monday);
    thursday.setDate(monday.getDate() + 3);

    const isoYear = thursday.getFullYear();
    const yearStart = makeNoonDate(isoYear, 0, 1);
    const isoWeek = Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);

    return {
      isoYear,
      isoWeek,
      monday,
      sunday,
      key: `${isoYear}-W${pad2(isoWeek)}`
    };
  }

  function getPeriodKey(timeframe, date) {
    const y = date.getFullYear();
    const m = pad2(date.getMonth() + 1);
    const d = pad2(date.getDate());
    if (timeframe === 'daily') return `${y}-${m}-${d}`;
    if (timeframe === 'weekly') return getISOWeekInfo(date).key;
    if (timeframe === 'monthly') return `${y}-${m}`;
    return `${y}`;
  }

  function parsePeriodKeyToDate(timeframe, key) {
    if (!key) return todayNoon();
    if (timeframe === 'daily') {
      const [y, m, d] = key.split('-').map(Number);
      return makeNoonDate(y, (m || 1) - 1, d || 1);
    }
    if (timeframe === 'weekly') {
      const m = /^(\d{4})-W(\d{2})$/.exec(key);
      if (!m) return todayNoon();
      const isoYear = Number(m[1]);
      const isoWeek = Number(m[2]);
      const jan4 = makeNoonDate(isoYear, 0, 4);
      const jan4Day = jan4.getDay() || 7;
      const week1Monday = new Date(jan4);
      week1Monday.setDate(jan4.getDate() - (jan4Day - 1));
      week1Monday.setDate(week1Monday.getDate() + (isoWeek - 1) * 7);
      return week1Monday;
    }
    if (timeframe === 'monthly') {
      const [y, m] = key.split('-').map(Number);
      return makeNoonDate(y, (m || 1) - 1, 1);
    }
    return makeNoonDate(Number(key) || todayNoon().getFullYear(), 0, 1);
  }

  function shiftDate(timeframe, date, delta) {
    const d = makeNoonDate(date.getFullYear(), date.getMonth(), date.getDate());
    if (timeframe === 'daily') {
      d.setDate(d.getDate() + delta);
    } else if (timeframe === 'weekly') {
      d.setDate(d.getDate() + delta * 7);
    } else if (timeframe === 'monthly') {
      d.setDate(1);
      d.setMonth(d.getMonth() + delta);
    } else {
      d.setMonth(0, 1);
      d.setFullYear(d.getFullYear() + delta);
    }
    return d;
  }

  function formatPeriodDisplay(timeframe, date) {
    const nowKey = getPeriodKey(timeframe, todayNoon());
    const currentKey = getPeriodKey(timeframe, date);
    const isCurrent = nowKey === currentKey;
    const months = tr('months');
    const monthsShort = tr('monthsShort');
    const days = tr('days');
    const isEn = I18N && I18N.getLang() === 'en';

    if (timeframe === 'daily') {
      const label = `${formatFullDate(date)}, ${days[date.getDay()]}`;
      let sub = '';
      if (isCurrent) {
        sub = tr('today');
      } else {
        const diffDays = Math.round((date - todayNoon()) / 86400000);
        if (diffDays === -1) sub = tr('yesterday');
        else if (diffDays === 1) sub = tr('tomorrow');
        else if (diffDays < 0) sub = tr('daysAgo', { n: Math.abs(diffDays) });
        else sub = tr('daysLater', { n: diffDays });
      }
      return { label, sub, isCurrent };
    }

    if (timeframe === 'weekly') {
      const info = getISOWeekInfo(date);
      const m = info.monday;
      const s = info.sunday;
      let rangeText;
      if (m.getMonth() === s.getMonth() && m.getFullYear() === s.getFullYear()) {
        rangeText = isEn
          ? `${months[s.getMonth()]} ${m.getDate()}–${s.getDate()}, ${s.getFullYear()}`
          : `${m.getDate()} – ${s.getDate()} ${months[s.getMonth()]} ${s.getFullYear()}`;
      } else if (m.getFullYear() === s.getFullYear()) {
        rangeText = isEn
          ? `${monthsShort[m.getMonth()]} ${m.getDate()} – ${monthsShort[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()}`
          : `${m.getDate()} ${monthsShort[m.getMonth()]} – ${s.getDate()} ${monthsShort[s.getMonth()]} ${s.getFullYear()}`;
      } else {
        rangeText = isEn
          ? `${monthsShort[m.getMonth()]} ${m.getDate()}, ${m.getFullYear()} – ${monthsShort[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()}`
          : `${m.getDate()} ${monthsShort[m.getMonth()]} ${m.getFullYear()} – ${s.getDate()} ${monthsShort[s.getMonth()]} ${s.getFullYear()}`;
      }
      const label = tr('weekNumberTitle', { w: info.isoWeek, range: rangeText });
      const sub = isCurrent ? tr('thisWeek') : (currentKey < nowKey ? tr('pastWeek') : tr('nextWeek'));
      return { label, sub, isCurrent };
    }

    if (timeframe === 'monthly') {
      const label = `${months[date.getMonth()]} ${date.getFullYear()}`;
      const sub = isCurrent ? tr('thisMonth') : (currentKey < nowKey ? tr('pastMonth') : tr('nextMonth'));
      return { label, sub, isCurrent };
    }

    const label = tr('yearLabel', { y: date.getFullYear() });
    const sub = isCurrent ? tr('thisYear') : (currentKey < nowKey ? tr('pastYear') : tr('nextYear'));
    return { label, sub, isCurrent };
  }

  function sanitizeUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 300);
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`.slice(0, 300);
    return '';
  }

  function formatDurationHMS(totalSeconds) {
    const sec = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function formatCountdownDisplay(totalSeconds) {
    const sec = Math.max(0, Math.ceil(totalSeconds));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  }

  // --- Durum & Veri Yönetimi ---
  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `t_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function normalizeTask(t, index) {
    const validTf = new Set(TIMEFRAME_ORDER);
    const tf = validTf.has(t.timeframe) ? t.timeframe : 'daily';
    const type = t.type === 'numeric' ? 'numeric' : 'standard';
    const targetValue = Math.max(0.1, Number(t.targetValue) || 1);
    const stepValue = Math.max(0.1, Number(t.stepValue) || 1);
    return {
      id: typeof t.id === 'string' ? t.id : generateId(),
      timeframe: tf,
      title: String(t.title || '').trim().slice(0, 180),
      category: CATEGORY_CSS[t.category] ? t.category : 'genel',
      type,
      targetValue,
      stepValue,
      unit: typeof t.unit === 'string' ? t.unit.trim().slice(0, 16) : '',
      progress: t.progress && typeof t.progress === 'object' ? t.progress : {},
      subtasks: Array.isArray(t.subtasks)
        ? t.subtasks.filter((s) => s && typeof s.title === 'string').map((s) => ({
            id: typeof s.id === 'string' ? s.id : generateId(),
            title: s.title.trim().slice(0, 120)
          }))
        : [],
      subtaskCompletions: t.subtaskCompletions && typeof t.subtaskCompletions === 'object' ? t.subtaskCompletions : {},
      parentId: typeof t.parentId === 'string' && t.parentId ? t.parentId : null,
      recurring: Boolean(t.recurring),
      recurrenceRule: typeof t.recurrenceRule === 'string' ? t.recurrenceRule : 'every',
      customDays: Array.isArray(t.customDays) && t.customDays.length > 0 ? t.customDays : [1, 3, 5],
      periodKey: typeof t.periodKey === 'string' ? t.periodKey : getPeriodKey(tf, todayNoon()),
      endBeforePeriodKey: typeof t.endBeforePeriodKey === 'string' ? t.endBeforePeriodKey : null,
      excludedPeriods: Array.isArray(t.excludedPeriods) ? t.excludedPeriods : [],
      skippedPeriods: t.skippedPeriods && typeof t.skippedPeriods === 'object' ? t.skippedPeriods : {},
      completions: t.completions && typeof t.completions === 'object' ? t.completions : {},
      note: typeof t.note === 'string' ? t.note.trim().slice(0, 140) : '',
      url: sanitizeUrl(t.url),
      order: typeof t.order === 'number' ? t.order : index,
      createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now()
    };
  }

  function defaultFocusState() {
    return {
      mode: 'countdown',
      countdownDurationSec: 25 * 60,
      countdownRemainingSec: 25 * 60,
      countdownRunning: false,
      countdownEndAt: null,
      countdownLastSyncAt: null,
      linkedTaskId: '',
      dailyWork: {
        dateKey: getPeriodKey('daily', todayNoon()),
        accumulatedMs: 0,
        runningSince: null
      },
      workHistory: {}
    };
  }

  function defaultSessionState() {
    return {
      activeView: 'tracker',
      timeframe: 'daily',
      completedExpanded: true
    };
  }

  function parseStoredState(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : (raw && typeof raw === 'object' ? raw : {});
    const defFocus = defaultFocusState();
    const defSession = defaultSessionState();
    const rawFocus = parsed.focus && typeof parsed.focus === 'object' ? parsed.focus : {};
    const rawDailyWork = rawFocus.dailyWork && typeof rawFocus.dailyWork === 'object' ? rawFocus.dailyWork : {};
    const rawSession = parsed.session && typeof parsed.session === 'object' ? parsed.session : {};
    const validTf = new Set(TIMEFRAME_ORDER);
    return {
      version: 2,
      updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0,
      lang: parsed.lang === 'en' ? 'en' : 'tr',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      soundEnabled: parsed.soundEnabled !== false,
      settings: {
        enableParentLinking: parsed.settings ? parsed.settings.enableParentLinking !== false : true,
        groupCompleted: parsed.settings ? parsed.settings.groupCompleted !== false : true
      },
      session: {
        activeView: rawSession.activeView === 'focus' ? 'focus' : defSession.activeView,
        timeframe: validTf.has(rawSession.timeframe) ? rawSession.timeframe : defSession.timeframe,
        completedExpanded: rawSession.completedExpanded !== false
      },
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.map((t, i) => normalizeTask(t, i)).filter((t) => t.title) : [],
      focus: {
        mode: rawFocus.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
        countdownDurationSec: Math.max(1, Number(rawFocus.countdownDurationSec) || defFocus.countdownDurationSec),
        countdownRemainingSec: Math.max(0, Number(rawFocus.countdownRemainingSec ?? defFocus.countdownRemainingSec)),
        countdownRunning: Boolean(rawFocus.countdownRunning),
        countdownEndAt: typeof rawFocus.countdownEndAt === 'number' ? rawFocus.countdownEndAt : null,
        countdownLastSyncAt: typeof rawFocus.countdownLastSyncAt === 'number' ? rawFocus.countdownLastSyncAt : null,
        linkedTaskId: typeof rawFocus.linkedTaskId === 'string' ? rawFocus.linkedTaskId : '',
        dailyWork: {
          dateKey: typeof rawDailyWork.dateKey === 'string' ? rawDailyWork.dateKey : defFocus.dailyWork.dateKey,
          accumulatedMs: Math.max(0, Number(rawDailyWork.accumulatedMs) || 0),
          runningSince: typeof rawDailyWork.runningSince === 'number' ? rawDailyWork.runningSince : null
        },
        workHistory: rawFocus.workHistory && typeof rawFocus.workHistory === 'object' ? rawFocus.workHistory : {}
      }
    };
  }

  function loadState() {
    const emptyDefault = {
      version: 2,
      updatedAt: 0,
      lang: 'tr',
      theme: 'dark',
      soundEnabled: true,
      settings: { enableParentLinking: true, groupCompleted: true },
      session: defaultSessionState(),
      tasks: [],
      focus: defaultFocusState()
    };
    const keys = [STORAGE_KEY, BACKUP_STORAGE_KEY];
    for (let i = 0; i < keys.length; i++) {
      try {
        const raw = localStorage.getItem(keys[i]);
        if (!raw) continue;
        return parseStoredState(raw);
      } catch (err) {
        // İkincil yedekten kurtarmayı dene
      }
    }
    return emptyDefault;
  }

  let data = loadState();
  if (I18N) I18N.setLang(data.lang);
  FX.setSoundGetter(() => data.soundEnabled);

  const autoBackupState = {
    ok: true,
    lastSavedAt: null
  };

  function formatBackupClock(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  function renderAutoBackupStatus() {
    if (!el || !el.autoBackupBadge) return;
    const isOk = autoBackupState.ok;
    el.autoBackupBadge.classList.toggle('is-ok', isOk);
    el.autoBackupBadge.classList.toggle('is-error', !isOk);
    const statusLabel = isOk ? tr('autoBackupOkTitle') : tr('autoBackupErrTitle');
    el.autoBackupBadge.setAttribute('aria-label', statusLabel);
    el.autoBackupBadge.title = statusLabel;

    if (isOk) {
      el.autoBackupTitle.textContent = tr('autoBackupOkTitle');
      const timeStr = formatBackupClock(autoBackupState.lastSavedAt);
      el.autoBackupMeta.textContent = timeStr
        ? tr('autoBackupOkMetaTime', { time: timeStr })
        : tr('autoBackupOkMetaDefault');
    } else {
      el.autoBackupTitle.textContent = tr('autoBackupErrTitle');
      el.autoBackupMeta.textContent = tr('autoBackupErrMeta');
    }
  }

  function saveState(options) {
    const skipCloud = Boolean(options && options.skipCloud);
    if (!skipCloud) {
      data.updatedAt = Date.now();
    }
    try {
      const serialized = JSON.stringify(data);
      localStorage.setItem(STORAGE_KEY, serialized);
      const verified = localStorage.getItem(STORAGE_KEY);
      if (verified !== serialized) {
        throw new Error('Verification failed');
      }
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
      } catch (mirrorErr) {
        // Ana kayıt geçerli
      }
      autoBackupState.ok = true;
      autoBackupState.lastSavedAt = Date.now();
    } catch (err) {
      autoBackupState.ok = false;
    }
    renderAutoBackupStatus();
    if (!skipCloud && SYNC) {
      SYNC.schedulePush();
    }
  }

  const ui = {
    activeView: data.session.activeView,
    timeframe: data.session.timeframe,
    dates: {
      daily: todayNoon(),
      weekly: todayNoon(),
      monthly: todayNoon(),
      yearly: todayNoon()
    },
    addRecurring: false,
    addExtraOpen: false,
    addType: 'standard',
    addCustomDays: [1, 3, 5],
    editType: 'standard',
    editCustomDays: [1, 3, 5],
    filterStatus: 'all',
    filterCategory: 'all',
    completedExpanded: data.session.completedExpanded,
    expandedTaskIds: new Set(),
    editingTaskId: null,
    deletingTaskId: null,
    draggedTaskId: null,
    draggedInCompletedList: false,
    heatmapYear: todayNoon().getFullYear(),
    miniCalOpen: false,
    miniCalYear: todayNoon().getFullYear(),
    miniCalMonth: todayNoon().getMonth(),
    deferredInstallPrompt: null,
    lastAutoSaveAt: Date.now(),
    cloudAuthMode: 'signin',
    cloudBusy: false,
    cloudFeedback: null
  };

  // --- DOM Referansları ---
  const el = {
    html: document.documentElement,
    brandHomeBtn: document.getElementById('brandHomeBtn'),
    cloudSyncBtn: document.getElementById('cloudSyncBtn'),
    cloudTopbarDot: document.getElementById('cloudTopbarDot'),
    searchBtn: document.getElementById('searchBtn'),
    focusViewBtn: document.getElementById('focusViewBtn'),
    focusRunningDot: document.getElementById('focusRunningDot'),
    focusNavMiniTime: document.getElementById('focusNavMiniTime'),
    settingsBtn: document.getElementById('settingsBtn'),
    importFileInput: document.getElementById('importFileInput'),

    trackerView: document.getElementById('trackerView'),
    focusView: document.getElementById('focusView'),

    tabBtns: Array.from(document.querySelectorAll('#trackerView .tab-btn')),
    prevPeriodBtn: document.getElementById('prevPeriodBtn'),
    nextPeriodBtn: document.getElementById('nextPeriodBtn'),
    periodLabel: document.getElementById('periodLabel'),
    periodSubLabel: document.getElementById('periodSubLabel'),
    quickDateBtn: document.getElementById('quickDateBtn'),
    goTodayBtn: document.getElementById('goTodayBtn'),
    miniCalPopover: document.getElementById('miniCalPopover'),
    miniCalPrevBtn: document.getElementById('miniCalPrevBtn'),
    miniCalNextBtn: document.getElementById('miniCalNextBtn'),
    miniCalMonthLabel: document.getElementById('miniCalMonthLabel'),
    miniCalWeekdays: document.querySelector('.mini-cal-weekdays'),
    miniCalGrid: document.getElementById('miniCalGrid'),
    miniCalHint: document.getElementById('miniCalHint'),
    miniCalTodayBtn: document.getElementById('miniCalTodayBtn'),

    chartTimeframeBadge: document.getElementById('chartTimeframeBadge'),
    statusBadge: document.getElementById('statusBadge'),
    donutContainer: document.getElementById('donutContainer'),
    donutAriaLabel: document.getElementById('donutAriaLabel'),
    donutProgress: document.getElementById('donutProgress'),
    donutPercent: document.getElementById('donutPercent'),
    donutFraction: document.getElementById('donutFraction'),
    statTotal: document.getElementById('statTotal'),
    statDone: document.getElementById('statDone'),
    statRemaining: document.getElementById('statRemaining'),

    addTaskForm: document.getElementById('addTaskForm'),
    taskTitleInput: document.getElementById('taskTitleInput'),
    taskCategorySelect: document.getElementById('taskCategorySelect'),
    recurringToggleBtn: document.getElementById('recurringToggleBtn'),
    recurringToggleLabel: document.getElementById('recurringToggleLabel'),
    extraOptionsToggleBtn: document.getElementById('extraOptionsToggleBtn'),
    addRecurrencePanel: document.getElementById('addRecurrencePanel'),
    addRecurrenceRule: document.getElementById('addRecurrenceRule'),
    addCustomDaysRow: document.getElementById('addCustomDaysRow'),
    addDayChips: Array.from(document.querySelectorAll('#addCustomDaysRow .day-chip')),
    addExtraPanel: document.getElementById('addExtraPanel'),
    addTypeBtns: Array.from(document.querySelectorAll('[data-add-type]')),
    addNumericFields: document.getElementById('addNumericFields'),
    addTargetInput: document.getElementById('addTargetInput'),
    addStepInput: document.getElementById('addStepInput'),
    addUnitInput: document.getElementById('addUnitInput'),
    addParentField: document.getElementById('addParentField'),
    addParentSelect: document.getElementById('addParentSelect'),
    addNoteInput: document.getElementById('addNoteInput'),
    addNoteCounter: document.getElementById('addNoteCounter'),
    addUrlInput: document.getElementById('addUrlInput'),

    filterBar: document.getElementById('filterBar'),
    filterStatusBtns: Array.from(document.querySelectorAll('[data-filter-status]')),
    filterCategorySelect: document.getElementById('filterCategorySelect'),
    taskList: document.getElementById('taskList'),
    completedSection: document.getElementById('completedSection'),
    completedToggleBtn: document.getElementById('completedToggleBtn'),
    completedSectionLabel: document.getElementById('completedSectionLabel'),
    completedTaskList: document.getElementById('completedTaskList'),
    emptyState: document.getElementById('emptyState'),
    emptyStateTitle: document.getElementById('emptyStateTitle'),
    emptyStateDesc: document.getElementById('emptyStateDesc'),

    // Focus View
    backToTrackerBtn: document.getElementById('backToTrackerBtn'),
    focusModeBtns: Array.from(document.querySelectorAll('[data-focus-mode]')),
    countdownPane: document.getElementById('countdownPane'),
    stopwatchPane: document.getElementById('stopwatchPane'),
    countdownStatusBadge: document.getElementById('countdownStatusBadge'),
    countdownRing: document.getElementById('countdownRing'),
    countdownDisplay: document.getElementById('countdownDisplay'),
    countdownSubText: document.getElementById('countdownSubText'),
    countdownStartPauseBtn: document.getElementById('countdownStartPauseBtn'),
    countdownResetBtn: document.getElementById('countdownResetBtn'),
    linkedTaskActionRow: document.getElementById('linkedTaskActionRow'),
    completeLinkedTaskBtn: document.getElementById('completeLinkedTaskBtn'),
    presetBtns: Array.from(document.querySelectorAll('[data-preset-min]')),
    cdHoursInput: document.getElementById('cdHoursInput'),
    cdMinutesInput: document.getElementById('cdMinutesInput'),
    cdSecondsInput: document.getElementById('cdSecondsInput'),
    applyDurationBtn: document.getElementById('applyDurationBtn'),
    focusTaskSelect: document.getElementById('focusTaskSelect'),
    countdownTodayTotal: document.getElementById('countdownTodayTotal'),
    stopwatchDateLabel: document.getElementById('stopwatchDateLabel'),
    stopwatchStatusBadge: document.getElementById('stopwatchStatusBadge'),
    stopwatchRing: document.getElementById('stopwatchRing'),
    stopwatchDisplay: document.getElementById('stopwatchDisplay'),
    stopwatchStartPauseBtn: document.getElementById('stopwatchStartPauseBtn'),
    stopwatchResetBtn: document.getElementById('stopwatchResetBtn'),
    workHistoryBars: document.getElementById('workHistoryBars'),

    // Settings Modal
    settingsModal: document.getElementById('settingsModal'),
    cloudSyncCard: document.getElementById('cloudSyncCard'),
    cloudStatusMeta: document.getElementById('cloudStatusMeta'),
    cloudStatusPill: document.getElementById('cloudStatusPill'),
    cloudSignedOutBox: document.getElementById('cloudSignedOutBox'),
    cloudModeBtns: Array.from(document.querySelectorAll('[data-cloud-mode]')),
    cloudAuthForm: document.getElementById('cloudAuthForm'),
    cloudEmailInput: document.getElementById('cloudEmailInput'),
    cloudPasswordInput: document.getElementById('cloudPasswordInput'),
    cloudAuthSubmitBtn: document.getElementById('cloudAuthSubmitBtn'),
    cloudFeedbackText: document.getElementById('cloudFeedbackText'),
    cloudSignedInBox: document.getElementById('cloudSignedInBox'),
    cloudAccountEmail: document.getElementById('cloudAccountEmail'),
    cloudSyncNowBtn: document.getElementById('cloudSyncNowBtn'),
    cloudSignOutBtn: document.getElementById('cloudSignOutBtn'),
    langChoiceBtns: Array.from(document.querySelectorAll('[data-lang-choice]')),
    themeChoiceBtns: Array.from(document.querySelectorAll('[data-theme-choice]')),
    settingSoundToggle: document.getElementById('settingSoundToggle'),
    settingParentLinkToggle: document.getElementById('settingParentLinkToggle'),
    settingGroupCompletedToggle: document.getElementById('settingGroupCompletedToggle'),
    openHeatmapBtn: document.getElementById('openHeatmapBtn'),
    autoBackupTitle: document.getElementById('autoBackupTitle'),
    autoBackupMeta: document.getElementById('autoBackupMeta'),
    autoBackupBadge: document.getElementById('autoBackupBadge'),
    exportBtn: document.getElementById('exportBtn'),
    importBtn: document.getElementById('importBtn'),
    pwaInstallRow: document.getElementById('pwaInstallRow'),
    pwaInstallBtn: document.getElementById('pwaInstallBtn'),

    // Heatmap Modal
    heatmapModal: document.getElementById('heatmapModal'),
    hmPrevYearBtn: document.getElementById('hmPrevYearBtn'),
    hmNextYearBtn: document.getElementById('hmNextYearBtn'),
    hmYearLabel: document.getElementById('hmYearLabel'),
    hmActiveDaysPill: document.getElementById('hmActiveDaysPill'),
    hmPerfectDaysPill: document.getElementById('hmPerfectDaysPill'),
    hmBestStreakPill: document.getElementById('hmBestStreakPill'),
    heatmapMonthsRow: document.getElementById('heatmapMonthsRow'),
    heatmapWeekdaysCol: document.getElementById('heatmapWeekdaysCol'),
    heatmapGrid: document.getElementById('heatmapGrid'),
    hmHoverInfo: document.getElementById('hmHoverInfo'),

    // Search Modal
    searchModal: document.getElementById('searchModal'),
    searchInput: document.getElementById('searchInput'),
    searchResultsList: document.getElementById('searchResultsList'),
    searchEmptyText: document.getElementById('searchEmptyText'),

    // Edit Modal
    editModal: document.getElementById('editModal'),
    editTaskForm: document.getElementById('editTaskForm'),
    editTitleInput: document.getElementById('editTitleInput'),
    editCategorySelect: document.getElementById('editCategorySelect'),
    editTypeBtns: Array.from(document.querySelectorAll('[data-edit-type]')),
    editNumericFields: document.getElementById('editNumericFields'),
    editTargetInput: document.getElementById('editTargetInput'),
    editStepInput: document.getElementById('editStepInput'),
    editUnitInput: document.getElementById('editUnitInput'),
    editParentField: document.getElementById('editParentField'),
    editParentSelect: document.getElementById('editParentSelect'),
    editRecurringCheckbox: document.getElementById('editRecurringCheckbox'),
    editRecurringLabel: document.getElementById('editRecurringLabel'),
    editRecurrencePanel: document.getElementById('editRecurrencePanel'),
    editRecurrenceRule: document.getElementById('editRecurrenceRule'),
    editCustomDaysRow: document.getElementById('editCustomDaysRow'),
    editDayChips: Array.from(document.querySelectorAll('#editCustomDaysRow .day-chip')),
    editNoteInput: document.getElementById('editNoteInput'),
    editNoteCounter: document.getElementById('editNoteCounter'),
    editUrlInput: document.getElementById('editUrlInput'),

    // Delete Recurring Modal
    deleteRecurringModal: document.getElementById('deleteRecurringModal'),
    deleteModalDesc: document.getElementById('deleteModalDesc'),
    deleteOnlyThisBtn: document.getElementById('deleteOnlyThisBtn'),
    deleteFromHereBtn: document.getElementById('deleteFromHereBtn'),
    deleteAllBtn: document.getElementById('deleteAllBtn'),

    toastContainer: document.getElementById('toastContainer')
  };

  [el.donutProgress, el.countdownRing, el.stopwatchRing].forEach((circle) => {
    if (circle) circle.style.strokeDasharray = `${DONUT_CIRCUMFERENCE}`;
  });

  // --- Dil Uygulama ---
  function applyLanguage() {
    if (!I18N) return;
    I18N.setLang(data.lang);
    I18N.applyStaticDOM();

    const wdMonFirst = tr('weekdaysMonFirst'); // [Mon..Sun]
    const daysShort = tr('daysShort'); // [Sun..Sat]

    if (el.miniCalWeekdays) {
      Array.from(el.miniCalWeekdays.children).forEach((sp, i) => {
        if (wdMonFirst[i]) sp.textContent = wdMonFirst[i];
      });
    }
    if (el.heatmapWeekdaysCol) {
      const spans = Array.from(el.heatmapWeekdaysCol.children);
      if (spans.length === 7) {
        spans[0].textContent = wdMonFirst[0];
        spans[2].textContent = wdMonFirst[2];
        spans[4].textContent = wdMonFirst[4];
        spans[6].textContent = wdMonFirst[6];
      }
    }
    el.addDayChips.forEach((chip) => {
      const d = Number(chip.dataset.day);
      chip.textContent = daysShort[d];
    });
    el.editDayChips.forEach((chip) => {
      const d = Number(chip.dataset.editDay);
      chip.textContent = daysShort[d];
    });
    el.presetBtns.forEach((btn) => {
      btn.textContent = tr('presetMin', { m: btn.dataset.presetMin });
    });
    el.langChoiceBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.langChoice === data.lang);
    });
  }

  // --- Tekrarlama, İlerleme & Seri Mantığı ---
  function getCurrentPeriodKey() {
    return getPeriodKey(ui.timeframe, ui.dates[ui.timeframe]);
  }

  function matchesRecurrenceRule(task, periodKey) {
    const rule = task.recurrenceRule || 'every';
    if (rule === 'every') return true;

    const d = parsePeriodKeyToDate(task.timeframe, periodKey);

    if (task.timeframe === 'daily') {
      const dow = d.getDay();
      if (rule === 'weekdays') return dow >= 1 && dow <= 5;
      if (rule === 'weekends') return dow === 0 || dow === 6;
      if (rule === 'custom_days') {
        const days = Array.isArray(task.customDays) && task.customDays.length > 0 ? task.customDays : [1, 3, 5];
        return days.includes(dow);
      }
      return true;
    }

    if (task.timeframe === 'weekly' && rule === 'biweekly') {
      const startDate = parsePeriodKeyToDate('weekly', task.periodKey);
      const diffWeeks = Math.round((d - startDate) / (7 * 86400000));
      return diffWeeks >= 0 && diffWeeks % 2 === 0;
    }

    if (task.timeframe === 'monthly' && rule === 'quarterly') {
      const startDate = parsePeriodKeyToDate('monthly', task.periodKey);
      const diffMonths = (d.getFullYear() - startDate.getFullYear()) * 12 + (d.getMonth() - startDate.getMonth());
      return diffMonths >= 0 && diffMonths % 3 === 0;
    }

    return true;
  }

  function getRecurrenceBadgeText(task) {
    const rule = task.recurrenceRule || 'every';
    const daysShort = tr('daysShort');
    if (task.timeframe === 'daily') {
      if (rule === 'weekdays') return tr('rec_weekdays_short');
      if (rule === 'weekends') return tr('rec_weekends_short');
      if (rule === 'custom_days') {
        const order = [1, 2, 3, 4, 5, 6, 0];
        const sorted = order.filter((d) => (task.customDays || []).includes(d));
        return sorted.length ? sorted.map((d) => daysShort[d]).join(', ') : tr('rec_custom_short');
      }
      return tr('rec_every_daily');
    }
    if (task.timeframe === 'weekly') return rule === 'biweekly' ? tr('rec_biweekly') : tr('rec_every_weekly');
    if (task.timeframe === 'monthly') return rule === 'quarterly' ? tr('rec_quarterly') : tr('rec_every_monthly');
    return tr('rec_every_yearly');
  }

  function isTaskVisibleInPeriod(task, timeframe, periodKey) {
    if (task.timeframe !== timeframe) return false;
    if (!task.recurring) {
      return task.periodKey === periodKey;
    }
    if (periodKey < task.periodKey) return false;
    if (task.endBeforePeriodKey && periodKey >= task.endBeforePeriodKey) return false;
    if (Array.isArray(task.excludedPeriods) && task.excludedPeriods.includes(periodKey)) return false;
    return matchesRecurrenceRule(task, periodKey);
  }

  function isTaskSkipped(task, periodKey) {
    return Boolean(task.recurring && task.skippedPeriods && task.skippedPeriods[periodKey]);
  }

  function getNumericValue(task, periodKey) {
    return Math.max(0, Number(task.progress && task.progress[periodKey]) || 0);
  }

  function getSubtaskStats(task, periodKey) {
    const total = Array.isArray(task.subtasks) ? task.subtasks.length : 0;
    if (total === 0) return { total: 0, done: 0 };
    const map = (task.subtaskCompletions && task.subtaskCompletions[periodKey]) || {};
    const done = task.subtasks.filter((s) => Boolean(map[s.id])).length;
    return { total, done };
  }

  function getTaskRatio(task, periodKey) {
    if (task.type === 'numeric') {
      const target = Math.max(0.1, Number(task.targetValue) || 1);
      return Math.min(1, getNumericValue(task, periodKey) / target);
    }
    const sub = getSubtaskStats(task, periodKey);
    if (sub.total > 0) {
      return sub.done / sub.total;
    }
    return Boolean(task.completions && task.completions[periodKey]) ? 1 : 0;
  }

  function isTaskCompleted(task, periodKey) {
    if (task.type === 'numeric') {
      return getNumericValue(task, periodKey) >= (Number(task.targetValue) || 1);
    }
    const sub = getSubtaskStats(task, periodKey);
    if (sub.total > 0) {
      return sub.done === sub.total;
    }
    return Boolean(task.completions && task.completions[periodKey]);
  }

  function getVisibleTasks(timeframe, periodKey) {
    return data.tasks
      .filter((t) => isTaskVisibleInPeriod(t, timeframe, periodKey))
      .sort((a, b) => (a.order - b.order) || ((a.createdAt || 0) - (b.createdAt || 0)));
  }

  function computePeriodMetrics(timeframe, periodKey) {
    const visible = getVisibleTasks(timeframe, periodKey);
    const active = visible.filter((t) => !isTaskSkipped(t, periodKey));
    const total = active.length;
    if (total === 0) {
      return { visible, active, total: 0, done: 0, remaining: 0, pct: 0 };
    }
    let ratioSum = 0;
    let done = 0;
    active.forEach((t) => {
      ratioSum += getTaskRatio(t, periodKey);
      if (isTaskCompleted(t, periodKey)) done += 1;
    });
    const pct = Math.round((ratioSum / total) * 100);
    return { visible, active, total, done, remaining: total - done, pct };
  }

  function getTaskStreak(task, refPeriodKey) {
    if (!task.recurring) return 0;
    const today = todayNoon();
    const todayKey = getPeriodKey(task.timeframe, today);
    const startKey = (refPeriodKey > todayKey && !isTaskCompleted(task, refPeriodKey)) ? todayKey : refPeriodKey;
    let d = parsePeriodKeyToDate(task.timeframe, startKey);
    let streak = 0;
    let checkedTodayPending = false;

    for (let i = 0; i < 3650; i++) {
      const k = getPeriodKey(task.timeframe, d);
      if (k < task.periodKey) break;

      if (isTaskVisibleInPeriod(task, task.timeframe, k)) {
        if (isTaskSkipped(task, k)) {
          // Planlı mola seriyi bozmaz
        } else if (isTaskCompleted(task, k)) {
          streak += 1;
        } else if (k === todayKey && streak === 0 && !checkedTodayPending) {
          checkedTodayPending = true;
        } else {
          break;
        }
      }
      d = shiftDate(task.timeframe, d, -1);
    }
    return streak;
  }

  function getProgressColorState(total, pct) {
    if (total === 0) return 'empty';
    if (pct < 30) return 'red';
    if (pct < 70) return 'yellow';
    return 'green';
  }

  function getStatusLabel(total, pct) {
    if (total === 0) return tr('statusEmpty');
    if (pct === 100) return tr('statusDone');
    if (pct >= 70) return tr('statusGreat');
    if (pct >= 30) return tr('statusProgress');
    return tr('statusStart');
  }

  function formatParentPeriodTag(parentTask) {
    if (parentTask.recurring) {
      return getRecurrenceBadgeText(parentTask);
    }
    const d = parsePeriodKeyToDate(parentTask.timeframe, parentTask.periodKey);
    const monthsShort = tr('monthsShort');
    const isEn = I18N && I18N.getLang() === 'en';
    if (parentTask.timeframe === 'weekly') {
      const info = getISOWeekInfo(d);
      return isEn ? `W${info.isoWeek} ${info.isoYear}` : `${info.isoWeek}. Hafta ${info.isoYear}`;
    }
    if (parentTask.timeframe === 'monthly') {
      return `${monthsShort[d.getMonth()]} ${d.getFullYear()}`;
    }
    return `${d.getFullYear()}`;
  }

  function getEligibleParentGoals(childTimeframe, refDate, keepSelectedId) {
    const idx = TIMEFRAME_ORDER.indexOf(childTimeframe);
    if (idx < 0 || idx >= TIMEFRAME_ORDER.length - 1) return [];
    const higherTfs = new Set(TIMEFRAME_ORDER.slice(idx + 1));
    const baseDate = refDate || ui.dates[childTimeframe] || todayNoon();

    return data.tasks.filter((t) => {
      if (!higherTfs.has(t.timeframe)) return false;
      if (keepSelectedId && t.id === keepSelectedId) return true;
      const targetKey = getPeriodKey(t.timeframe, baseDate);
      if (t.recurring) {
        if (t.endBeforePeriodKey && t.endBeforePeriodKey <= targetKey) return false;
        return true;
      }
      return t.periodKey >= targetKey;
    });
  }

  function populateRecurrenceSelect(selectEl, timeframe, selectedValue) {
    const opts = getRecurrenceOptions(timeframe);
    selectEl.innerHTML = '';
    opts.forEach((o) => {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      selectEl.appendChild(opt);
    });
    const valid = opts.some((o) => o.value === selectedValue) ? selectedValue : opts[0].value;
    selectEl.value = valid;
  }

  function populateParentSelect(selectEl, timeframe, selectedId, refDate) {
    const parents = getEligibleParentGoals(timeframe, refDate, selectedId);
    selectEl.innerHTML = '';
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = tr('noLinkOption');
    selectEl.appendChild(noneOpt);

    parents.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `[${getTimeframeMeta(p.timeframe).name} • ${formatParentPeriodTag(p)}] ${p.title}`;
      selectEl.appendChild(opt);
    });
    selectEl.value = selectedId && parents.some((p) => p.id === selectedId) ? selectedId : '';
  }

  // --- Tema, Dil & Ayarlar ---
  function applyThemeAndSettings() {
    applyLanguage();
    el.html.setAttribute('data-theme', data.theme);
    el.html.setAttribute('data-sound', data.soundEnabled ? 'on' : 'off');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', data.theme === 'dark' ? '#04060a' : '#ebf0f6');

    el.themeChoiceBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === data.theme);
    });
    el.settingSoundToggle.checked = data.soundEnabled;
    el.settingParentLinkToggle.checked = data.settings.enableParentLinking;
    el.settingGroupCompletedToggle.checked = data.settings.groupCompleted;

    const canLinkParent = data.settings.enableParentLinking && ui.timeframe !== 'yearly';
    el.addParentField.hidden = !canLinkParent;
    if (canLinkParent) {
      populateParentSelect(el.addParentSelect, ui.timeframe, el.addParentSelect.value, ui.dates[ui.timeframe]);
    }
    renderAutoBackupStatus();
    renderCloudSyncUI();
  }

  // --- Bulut Senkronizasyonu UI & Uzak Veri Birleştirme ---
  function mapCloudErrorKey(rawMsg) {
    const msg = String(rawMsg || '').toLowerCase();
    if (msg.includes('invalid login') || msg.includes('invalid credentials')) return 'cloudErrInvalidCreds';
    if (msg.includes('email not confirmed')) return 'cloudErrNotConfirmed';
    if (msg.includes('already registered') || msg.includes('already exists')) return 'cloudErrAlreadyExists';
    if (msg.includes('rate limit') || msg.includes('too many')) return 'cloudErrRateLimit';
    if (msg.includes('password') && msg.includes('6')) return 'cloudErrEmailPass';
    return 'cloudErrGeneric';
  }

  function setCloudFeedback(kind, msgKey) {
    ui.cloudFeedback = msgKey ? { kind, key: msgKey } : null;
    if (!el.cloudFeedbackText) return;
    if (!msgKey) {
      el.cloudFeedbackText.hidden = true;
      el.cloudFeedbackText.textContent = '';
      el.cloudFeedbackText.classList.remove('is-error', 'is-info');
      return;
    }
    el.cloudFeedbackText.hidden = false;
    el.cloudFeedbackText.textContent = tr(msgKey);
    el.cloudFeedbackText.classList.toggle('is-error', kind === 'error');
    el.cloudFeedbackText.classList.toggle('is-info', kind === 'info');
  }

  function renderCloudSyncUI(statusOverride) {
    if (!el.cloudSyncCard) return;
    const st = statusOverride || (SYNC ? SYNC.getStatus() : {
      available: false,
      signedIn: false,
      email: '',
      state: 'unavailable',
      lastSyncAt: null
    });

    const dotStateClass =
      st.state === 'live' ? 'state-live' :
      st.state === 'syncing' ? 'state-syncing' :
      st.state === 'connecting' ? 'state-connecting' :
      st.state === 'offline' ? 'state-offline' :
      st.state === 'error' ? 'state-error' : 'state-off';

    const pillClasses = ['state-off', 'state-live', 'state-syncing', 'state-connecting', 'state-offline', 'state-error'];
    if (el.cloudTopbarDot) {
      el.cloudTopbarDot.classList.remove(...pillClasses);
      el.cloudTopbarDot.classList.add(dotStateClass);
    }
    if (el.cloudStatusPill) {
      el.cloudStatusPill.classList.remove(...pillClasses);
      el.cloudStatusPill.classList.add(dotStateClass);
      const pillTextMap = {
        live: tr('cloudPillLive'),
        syncing: tr('cloudPillSyncing'),
        connecting: tr('cloudPillConnecting'),
        offline: tr('cloudPillOffline'),
        error: tr('cloudPillError'),
        signed_out: tr('cloudPillOff'),
        unavailable: tr('cloudPillOffline')
      };
      el.cloudStatusPill.textContent = pillTextMap[st.state] || tr('cloudPillOff');
    }

    if (el.cloudSyncBtn) {
      const tipSuffix = st.signedIn && st.state === 'live'
        ? ` (${tr('cloudPillLive')})`
        : (st.signedIn ? ` (${el.cloudStatusPill ? el.cloudStatusPill.textContent : ''})` : '');
      el.cloudSyncBtn.title = `${tr('cloudBtnTitle')}${tipSuffix}`;
    }

    if (el.cloudSignedOutBox && el.cloudSignedInBox) {
      el.cloudSignedOutBox.hidden = Boolean(st.signedIn);
      el.cloudSignedInBox.hidden = !st.signedIn;
    }

    if (st.signedIn) {
      if (el.cloudAccountEmail) el.cloudAccountEmail.textContent = st.email || '';
      if (el.cloudStatusMeta) {
        if (st.state === 'live') {
          const clock = formatBackupClock(st.lastSyncAt);
          el.cloudStatusMeta.textContent = clock
            ? tr('cloudMetaLive', { time: clock })
            : tr('cloudMetaLiveNoTime');
        } else if (st.state === 'syncing') {
          el.cloudStatusMeta.textContent = tr('cloudMetaSyncing');
        } else if (st.state === 'connecting') {
          el.cloudStatusMeta.textContent = tr('cloudMetaConnecting');
        } else if (st.state === 'offline') {
          el.cloudStatusMeta.textContent = tr('cloudMetaOffline');
        } else {
          el.cloudStatusMeta.textContent = tr('cloudMetaError');
        }
      }
      setCloudFeedback(null, '');
    } else {
      if (el.cloudStatusMeta) {
        el.cloudStatusMeta.textContent = st.available === false
          ? tr('cloudMetaUnavailable')
          : tr('cloudDescSignedOut');
      }
      el.cloudModeBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.cloudMode === ui.cloudAuthMode);
      });
      if (el.cloudAuthSubmitBtn) {
        el.cloudAuthSubmitBtn.disabled = ui.cloudBusy || st.available === false;
        el.cloudAuthSubmitBtn.textContent = ui.cloudBusy
          ? tr('cloudBusy')
          : (ui.cloudAuthMode === 'signup' ? tr('cloudSubmitSignUp') : tr('cloudSubmitSignIn'));
      }
      if (el.cloudPasswordInput) {
        el.cloudPasswordInput.autocomplete = ui.cloudAuthMode === 'signup' ? 'new-password' : 'current-password';
      }
      if (ui.cloudFeedback && ui.cloudFeedback.key && el.cloudFeedbackText) {
        el.cloudFeedbackText.textContent = tr(ui.cloudFeedback.key);
      }
    }
  }

  function applyNormalizedCloudState(nextState, remoteUpdatedAt) {
    const normalized = parseStoredState(nextState);
    if (typeof remoteUpdatedAt === 'number' && remoteUpdatedAt > normalized.updatedAt) {
      normalized.updatedAt = remoteUpdatedAt;
    }
    data = normalized;
    if (I18N) I18N.setLang(data.lang);
    ui.completedExpanded = data.session.completedExpanded;
    syncMidnightRollover();
    const now = Date.now();
    syncCountdownElapsed(now);
    if (data.focus.countdownRunning && data.focus.countdownEndAt && data.focus.countdownEndAt <= now) {
      data.focus.countdownRemainingSec = 0;
      data.focus.countdownRunning = false;
      data.focus.countdownEndAt = null;
      data.focus.countdownLastSyncAt = null;
    }
    saveState({ skipCloud: true });
    applyThemeAndSettings();
    if (ui.activeView === 'focus') {
      renderFocusView();
    } else {
      renderTracker();
    }
    if (!el.heatmapModal.hidden) renderHeatmap();
    if (ui.miniCalOpen) renderMiniCalendar();
    updateFocusTopbarIndicator();
  }

  function mergeInitialCloudState(remotePayload, remoteUpdatedAt) {
    const remote = parseStoredState(remotePayload);
    const localHasWork = (data.focus.dailyWork.accumulatedMs > 0) || Object.keys(data.focus.workHistory || {}).length > 0;
    const localHasData = data.tasks.length > 0 || localHasWork;

    if (!localHasData) {
      applyNormalizedCloudState(remote, remoteUpdatedAt);
      return { shouldPush: false };
    }

    // Her iki tarafta da veri varsa görevleri ve çalışma geçmişini güvenli birleştir
    const remoteById = new Map(remote.tasks.map((t) => [t.id, t]));
    const mergedTasks = remote.tasks.slice();
    let addedLocalOnly = false;
    data.tasks.forEach((lt) => {
      if (!remoteById.has(lt.id)) {
        mergedTasks.push(lt);
        addedLocalOnly = true;
      }
    });

    const mergedHistory = { ...(remote.focus.workHistory || {}) };
    let addedHistory = false;
    Object.keys(data.focus.workHistory || {}).forEach((k) => {
      const localVal = Number(data.focus.workHistory[k]) || 0;
      const remoteVal = Number(mergedHistory[k]) || 0;
      if (localVal > remoteVal) {
        mergedHistory[k] = localVal;
        addedHistory = true;
      }
    });

    const mergedDaily = { ...remote.focus.dailyWork };
    if (data.focus.dailyWork.dateKey === mergedDaily.dateKey &&
        data.focus.dailyWork.accumulatedMs > mergedDaily.accumulatedMs) {
      mergedDaily.accumulatedMs = data.focus.dailyWork.accumulatedMs;
      addedHistory = true;
    }

    const merged = {
      ...remote,
      tasks: mergedTasks,
      focus: {
        ...remote.focus,
        dailyWork: mergedDaily,
        workHistory: mergedHistory
      },
      updatedAt: Math.max(Date.now(), remoteUpdatedAt || 0)
    };

    applyNormalizedCloudState(merged, merged.updatedAt);
    return { shouldPush: addedLocalOnly || addedHistory };
  }

  // --- Görünüm Geçişi (Takip <-> Odak) ---
  function setActiveView(viewName, skipSave) {
    closeMiniCalendar();
    ui.activeView = viewName;
    data.session.activeView = viewName;
    if (!skipSave) saveState();
    const isFocus = viewName === 'focus';
    el.trackerView.hidden = isFocus;
    el.focusView.hidden = !isFocus;
    el.focusViewBtn.setAttribute('aria-pressed', String(isFocus));

    if (isFocus) {
      applyThemeAndSettings();
      renderFocusView();
    } else {
      renderTracker();
    }
  }

  // --- Hedef Takibi Render ---
  function renderTabs() {
    el.tabBtns.forEach((btn) => {
      const active = btn.dataset.timeframe === ui.timeframe;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  function renderPeriodNav() {
    const tf = ui.timeframe;
    const date = ui.dates[tf];
    const meta = getTimeframeMeta(tf);
    const display = formatPeriodDisplay(tf, date);

    el.periodLabel.textContent = display.label;
    el.periodSubLabel.textContent = display.sub;
    el.goTodayBtn.textContent = meta.goTodayLabel;
    el.goTodayBtn.hidden = display.isCurrent;

    el.taskTitleInput.placeholder = meta.placeholder;
    el.recurringToggleLabel.textContent = tr('repeatBtnPrefix', { label: meta.recurringLabel });
    el.chartTimeframeBadge.textContent = meta.badge;

    populateRecurrenceSelect(el.addRecurrenceRule, tf, el.addRecurrenceRule.value);
    syncAddRecurrenceVisibility();
  }

  // --- Özel Temalı Renkli Mini Takvim ---
  function openMiniCalendar() {
    const activeDate = ui.dates[ui.timeframe] || todayNoon();
    ui.miniCalOpen = true;
    ui.miniCalYear = activeDate.getFullYear();
    ui.miniCalMonth = activeDate.getMonth();
    el.miniCalPopover.hidden = false;
    el.quickDateBtn.setAttribute('aria-expanded', 'true');
    renderMiniCalendar();
  }

  function closeMiniCalendar() {
    if (!ui.miniCalOpen) return;
    ui.miniCalOpen = false;
    el.miniCalPopover.hidden = true;
    el.quickDateBtn.setAttribute('aria-expanded', 'false');
  }

  function renderMiniCalendar() {
    const tf = ui.timeframe;
    const year = ui.miniCalYear;
    const month = ui.miniCalMonth;
    const today = todayNoon();
    const activeDate = ui.dates[tf] || today;
    const months = tr('months');
    const monthsShort = tr('monthsShort');
    const fmtPct = (p) => (I18N ? I18N.formatPercent(p) : `%${p}`);
    el.miniCalGrid.innerHTML = '';

    if (tf === 'monthly') {
      el.miniCalMonthLabel.textContent = tr('yearLabel', { y: year });
      el.miniCalHint.textContent = tr('mcJumpMonth');
      if (el.miniCalWeekdays) el.miniCalWeekdays.hidden = true;
      el.miniCalGrid.classList.add('is-period-grid');

      const curMonthKey = getPeriodKey('monthly', today);
      const activeMonthKey = getPeriodKey('monthly', activeDate);
      const frag = document.createDocumentFragment();

      for (let mIdx = 0; mIdx < 12; mIdx++) {
        const mDate = makeNoonDate(year, mIdx, 1);
        const mKey = getPeriodKey('monthly', mDate);
        const isCurrent = mKey === curMonthKey;
        const isSelected = mKey === activeMonthKey;

        let dotClass = 'dot-none';
        let hintText = `${months[mIdx]} ${year}`;
        if (mKey > curMonthKey) {
          const planned = data.tasks.filter((t) => t.timeframe === 'monthly' && !t.recurring && t.periodKey === mKey).length;
          if (planned > 0) {
            dotClass = 'dot-planned';
            hintText += ` • ${tr('mcPlannedGoals', { n: planned })}`;
          }
        } else {
          const metrics = computePeriodMetrics('monthly', mKey);
          if (metrics.visible.length > 0 && metrics.total === 0) {
            dotClass = 'dot-rest';
            hintText += ` • ${tr('mcRestMonth')}`;
          } else if (metrics.total > 0) {
            dotClass = `dot-${getProgressColorState(metrics.total, metrics.pct)}`;
            hintText += ` • ${fmtPct(metrics.pct)} (${metrics.done}/${metrics.total})`;
          }
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mc-day mc-period-cell${isCurrent ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`;
        btn.title = hintText;
        btn.setAttribute('aria-label', hintText);
        btn.innerHTML = `<span>${monthsShort[mIdx]}</span><span class="mc-dot ${dotClass}"></span>`;
        btn.addEventListener('mouseenter', () => { el.miniCalHint.textContent = hintText; });
        btn.addEventListener('click', (e) => {
          FX.spawnRipple(btn, e);
          FX.play('click');
          ui.dates.monthly = makeNoonDate(year, mIdx, 1);
          closeMiniCalendar();
          renderTracker();
        });
        frag.appendChild(btn);
      }
      el.miniCalGrid.appendChild(frag);
      return;
    }

    if (tf === 'yearly') {
      const startYear = year - 4;
      const endYear = year + 7;
      el.miniCalMonthLabel.textContent = `${startYear} – ${endYear}`;
      el.miniCalHint.textContent = tr('mcJumpYear');
      if (el.miniCalWeekdays) el.miniCalWeekdays.hidden = true;
      el.miniCalGrid.classList.add('is-period-grid');

      const curYearKey = getPeriodKey('yearly', today);
      const activeYearKey = getPeriodKey('yearly', activeDate);
      const frag = document.createDocumentFragment();

      for (let yVal = startYear; yVal <= endYear; yVal++) {
        const yDate = makeNoonDate(yVal, 0, 1);
        const yKey = getPeriodKey('yearly', yDate);
        const isCurrent = yKey === curYearKey;
        const isSelected = yKey === activeYearKey;

        let dotClass = 'dot-none';
        let hintText = tr('yearLabel', { y: yVal });
        if (yKey > curYearKey) {
          const planned = data.tasks.filter((t) => t.timeframe === 'yearly' && !t.recurring && t.periodKey === yKey).length;
          if (planned > 0) {
            dotClass = 'dot-planned';
            hintText += ` • ${tr('mcPlannedGoals', { n: planned })}`;
          }
        } else {
          const metrics = computePeriodMetrics('yearly', yKey);
          if (metrics.visible.length > 0 && metrics.total === 0) {
            dotClass = 'dot-rest';
            hintText += ` • ${tr('mcRestYear')}`;
          } else if (metrics.total > 0) {
            dotClass = `dot-${getProgressColorState(metrics.total, metrics.pct)}`;
            hintText += ` • ${fmtPct(metrics.pct)} (${metrics.done}/${metrics.total})`;
          }
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mc-day mc-period-cell${isCurrent ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`;
        btn.title = hintText;
        btn.setAttribute('aria-label', hintText);
        btn.innerHTML = `<span>${yVal}</span><span class="mc-dot ${dotClass}"></span>`;
        btn.addEventListener('mouseenter', () => { el.miniCalHint.textContent = hintText; });
        btn.addEventListener('click', (e) => {
          FX.spawnRipple(btn, e);
          FX.play('click');
          ui.dates.yearly = makeNoonDate(yVal, 0, 1);
          closeMiniCalendar();
          renderTracker();
        });
        frag.appendChild(btn);
      }
      el.miniCalGrid.appendChild(frag);
      return;
    }

    if (el.miniCalWeekdays) el.miniCalWeekdays.hidden = false;
    el.miniCalGrid.classList.remove('is-period-grid');
    el.miniCalMonthLabel.textContent = `${months[month]} ${year}`;
    el.miniCalHint.textContent = tf === 'weekly' ? tr('mcJumpWeek') : tr('mcJumpDay');

    const firstDay = makeNoonDate(year, month, 1);
    const startOffset = (firstDay.getDay() || 7) - 1;
    const gridStart = new Date(firstDay);
    gridStart.setDate(1 - startOffset);

    const todayKey = getPeriodKey('daily', today);
    const activeDayKey = getPeriodKey('daily', activeDate);
    const activeWeekKey = getPeriodKey('weekly', activeDate);
    const frag = document.createDocumentFragment();

    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(gridStart);
      cellDate.setDate(gridStart.getDate() + i);
      const cellKey = getPeriodKey('daily', cellDate);
      const isOutside = cellDate.getMonth() !== month;
      const isToday = cellKey === todayKey;
      const isSelected = tf === 'weekly'
        ? getPeriodKey('weekly', cellDate) === activeWeekKey
        : cellKey === activeDayKey;

      let dotClass = 'dot-none';
      let hintText = formatShortDate(cellDate);

      if (cellKey > todayKey) {
        const plannedOneOff = data.tasks.filter((t) => t.timeframe === 'daily' && !t.recurring && t.periodKey === cellKey).length;
        if (plannedOneOff > 0) {
          dotClass = 'dot-planned';
          hintText += ` • ${tr('mcPlannedGoals', { n: plannedOneOff })}`;
        }
      } else {
        const m = computePeriodMetrics('daily', cellKey);
        if (m.visible.length > 0 && m.total === 0) {
          dotClass = 'dot-rest';
          hintText += ` • ${tr('mcRestDay')}`;
        } else if (m.total > 0) {
          const state = getProgressColorState(m.total, m.pct);
          dotClass = `dot-${state}`;
          hintText += ` • ${fmtPct(m.pct)} (${m.done}/${m.total})`;
        }
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mc-day${isOutside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`;
      btn.setAttribute('aria-label', hintText);
      btn.title = hintText;

      const numSpan = document.createElement('span');
      numSpan.textContent = String(cellDate.getDate());
      const dotSpan = document.createElement('span');
      dotSpan.className = `mc-dot ${dotClass}`;

      btn.appendChild(numSpan);
      btn.appendChild(dotSpan);

      btn.addEventListener('mouseenter', () => {
        el.miniCalHint.textContent = hintText;
      });
      btn.addEventListener('click', (e) => {
        FX.spawnRipple(btn, e);
        FX.play('click');
        ui.dates[tf] = makeNoonDate(cellDate.getFullYear(), cellDate.getMonth(), cellDate.getDate());
        closeMiniCalendar();
        renderTracker();
      });

      frag.appendChild(btn);
    }

    el.miniCalGrid.appendChild(frag);
  }

  function syncAddRecurrenceVisibility() {
    el.addRecurrencePanel.hidden = !ui.addRecurring;
    el.addCustomDaysRow.hidden = !(ui.addRecurring && ui.timeframe === 'daily' && el.addRecurrenceRule.value === 'custom_days');
  }

  function renderChart(metrics) {
    const { total, done, remaining, pct } = metrics;
    const colorState = getProgressColorState(total, pct);
    const pctText = I18N ? I18N.formatPercent(pct) : `%${pct}`;

    const dashOffset = DONUT_CIRCUMFERENCE * (1 - pct / 100);
    el.donutProgress.style.strokeDashoffset = `${dashOffset}`;

    const stateClasses = ['state-empty', 'state-red', 'state-yellow', 'state-green'];
    [el.donutProgress, el.donutPercent, el.statusBadge].forEach((node) => {
      node.classList.remove(...stateClasses);
      node.classList.add(`state-${colorState}`);
    });

    el.donutPercent.textContent = pctText;
    el.donutFraction.textContent = total === 0 ? tr('noTasksYet') : tr('fractionDone', { done, total });
    el.statusBadge.textContent = getStatusLabel(total, pct);
    el.donutAriaLabel.textContent = tr('donutAria', { pct: pctText, done, total });

    el.statTotal.textContent = String(total);
    el.statDone.textContent = String(done);
    el.statRemaining.textContent = String(remaining);
  }

  function createTaskElement(task, periodKey) {
    const completed = isTaskCompleted(task, periodKey);
    const skipped = isTaskSkipped(task, periodKey);
    const cat = getCategoryInfo(task.category);
    const subStats = getSubtaskStats(task, periodKey);
    const isExpanded = ui.expandedTaskIds.has(task.id);
    const streak = task.recurring ? getTaskStreak(task, periodKey) : 0;
    const parentTask = (data.settings.enableParentLinking && task.parentId)
      ? data.tasks.find((p) => p.id === task.parentId)
      : null;

    const li = document.createElement('li');
    li.className = `task-item${completed ? ' completed' : ''}${skipped ? ' skipped' : ''}${isExpanded ? ' expanded' : ''}`;
    li.dataset.taskId = task.id;
    li.draggable = false;

    const inCompletedGroup = Boolean(data.settings.groupCompleted && ui.filterStatus === 'all' && (completed || skipped));

    li.addEventListener('dragstart', (e) => {
      if (!li.draggable) {
        e.preventDefault();
        return;
      }
      ui.draggedTaskId = task.id;
      ui.draggedInCompletedList = inCompletedGroup;
      li.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', task.id);
      }
    });
    li.addEventListener('dragend', () => {
      li.draggable = false;
      ui.draggedTaskId = null;
      li.classList.remove('dragging');
      document.querySelectorAll('.task-item.drag-over').forEach((n) => n.classList.remove('drag-over'));
    });
    li.addEventListener('dragover', (e) => {
      if (!ui.draggedTaskId || ui.draggedTaskId === task.id) return;
      if (ui.draggedInCompletedList !== inCompletedGroup) return;
      e.preventDefault();
      li.classList.add('drag-over');
    });
    li.addEventListener('dragleave', () => {
      li.classList.remove('drag-over');
    });
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      li.classList.remove('drag-over');
      if (ui.draggedTaskId && ui.draggedTaskId !== task.id && ui.draggedInCompletedList === inCompletedGroup) {
        reorderTasks(ui.draggedTaskId, task.id);
      }
    });

    const mainRow = document.createElement('div');
    mainRow.className = 'task-main-row';

    const dragHandle = document.createElement('span');
    dragHandle.className = 'drag-handle';
    dragHandle.title = tr('dragTitle');
    dragHandle.innerHTML = `<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><circle cx="5" cy="4" r="1.2"/><circle cx="11" cy="4" r="1.2"/><circle cx="5" cy="8" r="1.2"/><circle cx="11" cy="8" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="11" cy="12" r="1.2"/></svg>`;
    dragHandle.addEventListener('mousedown', () => {
      li.draggable = true;
    });
    dragHandle.addEventListener('mouseup', () => {
      li.draggable = false;
    });
    mainRow.appendChild(dragHandle);

    const checkWrap = document.createElement('div');
    checkWrap.className = 'task-checkbox-wrap';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'task-checkbox';
    checkbox.checked = completed;
    checkbox.disabled = skipped;
    checkbox.setAttribute('aria-label', tr('checkTaskAria', { title: task.title }));
    checkbox.addEventListener('change', () => toggleTaskCompletion(task.id));
    checkWrap.appendChild(checkbox);
    mainRow.appendChild(checkWrap);

    const body = document.createElement('div');
    body.className = 'task-body';

    const titleLine = document.createElement('div');
    titleLine.className = 'task-title-line';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'task-title';
    titleSpan.textContent = task.title;
    titleSpan.addEventListener('click', () => {
      if (!skipped) toggleTaskCompletion(task.id);
    });
    titleLine.appendChild(titleSpan);

    if (task.note || task.url) {
      const noteInd = document.createElement('span');
      noteInd.className = 'note-indicator';
      noteInd.title = task.note ? tr('hasNoteTitle') : tr('hasUrlTitle');
      noteInd.innerHTML = task.note
        ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`
        : `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
      titleLine.appendChild(noteInd);
    }

    body.appendChild(titleLine);

    if (task.type === 'numeric') {
      const val = getNumericValue(task, periodKey);
      const pctNum = Math.min(100, Math.round((val / (task.targetValue || 1)) * 100));
      const colorCls = getProgressColorState(1, pctNum);
      const bar = document.createElement('div');
      bar.className = 'task-mini-bar';
      const fill = document.createElement('div');
      fill.className = `task-mini-bar-fill state-${colorCls}`;
      fill.style.width = `${pctNum}%`;
      bar.appendChild(fill);
      body.appendChild(bar);
    }

    const badges = document.createElement('div');
    badges.className = 'task-badges';

    const catBadge = document.createElement('span');
    catBadge.className = `cat-badge ${cat.css}`;
    catBadge.textContent = cat.label;
    badges.appendChild(catBadge);

    if (task.recurring) {
      const recBadge = document.createElement('span');
      recBadge.className = 'recurring-badge';
      recBadge.innerHTML = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>`;
      const recText = document.createElement('span');
      recText.textContent = getRecurrenceBadgeText(task);
      recBadge.appendChild(recText);
      badges.appendChild(recBadge);
    }

    if (streak > 0) {
      const unitShort = getTimeframeMeta(task.timeframe).unitShort;
      const streakBadge = document.createElement('span');
      streakBadge.className = 'streak-badge';
      streakBadge.title = tr('streakTitle', { n: streak, unit: unitShort });
      streakBadge.textContent = `🔥 ${streak} ${unitShort}`;
      badges.appendChild(streakBadge);
    }

    if (skipped) {
      const skipBadge = document.createElement('span');
      skipBadge.className = 'skipped-badge';
      skipBadge.textContent = tr('skippedBadge');
      badges.appendChild(skipBadge);
    }

    if (task.type === 'standard' && subStats.total > 0) {
      const subPill = document.createElement('span');
      subPill.className = 'subtask-pill';
      subPill.textContent = `✓ ${subStats.done}/${subStats.total}`;
      badges.appendChild(subPill);
    }

    if (parentTask) {
      const pBadge = document.createElement('span');
      pBadge.className = 'parent-badge';
      pBadge.title = tr('parentBadgeTitle', { title: parentTask.title });
      pBadge.textContent = `↗ ${parentTask.title}`;
      badges.appendChild(pBadge);
    }

    body.appendChild(badges);
    mainRow.appendChild(body);

    if (task.type === 'numeric' && !skipped) {
      const val = getNumericValue(task, periodKey);
      const stepper = document.createElement('div');
      stepper.className = 'numeric-stepper';

      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'step-btn';
      decBtn.textContent = '−';
      decBtn.title = tr('decStepTitle', { step: task.stepValue });
      decBtn.disabled = val <= 0;
      decBtn.setAttribute('aria-label', tr('decStepTitle', { step: task.stepValue }));
      decBtn.addEventListener('click', (e) => {
        FX.spawnRipple(decBtn, e);
        adjustNumericTask(task.id, -task.stepValue);
      });

      const valText = document.createElement('span');
      valText.className = 'numeric-value-text';
      valText.textContent = `${val} / ${task.targetValue}${task.unit ? ' ' + task.unit : ''}`;

      const incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'step-btn';
      incBtn.textContent = '+';
      incBtn.title = tr('incStepTitle', { step: task.stepValue });
      incBtn.setAttribute('aria-label', tr('incStepTitle', { step: task.stepValue }));
      incBtn.addEventListener('click', (e) => {
        FX.spawnRipple(incBtn, e);
        adjustNumericTask(task.id, task.stepValue);
      });

      stepper.appendChild(decBtn);
      stepper.appendChild(valText);
      stepper.appendChild(incBtn);
      mainRow.appendChild(stepper);
    }

    const actions = document.createElement('div');
    actions.className = 'task-actions';

    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'task-action-btn expand-btn';
    expandBtn.title = isExpanded ? tr('hideDetailTitle') : tr('showDetailTitle');
    expandBtn.setAttribute('aria-label', expandBtn.title);
    expandBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
    expandBtn.addEventListener('click', () => {
      if (ui.expandedTaskIds.has(task.id)) ui.expandedTaskIds.delete(task.id);
      else ui.expandedTaskIds.add(task.id);
      renderTracker();
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'task-action-btn edit';
    editBtn.title = tr('editTitle');
    editBtn.setAttribute('aria-label', `${tr('editTitle')}: ${task.title}`);
    editBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`;
    editBtn.addEventListener('click', () => openEditModal(task.id));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'task-action-btn delete';
    deleteBtn.title = tr('deleteTitle');
    deleteBtn.setAttribute('aria-label', `${tr('deleteTitle')}: ${task.title}`);
    deleteBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
    deleteBtn.addEventListener('click', () => requestDeleteTask(task.id));

    actions.appendChild(expandBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    mainRow.appendChild(actions);

    li.appendChild(mainRow);

    if (isExpanded) {
      const drawer = document.createElement('div');
      drawer.className = 'task-drawer';

      if (task.note) {
        const noteP = document.createElement('p');
        noteP.className = 'drawer-note';
        noteP.textContent = task.note;
        drawer.appendChild(noteP);
      }

      if (task.url || task.recurring) {
        const metaBar = document.createElement('div');
        metaBar.className = 'drawer-meta-bar';

        if (task.url) {
          const linkA = document.createElement('a');
          linkA.className = 'drawer-link-pill';
          linkA.href = task.url;
          linkA.target = '_blank';
          linkA.rel = 'noopener noreferrer';
          linkA.textContent = `↗ ${task.url.replace(/^https?:\/\//i, '')}`;
          metaBar.appendChild(linkA);
        }

        if (task.recurring) {
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = `skip-rest-btn${skipped ? ' active' : ''}`;
          skipBtn.textContent = skipped ? tr('unskipThisPeriod') : tr('skipThisPeriod');
          skipBtn.addEventListener('click', () => toggleTaskSkip(task.id));
          metaBar.appendChild(skipBtn);
        }

        drawer.appendChild(metaBar);
      }

      if (task.type === 'standard') {
        const subBox = document.createElement('div');
        subBox.className = 'subtasks-box';

        if (task.subtasks.length > 0) {
          const subUl = document.createElement('ul');
          subUl.className = 'subtask-list';
          const compMap = (task.subtaskCompletions && task.subtaskCompletions[periodKey]) || {};

          task.subtasks.forEach((sub) => {
            const isSubDone = Boolean(compMap[sub.id]);
            const sLi = document.createElement('li');
            sLi.className = `subtask-row${isSubDone ? ' done' : ''}`;

            const sChk = document.createElement('input');
            sChk.type = 'checkbox';
            sChk.className = 'subtask-check';
            sChk.checked = isSubDone;
            sChk.disabled = skipped;
            sChk.addEventListener('change', () => toggleSubtask(task.id, sub.id));

            const sTxt = document.createElement('span');
            sTxt.className = 'subtask-text';
            sTxt.textContent = sub.title;

            const sDel = document.createElement('button');
            sDel.type = 'button';
            sDel.className = 'subtask-del-btn';
            sDel.title = tr('deleteSubtaskTitle');
            sDel.textContent = '×';
            sDel.addEventListener('click', () => deleteSubtask(task.id, sub.id));

            sLi.appendChild(sChk);
            sLi.appendChild(sTxt);
            sLi.appendChild(sDel);
            subUl.appendChild(sLi);
          });
          subBox.appendChild(subUl);
        }

        const subForm = document.createElement('form');
        subForm.className = 'subtask-add-form';
        const subInput = document.createElement('input');
        subInput.type = 'text';
        subInput.className = 'subtask-input';
        subInput.maxLength = 120;
        subInput.placeholder = tr('addSubtaskPlaceholder');
        const subBtn = document.createElement('button');
        subBtn.type = 'submit';
        subBtn.className = 'subtask-add-btn';
        subBtn.textContent = tr('addBtn');
        subForm.appendChild(subInput);
        subForm.appendChild(subBtn);
        subForm.addEventListener('submit', (e) => {
          e.preventDefault();
          const val = subInput.value.trim();
          if (!val) return;
          addSubtask(task.id, val);
        });
        subBox.appendChild(subForm);

        drawer.appendChild(subBox);
      } else if (!task.note && !task.url && !task.recurring) {
        const hintP = document.createElement('p');
        hintP.className = 'drawer-note';
        hintP.textContent = tr('numericDrawerHint');
        drawer.appendChild(hintP);
      }

      li.appendChild(drawer);
    }

    return li;
  }

  function renderTaskLists(metrics, periodKey) {
    const periodTasks = metrics.visible;
    const hasAnyTasks = periodTasks.length > 0;
    el.filterBar.hidden = !hasAnyTasks;

    const filtered = periodTasks.filter((task) => {
      const done = isTaskCompleted(task, periodKey);
      if (ui.filterStatus === 'active' && done) return false;
      if (ui.filterStatus === 'completed' && !done) return false;
      if (ui.filterCategory !== 'all' && (task.category || 'genel') !== ui.filterCategory) return false;
      return true;
    });

    el.taskList.innerHTML = '';
    el.completedTaskList.innerHTML = '';
    el.completedSection.hidden = true;

    if (filtered.length === 0) {
      el.emptyState.hidden = false;
      if (!hasAnyTasks) {
        el.emptyStateTitle.textContent = tr('emptyNoTasksTitle');
        el.emptyStateDesc.textContent = tr('emptyNoTasksDesc');
      } else {
        el.emptyStateTitle.textContent = tr('emptyFilterTitle');
        el.emptyStateDesc.textContent = tr('emptyFilterDesc');
      }
      return;
    }

    el.emptyState.hidden = true;

    const shouldSplitCompleted = data.settings.groupCompleted && ui.filterStatus === 'all';
    if (shouldSplitCompleted) {
      const activeItems = [];
      const doneItems = [];
      filtered.forEach((t) => {
        if (isTaskCompleted(t, periodKey) || isTaskSkipped(t, periodKey)) doneItems.push(t);
        else activeItems.push(t);
      });

      const activeFrag = document.createDocumentFragment();
      activeItems.forEach((t) => activeFrag.appendChild(createTaskElement(t, periodKey)));
      el.taskList.appendChild(activeFrag);

      if (doneItems.length > 0) {
        el.completedSection.hidden = false;
        el.completedSectionLabel.textContent = tr('completedGroupLabel', { n: doneItems.length });
        el.completedToggleBtn.setAttribute('aria-expanded', String(ui.completedExpanded));
        el.completedTaskList.hidden = !ui.completedExpanded;
        const doneFrag = document.createDocumentFragment();
        doneItems.forEach((t) => doneFrag.appendChild(createTaskElement(t, periodKey)));
        el.completedTaskList.appendChild(doneFrag);
      }
    } else {
      const frag = document.createDocumentFragment();
      filtered.forEach((t) => frag.appendChild(createTaskElement(t, periodKey)));
      el.taskList.appendChild(frag);
    }
  }

  function renderTracker() {
    applyThemeAndSettings();
    renderTabs();
    renderPeriodNav();

    const periodKey = getCurrentPeriodKey();
    const metrics = computePeriodMetrics(ui.timeframe, periodKey);
    renderChart(metrics);
    renderTaskLists(metrics, periodKey);
    if (ui.miniCalOpen) renderMiniCalendar();
  }

  function triggerTaskCheckEffect(taskId) {
    const selector = `[data-task-id="${CSS.escape(taskId)}"]`;
    const li = el.taskList.querySelector(selector) || el.completedTaskList.querySelector(selector);
    if (!li) return;
    li.classList.add('just-completed');
    const checkWrap = li.querySelector('.task-checkbox-wrap');
    if (checkWrap) {
      const burst = document.createElement('span');
      burst.className = 'check-burst';
      checkWrap.appendChild(burst);
      setTimeout(() => burst.remove(), 400);
    }
    setTimeout(() => li.classList.remove('just-completed'), 440);
  }

  function checkAndCelebrate100(prevMetrics, nextMetrics, fallbackSound) {
    if (nextMetrics.total > 0 && nextMetrics.pct === 100 && prevMetrics.pct < 100) {
      FX.play('completeAll');
      FX.launchConfetti(el.donutContainer);
      showToast(tr('toastCelebrate100'));
    } else if (fallbackSound) {
      FX.play(fallbackSound);
    }
  }

  // --- Görev Eylemleri ---
  function addTaskFromForm() {
    const cleanTitle = el.taskTitleInput.value.trim();
    if (!cleanTitle) {
      el.taskTitleInput.focus();
      showToast(tr('toastEnterTitle'));
      return;
    }

    const isNumeric = ui.addType === 'numeric';
    const rawTarget = Number(el.addTargetInput.value);
    const rawStep = Number(el.addStepInput.value);
    if (isNumeric && (!Number.isFinite(rawTarget) || rawTarget <= 0 || !Number.isFinite(rawStep) || rawStep <= 0)) {
      ui.addExtraOpen = true;
      el.extraOptionsToggleBtn.setAttribute('aria-pressed', 'true');
      el.addExtraPanel.hidden = false;
      showToast(tr('toastNumericPositive'));
      return;
    }

    const rawUrl = el.addUrlInput.value.trim();
    const url = sanitizeUrl(rawUrl);
    if (rawUrl && !url) {
      ui.addExtraOpen = true;
      el.extraOptionsToggleBtn.setAttribute('aria-pressed', 'true');
      el.addExtraPanel.hidden = false;
      el.addUrlInput.focus();
      showToast(tr('toastInvalidUrl'));
      return;
    }

    const periodKey = getCurrentPeriodKey();
    const tfTasks = data.tasks.filter((t) => t.timeframe === ui.timeframe);
    const maxOrder = tfTasks.reduce((m, t) => Math.max(m, t.order || 0), -1);
    const targetVal = isNumeric ? Math.max(0.1, rawTarget) : 8;
    const stepVal = isNumeric ? Math.max(0.1, rawStep) : 1;
    const unit = el.addUnitInput.value.trim().slice(0, 16);
    const note = el.addNoteInput.value.trim().slice(0, 140);
    const parentId = (data.settings.enableParentLinking && ui.timeframe !== 'yearly' && el.addParentSelect.value)
      ? el.addParentSelect.value
      : null;

    const task = normalizeTask({
      id: generateId(),
      timeframe: ui.timeframe,
      title: cleanTitle,
      category: el.taskCategorySelect.value,
      type: isNumeric ? 'numeric' : 'standard',
      targetValue: targetVal,
      stepValue: stepVal,
      unit,
      parentId,
      recurring: ui.addRecurring,
      recurrenceRule: ui.addRecurring ? el.addRecurrenceRule.value : 'every',
      customDays: ui.addCustomDays.slice(),
      periodKey,
      note,
      url,
      order: maxOrder + 1,
      createdAt: Date.now()
    }, maxOrder + 1);

    data.tasks.push(task);
    saveState();
    FX.play('add');

    el.taskTitleInput.value = '';
    el.addNoteInput.value = '';
    el.addNoteCounter.textContent = '0/140';
    el.addUrlInput.value = '';
    el.addParentSelect.value = '';
    if (ui.addRecurring) {
      ui.addRecurring = false;
      el.recurringToggleBtn.setAttribute('aria-pressed', 'false');
    }

    renderTracker();
    showToast(task.recurring ? tr('toastRecAdded') : tr('toastTaskAdded'));
    el.taskTitleInput.focus();
  }

  function toggleTaskCompletion(taskId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const periodKey = getCurrentPeriodKey();
    if (isTaskSkipped(task, periodKey)) return;

    const prevMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const wasDone = isTaskCompleted(task, periodKey);
    const nextDone = !wasDone;

    if (task.type === 'numeric') {
      if (!task.progress) task.progress = {};
      task.progress[periodKey] = nextDone ? task.targetValue : 0;
      if (!task.completions) task.completions = {};
      task.completions[periodKey] = nextDone;
    } else if (task.subtasks.length > 0) {
      if (!task.subtaskCompletions) task.subtaskCompletions = {};
      const map = {};
      task.subtasks.forEach((s) => {
        map[s.id] = nextDone;
      });
      task.subtaskCompletions[periodKey] = map;
      task.completions[periodKey] = nextDone;
    } else {
      if (!task.completions) task.completions = {};
      task.completions[periodKey] = nextDone;
    }

    saveState();
    const nextMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    renderTracker();

    if (nextDone) {
      triggerTaskCheckEffect(taskId);
      checkAndCelebrate100(prevMetrics, nextMetrics, 'check');
    } else {
      FX.play('uncheck');
    }
  }

  function adjustNumericTask(taskId, delta) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task || task.type !== 'numeric') return;
    const periodKey = getCurrentPeriodKey();
    if (isTaskSkipped(task, periodKey)) return;

    const prevMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const wasDone = isTaskCompleted(task, periodKey);
    if (!task.progress) task.progress = {};
    const cur = getNumericValue(task, periodKey);
    const nextVal = Math.max(0, roundClean(cur + delta));
    if (nextVal === cur) return;

    task.progress[periodKey] = nextVal;
    const nowDone = nextVal >= task.targetValue;
    task.completions[periodKey] = nowDone;

    saveState();
    const nextMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    renderTracker();

    if (delta > 0) {
      if (!wasDone && nowDone) {
        triggerTaskCheckEffect(taskId);
        checkAndCelebrate100(prevMetrics, nextMetrics, 'check');
      } else {
        checkAndCelebrate100(prevMetrics, nextMetrics, 'stepUp');
      }
    } else {
      FX.play('stepDown');
    }
  }

  function addSubtask(taskId, title) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const periodKey = getCurrentPeriodKey();
    task.subtasks.push({ id: generateId(), title: title.slice(0, 120) });
    if (task.type !== 'numeric') {
      if (!task.completions) task.completions = {};
      task.completions[periodKey] = false;
    }
    saveState();
    FX.play('add');
    renderTracker();
  }

  function toggleSubtask(taskId, subId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const periodKey = getCurrentPeriodKey();
    const prevMetrics = computePeriodMetrics(ui.timeframe, periodKey);

    if (!task.subtaskCompletions) task.subtaskCompletions = {};
    if (!task.subtaskCompletions[periodKey]) task.subtaskCompletions[periodKey] = {};
    const nextVal = !task.subtaskCompletions[periodKey][subId];
    task.subtaskCompletions[periodKey][subId] = nextVal;

    const allDone = task.subtasks.every((s) => Boolean(task.subtaskCompletions[periodKey][s.id]));
    task.completions[periodKey] = allDone;

    saveState();
    const nextMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    renderTracker();

    if (nextVal) {
      if (allDone) triggerTaskCheckEffect(taskId);
      checkAndCelebrate100(prevMetrics, nextMetrics, allDone ? 'check' : 'stepUp');
    } else {
      FX.play('uncheck');
    }
  }

  function deleteSubtask(taskId, subId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const periodKey = getCurrentPeriodKey();
    const prevMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const wasDone = isTaskCompleted(task, periodKey);

    task.subtasks = task.subtasks.filter((s) => s.id !== subId);
    if (task.subtaskCompletions && typeof task.subtaskCompletions === 'object') {
      Object.keys(task.subtaskCompletions).forEach((k) => {
        if (task.subtaskCompletions[k]) delete task.subtaskCompletions[k][subId];
      });
    }

    if (task.type !== 'numeric') {
      if (!task.completions) task.completions = {};
      if (task.subtasks.length > 0) {
        const map = (task.subtaskCompletions && task.subtaskCompletions[periodKey]) || {};
        task.completions[periodKey] = task.subtasks.every((s) => Boolean(map[s.id]));
      } else {
        task.completions[periodKey] = wasDone;
      }
    }

    saveState();
    const nextMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const nowDone = isTaskCompleted(task, periodKey);
    renderTracker();

    if (!wasDone && nowDone) {
      triggerTaskCheckEffect(taskId);
      checkAndCelebrate100(prevMetrics, nextMetrics, 'check');
    } else {
      FX.play('delete');
    }
  }

  function toggleTaskSkip(taskId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task || !task.recurring) return;
    const periodKey = getCurrentPeriodKey();
    if (!task.skippedPeriods) task.skippedPeriods = {};
    const nextSkipped = !task.skippedPeriods[periodKey];
    if (nextSkipped) task.skippedPeriods[periodKey] = true;
    else delete task.skippedPeriods[periodKey];

    saveState();
    FX.play('click');
    renderTracker();
    showToast(nextSkipped ? tr('toastMarkedRest') : tr('toastUnmarkedRest'));
  }

  function reorderTasks(sourceId, targetId) {
    const tfTasks = data.tasks
      .filter((t) => t.timeframe === ui.timeframe)
      .sort((a, b) => (a.order - b.order) || ((a.createdAt || 0) - (b.createdAt || 0)));
    const srcIdx = tfTasks.findIndex((t) => t.id === sourceId);
    const tgtIdx = tfTasks.findIndex((t) => t.id === targetId);
    if (srcIdx < 0 || tgtIdx < 0) return;

    const [moved] = tfTasks.splice(srcIdx, 1);
    tfTasks.splice(tgtIdx, 0, moved);
    tfTasks.forEach((t, i) => {
      t.order = i;
    });

    saveState();
    FX.play('click');
    renderTracker();
  }

  // --- Düzenleme & Silme Modalları ---
  function openEditModal(taskId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;

    ui.editingTaskId = taskId;
    ui.editType = task.type;
    ui.editCustomDays = Array.isArray(task.customDays) ? task.customDays.slice() : [1, 3, 5];

    el.editTitleInput.value = task.title;
    el.editCategorySelect.value = task.category || 'genel';

    el.editTypeBtns.forEach((b) => b.classList.toggle('active', b.dataset.editType === ui.editType));
    el.editNumericFields.hidden = ui.editType !== 'numeric';
    el.editTargetInput.value = task.targetValue || 8;
    el.editStepInput.value = task.stepValue || 1;
    el.editUnitInput.value = task.unit || '';

    const canParent = data.settings.enableParentLinking && task.timeframe !== 'yearly';
    el.editParentField.hidden = !canParent;
    if (canParent) {
      populateParentSelect(el.editParentSelect, task.timeframe, task.parentId, ui.dates[task.timeframe]);
    }

    el.editRecurringCheckbox.checked = Boolean(task.recurring);
    el.editRecurringLabel.textContent = tr('autoRepeatLabel', {
      label: getTimeframeMeta(task.timeframe).recurringLabel.toLowerCase()
    });
    populateRecurrenceSelect(el.editRecurrenceRule, task.timeframe, task.recurrenceRule);
    el.editRecurrencePanel.hidden = !task.recurring;
    el.editCustomDaysRow.hidden = !(task.recurring && task.timeframe === 'daily' && el.editRecurrenceRule.value === 'custom_days');
    el.editDayChips.forEach((c) => {
      c.classList.toggle('active', ui.editCustomDays.includes(Number(c.dataset.editDay)));
    });

    el.editNoteInput.value = task.note || '';
    el.editNoteCounter.textContent = `${(task.note || '').length}/140`;
    el.editUrlInput.value = task.url || '';

    el.editModal.hidden = false;
    el.editTitleInput.focus();
  }

  function saveEditedTask() {
    const task = data.tasks.find((t) => t.id === ui.editingTaskId);
    if (!task) return;

    const newTitle = el.editTitleInput.value.trim();
    if (!newTitle) {
      el.editTitleInput.focus();
      showToast(tr('toastEnterTitle'));
      return;
    }

    if (ui.editType === 'numeric') {
      const rt = Number(el.editTargetInput.value);
      const rs = Number(el.editStepInput.value);
      if (!Number.isFinite(rt) || rt <= 0 || !Number.isFinite(rs) || rs <= 0) {
        showToast(tr('toastNumericPositive'));
        return;
      }
    }

    const rawEditUrl = el.editUrlInput.value.trim();
    const cleanEditUrl = sanitizeUrl(rawEditUrl);
    if (rawEditUrl && !cleanEditUrl) {
      el.editUrlInput.focus();
      showToast(tr('toastInvalidUrl'));
      return;
    }

    const periodKey = getCurrentPeriodKey();
    const prevMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const wasDone = isTaskCompleted(task, periodKey);
    const wasRecurring = Boolean(task.recurring);
    const nowRecurring = el.editRecurringCheckbox.checked;

    const updatedParentId = (data.settings.enableParentLinking && task.timeframe !== 'yearly')
      ? (el.editParentSelect.value || null)
      : task.parentId;
    const updatedCategory = CATEGORY_CSS[el.editCategorySelect.value] ? el.editCategorySelect.value : 'genel';
    const updatedTarget = ui.editType === 'numeric' ? Math.max(0.1, Number(el.editTargetInput.value) || 1) : task.targetValue;
    const updatedStep = ui.editType === 'numeric' ? Math.max(0.1, Number(el.editStepInput.value) || 1) : task.stepValue;
    const updatedUnit = ui.editType === 'numeric' ? el.editUnitInput.value.trim().slice(0, 16) : task.unit;
    const updatedNote = el.editNoteInput.value.trim().slice(0, 140);

    let activeTargetTask = task;
    if (wasRecurring && !nowRecurring && periodKey > task.periodKey) {
      const curComp = Boolean(task.completions && task.completions[periodKey]);
      const curProg = getNumericValue(task, periodKey);
      const curSubMap = (task.subtaskCompletions && task.subtaskCompletions[periodKey])
        ? Object.assign({}, task.subtaskCompletions[periodKey])
        : {};

      task.endBeforePeriodKey = periodKey;
      ['completions', 'progress', 'subtaskCompletions', 'skippedPeriods'].forEach((prop) => {
        if (task[prop] && typeof task[prop] === 'object') {
          Object.keys(task[prop]).forEach((k) => {
            if (k >= periodKey) delete task[prop][k];
          });
        }
      });

      const singleCopy = normalizeTask({
        id: generateId(),
        timeframe: task.timeframe,
        title: newTitle.slice(0, 180),
        category: updatedCategory,
        type: ui.editType,
        targetValue: updatedTarget,
        stepValue: updatedStep,
        unit: updatedUnit,
        progress: ui.editType === 'numeric' ? { [periodKey]: curProg } : {},
        subtasks: task.subtasks.map((s) => ({ id: s.id, title: s.title })),
        subtaskCompletions: { [periodKey]: curSubMap },
        parentId: updatedParentId,
        recurring: false,
        periodKey,
        completions: { [periodKey]: curComp },
        note: updatedNote,
        url: cleanEditUrl,
        order: task.order,
        createdAt: Date.now()
      }, task.order);

      data.tasks.push(singleCopy);
      activeTargetTask = singleCopy;
    } else {
      task.title = newTitle.slice(0, 180);
      task.category = updatedCategory;
      task.type = ui.editType;
      if (task.type === 'numeric') {
        task.targetValue = updatedTarget;
        task.stepValue = updatedStep;
        task.unit = updatedUnit;
      }
      task.parentId = updatedParentId;
      task.recurring = nowRecurring;
      task.recurrenceRule = nowRecurring ? el.editRecurrenceRule.value : 'every';
      task.customDays = ui.editCustomDays.length > 0 ? ui.editCustomDays.slice() : [1, 3, 5];

      if (!wasRecurring && nowRecurring) {
        task.endBeforePeriodKey = null;
        task.excludedPeriods = [];
      } else if (wasRecurring && !nowRecurring) {
        task.periodKey = periodKey;
        task.endBeforePeriodKey = null;
        task.excludedPeriods = [];
      }

      task.note = updatedNote;
      task.url = cleanEditUrl;
    }

    if (activeTargetTask.type === 'numeric') {
      if (!activeTargetTask.completions) activeTargetTask.completions = {};
      const progKeys = new Set([periodKey, ...Object.keys(activeTargetTask.progress || {})]);
      progKeys.forEach((k) => {
        activeTargetTask.completions[k] = getNumericValue(activeTargetTask, k) >= activeTargetTask.targetValue;
      });
    }

    saveState();
    const nextMetrics = computePeriodMetrics(ui.timeframe, periodKey);
    const nowDone = isTaskCompleted(activeTargetTask, periodKey);
    closeModal('editModal');
    renderTracker();
    if (!wasDone && nowDone) {
      triggerTaskCheckEffect(activeTargetTask.id);
      checkAndCelebrate100(prevMetrics, nextMetrics, 'check');
    } else {
      FX.play('add');
    }
    showToast(tr('toastTaskUpdated'));
  }

  function clearTaskReferences(deletedTaskId) {
    data.tasks.forEach((t) => {
      if (t.parentId === deletedTaskId) t.parentId = null;
    });
    if (data.focus.linkedTaskId === deletedTaskId) {
      data.focus.linkedTaskId = '';
    }
  }

  function deletePeriodMapsKey(task, key) {
    if (task.completions) delete task.completions[key];
    if (task.progress) delete task.progress[key];
    if (task.subtaskCompletions) delete task.subtaskCompletions[key];
    if (task.skippedPeriods) delete task.skippedPeriods[key];
  }

  function requestDeleteTask(taskId) {
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task) return;

    if (!task.recurring) {
      data.tasks = data.tasks.filter((t) => t.id !== taskId);
      clearTaskReferences(taskId);
      saveState();
      FX.play('delete');
      renderTracker();
      showToast(tr('toastTaskDeleted'));
      return;
    }

    FX.play('click');
    ui.deletingTaskId = taskId;
    el.deleteModalDesc.textContent = tr('delRecQuestion', { title: task.title });
    el.deleteRecurringModal.hidden = false;
  }

  function executeRecurringDelete(mode) {
    const task = data.tasks.find((t) => t.id === ui.deletingTaskId);
    if (!task) {
      closeModal('deleteRecurringModal');
      return;
    }

    const periodKey = getCurrentPeriodKey();
    if (mode === 'only-this') {
      if (!Array.isArray(task.excludedPeriods)) task.excludedPeriods = [];
      if (!task.excludedPeriods.includes(periodKey)) task.excludedPeriods.push(periodKey);
      deletePeriodMapsKey(task, periodKey);
      showToast(tr('toastDelOnlyThis'));
    } else if (mode === 'from-here') {
      if (periodKey <= task.periodKey) {
        data.tasks = data.tasks.filter((t) => t.id !== task.id);
        clearTaskReferences(task.id);
      } else {
        task.endBeforePeriodKey = periodKey;
        ['completions', 'progress', 'subtaskCompletions', 'skippedPeriods'].forEach((prop) => {
          if (task[prop] && typeof task[prop] === 'object') {
            Object.keys(task[prop]).forEach((k) => {
              if (k >= periodKey) delete task[prop][k];
            });
          }
        });
        if (Array.isArray(task.excludedPeriods)) {
          task.excludedPeriods = task.excludedPeriods.filter((k) => k < periodKey);
        }
      }
      showToast(tr('toastDelFromHere'));
    } else {
      data.tasks = data.tasks.filter((t) => t.id !== task.id);
      clearTaskReferences(task.id);
      showToast(tr('toastDelAll'));
    }

    saveState();
    FX.play('delete');
    closeModal('deleteRecurringModal');
    renderTracker();
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.hidden = true;
    if (modalId === 'editModal') ui.editingTaskId = null;
    if (modalId === 'deleteRecurringModal') ui.deletingTaskId = null;
  }

  function closeAllModals() {
    ['settingsModal', 'heatmapModal', 'searchModal', 'editModal', 'deleteRecurringModal'].forEach(closeModal);
  }

  // --- Takvim Isı Haritası (#7) ---
  function renderHeatmap() {
    const year = ui.heatmapYear;
    const monthsShort = tr('monthsShort');
    const fmtPct = (p) => (I18N ? I18N.formatPercent(p) : `%${p}`);
    el.hmYearLabel.textContent = String(year);
    el.heatmapGrid.innerHTML = '';
    el.heatmapMonthsRow.innerHTML = '';

    const jan1 = makeNoonDate(year, 0, 1);
    const dec31 = makeNoonDate(year, 11, 31);
    const startPad = (jan1.getDay() || 7) - 1;

    let activeDays = 0;
    let perfectDays = 0;
    let bestStreak = 0;
    let curStreak = 0;

    const gridFrag = document.createDocumentFragment();
    for (let p = 0; p < startPad; p++) {
      const pad = document.createElement('span');
      pad.className = 'hm-cell hm-pad';
      gridFrag.appendChild(pad);
    }

    const monthColumns = [];
    let colIdx = 0;
    let rowIdx = startPad;
    const cursor = new Date(jan1);
    const todayKey = getPeriodKey('daily', todayNoon());

    while (cursor <= dec31) {
      if (cursor.getDate() === 1) {
        monthColumns.push({ col: colIdx, label: monthsShort[cursor.getMonth()] });
      }
      const key = getPeriodKey('daily', cursor);
      const dateLabel = formatFullDate(cursor);
      let lvl = 'lvl-empty';
      let infoText = tr('hmNoTask', { date: dateLabel });

      if (key > todayKey) {
        const plannedOneOff = data.tasks.filter((t) => t.timeframe === 'daily' && !t.recurring && t.periodKey === key).length;
        lvl = 'lvl-future';
        infoText = plannedOneOff > 0
          ? tr('hmFuturePlanned', { date: dateLabel, n: plannedOneOff })
          : tr('hmFuture', { date: dateLabel });
      } else {
        const m = computePeriodMetrics('daily', key);
        const allSkippedRest = m.visible.length > 0 && m.total === 0;
        if (allSkippedRest) {
          lvl = 'lvl-rest';
          infoText = tr('hmRestDay', { date: dateLabel });
        } else if (m.total > 0) {
          activeDays += 1;
          infoText = tr('hmDayStats', { date: dateLabel, pct: fmtPct(m.pct), done: m.done, total: m.total });
          if (m.pct === 100) {
            lvl = 'lvl-perfect';
            perfectDays += 1;
            curStreak += 1;
            if (curStreak > bestStreak) bestStreak = curStreak;
          } else if (m.pct >= 70) {
            lvl = 'lvl-green';
            curStreak += 1;
            if (curStreak > bestStreak) bestStreak = curStreak;
          } else if (m.pct >= 30) {
            lvl = 'lvl-yellow';
            curStreak = 0;
          } else {
            lvl = 'lvl-red';
            curStreak = 0;
          }
        } else {
          curStreak = 0;
        }
      }

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `hm-cell ${lvl}`;
      cell.title = infoText;
      cell.setAttribute('aria-label', infoText);
      const jumpDate = new Date(cursor);
      cell.addEventListener('mouseenter', () => {
        el.hmHoverInfo.textContent = infoText;
      });
      cell.addEventListener('click', () => {
        ui.timeframe = 'daily';
        data.session.timeframe = 'daily';
        ui.dates.daily = makeNoonDate(jumpDate.getFullYear(), jumpDate.getMonth(), jumpDate.getDate());
        closeAllModals();
        setActiveView('tracker');
        FX.play('click');
      });
      gridFrag.appendChild(cell);

      rowIdx += 1;
      if (rowIdx === 7) {
        rowIdx = 0;
        colIdx += 1;
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    el.heatmapGrid.appendChild(gridFrag);

    const totalCols = colIdx + (rowIdx > 0 ? 1 : 0);
    const monthFrag = document.createDocumentFragment();
    for (let c = 0; c < totalCols; c++) {
      const span = document.createElement('span');
      const found = monthColumns.find((mc) => mc.col === c);
      span.textContent = found ? found.label : '';
      monthFrag.appendChild(span);
    }
    el.heatmapMonthsRow.appendChild(monthFrag);

    el.hmActiveDaysPill.textContent = tr('hmActiveDays', { n: activeDays });
    el.hmPerfectDaysPill.textContent = tr('hmPerfectDays', { n: perfectDays });
    el.hmBestStreakPill.textContent = tr('hmBestStreak', { n: bestStreak });
    el.hmHoverInfo.textContent = tr('hmHoverDefault');
  }

  function findBestPeriodDateForTask(task) {
    if (!task.recurring) {
      return parsePeriodKeyToDate(task.timeframe, task.periodKey);
    }
    const tf = task.timeframe;
    const today = todayNoon();
    const todayKey = getPeriodKey(tf, today);

    if (isTaskVisibleInPeriod(task, tf, todayKey)) {
      return today;
    }

    let baseDate = today;
    if (todayKey < task.periodKey) {
      baseDate = parsePeriodKeyToDate(tf, task.periodKey);
    } else if (task.endBeforePeriodKey && todayKey >= task.endBeforePeriodKey) {
      baseDate = shiftDate(tf, parsePeriodKeyToDate(tf, task.endBeforePeriodKey), -1);
    }

    for (let step = 0; step <= 14; step++) {
      const fwd = shiftDate(tf, baseDate, step);
      if (isTaskVisibleInPeriod(task, tf, getPeriodKey(tf, fwd))) return fwd;
      if (step > 0) {
        const bwd = shiftDate(tf, baseDate, -step);
        if (isTaskVisibleInPeriod(task, tf, getPeriodKey(tf, bwd))) return bwd;
      }
    }
    return parsePeriodKeyToDate(tf, task.periodKey);
  }

  // --- Hızlı Arama (#16) ---
  function openSearchModal() {
    el.searchModal.hidden = false;
    el.searchInput.value = '';
    renderSearchResults('');
    el.searchInput.focus();
  }

  function renderSearchResults(query) {
    const localeTag = data.lang === 'en' ? 'en' : 'tr';
    const q = query.trim().toLocaleLowerCase(localeTag);
    const results = data.tasks.filter((t) => {
      if (!q) return true;
      const catLabel = getCategoryInfo(t.category).label.toLocaleLowerCase(localeTag);
      const tfName = getTimeframeMeta(t.timeframe).name.toLocaleLowerCase(localeTag);
      return (
        t.title.toLocaleLowerCase(localeTag).includes(q) ||
        (t.note && t.note.toLocaleLowerCase(localeTag).includes(q)) ||
        catLabel.includes(q) ||
        tfName.includes(q)
      );
    }).slice(0, 30);

    el.searchResultsList.innerHTML = '';
    el.searchEmptyText.hidden = results.length > 0;

    const frag = document.createDocumentFragment();
    results.forEach((task) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';

      const main = document.createElement('div');
      main.className = 'sr-main';
      const title = document.createElement('span');
      title.className = 'sr-title';
      title.textContent = task.title;
      const meta = document.createElement('span');
      meta.className = 'sr-meta';
      const cat = getCategoryInfo(task.category);
      meta.textContent = `${getTimeframeMeta(task.timeframe).name} • ${cat.label} • ${task.recurring ? getRecurrenceBadgeText(task) : task.periodKey}`;
      main.appendChild(title);
      main.appendChild(meta);

      const arrow = document.createElement('span');
      arrow.className = 'sr-meta';
      arrow.textContent = tr('searchGo');

      btn.appendChild(main);
      btn.appendChild(arrow);
      btn.addEventListener('click', () => {
        ui.timeframe = task.timeframe;
        data.session.timeframe = task.timeframe;
        ui.dates[task.timeframe] = findBestPeriodDateForTask(task);
        closeModal('searchModal');
        setActiveView('tracker');
        FX.play('click');
        requestAnimationFrame(() => {
          const item = document.querySelector(`[data-task-id="${CSS.escape(task.id)}"]`);
          if (item) {
            item.scrollIntoView({ behavior: 'smooth', block: 'center' });
            item.classList.add('search-highlight');
            setTimeout(() => item.classList.remove('search-highlight'), 1400);
          }
        });
      });

      li.appendChild(btn);
      frag.appendChild(li);
    });
    el.searchResultsList.appendChild(frag);
  }

  // --- Odak Zamanlayıcısı & Günlük Çalışma Sayacı (#15) ---
  function addWorkIntervalMs(startMs, endMs) {
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return;
    const todayKey = getPeriodKey('daily', todayNoon());
    let cursor = startMs;
    while (cursor < endMs) {
      const d = new Date(cursor);
      const dayKey = getPeriodKey('daily', makeNoonDate(d.getFullYear(), d.getMonth(), d.getDate()));
      const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
      const sliceEnd = Math.min(endMs, nextMidnight);
      const delta = Math.max(0, sliceEnd - cursor);
      if (delta > 0) {
        if (dayKey === todayKey) {
          data.focus.dailyWork.accumulatedMs += delta;
        } else {
          data.focus.workHistory[dayKey] = Math.round((Number(data.focus.workHistory[dayKey]) || 0) + delta);
        }
      }
      cursor = sliceEnd;
    }
  }

  function syncCountdownElapsed(nowMs) {
    const f = data.focus;
    if (!f.countdownRunning || !f.countdownEndAt) return;
    const effectiveNow = Math.min(nowMs, f.countdownEndAt);
    if (f.countdownLastSyncAt && effectiveNow > f.countdownLastSyncAt) {
      addWorkIntervalMs(f.countdownLastSyncAt, effectiveNow);
    }
    f.countdownLastSyncAt = effectiveNow;
  }

  function syncMidnightRollover() {
    const dw = data.focus.dailyWork;
    const todayKey = getPeriodKey('daily', todayNoon());
    const now = Date.now();

    if (dw.dateKey !== todayKey) {
      if (dw.accumulatedMs > 0) {
        data.focus.workHistory[dw.dateKey] = Math.round(
          (Number(data.focus.workHistory[dw.dateKey]) || 0) + dw.accumulatedMs
        );
      }
      dw.accumulatedMs = 0;
      dw.dateKey = todayKey;

      if (dw.runningSince) {
        addWorkIntervalMs(dw.runningSince, now);
        dw.runningSince = now;
      }
      syncCountdownElapsed(now);
      saveState();
      return true;
    }
    return false;
  }

  function flushFocusClocksAndSave(pushToCloud) {
    const now = Date.now();
    syncMidnightRollover();
    syncCountdownElapsed(now);
    const dw = data.focus.dailyWork;
    if (dw.runningSince && now > dw.runningSince) {
      addWorkIntervalMs(dw.runningSince, now);
      dw.runningSince = now;
    }
    ui.lastAutoSaveAt = now;
    saveState({ skipCloud: !pushToCloud });
  }

  function getTodayWorkTotalMs() {
    syncMidnightRollover();
    const dw = data.focus.dailyWork;
    let total = dw.accumulatedMs;
    if (dw.runningSince) {
      total += Math.max(0, Date.now() - dw.runningSince);
    }
    return total;
  }

  function pauseStopwatch() {
    syncMidnightRollover();
    const dw = data.focus.dailyWork;
    if (dw.runningSince) {
      addWorkIntervalMs(dw.runningSince, Date.now());
      dw.runningSince = null;
      saveState();
    }
  }

  function toggleStopwatch() {
    syncMidnightRollover();
    const dw = data.focus.dailyWork;
    if (dw.runningSince) {
      pauseStopwatch();
      FX.play('click');
    } else {
      if (data.focus.countdownRunning) pauseCountdown();
      dw.runningSince = Date.now();
      saveState();
      FX.play('add');
    }
    renderFocusView();
    updateFocusTopbarIndicator();
  }

  function resetTodayStopwatch() {
    syncMidnightRollover();
    data.focus.dailyWork.accumulatedMs = 0;
    data.focus.dailyWork.runningSince = null;
    saveState();
    FX.play('delete');
    renderFocusView();
    updateFocusTopbarIndicator();
    showToast(tr('toastStopwatchReset'));
  }

  function pauseCountdown() {
    const f = data.focus;
    if (!f.countdownRunning) return;
    const now = Date.now();
    syncMidnightRollover();
    syncCountdownElapsed(now);
    f.countdownRemainingSec = f.countdownEndAt ? Math.max(0, (f.countdownEndAt - now) / 1000) : 0;
    f.countdownRunning = false;
    f.countdownEndAt = null;
    f.countdownLastSyncAt = null;
    saveState();
  }

  function toggleCountdown() {
    const f = data.focus;
    if (f.countdownRunning) {
      pauseCountdown();
      FX.play('click');
    } else {
      if (data.focus.dailyWork.runningSince) pauseStopwatch();
      if (f.countdownRemainingSec <= 0.5) {
        f.countdownRemainingSec = f.countdownDurationSec;
      }
      const now = Date.now();
      f.countdownRunning = true;
      f.countdownEndAt = now + f.countdownRemainingSec * 1000;
      f.countdownLastSyncAt = now;
      saveState();
      FX.play('add');
    }
    renderFocusView();
    updateFocusTopbarIndicator();
  }

  function resetCountdown() {
    pauseCountdown();
    data.focus.countdownRemainingSec = data.focus.countdownDurationSec;
    saveState();
    FX.play('click');
    renderFocusView();
    updateFocusTopbarIndicator();
  }

  function applyCustomCountdownDuration(totalSec) {
    const clamped = Math.max(5, Math.min(12 * 3600, Math.floor(totalSec)));
    pauseCountdown();
    data.focus.countdownDurationSec = clamped;
    data.focus.countdownRemainingSec = clamped;
    saveState();
    syncDurationInputsFromState();
    FX.play('click');
    renderFocusView();
    updateFocusTopbarIndicator();
    showToast(tr('toastTimerSet', { time: formatCountdownDisplay(clamped) }));
  }

  function syncDurationInputsFromState() {
    const sec = data.focus.countdownDurationSec;
    el.cdHoursInput.value = Math.floor(sec / 3600);
    el.cdMinutesInput.value = Math.floor((sec % 3600) / 60);
    el.cdSecondsInput.value = sec % 60;
    el.presetBtns.forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.presetMin) * 60 === sec);
    });
  }

  function getLinkedFocusTask() {
    if (!data.focus.linkedTaskId) return null;
    const todayKey = getPeriodKey('daily', todayNoon());
    const dailyTasks = getVisibleTasks('daily', todayKey);
    return dailyTasks.find((t) => t.id === data.focus.linkedTaskId) || null;
  }

  function renderLinkedTaskFocusUI() {
    const todayKey = getPeriodKey('daily', todayNoon());
    const linked = getLinkedFocusTask();
    if (!linked) {
      el.countdownSubText.textContent = tr('cdRemainingSub');
      el.linkedTaskActionRow.hidden = true;
      return;
    }

    const shortTitle = linked.title.length > 26 ? `${linked.title.slice(0, 25)}…` : linked.title;
    el.countdownSubText.textContent = tr('cdLinkedGoalSub', { title: shortTitle });
    el.linkedTaskActionRow.hidden = false;

    const done = isTaskCompleted(linked, todayKey);
    el.completeLinkedTaskBtn.classList.toggle('is-done', done);
    if (done) {
      el.completeLinkedTaskBtn.textContent = tr('linkedDoneBtn', { title: shortTitle });
    } else if (linked.type === 'numeric') {
      const val = getNumericValue(linked, todayKey);
      el.completeLinkedTaskBtn.textContent = tr('linkedStepBtn', {
        step: linked.stepValue,
        unit: linked.unit ? ` ${linked.unit}` : '',
        val,
        target: linked.targetValue
      });
    } else {
      el.completeLinkedTaskBtn.textContent = tr('linkedCompleteBtn', { title: shortTitle });
    }
  }

  function advanceLinkedFocusTask() {
    const todayKey = getPeriodKey('daily', todayNoon());
    const linked = getLinkedFocusTask();
    if (!linked || isTaskSkipped(linked, todayKey)) return;

    const prevMetrics = computePeriodMetrics('daily', todayKey);
    const done = isTaskCompleted(linked, todayKey);

    if (linked.type === 'numeric' && !done) {
      if (!linked.progress) linked.progress = {};
      const nextVal = roundClean(getNumericValue(linked, todayKey) + linked.stepValue);
      linked.progress[todayKey] = nextVal;
      linked.completions[todayKey] = nextVal >= linked.targetValue;
      saveState();
      const nextMetrics = computePeriodMetrics('daily', todayKey);
      checkAndCelebrate100(prevMetrics, nextMetrics, nextVal >= linked.targetValue ? 'check' : 'stepUp');
      showToast(tr('toastLinkedAdvanced', { title: linked.title, val: nextVal, target: linked.targetValue }));
    } else {
      const nextDone = !done;
      if (linked.type === 'numeric') {
        if (!linked.progress) linked.progress = {};
        linked.progress[todayKey] = nextDone ? linked.targetValue : 0;
      } else if (linked.subtasks.length > 0) {
        if (!linked.subtaskCompletions) linked.subtaskCompletions = {};
        const map = {};
        linked.subtasks.forEach((s) => { map[s.id] = nextDone; });
        linked.subtaskCompletions[todayKey] = map;
      }
      if (!linked.completions) linked.completions = {};
      linked.completions[todayKey] = nextDone;
      saveState();
      const nextMetrics = computePeriodMetrics('daily', todayKey);
      if (nextDone) {
        checkAndCelebrate100(prevMetrics, nextMetrics, 'check');
        showToast(tr('toastLinkedDone', { title: linked.title }));
      } else {
        FX.play('uncheck');
      }
    }

    renderLinkedTaskFocusUI();
  }

  function populateFocusTaskSelect() {
    const todayKey = getPeriodKey('daily', todayNoon());
    const dailyTasks = getVisibleTasks('daily', todayKey).filter((t) => !isTaskSkipped(t, todayKey));
    el.focusTaskSelect.innerHTML = '';
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = tr('noLinkedGoal');
    el.focusTaskSelect.appendChild(noneOpt);

    dailyTasks.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.title;
      el.focusTaskSelect.appendChild(opt);
    });
    const validId = dailyTasks.some((t) => t.id === data.focus.linkedTaskId) ? data.focus.linkedTaskId : '';
    el.focusTaskSelect.value = validId;
    renderLinkedTaskFocusUI();
  }

  function renderWorkHistoryBars() {
    const today = todayNoon();
    const daysShort = tr('daysShort');
    const days = [];
    let maxMs = 60 * 60 * 1000;

    for (let i = 6; i >= 0; i--) {
      const d = shiftDate('daily', today, -i);
      const k = getPeriodKey('daily', d);
      const ms = i === 0 ? getTodayWorkTotalMs() : (Number(data.focus.workHistory[k]) || 0);
      if (ms > maxMs) maxMs = ms;
      days.push({ label: daysShort[d.getDay()], ms, isToday: i === 0 });
    }

    el.workHistoryBars.innerHTML = '';
    const frag = document.createDocumentFragment();
    days.forEach((item) => {
      const col = document.createElement('div');
      col.className = 'wh-col';

      const timeSpan = document.createElement('span');
      timeSpan.className = 'wh-time';
      timeSpan.textContent = I18N ? I18N.formatCompactDuration(item.ms) : '0m';

      const track = document.createElement('div');
      track.className = 'wh-bar-track';
      const fill = document.createElement('div');
      fill.className = 'wh-bar-fill';
      fill.style.height = `${Math.max(item.ms > 0 ? 6 : 0, Math.round((item.ms / maxMs) * 100))}%`;
      if (!item.isToday) fill.style.opacity = '0.68';
      track.appendChild(fill);

      const daySpan = document.createElement('span');
      daySpan.className = 'wh-day';
      daySpan.textContent = item.isToday ? tr('today') : item.label;

      col.appendChild(timeSpan);
      col.appendChild(track);
      col.appendChild(daySpan);
      frag.appendChild(col);
    });
    el.workHistoryBars.appendChild(frag);
  }

  function updateFocusTopbarIndicator() {
    const f = data.focus;
    const isCd = f.countdownRunning;
    const isSw = Boolean(f.dailyWork.runningSince);
    const active = isCd || isSw;
    el.focusRunningDot.hidden = !active;
    el.focusNavMiniTime.hidden = !active;
    if (isCd) {
      const rem = Math.max(0, (f.countdownEndAt - Date.now()) / 1000);
      el.focusNavMiniTime.textContent = formatCountdownDisplay(rem);
    } else if (isSw) {
      el.focusNavMiniTime.textContent = formatDurationHMS(getTodayWorkTotalMs() / 1000);
    }
  }

  function renderFocusTickOnly() {
    syncMidnightRollover();
    const f = data.focus;
    const now = Date.now();

    if (f.countdownRunning && f.countdownEndAt) {
      syncCountdownElapsed(now);
      const remSec = (f.countdownEndAt - now) / 1000;
      if (remSec <= 0) {
        f.countdownRemainingSec = 0;
        f.countdownRunning = false;
        f.countdownEndAt = null;
        f.countdownLastSyncAt = null;
        saveState();
        FX.play('timerDone');
        const linked = getLinkedFocusTask();
        const todayKey = getPeriodKey('daily', todayNoon());
        if (linked && !isTaskCompleted(linked, todayKey)) {
          showToast(tr('toastTimerDoneLinked', { title: linked.title }));
        } else {
          showToast(tr('toastTimerDone'));
        }
        renderFocusView();
      } else {
        f.countdownRemainingSec = remSec;
      }
    }

    if ((f.countdownRunning || f.dailyWork.runningSince) && now - ui.lastAutoSaveAt >= 5000) {
      flushFocusClocksAndSave(false);
    }

    updateFocusTopbarIndicator();
    if (ui.activeView !== 'focus') return;

    const rem = f.countdownRemainingSec;
    const totalDur = Math.max(1, f.countdownDurationSec);
    const cdRatio = Math.min(1, Math.max(0, rem / totalDur));
    el.countdownRing.style.strokeDashoffset = `${DONUT_CIRCUMFERENCE * (1 - cdRatio)}`;
    el.countdownDisplay.textContent = formatCountdownDisplay(rem);

    const todayMs = getTodayWorkTotalMs();
    const todayStr = formatDurationHMS(todayMs / 1000);
    el.countdownTodayTotal.textContent = todayStr;
    el.stopwatchDisplay.textContent = todayStr;

    const hourCycleRatio = ((todayMs / 1000) % 3600) / 3600;
    const ringFill = todayMs > 0 && hourCycleRatio === 0 ? 1 : hourCycleRatio;
    el.stopwatchRing.style.strokeDashoffset = `${DONUT_CIRCUMFERENCE * (1 - ringFill)}`;
  }

  function renderFocusView() {
    applyThemeAndSettings();
    syncMidnightRollover();
    const f = data.focus;
    el.focusModeBtns.forEach((btn) => {
      const active = btn.dataset.focusMode === f.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    el.countdownPane.hidden = f.mode !== 'countdown';
    el.stopwatchPane.hidden = f.mode !== 'stopwatch';

    el.countdownStartPauseBtn.textContent = f.countdownRunning
      ? tr('btnPause')
      : (f.countdownRemainingSec < f.countdownDurationSec && f.countdownRemainingSec > 0 ? tr('btnResume') : tr('btnStart'));
    el.countdownStatusBadge.textContent = f.countdownRunning
      ? tr('cdRunning')
      : (f.countdownRemainingSec === 0 ? tr('cdFinished') : tr('cdReady'));
    el.countdownStatusBadge.className = `status-badge ${f.countdownRunning ? 'state-green' : 'state-empty'}`;

    const swRunning = Boolean(f.dailyWork.runningSince);
    el.stopwatchStartPauseBtn.textContent = swRunning ? tr('btnPause') : tr('swStartBtn');
    el.stopwatchStatusBadge.textContent = swRunning ? tr('swRunning') : tr('swPaused');
    el.stopwatchStatusBadge.className = `status-badge ${swRunning ? 'state-green' : 'state-empty'}`;

    el.stopwatchDateLabel.textContent = formatFullDate(todayNoon());

    syncDurationInputsFromState();
    populateFocusTaskSelect();
    renderWorkHistoryBars();
    renderFocusTickOnly();
  }

  // --- Yedekleme & İçe Aktarma ---
  function exportBackup() {
    flushFocusClocksAndSave();
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      lang: data.lang,
      theme: data.theme,
      soundEnabled: data.soundEnabled,
      settings: data.settings,
      session: data.session,
      tasks: data.tasks,
      focus: data.focus
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hedeftakip-backup-${getPeriodKey('daily', todayNoon())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(tr('toastBackupExported'));
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.tasks)) {
          throw new Error('Invalid file');
        }
        pauseCountdown();
        pauseStopwatch();

        data.tasks = parsed.tasks.map((t, i) => normalizeTask(t, i)).filter((t) => t.title);
        if (parsed.lang === 'en' || parsed.lang === 'tr') data.lang = parsed.lang;
        if (parsed.theme === 'light' || parsed.theme === 'dark') data.theme = parsed.theme;
        if (typeof parsed.soundEnabled === 'boolean') data.soundEnabled = parsed.soundEnabled;
        if (parsed.settings && typeof parsed.settings === 'object') {
          data.settings.enableParentLinking = parsed.settings.enableParentLinking !== false;
          data.settings.groupCompleted = parsed.settings.groupCompleted !== false;
        }

        const freshFocus = defaultFocusState();
        const todayKey = freshFocus.dailyWork.dateKey;
        if (parsed.focus && typeof parsed.focus === 'object') {
          const pf = parsed.focus;
          freshFocus.mode = pf.mode === 'stopwatch' ? 'stopwatch' : 'countdown';
          const dur = Math.max(5, Math.min(12 * 3600, Math.floor(Number(pf.countdownDurationSec) || 1500)));
          freshFocus.countdownDurationSec = dur;
          freshFocus.countdownRemainingSec = dur;

          if (pf.workHistory && typeof pf.workHistory === 'object') {
            Object.keys(pf.workHistory).forEach((k) => {
              const v = Number(pf.workHistory[k]);
              if (Number.isFinite(v) && v >= 0) freshFocus.workHistory[k] = Math.round(v);
            });
          }

          if (pf.dailyWork && typeof pf.dailyWork === 'object') {
            const acc = Math.max(0, Math.round(Number(pf.dailyWork.accumulatedMs) || 0));
            const dk = typeof pf.dailyWork.dateKey === 'string' ? pf.dailyWork.dateKey : todayKey;
            if (dk === todayKey) {
              freshFocus.dailyWork.accumulatedMs = acc;
            } else if (acc > 0) {
              freshFocus.workHistory[dk] = (freshFocus.workHistory[dk] || 0) + acc;
            }
          }

          if (typeof pf.linkedTaskId === 'string' && data.tasks.some((t) => t.id === pf.linkedTaskId)) {
            freshFocus.linkedTaskId = pf.linkedTaskId;
          }
        }
        data.focus = freshFocus;

        if (parsed.session && typeof parsed.session === 'object') {
          const validTf = new Set(TIMEFRAME_ORDER);
          data.session.activeView = parsed.session.activeView === 'focus' ? 'focus' : 'tracker';
          data.session.timeframe = validTf.has(parsed.session.timeframe) ? parsed.session.timeframe : 'daily';
          data.session.completedExpanded = parsed.session.completedExpanded !== false;
          ui.activeView = data.session.activeView;
          ui.timeframe = data.session.timeframe;
          ui.completedExpanded = data.session.completedExpanded;
        }

        saveState();
        FX.play('add');
        setActiveView(ui.activeView, true);
        updateFocusTopbarIndicator();
        showToast(tr('toastBackupImported', { n: data.tasks.length }));
      } catch (err) {
        showToast(tr('toastBackupInvalid'));
      }
    };
    reader.readAsText(file);
  }

  // --- Toast Bildirimi ---
  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      toast.style.transition = 'opacity 200ms ease, transform 200ms ease';
      setTimeout(() => toast.remove(), 220);
    }, 2400);
  }

  // --- Delegasyon: Tıklama Efekti & Genel Ses ---
  const RIPPLE_SELECTOR = [
    '.tab-btn',
    '.nav-arrow-btn',
    '.icon-btn',
    '.add-submit-btn',
    '.recurring-toggle',
    '.filter-pill',
    '.today-pill',
    '.task-action-btn',
    '.choice-btn',
    '.btn-primary',
    '.btn-secondary',
    '.quick-date-btn',
    '.preset-btn',
    '.day-chip',
    '.mini-seg-btn'
  ].join(', ');

  document.addEventListener('click', (e) => {
    const btn = e.target.closest(RIPPLE_SELECTOR);
    if (!btn) return;
    FX.spawnRipple(btn, e);

    const hasCustomSound =
      btn.classList.contains('add-submit-btn') ||
      btn.classList.contains('delete') ||
      btn.classList.contains('choice-btn') ||
      btn.id === 'countdownStartPauseBtn' ||
      btn.id === 'stopwatchStartPauseBtn' ||
      btn.id === 'stopwatchResetBtn' ||
      btn.id === 'completeLinkedTaskBtn';
    if (!hasCustomSound) {
      FX.play('click');
    }
  });

  // --- Olay Dinleyicileri ---
  el.brandHomeBtn.addEventListener('click', () => {
    if (ui.activeView !== 'tracker') setActiveView('tracker');
  });
  el.brandHomeBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (ui.activeView !== 'tracker') setActiveView('tracker');
    }
  });

  el.searchBtn.addEventListener('click', openSearchModal);
  el.focusViewBtn.addEventListener('click', () => {
    setActiveView(ui.activeView === 'focus' ? 'tracker' : 'focus');
  });
  el.backToTrackerBtn.addEventListener('click', () => setActiveView('tracker'));

  el.settingsBtn.addEventListener('click', () => {
    applyThemeAndSettings();
    el.settingsModal.hidden = false;
  });

  if (el.cloudSyncBtn) {
    el.cloudSyncBtn.addEventListener('click', () => {
      applyThemeAndSettings();
      el.settingsModal.hidden = false;
      if (el.cloudSyncCard && typeof el.cloudSyncCard.scrollIntoView === 'function') {
        el.cloudSyncCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  el.cloudModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.cloudAuthMode = btn.dataset.cloudMode === 'signup' ? 'signup' : 'signin';
      setCloudFeedback(null, '');
      renderCloudSyncUI();
    });
  });

  if (el.cloudAuthForm) {
    el.cloudAuthForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!SYNC || ui.cloudBusy) return;
      const email = (el.cloudEmailInput.value || '').trim();
      const password = el.cloudPasswordInput.value || '';
      if (!email || !email.includes('@') || password.length < 6) {
        setCloudFeedback('error', 'cloudErrEmailPass');
        return;
      }

      ui.cloudBusy = true;
      setCloudFeedback(null, '');
      renderCloudSyncUI();

      const res = ui.cloudAuthMode === 'signup'
        ? await SYNC.signUp(email, password)
        : await SYNC.signIn(email, password);

      ui.cloudBusy = false;

      if (!res || !res.ok) {
        setCloudFeedback('error', mapCloudErrorKey(res && res.error));
        renderCloudSyncUI();
        return;
      }

      el.cloudPasswordInput.value = '';
      if (res.needsConfirmation) {
        setCloudFeedback('info', 'cloudNeedConfirm');
      } else {
        FX.play('add');
        showToast(tr('toastCloudSignedIn'));
      }
      renderCloudSyncUI();
    });
  }

  if (el.cloudSyncNowBtn) {
    el.cloudSyncNowBtn.addEventListener('click', async () => {
      if (!SYNC) return;
      const ok = await SYNC.syncNow();
      if (ok) showToast(tr('toastCloudSynced'));
    });
  }

  if (el.cloudSignOutBtn) {
    el.cloudSignOutBtn.addEventListener('click', async () => {
      if (!SYNC) return;
      await SYNC.signOut();
      showToast(tr('toastCloudSignedOut'));
      renderCloudSyncUI();
    });
  }

  // Ayarlar: Dil, Tema & Anahtarlar
  el.langChoiceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLang = btn.dataset.langChoice === 'en' ? 'en' : 'tr';
      if (nextLang === data.lang) return;
      data.lang = nextLang;
      saveState();
      if (ui.activeView === 'focus') renderFocusView();
      else renderTracker();
    });
  });

  el.themeChoiceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      data.theme = btn.dataset.themeChoice === 'light' ? 'light' : 'dark';
      saveState();
      applyThemeAndSettings();
    });
  });

  el.settingSoundToggle.addEventListener('change', () => {
    data.soundEnabled = el.settingSoundToggle.checked;
    saveState();
    applyThemeAndSettings();
    if (data.soundEnabled) FX.play('click', true);
    showToast(data.soundEnabled ? tr('toastSoundOn') : tr('toastSoundOff'));
  });

  el.settingParentLinkToggle.addEventListener('change', () => {
    data.settings.enableParentLinking = el.settingParentLinkToggle.checked;
    saveState();
    renderTracker();
    showToast(data.settings.enableParentLinking ? tr('toastParentOn') : tr('toastParentOff'));
  });

  el.settingGroupCompletedToggle.addEventListener('change', () => {
    data.settings.groupCompleted = el.settingGroupCompletedToggle.checked;
    saveState();
    renderTracker();
  });

  el.openHeatmapBtn.addEventListener('click', () => {
    closeModal('settingsModal');
    ui.heatmapYear = ui.dates.daily.getFullYear();
    renderHeatmap();
    el.heatmapModal.hidden = false;
  });

  el.hmPrevYearBtn.addEventListener('click', () => {
    ui.heatmapYear -= 1;
    renderHeatmap();
  });

  el.hmNextYearBtn.addEventListener('click', () => {
    ui.heatmapYear += 1;
    renderHeatmap();
  });

  el.exportBtn.addEventListener('click', exportBackup);
  el.importBtn.addEventListener('click', () => el.importFileInput.click());
  el.importFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    importBackup(file);
    e.target.value = '';
  });

  // Sekmeler & Dönem Gezgini
  el.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTf = btn.dataset.timeframe;
      if (nextTf === ui.timeframe) return;
      closeMiniCalendar();
      ui.timeframe = nextTf;
      data.session.timeframe = nextTf;
      ui.filterStatus = 'all';
      ui.filterCategory = 'all';
      el.filterStatusBtns.forEach((b) => b.classList.toggle('active', b.dataset.filterStatus === 'all'));
      el.filterCategorySelect.value = 'all';
      saveState();
      renderTracker();
    });
  });

  el.prevPeriodBtn.addEventListener('click', () => {
    closeMiniCalendar();
    ui.dates[ui.timeframe] = shiftDate(ui.timeframe, ui.dates[ui.timeframe], -1);
    renderTracker();
  });

  el.nextPeriodBtn.addEventListener('click', () => {
    closeMiniCalendar();
    ui.dates[ui.timeframe] = shiftDate(ui.timeframe, ui.dates[ui.timeframe], 1);
    renderTracker();
  });

  el.goTodayBtn.addEventListener('click', () => {
    ui.dates[ui.timeframe] = todayNoon();
    closeMiniCalendar();
    renderTracker();
  });

  el.quickDateBtn.addEventListener('click', () => {
    if (ui.miniCalOpen) closeMiniCalendar();
    else openMiniCalendar();
  });

  el.miniCalPrevBtn.addEventListener('click', () => {
    if (ui.timeframe === 'yearly') {
      ui.miniCalYear -= 12;
    } else if (ui.timeframe === 'monthly') {
      ui.miniCalYear -= 1;
    } else {
      ui.miniCalMonth -= 1;
      if (ui.miniCalMonth < 0) {
        ui.miniCalMonth = 11;
        ui.miniCalYear -= 1;
      }
    }
    renderMiniCalendar();
  });

  el.miniCalNextBtn.addEventListener('click', () => {
    if (ui.timeframe === 'yearly') {
      ui.miniCalYear += 12;
    } else if (ui.timeframe === 'monthly') {
      ui.miniCalYear += 1;
    } else {
      ui.miniCalMonth += 1;
      if (ui.miniCalMonth > 11) {
        ui.miniCalMonth = 0;
        ui.miniCalYear += 1;
      }
    }
    renderMiniCalendar();
  });

  el.miniCalTodayBtn.addEventListener('click', () => {
    ui.dates[ui.timeframe] = todayNoon();
    closeMiniCalendar();
    renderTracker();
  });

  document.addEventListener('click', (e) => {
    if (!ui.miniCalOpen) return;
    if (!el.miniCalPopover.contains(e.target) && !el.quickDateBtn.contains(e.target)) {
      closeMiniCalendar();
    }
  });

  // Ekleme Formu
  el.recurringToggleBtn.addEventListener('click', () => {
    ui.addRecurring = !ui.addRecurring;
    el.recurringToggleBtn.setAttribute('aria-pressed', String(ui.addRecurring));
    syncAddRecurrenceVisibility();
  });

  el.addRecurrenceRule.addEventListener('change', syncAddRecurrenceVisibility);

  el.addDayChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const day = Number(chip.dataset.day);
      if (ui.addCustomDays.includes(day)) {
        if (ui.addCustomDays.length === 1) return;
        ui.addCustomDays = ui.addCustomDays.filter((d) => d !== day);
      } else {
        ui.addCustomDays.push(day);
      }
      chip.classList.toggle('active', ui.addCustomDays.includes(day));
    });
  });

  el.extraOptionsToggleBtn.addEventListener('click', () => {
    ui.addExtraOpen = !ui.addExtraOpen;
    el.extraOptionsToggleBtn.setAttribute('aria-pressed', String(ui.addExtraOpen));
    el.addExtraPanel.hidden = !ui.addExtraOpen;
    if (ui.addExtraOpen) applyThemeAndSettings();
  });

  el.addTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.addType = btn.dataset.addType;
      el.addTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      el.addNumericFields.hidden = ui.addType !== 'numeric';
    });
  });

  el.addNoteInput.addEventListener('input', () => {
    el.addNoteCounter.textContent = `${el.addNoteInput.value.length}/140`;
  });

  el.addTaskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    addTaskFromForm();
  });

  // Filtreler & Tamamlananlar Aç/Kapa
  el.filterStatusBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.filterStatus = btn.dataset.filterStatus;
      el.filterStatusBtns.forEach((b) => b.classList.toggle('active', b === btn));
      renderTracker();
    });
  });

  el.filterCategorySelect.addEventListener('change', (e) => {
    ui.filterCategory = e.target.value;
    renderTracker();
  });

  el.completedToggleBtn.addEventListener('click', () => {
    ui.completedExpanded = !ui.completedExpanded;
    data.session.completedExpanded = ui.completedExpanded;
    el.completedToggleBtn.setAttribute('aria-expanded', String(ui.completedExpanded));
    el.completedTaskList.hidden = !ui.completedExpanded;
    saveState();
  });

  // Düzenleme Modalı
  el.editTypeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.editType = btn.dataset.editType;
      el.editTypeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      el.editNumericFields.hidden = ui.editType !== 'numeric';
    });
  });

  el.editRecurringCheckbox.addEventListener('change', () => {
    const task = data.tasks.find((t) => t.id === ui.editingTaskId);
    const tf = task ? task.timeframe : ui.timeframe;
    el.editRecurrencePanel.hidden = !el.editRecurringCheckbox.checked;
    el.editCustomDaysRow.hidden = !(el.editRecurringCheckbox.checked && tf === 'daily' && el.editRecurrenceRule.value === 'custom_days');
  });

  el.editRecurrenceRule.addEventListener('change', () => {
    const task = data.tasks.find((t) => t.id === ui.editingTaskId);
    const tf = task ? task.timeframe : ui.timeframe;
    el.editCustomDaysRow.hidden = !(el.editRecurringCheckbox.checked && tf === 'daily' && el.editRecurrenceRule.value === 'custom_days');
  });

  el.editDayChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const day = Number(chip.dataset.editDay);
      if (ui.editCustomDays.includes(day)) {
        if (ui.editCustomDays.length === 1) return;
        ui.editCustomDays = ui.editCustomDays.filter((d) => d !== day);
      } else {
        ui.editCustomDays.push(day);
      }
      chip.classList.toggle('active', ui.editCustomDays.includes(day));
    });
  });

  el.editNoteInput.addEventListener('input', () => {
    el.editNoteCounter.textContent = `${el.editNoteInput.value.length}/140`;
  });

  el.editTaskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    saveEditedTask();
  });

  el.deleteOnlyThisBtn.addEventListener('click', () => executeRecurringDelete('only-this'));
  el.deleteFromHereBtn.addEventListener('click', () => executeRecurringDelete('from-here'));
  el.deleteAllBtn.addEventListener('click', () => executeRecurringDelete('all'));

  el.searchInput.addEventListener('input', (e) => renderSearchResults(e.target.value));

  // Odak & Çalışma Süresi Olayları
  el.focusModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      data.focus.mode = btn.dataset.focusMode === 'stopwatch' ? 'stopwatch' : 'countdown';
      saveState();
      renderFocusView();
    });
  });

  el.countdownStartPauseBtn.addEventListener('click', toggleCountdown);
  el.countdownResetBtn.addEventListener('click', resetCountdown);
  el.stopwatchStartPauseBtn.addEventListener('click', toggleStopwatch);
  el.stopwatchResetBtn.addEventListener('click', resetTodayStopwatch);

  el.presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCustomCountdownDuration(Number(btn.dataset.presetMin) * 60);
    });
  });

  el.applyDurationBtn.addEventListener('click', () => {
    const h = Math.max(0, Math.min(12, Number(el.cdHoursInput.value) || 0));
    const m = Math.max(0, Math.min(59, Number(el.cdMinutesInput.value) || 0));
    const s = Math.max(0, Math.min(59, Number(el.cdSecondsInput.value) || 0));
    const total = h * 3600 + m * 60 + s;
    if (total < 5) {
      showToast(tr('toastMinDuration'));
      return;
    }
    applyCustomCountdownDuration(total);
  });

  el.focusTaskSelect.addEventListener('change', (e) => {
    data.focus.linkedTaskId = e.target.value;
    saveState();
    renderLinkedTaskFocusUI();
  });

  el.completeLinkedTaskBtn.addEventListener('click', advanceLinkedFocusTask);

  // Modal Kapatma
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  [el.settingsModal, el.heatmapModal, el.searchModal, el.editModal, el.deleteRecurringModal].forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Klavye Kısayolları (#16)
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (el.searchModal.hidden) openSearchModal();
      else closeModal('searchModal');
      return;
    }

    if (e.key === 'Escape') {
      closeMiniCalendar();
      closeAllModals();
      return;
    }

    const activeTag = document.activeElement && document.activeElement.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
    const anyModalOpen = [el.settingsModal, el.heatmapModal, el.searchModal, el.editModal, el.deleteRecurringModal].some((m) => !m.hidden);
    if (isTyping || anyModalOpen || e.ctrlKey || e.metaKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (key === '/') {
      e.preventDefault();
      openSearchModal();
    } else if (key === 'f') {
      e.preventDefault();
      setActiveView(ui.activeView === 'focus' ? 'tracker' : 'focus');
    } else if (ui.activeView === 'tracker') {
      if (key === '1') { closeMiniCalendar(); ui.timeframe = 'daily'; data.session.timeframe = 'daily'; saveState(); renderTracker(); }
      else if (key === '2') { closeMiniCalendar(); ui.timeframe = 'weekly'; data.session.timeframe = 'weekly'; saveState(); renderTracker(); }
      else if (key === '3') { closeMiniCalendar(); ui.timeframe = 'monthly'; data.session.timeframe = 'monthly'; saveState(); renderTracker(); }
      else if (key === '4') { closeMiniCalendar(); ui.timeframe = 'yearly'; data.session.timeframe = 'yearly'; saveState(); renderTracker(); }
      else if (e.key === 'ArrowLeft') { closeMiniCalendar(); ui.dates[ui.timeframe] = shiftDate(ui.timeframe, ui.dates[ui.timeframe], -1); renderTracker(); }
      else if (e.key === 'ArrowRight') { closeMiniCalendar(); ui.dates[ui.timeframe] = shiftDate(ui.timeframe, ui.dates[ui.timeframe], 1); renderTracker(); }
      else if (key === 't') { closeMiniCalendar(); ui.dates[ui.timeframe] = todayNoon(); renderTracker(); }
      else if (key === 'n') { closeMiniCalendar(); e.preventDefault(); el.taskTitleInput.focus(); }
    }
  });

  // PWA Kurulum & Service Worker (#16)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.deferredInstallPrompt = e;
    el.pwaInstallRow.hidden = false;
  });

  el.pwaInstallBtn.addEventListener('click', async () => {
    if (!ui.deferredInstallPrompt) return;
    ui.deferredInstallPrompt.prompt();
    const res = await ui.deferredInstallPrompt.userChoice;
    if (res && res.outcome === 'accepted') {
      el.pwaInstallRow.hidden = true;
      showToast(tr('toastPwaStarted'));
    }
    ui.deferredInstallPrompt = null;
  });

  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  setInterval(renderFocusTickOnly, 250);
  window.addEventListener('pagehide', () => {
    if (data.focus.countdownRunning || data.focus.dailyWork.runningSince) {
      flushFocusClocksAndSave(true);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (data.focus.countdownRunning || data.focus.dailyWork.runningSince) {
        flushFocusClocksAndSave(true);
      }
    } else {
      if (syncMidnightRollover()) {
        if (ui.activeView === 'focus') renderFocusView();
        else renderTracker();
      }
      renderFocusTickOnly();
    }
  });

  const bootNow = Date.now();
  syncMidnightRollover();
  syncCountdownElapsed(bootNow);
  if (data.focus.countdownRunning && data.focus.countdownEndAt && data.focus.countdownEndAt <= bootNow) {
    data.focus.countdownRemainingSec = 0;
    data.focus.countdownRunning = false;
    data.focus.countdownEndAt = null;
    data.focus.countdownLastSyncAt = null;
  }
  saveState({ skipCloud: true });
  setActiveView(ui.activeView, true);
  updateFocusTopbarIndicator();

  if (SYNC) {
    SYNC.init({
      getState: () => data,
      applyRemoteState: (remotePayload, remoteUpdatedAt) => {
        applyNormalizedCloudState(remotePayload, remoteUpdatedAt);
      },
      mergeInitialState: (remotePayload, remoteUpdatedAt) => {
        return mergeInitialCloudState(remotePayload, remoteUpdatedAt);
      },
      onStatusChange: (nextStatus) => {
        renderCloudSyncUI(nextStatus);
      }
    });
  }
})();
