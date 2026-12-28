<p align="center">
  <picture>
    <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="mockups/readme/night-mobile.webp">
    <source media="(max-width: 640px)" srcset="mockups/readme/day-mobile.webp">
    <source media="(prefers-color-scheme: dark)" srcset="mockups/readme/night.webp">
    <img src="mockups/readme/day.webp" width="100%" alt="廿四时 Day24 · 天气预报，不必热闹。今日页展示当前气温、体感和气温曲线。">
  </picture>
</p>

<p align="center">
  <strong>廿四时 Day24</strong> 是一款安静的天气应用。<br>
  无需注册，没有广告和资讯流。
</p>

<p align="center">
  <a href="https://github.com/CiallorZ/Day24/releases/download/v2026.12.27/Day24-v2026.12.27-build20261227-production-arm64.apk"><img src="mockups/readme/download.png" width="234" alt="下载 Android 体验版 APK"></a>
</p>

<p align="center">
  <a href="https://github.com/CiallorZ/Day24/releases/tag/v2026.12.27"><strong>2026.12.27</strong></a> &nbsp;·&nbsp; Android 7.0+ &nbsp;·&nbsp; 仅限 arm64-v8a<br>
  <sub>54.41 MiB　Day24 Upload 固定签名　<a href="https://github.com/CiallorZ/Day24/releases/download/v2026.12.27/Day24-v2026.12.27-build20261227-production-arm64.apk.sha256">SHA-256 校验</a></sub>
</p>

<details>
<summary>安装与校验</summary>

版本 2026.12.27，构建号 20261227。此前使用调试签名的 APK 无法直接覆盖安装。卸载会清除本机收藏和设置，请先记录。已安装相同固定签名的旧版本可直接更新。

SHA-256
`c68ee26952cc50d3c8ecbf92b4f2e638bed06358692a9437d175fd0216534184`

</details>

开发中的 **26.1228.3** 是 2026 年 12 月 28 日第 3 次测试构建。后续版本按「两位年份.月日.当日构建序号」编号，发布日期以 [GitHub Releases](https://github.com/CiallorZ/Day24/releases) 为准。上方下载仍为已发布的体验版。

## 早上少云，出门要带伞吗？

拿新加坡的预报举个例子。上午 9:41，气温 30°C，降水概率只有 **15%**。点开「逐时」就能看到，下午四点的降水概率高达 **78%**。要是傍晚才回家，带上伞吧。

<p align="center">
  <picture>
    <source media="(max-width: 640px)" srcset="mockups/readme/forecast-mobile.webp">
    <img src="mockups/readme/forecast.webp" width="100%" alt="新加坡示例预报。逐时降水概率最高 78%，周二和周三晴，今天 06:58 日出、19:04 日落。">
  </picture>
  <br>
  <sub>48 小时逐时预报 · 7 日预报 · 太阳路径<br>产品原型 · 新加坡示例数据</sub>
</p>

**哪天适合骑车？** 「预报」把每天的气温范围和降水概率排在一起。周末两天都有雨，周二和周三放晴，骑行可以约在这两天。

**几点去拍日落？** 太阳 19:04 落山，想拍暖光，18:24 就可以到场。拍完别急着走，「日出日落」里还标出了 19:24 的蓝调时刻。

## 「今日」里的 16 种天气

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="mockups/readme/sky-still.webp">
    <img src="mockups/readme/sky.webp" width="100%" alt="山脊上方从晨光过渡到夜色，依次展示少云、雨、雪和晴夜四种天气场景。">
  </picture>
</p>

气温旁边，云缓缓飘过，雨丝斜落，雪花落得更慢。下方的气温曲线上，琥珀色圆点标出「现在」。切到后台、打开弹层或开启系统的「减少动态效果」时，天气动效会暂停。

左右滑动温度下方的卡片，可以切换「今日气温」「短时降水」和「出行建议」。有临近降水时，优先展示雨情。往下滑可以看空气质量和九项生活建议。

铃铛上的圆点表示有生效中的天气预警，颜色对应预警级别。点按铃铛，再选择一条预警，就能查看原文、发布台站和有效期。

## 关于数据和提醒

<details>
<summary><strong>天气数据从哪里来？</strong></summary>

廿四时对照彩云天气、和风天气、Open-Meteo 和 MET Norway 等来源的预报，剔除明显偏离的数值。空气质量还会参考 CAMS，美国部分地区可用 NOAA NWS 的观测与预警。实际来源随地区和数据项而变。

「今日」底部可以查看更新时间，「设置 → 数据说明」列出各来源及本次取数状态。想了解各家预报不一致时如何取舍，可以看[数据来源与融合说明](docs/18-weather-sources-fusion.md)。

</details>

<details>
<summary><strong>断网或数据缺失时会显示什么？</strong></summary>

断网时，如果手机里存有这座城市的天气，廿四时会显示上次的预报和更新时间，并提示刷新失败。如果某个时段缺少降水概率，图表会留空，避免把缺测误读成 0%。

</details>

<details>
<summary><strong>可以不用定位吗？</strong></summary>

可以。手动搜索城市就能看天气，最多可收藏 12 个常用城市。选择「定位到当前位置」时才会申请权限，查询时使用取整后的坐标，无需后台定位。

</details>

<details>
<summary><strong>手机会收到哪些提醒？</strong></summary>

打开「每天日出提醒我」后，手机会按当前城市的日出时间安排本地通知。当前版本的降雨和预警推送尚未完成真机送达测试，请在应用内查看预警。

</details>

<p align="center">
  <a href="https://github.com/CiallorZ/Day24/issues/new">反馈问题</a> &nbsp;·&nbsp; <a href="https://github.com/CiallorZ/Day24/releases">所有版本</a>
</p>
