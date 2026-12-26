const { withAndroidManifest } = require('expo/config-plugins');

const ALLOWED_PERMISSIONS = new Set([
  'android.permission.INTERNET',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.VIBRATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
]);

const REMOVE_FROM_MERGED_MANIFEST = [
  'android.permission.ACCESS_FINE_LOCATION',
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
  return withAndroidManifest(config, applyExpoAndroidManifest);
};

module.exports.applyAndroidManifest = applyAndroidManifest;
module.exports.applyExpoAndroidManifest = applyExpoAndroidManifest;
