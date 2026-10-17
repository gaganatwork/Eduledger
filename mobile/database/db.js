import * as SQLite from 'expo-sqlite';
import {
  syncStudent,
  deleteStudentFromCloud,
  syncFeeRecord,
  syncNotification,
  deleteNotificationFromCloud,
  updateNotificationReadInCloud,
  syncAttendanceRecord,
  deleteAttendanceFromCloud,
} from '../services/firebase';

let db = null;
let dbInitPromise = null; // ensures concurrent callers wait for the same open

// ─── DB Connection ────────────────────────────────────────────────────────────
export const getDB = async () => {
  // If we have a live connection, return it
  if (db) return db;

  // If initialization is already in progress, wait for it (avoid race condition)
  if (dbInitPromise) return dbInitPromise;

  // Start initialization and cache the promise so concurrent callers share it
  dbInitPromise = (async () => {
    try {
      const connection = await SQLite.openDatabaseAsync('tuition_fee.db');
      await connection.execAsync('PRAGMA journal_mode = WAL;');
      await connection.execAsync('PRAGMA foreign_keys = ON;');
      db = connection;
      return db;
    } catch (err) {
      // Reset so the next call can retry
      dbInitPromise = null;
      db = null;
      throw err;
    }
  })();

  const result = await dbInitPromise;
  dbInitPromise = null; // clear after success so re-open works if db is nulled
  return result;
};

// Call this when you suspect the db connection may have been lost (e.g. after
// the app comes back from background on some Android versions).
export const resetDB = () => {
  db = null;
  dbInitPromise = null;
  _generatedMonths.clear(); // reset per-session fee generation cache
};

// ─── Safe DB getter — retries once if the native handle was garbage-collected ──
const safeGetDB = async () => {
  try {
    const database = await getDB();
    // Probe the connection with a no-op to detect stale native handles
    await database.execAsync('SELECT 1');
    return database;
  } catch (err) {
    if (
      err.message?.includes('NullPointer') ||
      err.message?.includes('prepareAsync') ||
      err.message?.includes('has been rejected')
    ) {
      // Native handle is gone — reset and re-open
      console.warn('SQLite handle lost, re-opening database...');
      resetDB();
      return getDB();
    }
    throw err;
  }
};
export const initDB = async () => {
  const database = await getDB();

  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      parent_name TEXT DEFAULT '',
      monthly_fee REAL NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fee_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      month TEXT NOT NULL,
      status TEXT DEFAULT 'missing',
      amount_due REAL NOT NULL,
      amount_paid REAL DEFAULT 0,
      paid_at TEXT DEFAULT NULL,
      notes TEXT DEFAULT '',
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE(student_id, month)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      fee_record_id INTEGER,
      month TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE(student_id, month)
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Indexes for fast lookups
    CREATE INDEX IF NOT EXISTS idx_fee_records_month     ON fee_records(month);
    CREATE INDEX IF NOT EXISTS idx_fee_records_student   ON fee_records(student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_records_month_status ON fee_records(month, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_read    ON notifications(is_read);
    CREATE INDEX IF NOT EXISTS idx_notifications_student ON notifications(student_id);
  `);
};

// ─── Attendance table (created separately so existing installs upgrade cleanly)
export const initAttendanceTable = async () => {
  const database = await getDB();
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT DEFAULT 'present',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      UNIQUE(student_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_attendance_date    ON attendance(date);
    CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);
  `);
};

// ─── Receipts table (separate migration so existing installs upgrade cleanly)
export const initReceiptsTable = async () => {
  const database = await getDB();
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      student_id INTEGER NOT NULL,
      fee_record_id INTEGER,
      month TEXT NOT NULL,
      status TEXT NOT NULL,
      amount_due REAL NOT NULL,
      amount_paid REAL NOT NULL,
      paid_at TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_receipts_student ON receipts(student_id);
    CREATE INDEX IF NOT EXISTS idx_receipts_month   ON receipts(month);
  `);
};

export const saveReceipt = async ({ receiptNumber, studentId, feeRecordId, month, status, amountDue, amountPaid, paidAt, notes }) => {
  const database = await safeGetDB();
  const result = await database.runAsync(
    `INSERT OR IGNORE INTO receipts
       (receipt_number, student_id, fee_record_id, month, status, amount_due, amount_paid, paid_at, notes)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [receiptNumber, studentId, feeRecordId ?? null, month, status, amountDue, amountPaid, paidAt ?? null, notes ?? '']
  );
  return result.lastInsertRowId;
};

