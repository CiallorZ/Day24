# 24 · P0 待主人提供清单（rem/iterate-v1.3）

以下事项需要账号/凭据/真机，代码侧无法闭环，未硬做。主人提供后蕾姆接着完成并验收。

| 项 | 需要主人提供 | 拿到后做什么 |
|---|---|---|
| P0-1 推送送达 | EAS projectId、Android `google-services.json`、iOS APNs 凭据、Worker `PUSH_ADMIN_KEY`/`EXPO_PUSH_ACCESS_TOKEN`（及 UPA 三件套，如走个推） | 配置并真机端到端验收：降雨、预警、深链、静默时段各一条 |
| P0-2 正式签名 | 分发策略决定（国内市场/Google Play/仅 GitHub）+ 签名 keystore 或 EAS 凭据授权 | 正式签名包、商店素材、升级路径验证 |
| P0-3 BFF CLIENT_KEY | 确认先发带 `EXPO_PUBLIC_CLIENT_KEY` 的包 | Worker 开强制校验 + 上游额度告警阈值 |
| P0-4 崩溃观测 | Sentry（或同类）账号 DSN | 接入崩溃与最小匿名事件，隐私政策同步 |
| P1-4/5 真机 | Android 中低端机 + iOS 真机（或 TestFlight） | PSS 复测、iOS/平板走查 |
