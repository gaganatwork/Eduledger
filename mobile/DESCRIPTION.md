# EduLedger — Tuition Fee Management App

**Designed & Developed by Gaganjot Singh**
**Contact: exegaganjot@gmail.com**

---

## What is EduLedger?

EduLedger is a mobile application built for tuition centers and private teachers to manage student records, track monthly fee payments, take daily attendance, and get instant alerts for pending or missing fees. It works fully offline for daily use and automatically syncs all data to Firebase Firestore whenever internet is available.

Each user account is completely isolated — every teacher's data is stored privately under their own Firebase account.

---

## Version

**v1.1.0**

---

## Key Features

### Authentication
- Sign up with email and password
- Email verification required before accessing the app
- One-time profile setup (name + institute name) after first login
- Forgot password via email reset link
- Session persists across app restarts
- `profileReady` state ensures navigation only happens after Firestore profile check is complete
- Logout clears all local SQLite data and signs out of Firebase

### Student Management
- Add, edit, and delete student records
- Each student stores: name, class, phone, email, parent name, monthly fee, enrollment month
- Search students by name or phone — instant in-memory filtering
- Student cards show colored left-border accent and cycling color avatar
- Student count badge shown in header
- View complete fee history + monthly attendance % per student

### Enrollment Month
- Every student has an enrollment month set at time of adding
- Fee records only generated from enrollment month onwards
- Attendance lists only show student from enrollment month onwards
- Dashboard stats and pending lists respect enrollment month
- Add/Edit student screens include a MonthPicker for enrollment month

### Fee Tracking
- Monthly fee entries auto-generated for all active students from their enrollment month
- Month navigation capped at the current calendar month — no future months
- Admin marks each student as: Full Paid / Half Paid / Not Paid / Absent
- Reverting from Absent restores the student's full fee amount automatically
- Filter fee list by status — horizontal scrollable filter tabs
- Summary count strip per status
- Total collected vs total due shown as a pill in the header
- Receipt generated and shared as HTML on every payment

### Dashboard
- Spring + fade animation on load
- Today's attendance summary card — present / absent / not taken counts
- Total fees collected with progress bar and collection rate circle
- Rate circle color-coded: green >=80%, yellow >=50%, red below 50%
- Fee status breakdown (full / half / missing / absent)
- List of students with pending fees — tappable to student profile
- 6-month collection trend chart
- Shared month state with Fees tab
- Month navigation capped at current month

### Daily Attendance
- Date navigator capped at today — no future dates accessible
- All active students pre-loaded as Present (only students enrolled for that month)
- Tap any student row to toggle Absent / Present (bounce animation)
- Mark as Holiday toggle — marks all students as Holiday, fully reversible
- Live present / absent count shown in header
- Today shortcut button when navigating away from today
- Floating Save Attendance button — turns green with checkmark on save
- Attendance synced to Firestore immediately on save + sync queue flushed right after

### Notifications / Alerts
- Auto-generated alerts for missing, partial, or absent fee status
- Alerts cleared automatically when fee is fully paid
- Grouped into Today and Earlier sections with styled dividers
- Mark individual or all alerts as read
- Delete individual alerts

### OTA Updates
- `expo-updates` integrated — push any JS/screen/logic change without rebuilding the APK
- `OTAUpdateManager` component checks for updates on every app launch (2s delay)
- Toast notifications for every update state:
  - Purple — "Update available — downloading..."
  - Yellow — "Update downloaded! Restarting..."
  - Green — "App updated successfully ✓" (shown after restart)
  - Blue — "App is up to date ✓" (when no update available)
  - Red — exact error message if check fails
- EAS channel: `production` | Runtime version: `1.1.0`
- One command to ship any change: `eas update --channel production --environment production --message "what changed"`

### Settings
- Edit Profile — tap pencil on profile card to edit name and institute inline
- Dark Mode toggle — persists across app restarts via AsyncStorage
- Change Password — bottom-sheet modal, re-authenticates before updating
- Delete Account — double confirmation, deletes all Firestore data + SQLite + Firebase Auth user
- App version shows v1.1.0
- Logout with confirmation

### Dark Mode
- Full dark theme across all 6 tabs and all screens
- `ThemeContext` provides `useTheme()` hook
- Light and dark palettes defined in `constants/colors.js`
- Theme preference saved to AsyncStorage

### Offline Sync Queue
- All changes made while offline saved to local `sync_queue` SQLite table
- Queue flushed automatically when internet returns (NetInfo listener)
- Queue also flushed on app foreground (AppState listener) — only when logged in
- Attendance queue flushed immediately after every Save tap
- No data ever lost due to being offline

