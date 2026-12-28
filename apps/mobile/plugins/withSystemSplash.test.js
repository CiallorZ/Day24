const fs = require('node:fs');
const path = require('node:path');
const { XML, AndroidConfig } = require('expo/config-plugins');
const { expo } = require('../app.json');
const { ref } = require('../src/design/tokens');
const withSystemSplash = require('./withSystemSplash');

const main = path.resolve(__dirname, '../android/app/src/main');
const read = file => fs.readFileSync(path.join(main, file), 'utf8');
const { Styles } = AndroidConfig;
const group = (xml, name) => Styles.getStylesGroupAsObject(xml, { name });

test('系统外观从启动 Activity 传到 React Native，先登记 Expo 再创建窗口', async () => {
  expect(expo.userInterfaceStyle).toBe('automatic');
  expect(read('res/values/strings.xml')).toContain('name="expo_system_ui_user_interface_style" translatable="false">automatic');
  const { manifest } = await XML.parseXMLAsync(read('AndroidManifest.xml'));
  const activity = manifest.application[0].activity.find(item => item.$['android:name'] === '.MainActivity').$;
  expect(activity['android:theme']).toBe('@style/Theme.App.SplashScreen');
  expect(activity['android:configChanges'].split('|')).toContain('uiMode');
  const source = read('java/app/day24/mobile/MainActivity.kt');
  const register = source.indexOf('SplashScreenManager.registerOnActivity(this)');
  expect(source).toContain('MODE_NIGHT_FOLLOW_SYSTEM');
  expect(source.indexOf('MODE_NIGHT_FOLLOW_SYSTEM')).toBeLessThan(register);
  expect(register).toBeLessThan(source.indexOf('super.onCreate(null)'));
  expect(withSystemSplash.applySplashActivity(source)).toBe(source);
});

test.each(['light', 'dark'])('%s 原生、Android 12 系统启动图和 JS 使用同一套明暗资源', async appearance => {
  const night = appearance === 'dark';
  const suffix = night ? '-night' : '';
  const values = 'res/values' + suffix + '/';
  const index = expo.plugins.findIndex(plugin => plugin[0] === 'expo-splash-screen');
  expect(index).toBeGreaterThanOrEqual(0);
  expect(expo.plugins[index - 1]).toBe('./plugins/withSystemSplash');
  const options = expo.plugins[index][1];
  expect(options.imageWidth).toBe(120);
  expect(night ? options.dark : options).toMatchObject({
    image: night ? './assets/splash-dark.png' : './assets/splash.png',
    backgroundColor: ref[appearance].canvas,
  });
  const colors = await XML.parseXMLAsync(read(values + 'colors.xml'));
  expect(colors.resources.color.find(color => color.$.name === 'splashscreen_background')._).toBe(ref[appearance].canvas);
  const xml = await XML.parseXMLAsync(read(values + 'styles.xml'));
  const splash = group(xml, 'Theme.App.SplashScreen');
  const app = group(xml, 'AppTheme');
  const bars = {
    'android:windowLightStatusBar': String(!night),
    'android:windowLightNavigationBar': String(!night),
    'android:forceDarkAllowed': 'false',
  };
  expect(app).toMatchObject({ ...bars, 'android:windowBackground': '@color/splashscreen_background' });
  expect(splash).toMatchObject({
    ...bars,
    'android:windowBackground': '@drawable/ic_launcher_background',
    'android:windowSplashScreenAnimatedIcon': '@drawable/splashscreen_logo',
    'android:windowSplashScreenBackground': '@color/splashscreen_background',
    windowSplashScreenAnimatedIcon: '@drawable/splashscreen_logo',
    windowSplashScreenBackground: '@color/splashscreen_background',
    postSplashScreenTheme: '@style/AppTheme',
  });
  expect(splash['android:windowSplashScreenIconBackgroundColor']).toBeUndefined();
  const layer = read('res/drawable/ic_launcher_background.xml');
  expect(layer).toContain('@color/splashscreen_background');
  expect(layer).toContain('@drawable/splashscreen_logo');
  const original = XML.format(xml);
  expect(XML.format(withSystemSplash.applySplashStyles(xml, night))).toBe(original);
});

test('Expo 从空白开屏配置重建昼夜主题和 Activity，重复生成不改变结果', async () => {
  const projectRoot = path.resolve(__dirname, '..');
  const config = require('expo-splash-screen/app.plugin.js').default(
    withSystemSplash({ name: expo.name, slug: expo.slug, _internal: { projectRoot } }),
    expo.plugins.find(plugin => plugin[0] === 'expo-splash-screen')[1],
  );
  const mods = config.mods.android;
  const platformProjectRoot = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'day24-splash-'));
  const modRequest = { platform: 'android', projectRoot, platformProjectRoot };
  const res = path.join(platformProjectRoot, 'app/src/main/res');
  try {
    const xml = await XML.parseXMLAsync('<resources><style name="AppTheme" parent="Theme.AppCompat.Light.NoActionBar"/></resources>');
    const day = await mods.styles({ modResults: xml, modRequest });
    const dayPath = path.join(res, 'values/styles.xml');
    const nightPath = path.join(res, 'values-night/styles.xml');
    await XML.writeXMLAsync({ path: dayPath, xml: day.modResults });
    await mods.finalized({ modRequest });
    const night = fs.readFileSync(nightPath, 'utf8');
    await mods.finalized({ modRequest });
    expect(fs.readFileSync(nightPath, 'utf8')).toBe(night);
    for (const [styles, light] of [[day.modResults, 'true'], [await XML.parseXMLAsync(night), 'false']]) {
      expect(group(styles, 'Theme.App.SplashScreen')).toMatchObject({
        'android:windowSplashScreenAnimatedIcon': '@drawable/splashscreen_logo',
        'android:windowBackground': '@drawable/ic_launcher_background',
        'android:windowLightStatusBar': light,
        postSplashScreenTheme: '@style/AppTheme',
      });
      expect(Styles.getStyleParent(styles, { name: 'AppTheme' }).$.parent).toBe('Theme.AppCompat.DayNight.NoActionBar');
    }
    const contents = 'package app.day24.mobile\nclass MainActivity {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    super.onCreate(null)\n  }\n}';
    const first = await mods.mainActivity({ modRequest, modResults: { language: 'kt', contents } });
    const second = await mods.mainActivity({ modRequest, modResults: { ...first.modResults } });
    expect(second.modResults.contents).toBe(first.modResults.contents);
    expect(first.modResults.contents).toMatch(/MODE_NIGHT_FOLLOW_SYSTEM[\s\S]+registerOnActivity[\s\S]+super\.onCreate[\s\S]+setBackgroundDrawableResource/);
  } finally {
    fs.rmSync(platformProjectRoot, { recursive: true });
  }
});
