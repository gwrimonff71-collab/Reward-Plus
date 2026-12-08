# APK NOVA — Admin Control Center APK Build Guide

This separate Android package builds the **APK NOVA Admin Control Center** APK (`com.apknova.admin`).
It opens `admin.html`, enforces Firebase Admin authentication + role verification (`admins/{uid}`), and supports uploading `.apk` files and icons directly from Android phone storage into Firebase Storage.

## Steps to Build Release APK
1. Build web bundle from project root: `npm run build`
2. Sync Capacitor Android project: `npx cap sync android`
3. Open `apk/admin-app/android` in Android Studio or run `./gradlew assembleRelease`.
