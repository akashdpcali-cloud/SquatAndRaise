# Squat & Rise

## Download and install the Android test APK

Every push to `main` that changes the app or Android APK workflow builds a debug APK in GitHub Actions.

1. Open the repository's **Actions** tab.
2. Select the latest successful **Build Android APK** run.
3. Under **Artifacts**, download `squat-and-rise-debug-apk` and unzip it.
4. Copy `app-debug.apk` to your Android phone and open it to install. If Android asks, allow your file manager or browser to install unknown apps.

You can also start a build manually from **Actions → Build Android APK → Run workflow**.

The debug APK is for testing and is retained by GitHub Actions for 30 days per build.
