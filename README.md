# 📚 EduLedger — Fee Management App

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Build](https://img.shields.io/badge/build-passing-brightgreen.svg)
![Version](https://img.shields.io/badge/version-1.1.0-orange.svg)
![Platform](https://img.shields.io/badge/platform-Android-lightgrey.svg)
![OTA Updates](https://img.shields.io/badge/updates-EAS%20OTA-purple.svg)

A mobile + backend solution for tuition centers and private teachers to manage student records, track monthly fees, take daily attendance, and get instant alerts for pending payments.

---

## ✨ Features

- 🔑 **Authentication** — Email/password signup, verification, forgot password, profile setup
- 👨‍🎓 **Student Management** — Add, edit, delete students with search by name or phone
- 📅 **Enrollment Month** — Each student has an enrollment month; fees and attendance only appear from that month onwards
- 💰 **Fee Tracking** — Auto-generated monthly records, mark Full / Half / Missing / Absent; month navigation capped at the current month
- 🧾 **Instant Receipts** — Marking paid instantly generates a receipt and opens share sheet (WhatsApp, Gmail, etc.)
- 📅 **Daily Attendance** — Tap to mark absent, holiday toggle, auto-sync; date navigation capped at today
- 📊 **Dashboard** — Collection stats, today's attendance card, 6‑month trend chart; month capped at current month
- 🔔 **Notifications** — Alerts for missing/partial fees, grouped Today / Earlier
- 🌙 **Dark Mode** — Full theme toggle, persists across restarts
- 📶 **Offline First** — Works without internet, syncs to Firebase Firestore when online
- ☁️ **Cloud Backup** — Per-user Firestore sync, auto-restores on reinstall or re-login — including attendance
- 🔄 **OTA Updates** — Push JS/code changes to installed apps instantly via EAS Update — no rebuild, no reinstall

---

## 🛠 Tech Stack

| ⚙️ Layer | 🚀 Technology |
|----------|--------------|
| 📱 Mobile Framework | React Native (Expo SDK 57) |
| 🧭 Navigation | Expo Router |
| 💾 Local Database | SQLite (WAL mode) |
| ☁️ Cloud Backup | Firebase Firestore |
| 🔐 Authentication | Firebase Auth |
| 🔄 OTA Updates | expo-updates + EAS Update |
| 🖥 Backend | Node.js + Express + MongoDB |
| 🛠 Build | Gradle (assembleRelease) |

---

## 📂 Project Structure

```
EduLedger/
├── 📦 backend/                  → Node.js + Express + MongoDB API
│   ├── 📂 controllers/          → auth, student, fee, dashboard, notification
│   ├── 📂 models/               → User, Student, FeeRecord, Notification
│   ├── 📂 routes/               → /api/auth, /api/students, /api/fees
│   ├── 🛡  middleware/auth.js   → JWT protect middleware
│   └── ⚙️  server.js
└── 📱 mobile/                   → React Native (Expo) app
    ├── 📂 app/                  → Dashboard, Students, Fees, Alerts, Attendance, Settings
    ├── 💾 database/db.js        → SQLite schema + CRUD + safe connection
    ├── ☁️  services/firebase.js → Firestore sync + offline queue
    ├── 🎛  context/             → AuthContext, SyncContext, ThemeContext, MonthContext
    ├── 🧩 components/           → StatusBadge, MonthPicker, LoadingScreen, etc.
    ├── 🔧 utils/                → receiptUtils, timeAgo
    └── 🖼  assets/              → App icon, splash screen
```

---

## 🔄 OTA Updates (no rebuild needed)

The app ships with `expo-updates` built in. Any JavaScript/JSX change — screens, logic, styles, queries — can be pushed straight to installed apps.

### Push an update

```powershell
cd mobile
eas update --branch production --environment production --message "what changed"
```

The phone downloads the new bundle the next time the app opens and runs it on the following launch — open the app twice after publishing.

### Update dashboard

https://expo.dev/accounts/gagan_0/projects/tuition-fee/updates

### When a full APK rebuild is still required

| Change | Rebuild needed? |
|--------|-----------------|
| Screens, logic, styles, queries | ❌ OTA only |
| New JS-only npm package | ❌ OTA only |
| New native library (camera, push, PDF) | ✅ Rebuild |
| Permissions, icon, app name | ✅ Rebuild |
| Expo SDK upgrade | ✅ Rebuild + bump `runtimeVersion` in `app.json`, then republish the update so versions match |

Current `runtimeVersion`: **1.1.0**

---

## 🚀 Getting Started

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Fill in MONGO_URI and JWT_SECRET
npm run dev
```

### Mobile — Build APK

```bash
cd mobile
npm install
cd android
.\gradlew assembleRelease
```

APK output:
```
android/app/build/outputs/apk/release/app-release.apk
```

> Gradle JVM settings live in `mobile/android/gradle.properties` (4 GB heap / 1 GB metaspace — required for the expo-updates Kotlin build).

---

## 🔐 Environment Variables

Create `backend/.env` from `backend/.env.example`:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
```

> ⚠️ `google-services.json` is not included. Add your own Firebase config at `mobile/android/app/google-services.json`

---

## ☁️ Data & Cloud Restore

All data syncs per-user to Firestore and restores automatically on reinstall or re-login. If attendance is missing after a reinstall (e.g. a pending sync queue was wiped), it is restored separately from Firestore.

| Data | Cloud Synced | Restored on Reinstall |
|------|--------------|-----------------------|
| Students | ✅ | ✅ |
| Fee Records | ✅ | ✅ |
| Attendance | ✅ | ✅ |
| Notifications | ✅ | ✅ |
| Receipts | ❌ Local only | ❌ Regenerate by marking paid |
| Dark mode preference | ❌ Device only | ❌ |

Offline changes queue in SQLite and flush to Firestore when connectivity returns, on app foreground, and immediately after every attendance save.

---

## 🆕 Changelog — v1.1.0

- **Enrollment month** — new `enrolled_month` column; fee generation, fee lists, attendance lists, dashboard stats, and per-student attendance summaries all respect it. Add/Edit student screens include an enrollment month picker. Existing students are backfilled from `created_at`.
- **Month navigation caps** — Fees and Dashboard MonthPickers stop at the current calendar month; Attendance date navigator stops at today.
- **Attendance reliability** — attendance sync is awaited (`Promise.all`), the sync queue flushes immediately after every Save Attendance, and attendance restores separately from Firestore when missing after reinstall.
- **Bug fixes** — auth race conditions on login removed, stale midnight detection in notifications, unbounded date cache, InteractionManager cleanup in all screens, foreground sync guarded by login state.
- **Performance** — in-memory student search, InteractionManager-deferred DB queries on all tabs, 80 ms month-picker debounce, fee-generation cache survives app foreground cycles.
- **OTA updates** — expo-updates integrated, EAS Update channel `production`, runtime version `1.1.0`.

---

## 📱 App Info

| Property | Value |
|----------|-------|
| App Name | EduLedger |
| Package | com.tuitionpro.app |
| Version | 1.1.0 |
| Runtime Version | 1.1.0 |
| Platform | Android |
| Min SDK | 24 (Android 7.0+) |
| Target SDK | 36 |
| OTA Branch | production |

---

*Built with ❤️ by [Gaganjot Singh](mailto:exegaganjot@gmail.com) · React Native + Expo · Firebase · SQLite · EAS Update*
