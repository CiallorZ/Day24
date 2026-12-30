# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# 保留可选 Mi Push 客户端反射入口，以及 SDK 实例化的回调接收器。
-keep class com.xiaomi.mipush.sdk.MiPushClient {
  public static void registerPush(android.content.Context, java.lang.String, java.lang.String);
  public static java.lang.String getRegId(android.content.Context);
  public static void unregisterPush(android.content.Context);
}
-keep class app.day24.mobile.MiPushReceiver { *; }
