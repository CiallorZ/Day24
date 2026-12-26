const { applyAndroidManifest, applyExpoAndroidManifest } = require('./withPrivacy');

function fixture() {
  return {
    $: {},
    'uses-permission': [
      { $: { 'android:name': 'android.permission.INTERNET' } },
      { $: { 'android:name': 'android.permission.READ_CONTACTS' } },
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

  test('permission minimisation and merged-manifest removals remain intact', () => {
    const manifest = applyAndroidManifest(fixture());
    const permissions = manifest['uses-permission'].map((item) => item.$['android:name']);
    expect(permissions).toContain('android.permission.INTERNET');
    expect(permissions).not.toContain('android.permission.READ_CONTACTS');
    expect(manifest['uses-permission'].filter((item) => item.$['tools:node'] === 'remove')).toHaveLength(5);
    expect(manifest.application[0].$).toMatchObject({
      'android:allowBackup': 'false',
      'android:usesCleartextTraffic': 'false',
    });
  });
});
