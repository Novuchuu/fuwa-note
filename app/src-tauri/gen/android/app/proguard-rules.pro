# Background sync and the page bridge. No notification channel.
-keep class app.fuwa.core.BackgroundSync { *; }
-keep class app.fuwa.core.BackgroundSync$Tick { *; }
-keep class app.fuwanote.BackgroundBridge { *; }
-keep class app.fuwanote.BootSync { *; }

# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# fuwa-core away folder: Rust calls AwayFolder static methods over JNI by name; R8 must not strip or rename them.
-keep class app.fuwa.core.AwayFolder { *; }
