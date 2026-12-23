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
- 📊 **Dashboard** — Collection stats, today's attendance card, 6-month trend chart; month capped at current month
- 🔔 **Notifications** — Alerts for missing/partial fees, grouped Today / Earlier
- 🌙 **Dark Mode** — Full theme toggle, persists across restarts
- 📶 **Offline First** — Works without internet, syncs to Firebase Firestore when online
- ☁️ **Cloud Backup** — Per-user Firestore sync, auto-restores on reinstall or re-login — including attendance
- 🔄 **OTA Updates** — Push JS/code changes to installed apps instantly via EAS Update — no rebuild, no reinstall; app shows toast notifications for update status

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
    ├── 🧩 components/           → StatusBadge, MonthPicker, OTAUpdateManager, LoadingScreen, etc.
    ├── 🔧 utils/                → receiptUtils, timeAgo
    └── 🖼  assets/              → App icon, splash screen
```

---

## 🔄 OTA Updates (no rebuild needed)

The app ships with `expo-updates` built in. Any JavaScript/JSX change — screens, logic, styles, queries — can be pushed straight to installed apps without rebuilding the APK or reinstalling.

### How it works on the user's phone

Every time the app opens, `OTAUpdateManager` runs in the background (2 second delay so the app loads first):

| Step | What the user sees |
|------|--------------------|
| Update available | 🟣 Purple toast — "Update available — downloading..." |
| Download complete | 🟡 Yellow toast — "Update downloaded! Restarting..." |
| App restarts automatically | — |
| After restart | 🟢 Green toast — "App updated successfully ✓" |
| No update available | 🔵 Blue toast — "App is up to date ✓" (auto-dismisses in 4s) |
| Offline / error | 🔴 Red toast — shows exact error message |

### Push an update (one command)

```powershell
cd mobile
eas update --channel production --environment production --message "what changed"
```

### Update dashboard

https://expo.dev/accounts/gagan_0/projects/tuition-fee/updates

### When a full APK rebuild is still required

| Change | Rebuild needed? |
|--------|-----------------|
| Screens, logic, styles, queries | ❌ OTA only |
| New JS-only npm package | ❌ OTA only |
| New native library (camera, push, PDF) | ✅ Rebuild |
| Permissions, icon, app name | ✅ Rebuild |
| Expo SDK upgrade | ✅ Rebuild + bump `runtimeVersion` in `app.json` |

**Current runtime version:** `1.1.0`
**EAS channel:** `production`
**EAS project ID:** `4c142831-15b9-4f29-9182-e08f9d50231d`

### OTA configuration (AndroidManifest.xml)

```xml
<meta-data android:name="expo.modules.updates.ENABLED" android:value="true"/>
<meta-data android:name="expo.modules.updates.EXPO_UPDATE_URL" android:value="https://u.expo.dev/4c142831-15b9-4f29-9182-e08f9d50231d"/>
<meta-data android:name="expo.modules.updates.EXPO_RUNTIME_VERSION" android:value="1.1.0"/>
<meta-data android:name="expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH" android:value="ALWAYS"/>
<!-- Channel name must be set via request headers key — not EXPO_RELEASE_CHANNEL -->
<meta-data android:name="expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY" android:value="{&quot;expo-channel-name&quot;:&quot;production&quot;}"/>
```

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

> Gradle JVM settings in `mobile/android/gradle.properties` — 4 GB heap / 1 GB metaspace (required for the expo-updates Kotlin build).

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

All data syncs per-user to Firestore and restores automatically on reinstall or re-login. If attendance is missing after a reinstall, it is restored separately from Firestore.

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

## 🆕 Changelog

### v1.1.0

- **Enrollment month** — `enrolled_month` on every student; fees, attendance, dashboard all scoped from enrollment month
- **Month navigation caps** — Fees and Dashboard MonthPickers stop at current month; Attendance date navigator stops at today
- **OTA updates** — `expo-updates` integrated, EAS Update channel `production`, runtime version `1.1.0`
- **OTA notification system** — `OTAUpdateManager` component shows toast notifications: purple (downloading), yellow (restarting), green (updated ✓), blue (up to date), red (error with message)
- **Attendance reliability** — sync awaited with `Promise.all`, queue flushed after every Save, attendance restores separately on reinstall
- **Firebase import fix** — missing `firestore` import caused all Firestore sync to fail silently; fixed
- **OTA channel fix** — HTTP 400 fixed by sending `expo-channel-name` via `UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY`; HTTP 404 fixed by creating the EAS `production` channel
- **Bug fixes** — auth race conditions, stale midnight detection, InteractionManager cleanup, foreground sync guard
- **Performance** — in-memory student search, InteractionManager-deferred DB queries, 80ms month-picker debounce

---

## 📱 App Info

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
| EAS Project ID | 4c142831-15b9-4f29-9182-e08f9d50231d |

---

*Built with ❤️ by [Gaganjot Singh](mailto:exegaganjot@gmail.com) · React Native + Expo · Firebase · SQLite · EAS Update*
