package app.day24.mobile

import com.xiaomi.mipush.sdk.PushMessageReceiver

// 仅收小米 SDK 的回调。通知展示和打开应用由系统通知通道完成。
class MiPushReceiver : PushMessageReceiver()
