# CashOrbit & APK NOVA — Architecture & Setup Guide

This repository contains two strictly separated applications sharing one Firebase backend (`gen-lang-client-0663052555`):

1. **CashOrbit User App** (`/`, `/index.html`, `/html/user-app.html`, Android wrapper in `/apk/user-app/`)
2. **APK NOVA — Ultimate Admin Control Center** (`/admin`, `/admin.html`, `/html/admin-app.html`, Android wrapper in `/apk/admin-app/`)

## Security & Isolation
- **Strict Separation**: The CashOrbit User App (`src/user-app/` and `apk/user-app/`) contains zero imports, navigation links, or routes to the Admin Control Center. `apk/user-app/android/.../MainActivity.kt` also blocks `/admin` paths at the native Android WebView boundary.
- **Role-Verified Admin Access**: `src/admin-app/` verifies an active document in `admins/{uid}` with `active == true` alongside verified Firebase Auth (`email_verified == true`), enforced on the backend by `firestore.rules`.
- **Google Workspace Integration**: Google Sign-In + Google Sheets earnings ledger export (`https://www.googleapis.com/auth/spreadsheets`) with in-memory token caching and an explicit user confirmation modal. Google Tasks integration has been completely removed.

## Setup Instructions
1. **Install & Run**:
   ```bash
   npm install
   npm run dev
   ```
   The Express + Vite server listens on `http://localhost:3000`:
   - User App: `http://localhost:3000/`
   - Admin Control Center: `http://localhost:3000/admin` (or `/admin.html`)

2. **Firebase Authentication Provider**:
   - **Google Sign-In**: Enabled and ready out of the box for both CashOrbit User App and APK NOVA Admin Control Center with zero manual Firebase Console configuration required.

3. **Storage Rules & Cloud Functions Deployment**:
   - `firestore.rules` is deployed for Firestore database protection.
   - Deploy `storage.rules` (`firebase deploy --only storage`) for APK, icon, and task screenshot uploads.
   - Deploy `/functions/src/index.ts` (`firebase deploy --only functions`) on a Blaze-tier Firebase project for server-side survey/ad callback webhooks and scheduled daily counter resets.

4. **Server & Security Environment Variables (Optional)**:
   - `VITE_FIREBASE_APP_CHECK_SITE_KEY`: Optional Firebase App Check reCAPTCHA v3 site key.
   - `SURVEY_CALLBACK_SECRET`: HMAC-SHA256 secret for verifying third-party survey postbacks (`/api/callbacks/verify-signature`).
   - `REWARD_AD_CALLBACK_SECRET`: HMAC-SHA256 secret for verifying SSV rewarded ad callbacks (`/api/callbacks/verify-rewarded-ad`).
   - See `.env.example` for all variable names.

5. **Building Debug APKs (`CashOrbit-user-debug.apk` & `APKNOVA-admin-debug.apk`)**:
   - Push to GitHub to run `.github/workflows/build-debug-apks.yml` automatically, or run `gradle assembleDebug` inside `apk/user-app/android` and `apk/admin-app/android`.
