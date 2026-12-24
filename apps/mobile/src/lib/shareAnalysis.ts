import { Share } from 'react-native';
import type { RefObject } from 'react';
import { makeImageFromView } from '@shopify/react-native-skia';

export async function shareAnalysisCard(viewRef: RefObject<unknown>, fallbackText: string): Promise<void> {
  try {
    const image = await makeImageFromView(viewRef as never);
    const base64 = image?.encodeToBase64();
    if (!base64) {
      await Share.share({ message: fallbackText });
      return;
    }
    const FileSystem = await import('expo-file-system/legacy');
    const Sharing = await import('expo-sharing');
    const uri = `${FileSystem.cacheDirectory}day24-weather-analysis.png`;
    await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: '分享天气分析', UTI: 'public.png' });
      return;
    }
    await Share.share({ url: uri, message: fallbackText });
  } catch {
    await Share.share({ message: fallbackText });
  }
}
