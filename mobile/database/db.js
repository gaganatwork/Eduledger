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
let dbInitPromise = null;

export const getDB = async () => {
  if (db) return db;
  if (dbInitPromise) return dbInitPromise;
  dbInitPromise = (async () => {
    try {
      const connection = await SQLite.openDatabaseAsync('tuition_fee.db');
      await connection.execAsync('PRAGMA journal_mode = WAL;');
      await connection.execAsync('PRAGMA foreign_keys = ON;');
      db = connection;
      return db;
    } catch (err) {
      dbInitPromise = null;
      db = null;
      throw err;
    }
  })();
  const result = await dbInitPromise;
  dbInitPromise = null;
  return result;
};

export const resetDB = () => {
  db = null;
  dbInitPromise = null;
  // Do NOT clear _generatedMonths here — INSERT OR IGNORE is idempotent.
  // clearGeneratedMonthsCache() is called explicitly on logout.
};

const safeGetDB = async () => {
  try {
    const database = await getDB();
    await database.execAsync('SELECT 1');
    return database;
  } catch (err) {
    if (
      err.message?.includes('NullPointer') ||
      err.message?.includes('prepareAsync') ||
      err.message?.includes('has been rejected')
    ) {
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
      enrolled_month TEXT DEFAULT NULL,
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

    CREATE INDEX IF NOT EXISTS idx_fee_records_month     ON fee_records(month);
    CREATE INDEX IF NOT EXISTS idx_fee_records_student   ON fee_records(student_id);
    CREATE INDEX IF NOT EXISTS idx_fee_records_month_status ON fee_records(month, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_read    ON notifications(is_read);
    CREATE INDEX IF NOT EXISTS idx_notifications_student ON notifications(student_id);
  `);

  // Migration: add enrolled_month to existing installs
  try {
    await database.execAsync(
      `ALTER TABLE students ADD COLUMN enrolled_month TEXT DEFAULT NULL`
    );
  } catch (_) {
    // column already exists — no-op
  }
  await database.execAsync(
    `UPDATE students SET enrolled_month = substr(created_at, 1, 7)
     WHERE enrolled_month IS NULL`
  );
};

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

export const getCurrentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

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

export const createStudent = async ({ name, class: cls, phone, email, parent_name, monthly_fee, enrolled_month }) => {
  const database = await safeGetDB();
  const finalEnrolledMonth = enrolled_month || getCurrentMonth();
  const result = await database.runAsync(
    `INSERT INTO students (name, class, phone, email, parent_name, monthly_fee, enrolled_month)
     VALUES (?,?,?,?,?,?,?)`,
    [name, cls, phone, email || '', parent_name || '', monthly_fee, finalEnrolledMonth]
  );
  const id = result.lastInsertRowId;
  const student = await getStudentById(id);
  syncStudent(student);
  return id;
};

export const updateStudent = async (id, { name, class: cls, phone, email, parent_name, monthly_fee, enrolled_month }) => {
  const database = await safeGetDB();
  if (enrolled_month !== undefined) {
    await database.runAsync(
      `UPDATE students
       SET name=?, class=?, phone=?, email=?, parent_name=?, monthly_fee=?, enrolled_month=?
       WHERE id=?`,
      [name, cls, phone, email || '', parent_name || '', monthly_fee, enrolled_month, id]
    );
  } else {
    await database.runAsync(
      `UPDATE students
       SET name=?, class=?, phone=?, email=?, parent_name=?, monthly_fee=?
       WHERE id=?`,
      [name, cls, phone, email || '', parent_name || '', monthly_fee, id]
    );
  }
  const student = await getStudentById(id);
  syncStudent(student);
};

export const deleteStudent = async (id) => {
  const database = await safeGetDB();
  await database.runAsync(`DELETE FROM students WHERE id=?`, [id]);
  deleteStudentFromCloud(id);
};

const _generatedMonths = new Set();
export const clearGeneratedMonthsCache = () => _generatedMonths.clear();

export const generateMonthlyFees = async (month) => {
  if (_generatedMonths.has(month)) return;
  const database = await safeGetDB();
  await database.runAsync(
    `INSERT OR IGNORE INTO fee_records (student_id, month, status, amount_due, amount_paid)
     SELECT id, ?, 'missing', monthly_fee, 0
     FROM students
     WHERE is_active=1
       AND COALESCE(enrolled_month, substr(created_at, 1, 7)) <= ?`,
    [month, month]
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
       AND COALESCE(s.enrolled_month, substr(s.created_at, 1, 7)) <= ?
     ORDER BY s.name ASC`,
    [month, month]
  );
};

export const updateFeeStatus = async (studentId, month, status, notes = '') => {
  const database = await safeGetDB();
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
    amountPaid = 0;
    amountDue = 0;
  } else {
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

  if (status === 'full') {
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

export const getDashboardData = async (month) => {
  const database = await safeGetDB();
  await generateMonthlyFees(month);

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
     WHERE s.is_active = 1
       AND COALESCE(s.enrolled_month, substr(s.created_at, 1, 7)) <= ?`,
    [month, month]
  );

  const totalDue       = summary?.totalDue       ?? 0;
  const totalCollected = summary?.totalCollected  ?? 0;
  const totalPending   = totalDue - totalCollected;
  const collectionRate = totalDue > 0 ? Math.round((totalCollected / totalDue) * 100) : 0;

  const pendingRows = await database.getAllAsync(
    `SELECT f.student_id, f.amount_due, f.amount_paid, f.status, f.month,
            s.name, s.class, s.phone, s.monthly_fee
     FROM fee_records f JOIN students s ON f.student_id = s.id
     WHERE f.month = ? AND f.status IN ('missing','half') AND s.is_active = 1
       AND COALESCE(s.enrolled_month, substr(s.created_at, 1, 7)) <= ?
     ORDER BY s.name ASC`,
    [month, month]
  );

  const absentRows = await database.getAllAsync(
    `SELECT f.student_id, s.name, s.class
     FROM fee_records f JOIN students s ON f.student_id = s.id
     WHERE f.month = ? AND f.status = 'absent' AND s.is_active = 1
       AND COALESCE(s.enrolled_month, substr(s.created_at, 1, 7)) <= ?`,
    [month, month]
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

export const ATTENDANCE_MIN_DATE = '2026-08-01';
export const ATTENDANCE_MAX_DATE = '2030-12-31';

export const getTodayDateStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const getAttendanceForDate = async (date) => {
  const database = await safeGetDB();
  const month = date.slice(0, 7);

  // Ensure fee records exist for this month so absent-exclusion subquery has data
  await generateMonthlyFees(month);

  const students = await database.getAllAsync(
    `SELECT s.* FROM students s
     WHERE s.is_active = 1
       AND COALESCE(s.enrolled_month, substr(s.created_at, 1, 7)) <= ?
       AND s.id NOT IN (
         SELECT f.student_id FROM fee_records f
         WHERE f.month = ? AND f.status = 'absent'
       )
     ORDER BY s.name ASC`,
    [month, month]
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

export const saveAttendance = async (date, rows, isHoliday = false) => {
  const database = await safeGetDB();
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
  // Await all syncs so failures queue reliably
  const saved = await database.getAllAsync(
    `SELECT * FROM attendance WHERE date=?`, [date]
  );
  await Promise.all(saved.map((r) => syncAttendanceRecord(r)));
};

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

export const getStudentAttendanceSummary = async (studentId) => {
  const database = await safeGetDB();

  const student = await database.getFirstAsync(
    `SELECT created_at, enrolled_month FROM students WHERE id=?`, [studentId]
  );
  const enrolledMonthStr = student?.enrolled_month
    || (student?.created_at ? student.created_at.slice(0, 7) : null);
  const enrolledDate = enrolledMonthStr
    ? enrolledMonthStr + '-01'
    : ATTENDANCE_MIN_DATE;
  const effectiveStart = enrolledDate > ATTENDANCE_MIN_DATE ? enrolledDate : ATTENDANCE_MIN_DATE;

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const today = getTodayDateStr();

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
  const globalHolidayDates = new Set(holidayRows.map((r) => r.date));

  const countApplicableDays = (monthPrefix) => {
    const [yr, mo] = monthPrefix.split('-').map(Number);
    const monthFirstDay = `${monthPrefix}-01`;
    const lastDayOfMonth = new Date(yr, mo, 0).getDate();
    const monthLastDay  = `${monthPrefix}-${String(lastDayOfMonth).padStart(2, '0')}`;

    const rangeStart = [effectiveStart, ATTENDANCE_MIN_DATE, monthFirstDay].reduce(
      (a, b) => (a > b ? a : b)
    );
    const rangeEnd = [today, ATTENDANCE_MAX_DATE, monthLastDay].reduce(
      (a, b) => (a < b ? a : b)
    );

    if (rangeStart > rangeEnd) return { totalDays: 0, holidayDays: 0 };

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

  return months.map((prefix) => {
    const r       = rowMap[prefix];
    const present = r?.present  ?? 0;
    const absent  = r?.absent   ?? 0;
    const { totalDays, holidayDays: holiday } = countApplicableDays(prefix);
    const working    = present + absent;
    const applicable = totalDays;
    const unmarked   = Math.max(0, applicable - holiday - working);
    const percentage = working > 0 ? Math.round((present / working) * 100) : null;
    return { month: prefix, present, absent, holiday, unmarked, working, applicable, percentage };
  });
};
