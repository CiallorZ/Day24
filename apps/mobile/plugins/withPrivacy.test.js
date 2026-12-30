const { applyAndroidManifest, applyExpoAndroidManifest, applyTargetSdk } = require('./withPrivacy');

function fixture() {
  return {
    $: {},
    'uses-permission': [
      { $: { 'android:name': 'android.permission.INTERNET' } },
      { $: { 'android:name': 'android.permission.READ_CONTACTS' } },
      ...require('../app.json').expo.android.permissions.map(name => ({ $: { 'android:name': 'android.permission.' + name } })),
    ],
    application: [{
      $: {},
      activity: [
        { $: {
          'android:name': '.MainActivity',
          'android:screenOrientation': 'portrait',
          'android:configChanges': 'orientation|screenSize',
        } },
        { $: { 'android:name': '.OtherActivity', 'android:screenOrientation': 'portrait' } },
      ],
    }],
  };
}

describe('Android privacy and adaptive-window manifest', () => {
  test('Expo modResults keeps its manifest wrapper', () => {
    const result = { modResults: { manifest: fixture() } };
    expect(applyExpoAndroidManifest(result)).toBe(result);
    expect(result.modResults.manifest.application[0].activity[0].$['android:resizeableActivity']).toBe('true');
  });

  test('MainActivity supports rotation, resizing, folding and font changes after prebuild', () => {
    const manifest = applyAndroidManifest(fixture());
    const main = manifest.application[0].activity[0].$;
    const other = manifest.application[0].activity[1].$;
    const changes = new Set(main['android:configChanges'].split('|'));

    expect(main['android:screenOrientation']).toBeUndefined();
    expect(main['android:resizeableActivity']).toBe('true');
    for (const change of ['orientation', 'screenSize', 'screenLayout', 'smallestScreenSize', 'density', 'fontScale', 'layoutDirection', 'uiMode']) {
      expect(changes.has(change)).toBe(true);
    }
    expect(other['android:screenOrientation']).toBe('portrait');
    expect(manifest['supports-screens'][0].$).toMatchObject({
      'android:anyDensity': 'true',
      'android:largeScreens': 'true',
      'android:xlargeScreens': 'true',
      'android:resizeable': 'true',
    });
  });

  test('预构建和原生工程均避免 Android 17 隐式本地网络授权', () => {
    const key = 'android.targetSdkVersion';
    const file = require('node:path').join(__dirname, '../android/gradle.properties');
    const gradle = require('node:fs').readFileSync(file, 'utf8');
    expect(Number(gradle.match(/^android\.targetSdkVersion=(\d+)/m)?.[1])).toBeGreaterThanOrEqual(37);
    for (const value of [undefined, '36', '37', '38']) {
      const config = { modResults: value ? [{ type: 'property', key, value }] : [] };
      expect(applyTargetSdk(applyTargetSdk(config)).modResults).toEqual(expect.arrayContaining([
        { type: 'property', key, value: value === '38' ? '38' : '37' },
        { type: 'property', key: 'android.minSdkVersion', value: '33' },
      ]));
    }
  });

  test('permission minimisation and merged-manifest removals remain intact', () => {
    const manifest = applyAndroidManifest(fixture());
    const permissions = manifest['uses-permission'].map((item) => item.$['android:name']);
    expect(permissions).toContain('android.permission.INTERNET');
    expect(permissions).not.toContain('android.permission.READ_CONTACTS');
    const removals = manifest['uses-permission'].filter(item => item.$['tools:node'] === 'remove').map(item => item.$['android:name']);
    expect(permissions.filter(name => !removals.includes(name))).toEqual([
      'android.permission.INTERNET', 'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION', 'android.permission.POST_NOTIFICATIONS', 'android.permission.VIBRATE',
    ]);
    const xml = require('fs').readFileSync(require('path').join(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
    for (const name of removals) expect(xml).toContain('android:name="' + name + '" tools:node="remove"');
    expect(removals).toEqual(expect.arrayContaining(['android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.FOREGROUND_SERVICE_LOCATION', 'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE']));
    expect(xml).toContain('android:name="android.permission.ACCESS_FINE_LOCATION"/>');
    const receiver = manifest.application[0].receiver.find(item => item.$['android:name'] === 'expo.modules.notifications.service.NotificationsService');
    expect(receiver.$).toMatchObject({ 'android:exported': 'false', 'tools:node': 'replace' });
    expect(receiver['intent-filter'].flatMap(filter => filter.action.map(action => action.$['android:name'])))
      .toEqual(['expo.modules.notifications.NOTIFICATION_EVENT']);
    expect(manifest.application[0].$).toMatchObject({
      'android:allowBackup': 'false',
      'android:usesCleartextTraffic': 'false',
    });
  });
});