### Cloud Backup (Firebase Firestore)
- All data syncs per-user to Firestore in the background
- After reinstall — full data restored automatically from cloud on first login
- If students exist but attendance is missing — attendance restored separately
- Multi-user safe — each user's data under their own UID

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Mobile Framework | React Native (Expo SDK 57) |
| Navigation | Expo Router (file-based) |
| Local Database | expo-sqlite (SQLite on device) |
| Cloud Backup | Firebase Firestore (@react-native-firebase) |
| Authentication | Firebase Auth (@react-native-firebase/auth) |
| OTA Updates | expo-updates + EAS Update |
| Network Detection | @react-native-community/netinfo |
| Theme | Custom ThemeContext — light + dark palettes |
| Build | Local Gradle (assembleRelease) |

---

## Changelog

### v1.1.0
- Enrollment month — students scoped to enrollment month for fees and attendance
- Month navigation caps — Fees and Dashboard capped at current month; Attendance capped at today
- OTA updates — expo-updates integrated with EAS Update channel `production`
- OTA notification system — OTAUpdateManager shows toast notifications for all update states
- Attendance reliability — sync awaited, queue flushed after save, separate restore on reinstall
- Firebase import fix — missing firestore import caused all Firestore sync to fail silently
- OTA channel fix — HTTP 400 fixed via UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY; HTTP 404 fixed by creating EAS production channel
- Bug fixes — auth race conditions, stale midnight detection, InteractionManager cleanup
- Performance — in-memory student search, InteractionManager-deferred DB queries, 80ms debounce
- APK version bumped to 1.1.0 (versionCode 2)

---

## App Info

| Property | Value |
|----------|-------|
| App Name | EduLedger |
| Package | com.tuitionpro.app |
| Version | 1.1.0 (versionCode 2) |
| Runtime Version | 1.1.0 |
| Platform | Android |
| Min SDK | 24 (Android 7.0+) |
| Target SDK | 36 |
| OTA Channel | production |
| Developer | Gaganjot Singh |
| Contact | exegaganjot@gmail.com |

---

## Project Structure

```
mobile/
├── app/
│   ├── _layout.js             → Root layout: OTAUpdateManager, DB init, cloud restore
│   ├── index.js               → Auth redirect
│   ├── login.js               → Sign-in + Sign-up tabs, forgot password
│   ├── verify-email.js        → Email verification
│   ├── setup-profile.js       → One-time profile setup
│   ├── (tabs)/
│   │   ├── dashboard.js       → Hero card, attendance card, stat grid, trend chart
│   │   ├── students.js        → Colored cards, in-memory search, CRUD
│   │   ├── fees.js            → Fee tracking, receipt generation
│   │   ├── notifications.js   → Today/Earlier groups, mark/delete
│   │   ├── attendance.js      → Date nav (capped at today), holiday toggle, save
│   │   └── settings.js        → Edit profile, dark mode, change password, delete account
│   └── student/
│       ├── add.js             → Add student with enrollment month picker
│       ├── [id].js            → Profile card, fee history, attendance summary
│       └── edit/[id].js       → Edit student with enrollment month picker
├── database/
│   ├── db.js                  → SQLite schema (6 tables) + all CRUD
│   └── syncQueue.js           → Offline queue helpers
├── services/
│   └── firebase.js            → Firestore sync, restore, restoreAttendanceFromCloud
├── context/
│   ├── AuthContext.js         → Firebase Auth
│   ├── MonthContext.js        → Shared month state
│   ├── ThemeContext.js        → Dark/light theme
│   └── SyncContext.js         → Last-synced timestamp + pending count
├── components/
│   ├── OTAUpdateManager.js    → OTA update checker + toast notifications
│   ├── FloatingCard.js        → Theme-aware floating card
│   ├── StatusBadge.js         → Fee status badge
│   ├── MonthPicker.js         → Month picker with optional maxMonth cap
│   ├── LoadingScreen.js       → Animated splash screen
│   └── EmptyState.js          → Empty list placeholder
├── constants/
│   ├── colors.js              → Light + Dark palettes
│   └── api.js                 → Backend API base URL
├── utils/
│   ├── receiptUtils.js        → Receipt number + HTML builder
│   └── timeAgo.js             → Relative timestamps
├── app.json                   → Expo config (runtimeVersion, updates URL)
├── eas.json                   → EAS build + channel config
└── package.json               → Dependencies
```

---

## SQLite Tables

| Table | Purpose |
|-------|---------|
| `students` | Student records (includes `enrolled_month`) |
| `fee_records` | Monthly fee entries per student |
| `notifications` | Fee alerts |
| `attendance` | Daily attendance per student |
| `sync_queue` | Offline operations waiting to sync to Firestore |
| `receipts` | Payment receipt records |

---

## Building the APK

```powershell
cd C:\Users\bimal\Desktop\new_app\mobile
npm install --legacy-peer-deps
cd android
.\gradlew assembleRelease
```

APK output: `android\app\build\outputs\apk\release\app-release.apk`

---

## Contact / Support

**exegaganjot@gmail.com**

---

*Built with React Native + Expo | Firebase Auth + Firestore | SQLite | expo-updates + EAS Update*
