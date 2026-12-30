const { withAndroidManifest, withGradleProperties } = require('expo/config-plugins');

const ALLOWED_PERMISSIONS = new Set([
  'android.permission.INTERNET',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
]);

const REMOVE_FROM_MERGED_MANIFEST = [
  'com.google.android.c2dm.permission.RECEIVE',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.WAKE_LOCK',
  'android.permission.ACCESS_LOCAL_NETWORK',
  'android.permission.ACCESS_NETWORK_STATE',
  // 依赖默认合入的安装来源和桌面角标权限，本应用不读取或修改。
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'android.permission.READ_APP_BADGE',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'android.permission.FOREGROUND_SERVICE_LOCATION',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

/** Exported separately so manifest merging can be regression-tested without a native build. */
function applyAndroidManifest(manifest) {
  manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
  const allowed = (manifest['uses-permission'] ?? []).filter((permission) => ALLOWED_PERMISSIONS.has(permission.$['android:name']));
  const removals = REMOVE_FROM_MERGED_MANIFEST.map((name) => ({
    $: { 'android:name': name, 'tools:node': 'remove' },
  }));
  manifest['uses-permission'] = [...allowed, ...removals];
  for (const application of manifest.application ?? []) {
    application.$['android:allowBackup'] = 'false';
    application.$['android:usesCleartextTraffic'] = 'false';
    const set = (group, attrs) => {
      application[group] = (application[group] ?? []).filter(item => item.$['android:name'] !== attrs['android:name']);
      application[group].push({ $: attrs });
    };
    set('receiver', { 'android:name': 'expo.modules.notifications.service.NotificationsService',
      'android:exported': 'false', 'tools:node': 'replace' });
    application.receiver.at(-1)['intent-filter'] = [{ action: [{ $: { 'android:name': 'expo.modules.notifications.NOTIFICATION_EVENT' } }] }];
    set('meta-data', { 'android:name': 'firebase_messaging_auto_init_enabled', 'android:value': 'false' });
    set('provider', { 'android:name': '.WeatherShareProvider', 'android:authorities': '${applicationId}.weather-share',
      'android:exported': 'false', 'android:grantUriPermissions': 'true' });
    for (const activity of application.activity ?? []) {
      if (activity.$['android:name'] !== '.MainActivity') continue;
      // Follow the device across both landscape directions, fold/unfold and freeform windows.
      delete activity.$['android:screenOrientation'];
      activity.$['android:resizeableActivity'] = 'true';
      const configChanges = new Set((activity.$['android:configChanges'] ?? '').split('|').filter(Boolean));
      for (const change of ['keyboard', 'keyboardHidden', 'orientation', 'screenSize', 'screenLayout', 'smallestScreenSize', 'uiMode', 'density', 'fontScale', 'layoutDirection']) configChanges.add(change);
      activity.$['android:configChanges'] = [...configChanges].join('|');
    }
  }
  manifest['supports-screens'] = [{
    $: {
      'android:anyDensity': 'true',
      'android:smallScreens': 'true',
      'android:normalScreens': 'true',
      'android:largeScreens': 'true',
      'android:xlargeScreens': 'true',
      'android:resizeable': 'true',
    },
  }];
  return manifest;
}

/** Preserve Expo's outer modResults wrapper while mutating its manifest. */
function applyExpoAndroidManifest(result) {
  // Replacing modResults with the inner object emits an invalid <root> document.
  applyAndroidManifest(result.modResults.manifest);
  return result;
}

/** Keep the generated native project aligned with the app's data-minimisation policy. */
module.exports = function withPrivacy(config) {
  return withGradleProperties(withAndroidManifest(config, applyExpoAndroidManifest), applyTargetSdk);
};

function applyTargetSdk(config) {
  // Android 17 会给目标版本低于 37 的联网应用隐式授予本地网络权限。
  setMinimum(config, 'android.minSdkVersion', 33);
  setMinimum(config, 'android.targetSdkVersion', 37);
  return config;
}

function setMinimum(config, key, minimum) {
  const target = config.modResults.find(item => item.type === 'property' && item.key === key);
  if (!target) config.modResults.push({ type: 'property', key, value: String(minimum) });
  else if (Number(target.value) < minimum) target.value = String(minimum);
  return config;
}

module.exports.applyTargetSdk = applyTargetSdk;

module.exports.applyAndroidManifest = applyAndroidManifest;
module.exports.applyExpoAndroidManifest = applyExpoAndroidManifest;
