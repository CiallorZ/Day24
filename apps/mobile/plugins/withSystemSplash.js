const fs = require('node:fs/promises');
const path = require('node:path');
const { AndroidConfig, XML, withAndroidStyles, withFinalizedMod, withMainActivity } = require('expo/config-plugins');

const background = '@color/splashscreen_background';
const logo = '@drawable/splashscreen_logo';

function applySplashStyles(xml, night) {
  const lightBars = String(!night);
  const app = { name: 'AppTheme' };
  const splash = { name: 'Theme.App.SplashScreen' };
  const { Styles } = AndroidConfig;
  const appStyle = Styles.getStyleParent(xml, app);
  const splashStyle = Styles.getStyleParent(xml, splash);
  if (!appStyle || !splashStyle) throw new Error('开屏配置需要 AppTheme 和 Expo 的 Theme.App.SplashScreen');
  appStyle.$.parent = 'Theme.AppCompat.DayNight.NoActionBar';
  splashStyle.$.parent = 'Theme.SplashScreen';
  xml.resources.$ = { ...xml.resources.$, 'xmlns:tools': 'http://schemas.android.com/tools' };
  const set = (parent, name, value, targetApi) =>
    Styles.assignStylesValue(xml, { parent, name: 'android:' + name, value, targetApi, add: true });

  for (const theme of [app, splash]) {
    set(theme, 'forceDarkAllowed', 'false', 'q');
    set(theme, 'windowLightStatusBar', lightBars);
    set(theme, 'windowLightNavigationBar', lightBars, 'o_mr1');
  }
  set(app, 'windowBackground', background);
  set(splash, 'statusBarColor', background);
  set(splash, 'navigationBarColor', background);
  // 旧系统直接展示 Expo 生成的居中图层，Android 12 起由系统分别绘制底色和透明图标。
  set(splash, 'windowBackground', '@drawable/ic_launcher_background');
  set(splash, 'windowSplashScreenBackground', background, 's');
  set(splash, 'windowSplashScreenAnimatedIcon', logo, 's');
  Styles.removeStylesItem({ xml, parent: splash, name: 'android:windowSplashScreenIconBackgroundColor' });
  return xml;
}

function applySplashActivity(source) {
  // Expo 在 Android 8 及以下会把 automatic 映射为跟随省电模式。
  const mode = 'delegate.localNightMode = androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM';
  const start = 'override fun onCreate(savedInstanceState: Bundle?) {';
  if (!source.includes(start)) throw new Error('无法定位 MainActivity 的 onCreate');
  if (!source.includes(mode)) source = source.replace(start, start + '\n    ' + mode);
  const windowColor = 'window.setBackgroundDrawableResource(R.color.splashscreen_background)';
  const create = 'super.onCreate(null)';
  if (!source.includes(create)) throw new Error('无法定位 MainActivity 的 super.onCreate');
  if (!source.includes(windowColor)) source = source.replace(create, create + '\n    ' + windowColor);
  return source;
}

// Expo 的同类 mod 后注册先执行，本插件须在 expo-splash-screen 之前注册。
module.exports = function withSystemSplash(config) {
  config = withMainActivity(config, (mod) => {
    mod.modResults.contents = applySplashActivity(mod.modResults.contents);
    return mod;
  });
  config = withAndroidStyles(config, (mod) => {
    applySplashStyles(mod.modResults, false);
    return mod;
  });
  // Expo 仅生成默认 styles.xml。首次生成夜间主题时复用最终的应用和开屏样式。
  return withFinalizedMod(config, ['android', async (mod) => {
    const res = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
    const night = path.join(res, 'values-night/styles.xml');
    let xml;
    try {
      xml = await XML.parseXMLAsync(await fs.readFile(night, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const day = await XML.parseXMLAsync(await fs.readFile(path.join(res, 'values/styles.xml'), 'utf8'));
      xml = { resources: { style: day.resources.style.filter(({ $ }) =>
        ['AppTheme', 'Theme.App.SplashScreen'].includes($.name)) } };
    }
    await XML.writeXMLAsync({ path: night, xml: applySplashStyles(xml, true) });
    return mod;
  }]);
};

module.exports.applySplashStyles = applySplashStyles;
module.exports.applySplashActivity = applySplashActivity;
