module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Reanimated 4 起 worklet 插件来自 react-native-worklets，且必须放在最后
    plugins: ['react-native-worklets/plugin'],
  };
};