export const getReceiptsForStudent = async (studentId) => {
  const database = await safeGetDB();
  return database.getAllAsync(
    `SELECT * FROM receipts WHERE student_id=? ORDER BY created_at DESC`,
    [studentId]
  );
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
export const getCurrentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

// ─── Students ─────────────────────────────────────────────────────────────────
export const getStudents = async (search = '') => {
  const database = await safeGetDB();
  if (search) {
    return database.getAllAsync(
      `SELECT * FROM students
       WHERE is_active=1 AND (name LIKE ? OR phone LIKE ?)
       ORDER BY name ASC`,
      [`%${search}%`, `%${search}%`]
    );
  }
  return database.getAllAsync(
    `SELECT * FROM students WHERE is_active=1 ORDER BY name ASC`
  );
};

export const getStudentById = async (id) => {
  const database = await safeGetDB();
  return database.getFirstAsync(`SELECT * FROM students WHERE id=?`, [id]);
};

export const createStudent = async ({ name, class: cls, phone, email, parent_name, monthly_fee }) => {
  const database = await safeGetDB();
  const result = await database.runAsync(
    `INSERT INTO students (name, class, phone, email, parent_name, monthly_fee)
     VALUES (?,?,?,?,?,?)`,
    [name, cls, phone, email || '', parent_name || '', monthly_fee]
  );
  const id = result.lastInsertRowId;
  const student = await getStudentById(id);
  syncStudent(student); // background cloud sync
  return id;
};

export const updateStudent = async (id, { name, class: cls, phone, email, parent_name, monthly_fee }) => {
  const database = await safeGetDB();
  await database.runAsync(
    `UPDATE students
     SET name=?, class=?, phone=?, email=?, parent_name=?, monthly_fee=?
     WHERE id=?`,
    [name, cls, phone, email || '', parent_name || '', monthly_fee, id]
  );
  const student = await getStudentById(id);
  syncStudent(student);
};

export const deleteStudent = async (id) => {
  const database = await safeGetDB();
  await database.runAsync(`DELETE FROM students WHERE id=?`, [id]);
  deleteStudentFromCloud(id);
};

// ─── Fee Records ──────────────────────────────────────────────────────────────

/**
 * Auto-create missing fee records for all active students for a given month.
 * Safe to call multiple times — uses INSERT OR IGNORE.
 */
// Track which months have already had fee records generated this session
// to avoid re-running the bulk INSERT on every fees/dashboard load
const _generatedMonths = new Set();

export const generateMonthlyFees = async (month) => {
  if (_generatedMonths.has(month)) return; // already done this session
  const database = await safeGetDB();
  await database.runAsync(
    `INSERT OR IGNORE INTO fee_records (student_id, month, status, amount_due, amount_paid)
     SELECT id, ?, 'missing', monthly_fee, 0 FROM students WHERE is_active=1`,
    [month]
  );
  _generatedMonths.add(month);
};

export const getMonthlyFees = async (month) => {
  const database = await safeGetDB();
  await generateMonthlyFees(month);
  return database.getAllAsync(
    `SELECT f.id, f.student_id, f.month, f.status,
            f.amount_due, f.amount_paid, f.paid_at, f.notes,
            s.name, s.class, s.phone, s.parent_name, s.monthly_fee
     FROM fee_records f
     JOIN students s ON f.student_id = s.id
     WHERE f.month=? AND s.is_active=1
     ORDER BY s.name ASC`,
    [month]
  );
};

export const updateFeeStatus = async (studentId, month, status, notes = '') => {
  const database = await safeGetDB();
  // Cast to number — SQLite JOIN queries can return student_id as a string
  const student = await getStudentById(Number(studentId));

  if (!student) {
    throw new Error(`Student not found (id=${studentId}). Please refresh and try again.`);
  }

  let amountPaid = 0;
  let amountDue = student.monthly_fee;
  let paidAt = null;

  if (status === 'full') {
    amountPaid = student.monthly_fee;
    amountDue = student.monthly_fee;
    paidAt = new Date().toISOString();
  } else if (status === 'half') {
    amountPaid = Math.floor(student.monthly_fee / 2);
    amountDue = student.monthly_fee;
    paidAt = new Date().toISOString();
  } else if (status === 'absent') {
    // Absent: student didn't attend — exclude from totals entirely
    amountPaid = 0;
    amountDue = 0;
  } else {
    // missing: restore full amount_due in case reverting from absent
    amountPaid = 0;
    amountDue = student.monthly_fee;
  }

  await database.runAsync(
    `INSERT INTO fee_records (student_id, month, status, amount_due, amount_paid, paid_at, notes)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(student_id, month) DO UPDATE SET
       status=excluded.status,
       amount_due=excluded.amount_due,
       amount_paid=excluded.amount_paid,
       paid_at=excluded.paid_at,
       notes=excluded.notes`,
    [studentId, month, status, amountDue, amountPaid, paidAt, notes]
  );

  const feeRecord = await database.getFirstAsync(
    `SELECT * FROM fee_records WHERE student_id=? AND month=?`,
    [studentId, month]
  );

  // Manage notifications
  if (status === 'full') {
    // Collect cloud IDs before deleting locally
    const notifsToDelete = await database.getAllAsync(
      `SELECT id FROM notifications WHERE student_id=? AND month=?`,
      [studentId, month]
    );
    await database.runAsync(
      `DELETE FROM notifications WHERE student_id=? AND month=?`,
      [studentId, month]
    );
    for (const n of notifsToDelete) deleteNotificationFromCloud(n.id);
  } else {
    const type =
      status === 'missing' ? 'missing_fee' :
      status === 'half' ? 'partial_fee' : 'absent';

    const message =
      status === 'missing'
        ? `Fee not paid for ${student.name} - ${month}`
        : status === 'half'
        ? `Only half fee paid for ${student.name} - ${month}`
        : `${student.name} was absent for ${month}`;

    await database.runAsync(
      `INSERT INTO notifications (student_id, fee_record_id, month, type, message, is_read)
       VALUES (?,?,?,?,?,0)
       ON CONFLICT(student_id, month) DO UPDATE SET
         type=excluded.type,
         message=excluded.message,
         is_read=0`,
      [studentId, feeRecord?.id ?? null, month, type, message]
    );

    const notif = await database.getFirstAsync(
      `SELECT * FROM notifications WHERE student_id=? AND month=?`,
      [studentId, month]
    );
    if (notif) syncNotification(notif);
  }

  if (feeRecord) syncFeeRecord(feeRecord);
};

export const getStudentFeeHistory = async (studentId) => {
  const database = await safeGetDB();
  return database.getAllAsync(
    `SELECT * FROM fee_records WHERE student_id=? ORDER BY month DESC`,
    [studentId]
  );
};

// ─── Notifications ────────────────────────────────────────────────────────────
export const getNotifications = async () => {
  const database = await safeGetDB();
  return database.getAllAsync(
    `SELECT * FROM notifications ORDER BY created_at DESC`
  );
};

export const markNotificationRead = async (id) => {
  const database = await safeGetDB();
  await database.runAsync(`UPDATE notifications SET is_read=1 WHERE id=?`, [id]);
  updateNotificationReadInCloud(id, 1);
};

export const markAllNotificationsRead = async () => {
  const database = await safeGetDB();
  const unread = await database.getAllAsync(
    `SELECT id FROM notifications WHERE is_read=0`
  );
  await database.runAsync(`UPDATE notifications SET is_read=1`);
  for (const n of unread) updateNotificationReadInCloud(n.id, 1);
};

export const deleteNotification = async (id) => {
  const database = await safeGetDB();
  await database.runAsync(`DELETE FROM notifications WHERE id=?`, [id]);
  deleteNotificationFromCloud(id);
};

export const getUnreadNotificationCount = async () => {
  const database = await safeGetDB();
  const row = await database.getFirstAsync(
    `SELECT COUNT(*) as count FROM notifications WHERE is_read=0`
  );
  return row?.count ?? 0;
};

// ─── Dashboard ────────────────────────────────────────────────────────────────
export const getDashboardData = async (month) => {
  const database = await safeGetDB();
  await generateMonthlyFees(month);

  // Single SQL query computes everything — no JS multi-pass filtering
  const summary = await database.getFirstAsync(
    `SELECT
       COUNT(DISTINCT s.id) AS totalStudents,
       COALESCE(SUM(CASE WHEN f.status != 'absent' THEN f.amount_due  ELSE 0 END), 0) AS totalDue,
       COALESCE(SUM(CASE WHEN f.status != 'absent' THEN f.amount_paid ELSE 0 END), 0) AS totalCollected,
       COALESCE(SUM(CASE WHEN f.status = 'full'    THEN 1 ELSE 0 END), 0) AS fullPaid,
       COALESCE(SUM(CASE WHEN f.status = 'half'    THEN 1 ELSE 0 END), 0) AS halfPaid,
       COALESCE(SUM(CASE WHEN f.status = 'missing' THEN 1 ELSE 0 END), 0) AS missing,
       COALESCE(SUM(CASE WHEN f.status = 'absent'  THEN 1 ELSE 0 END), 0) AS absent
     FROM students s
     LEFT JOIN fee_records f ON f.student_id = s.id AND f.month = ?
     WHERE s.is_active = 1`,
    [month]
  );

  const totalDue       = summary?.totalDue       ?? 0;
  const totalCollected = summary?.totalCollected  ?? 0;
  const totalPending   = totalDue - totalCollected;
  const collectionRate = totalDue > 0 ? Math.round((totalCollected / totalDue) * 100) : 0;

  // Pending and absent students in one query
  const pendingRows = await database.getAllAsync(
    `SELECT f.student_id, f.amount_due, f.amount_paid, f.status, f.month,
            s.name, s.class, s.phone, s.monthly_fee
     FROM fee_records f JOIN students s ON f.student_id = s.id
     WHERE f.month = ? AND f.status IN ('missing','half') AND s.is_active = 1
     ORDER BY s.name ASC`,
    [month]
  );

  const absentRows = await database.getAllAsync(
    `SELECT f.student_id, s.name, s.class
     FROM fee_records f JOIN students s ON f.student_id = s.id
     WHERE f.month = ? AND f.status = 'absent' AND s.is_active = 1`,
    [month]
  );

  const pendingStudents = pendingRows.map((r) => ({
    studentId:     r.student_id,
    name:          r.name,
    class:         r.class,
    phone:         r.phone,
    monthlyFee:    r.monthly_fee,
    amountDue:     r.amount_due,
    amountPaid:    r.amount_paid,
    amountPending: r.amount_due - r.amount_paid,
    status:        r.status,
    month:         r.month,
  }));

  const absentStudents = absentRows.map((r) => ({
    studentId: r.student_id, name: r.name, class: r.class,
  }));

  const unreadNotifications = (await database.getFirstAsync(
    `SELECT COUNT(*) as count FROM notifications WHERE is_read=0`
  ))?.count ?? 0;

  // Last 6 months trend — single SQL query
  const trendMonths = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    trendMonths.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const trendRows = await database.getAllAsync(
    `SELECT month,
       COALESCE(SUM(amount_paid), 0) AS collected,
       COALESCE(SUM(CASE WHEN status != 'absent' THEN amount_due ELSE 0 END), 0) AS due
     FROM fee_records
     WHERE month IN (${trendMonths.map(() => '?').join(',')})
     GROUP BY month`,
    trendMonths
  );

  const trendMap = {};
  for (const r of trendRows) trendMap[r.month] = r;
  const monthlyTrend = trendMonths.map((m) => ({
    month: m,
    collected: trendMap[m]?.collected ?? 0,
    due:       trendMap[m]?.due       ?? 0,
  }));

  return {
    totalStudents:   summary?.totalStudents ?? 0,
    totalDue,
    totalCollected,
    totalPending,
    collectionRate,
    statusBreakdown: {
      fullPaid: summary?.fullPaid ?? 0,
      halfPaid: summary?.halfPaid ?? 0,
      missing:  summary?.missing  ?? 0,
      absent:   summary?.absent   ?? 0,
    },
    pendingStudents,
    absentStudents,
    unreadNotifications,
    monthlyTrend,
  };
};

// ─── Attendance ───────────────────────────────────────────────────────────────

// Date range constants: Aug 1 2026 → Dec 31 2030
export const ATTENDANCE_MIN_DATE = '2026-08-01';
export const ATTENDANCE_MAX_DATE = '2030-12-31';

export const getTodayDateStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * Load attendance for a given date.
 * Returns all active students joined with their status for that date.
 * Students with no record yet default to 'present'.
 */
export const getAttendanceForDate = async (date) => {
  const database = await safeGetDB();
  // Derive the month (YYYY-MM) from the date so we can exclude students
  // who are marked absent for that month in fee_records.
  const month = date.slice(0, 7);

  const students = await database.getAllAsync(
    `SELECT s.* FROM students s
     WHERE s.is_active = 1
       AND s.id NOT IN (
         SELECT f.student_id FROM fee_records f
         WHERE f.month = ? AND f.status = 'absent'
       )
     ORDER BY s.name ASC`,
    [month]
  );
  const records = await database.getAllAsync(
    `SELECT * FROM attendance WHERE date=?`, [date]
  );
  const recordMap = {};
  for (const r of records) recordMap[r.student_id] = r;

  return students.map((s) => ({
    student_id: s.id,
    name: s.name,
    class: s.class,
    phone: s.phone,
    status: recordMap[s.id]?.status ?? 'present',
    attendance_id: recordMap[s.id]?.id ?? null,
  }));
};

/**
 * Save attendance for a date.
 * rows: [{ student_id, status }]
 * isHoliday: if true, all rows get status='holiday'
 */
export const saveAttendance = async (date, rows, isHoliday = false) => {
  const database = await safeGetDB();
  // Wrap all inserts in a transaction — dramatically faster for many rows
  await database.withTransactionAsync(async () => {
    for (const row of rows) {
      const status = isHoliday ? 'holiday' : row.status;
      await database.runAsync(
        `INSERT INTO attendance (student_id, date, status)
         VALUES (?,?,?)
         ON CONFLICT(student_id, date) DO UPDATE SET status=excluded.status`,
        [row.student_id, date, status]
      );
    }
  });
  // Sync to cloud in background after transaction completes
  const saved = await database.getAllAsync(
    `SELECT * FROM attendance WHERE date=?`, [date]
  );
  for (const r of saved) syncAttendanceRecord(r);
};

/**
 * Check if a given date is marked as holiday
 * (all students have status='holiday' for that date)
 */
export const isHolidayDate = async (date) => {
  const database = await safeGetDB();
  const row = await database.getFirstAsync(
    `SELECT COUNT(*) as total,
     SUM(CASE WHEN status='holiday' THEN 1 ELSE 0 END) as holidays
     FROM attendance WHERE date=?`,
    [date]
  );
  if (!row || row.total === 0) return false;
  return row.total === row.holidays;
};

/**
 * Get monthly attendance summary for a student — last 6 months.
 *
 * Rules:
 *  - Holidays do not count as absences or working days.
 *  - Days before the student's enrollment (created_at) are not counted.
 *  - Unmarked days (no saved record) are distinct from absent: they are
 *    tracked separately and excluded from the attendance percentage so an
 *    unsaved day never penalises the student.
 *  - percentage = present / (present + absent) — only over days with an
 *    explicit record; null when no records exist yet.
 *
 * Returns: [{
 *   month,       — 'YYYY-MM'
 *   present,     — days explicitly marked present
 *   absent,      — days explicitly marked absent
 *   holiday,     — global holiday days in the applicable window
 *   unmarked,    — applicable days with no record saved yet
 *   working,     — present + absent (confirmed class days)
 *   applicable,  — total days counted (working + holiday + unmarked)
 *   percentage,  — Math.round(present / working * 100), null if working=0
 * }]
 */
export const getStudentAttendanceSummary = async (studentId) => {
  const database = await safeGetDB();

  // ── 1. Student enrollment date ───────────────────────────────────────────
  const student = await database.getFirstAsync(
    `SELECT created_at FROM students WHERE id=?`, [studentId]
  );
  // created_at is stored as a datetime string; take just the date part.
  const enrolledDate = student?.created_at
    ? student.created_at.slice(0, 10)
    : ATTENDANCE_MIN_DATE;
  const effectiveStart = enrolledDate > ATTENDANCE_MIN_DATE ? enrolledDate : ATTENDANCE_MIN_DATE;

  // ── 2. Build last 6 month prefixes ────────────────────────────────────────
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const today = getTodayDateStr();

  // ── 3. Fetch this student's saved attendance rows ─────────────────────────
  const rows = await database.getAllAsync(
    `SELECT
       substr(date, 1, 7) AS month,
       SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) AS present,
       SUM(CASE WHEN status='absent'  THEN 1 ELSE 0 END) AS absent,
       SUM(CASE WHEN status='holiday' THEN 1 ELSE 0 END) AS holiday
     FROM attendance
     WHERE student_id = ?
       AND date >= ?
       AND substr(date, 1, 7) IN (${months.map(() => '?').join(',')})
     GROUP BY substr(date, 1, 7)`,
    [studentId, effectiveStart, ...months]
  );

  const rowMap = {};
  for (const r of rows) rowMap[r.month] = r;

  // ── 4. Fetch all global holiday dates in the relevant window ──────────────
  // A date is a global holiday when the teacher toggled "Holiday" for it,
  // which saves every student's record as 'holiday'. We detect this by
  // finding dates where ALL saved records are 'holiday' (same logic as
  // isHolidayDate, but in bulk for the whole window).
  const windowStart = months[0] + '-01';
  const windowEnd   = today < months[5] + '-31' ? today : months[5] + '-31';

  const holidayRows = await database.getAllAsync(
    `SELECT date
     FROM attendance
     WHERE date BETWEEN ? AND ?
     GROUP BY date
     HAVING COUNT(*) > 0
        AND COUNT(*) = SUM(CASE WHEN status='holiday' THEN 1 ELSE 0 END)`,
    [windowStart, windowEnd]
  );
  // Build a Set<string> of holiday date strings for O(1) lookup.
  const globalHolidayDates = new Set(holidayRows.map((r) => r.date));

  // ── 5. Helper: count applicable days in a month window ───────────────────
  // "Applicable" = calendar day that is:
  //   • within [effectiveStart, today]  (enrollment + not future)
  //   • within the attendance system range
  //   • within the given month prefix
  // Returns { totalDays, holidayDays } so caller can derive unmarked.
  const countApplicableDays = (monthPrefix) => {
    // Month boundaries (inclusive)
    const [yr, mo] = monthPrefix.split('-').map(Number);
    const monthFirstDay = `${monthPrefix}-01`;
    const lastDayOfMonth = new Date(yr, mo, 0).getDate(); // day 0 of next month = last day of this month
    const monthLastDay  = `${monthPrefix}-${String(lastDayOfMonth).padStart(2, '0')}`;

    const rangeStart = [effectiveStart, ATTENDANCE_MIN_DATE, monthFirstDay].reduce(
      (a, b) => (a > b ? a : b)
    );
    const rangeEnd = [today, ATTENDANCE_MAX_DATE, monthLastDay].reduce(
      (a, b) => (a < b ? a : b)
    );

    if (rangeStart > rangeEnd) return { totalDays: 0, holidayDays: 0 };

    // Walk every calendar day in [rangeStart, rangeEnd]
    let totalDays  = 0;
    let holidayDays = 0;
    const cursor = new Date(rangeStart + 'T00:00:00');
    const end    = new Date(rangeEnd   + 'T00:00:00');
    while (cursor <= end) {
      const ds = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      totalDays++;
      if (globalHolidayDates.has(ds)) holidayDays++;
      cursor.setDate(cursor.getDate() + 1);
    }
    return { totalDays, holidayDays };
  };

  // ── 6. Build summary array ────────────────────────────────────────────────
  return months.map((prefix) => {
    const r       = rowMap[prefix];
    const present = r?.present  ?? 0;
    const absent  = r?.absent   ?? 0;
    // Use global holiday count for this month, not the per-student holiday
    // rows (which may miss students enrolled after a holiday was saved).
    const { totalDays, holidayDays: holiday } = countApplicableDays(prefix);

    const working    = present + absent;                            // confirmed class days
    const applicable = totalDays;                                   // all days the student should have attended
    const unmarked   = Math.max(0, applicable - holiday - working); // days with no record at all
    const percentage = working > 0 ? Math.round((present / working) * 100) : null;

    return { month: prefix, present, absent, holiday, unmarked, working, applicable, percentage };
  });
};
