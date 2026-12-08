# Keep WebView JS bridge & Kotlin classes intact
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
