# 📚 EduLedger — Fee Management App

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Build](https://img.shields.io/badge/build-passing-brightgreen.svg)
![Version](https://img.shields.io/badge/version-1.0.0-orange.svg)
![Platform](https://img.shields.io/badge/platform-Android-lightgrey.svg)

A mobile + backend solution for tuition centers and private teachers to manage student records, track monthly fees, take daily attendance, and get instant alerts for pending payments.

---

## ✨ Features

- 🔑 **Authentication** — Email/password signup, verification, forgot password, profile setup
- 👨‍🎓 **Student Management** — Add, edit, delete students with search by name or phone
- 💰 **Fee Tracking** — Auto-generated monthly records, mark Full / Half / Missing / Absent
- 🧾 **Instant Receipts** — Marking paid instantly generates a receipt and opens share sheet (WhatsApp, Gmail, etc.)
- 📅 **Daily Attendance** — Tap to mark absent, holiday toggle, auto-sync
- 📊 **Dashboard** — Collection stats, today's attendance card, 6‑month trend chart
- 🔔 **Notifications** — Alerts for missing/partial fees, grouped Today / Earlier
- 🌙 **Dark Mode** — Full theme toggle, persists across restarts
- 📶 **Offline First** — Works without internet, syncs to Firebase Firestore when online
- ☁️ **Cloud Backup** — Per-user Firestore sync, auto-restores on reinstall

---

## 🛠 Tech Stack

| ⚙️ Layer | 🚀 Technology |
|----------|--------------|
| 📱 Mobile Framework | React Native (Expo SDK 57) |
| 🧭 Navigation | Expo Router |
| 💾 Local Database | SQLite (WAL mode) |
| ☁️ Cloud Backup | Firebase Firestore |
| 🔐 Authentication | Firebase Auth |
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

All data syncs per-user to Firestore and restores automatically on reinstall or re-login.

| Data | Cloud Synced | Restored on Reinstall |
|------|--------------|-----------------------|
| Students | ✅ | ✅ |
| Fee Records | ✅ | ✅ |
| Attendance | ✅ | ✅ |
| Notifications | ✅ | ✅ |
| Receipts | ❌ Local only | ❌ Regenerate by marking paid |
| Dark mode preference | ❌ Device only | ❌ |

Offline changes queue in SQLite and flush to Firestore when connectivity returns.

---

## 📱 App Info

| Property | Value |
|----------|-------|
| App Name | EduLedger |
| Package | com.tuitionpro.app |
| Version | 1.0.0 |
| Platform | Android |
| Min SDK | 24 (Android 7.0+) |
| Target SDK | 36 |

---

*Built with ❤️ by [Gaganjot Singh](mailto:exegaganjot@gmail.com) · React Native + Expo · Firebase · SQLite*
