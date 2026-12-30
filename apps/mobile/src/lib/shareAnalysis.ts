import { NativeModules, Platform, Share } from 'react-native';
import { makeImageFromView } from '@shopify/react-native-skia';
import type { RefObject } from 'react';
import { File, Paths } from 'expo-file-system';

export async function clearLegacyShareImage(): Promise<void> {
  try {
    const file = new File(Paths.cache, 'day24-weather-analysis.png');
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('清理旧版天气分享图片失败', error);
  }
}

export async function shareWeatherCard(view: RefObject<unknown>, message: string): Promise<void> {
  if (Platform.OS !== 'android') {
    await Share.share({ message });
    return;
  }
  const image = await makeImageFromView(view as never);
  if (!image) throw new Error('天气卡片未完成绘制');
  try {
    await NativeModules.Day24WeatherShare.shareImage(image.encodeToBase64());
  } finally {
    image.dispose();
  }
}
