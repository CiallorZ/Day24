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

/** Keep the generated native project aligned with the app's data-minimisation policy. */
module.exports = function withPrivacy(config) {
  return withAndroidManifest(config, (result) => {
    const manifest = result.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const allowed = (manifest['uses-permission'] ?? []).filter((permission) => ALLOWED_PERMISSIONS.has(permission.$['android:name']));
    const removals = REMOVE_FROM_MERGED_MANIFEST.map((name) => ({
      $: { 'android:name': name, 'tools:node': 'remove' },
    }));
    manifest['uses-permission'] = [...allowed, ...removals];
    for (const application of manifest.application ?? []) {
      application.$['android:allowBackup'] = 'false';
      application.$['android:usesCleartextTraffic'] = 'false';
    }
    return result;
  });
};
