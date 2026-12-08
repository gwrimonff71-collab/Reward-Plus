# CashOrbit User App — Android APK Build Guide

This package builds the **CashOrbit User App** APK (`com.cashorbit.app`).
It loads **only** the CashOrbit User App entry point (`index.html`) and explicitly blocks any `/admin` routes at the WebView boundary so end-users can never access the Admin Control Center.

## Steps to Build Release APK
1. Build web bundle from project root: `npm run build`
2. Sync Capacitor Android project: `npx cap sync android`
3. Open `apk/user-app/android` in Android Studio or run `./gradlew assembleRelease`.
