import { Image, ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Panel, Row, T } from '@/components/primitives';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { Toolbar } from '@/components/chrome';
import { BottomSafeVeil } from '@/components/Immersive';

export type LegalPage = 'about' | 'privacy' | 'licenses' | 'terms';

const pages: Record<LegalPage, { title: string; subtitle: string; sections: Array<{ title: string; body: string }> }> = {
  about: {
    title: '廿四时',
    subtitle: '天气实况、逐时预报与多日趋势',
    sections: [],
  },
  privacy: {
    title: '隐私政策',
    subtitle: '看天气不需要账号。',
    sections: [
      { title: '定位用途', body: '选择当前位置后，仅在使用期间定位。Android 可选精确位置，授权后可由系统地理编码服务识别附近街道。天气和时区查询使用约 1 公里的网格，不发送街道名或原始坐标。' },
      { title: '保存在设备上的数据', body: '城市列表、阅读设置和最近的天气快照保存在本机的应用存储空间。定位坐标取整到约 1 公里后保存，原始坐标不写入本地。清除应用数据或卸载应用即可删除。' },
      { title: '本地日出提醒', body: '只有你主动开启日出提醒时才申请通知权限。城市、未来日出时间和开关状态仅用于系统本地通知，不经过远程推送服务器。撤回权限或关闭提醒后不再发送。设备重启后，已开启的提醒会在下次打开应用时恢复。预警震动由你在系统通知分类中开启。' },
      { title: '远程降雨与预警提醒', body: '只有你主动开启降雨或预警提醒时，才申请通知权限并登记推送令牌。小米设备在通道配置完成后，仅在你开启远程提醒且系统已授权通知时，向小米推送 SDK 登记本机的推送标识（RegID）。自建聚合层保存推送令牌、RegID 或统一推送设备标识，以及当前城市名称与取整到约 1 公里的坐标、时区、语言、提醒偏好，以及用于去重、静默和每日节流的事件状态，不包含账号、精确位置或后台定位。启用小米通道时经 HTTPS 发往小米推送服务。使用 Expo 通道时，推送请求经 HTTPS 发往 Expo Push Service，再经 Apple 或 Google 系统推送通道送达。Android 若已提供统一推送联盟设备标识，则改由聚合层经个推接口转发到手机厂商通道，不会再把同一标识发给 Expo。关闭全部远程提醒时，应用会请求取消订阅。在系统设置撤回通知权限后，应用会在下次启动或回到前台时同步停止并清理订阅。' },
      { title: '不采集的信息', body: '不读取通讯录、剪贴板、相册列表，不申请后台定位，不接入广告或社交 SDK，不出售个人信息。' },
      { title: '城市搜索', body: '搜索词会发送到廿四时服务器。需要补充搜索结果时，服务器会向 Open-Meteo 查询地名。手动搜索无需定位权限。' },
      { title: '网络与第三方', body: '查询天气时，城市坐标会经 HTTPS 发送到廿四时服务器，再查询和风天气、彩云、Open-Meteo、CAMS、MET Norway，以及美国覆盖地区的 NOAA NWS。定位期间系统地理编码服务也会处理取整坐标。' },
      { title: '降水雷达', body: '显示降水预报地图时，设备会向 OpenStreetMap 请求区域底图，向 RainViewer 请求观测图层。地图服务可通过网络请求获知 IP 地址和所查看的大致区域。地图请求仅使用区域瓦片编号，不发送街道名或精确定位坐标。' },
      { title: '你的选择', body: '你可以拒绝定位并手动选择城市，也可以分别关闭日出、降雨和预警提醒。权限可在系统设置中随时撤回，拒绝定位或通知权限都不影响手动查看天气。' },
    ],
  },
  licenses: {
    title: '开源许可',
    subtitle: '主要依赖与署名',
    sections: [
      { title: 'Liquid Glass UI', body: "MIT License\n\nCopyright (c) 2026 Bilal Abdullah Gürşen\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE." },
      { title: '应用框架', body: 'Expo、React、React Native、Expo Router、React Native Safe Area Context 与 Gesture Handler。各自遵循仓库中的开源许可证。' },
      { title: '图形与状态', body: 'React Native Skia、React Native SVG、Reanimated、Worklets、TanStack Query、Zustand 与 Zod。' },
      { title: '中文转换', body: '城市地名简繁转换字符映射改编自 chinese-s2t 1.0.0（ISC License），Copyright (c) 2017 @foru17。' },
      { title: '数据与地理资料', body: '彩云天气、和风天气分别遵循各自的服务条款。Open-Meteo 与 MET Norway 数据按 CC BY 4.0 署名并经聚合层加权、去重与单位转换。CAMS 数据由 Copernicus 提供。NOAA NWS 数据为美国政府开放数据。城市搜索使用 GeoNames 地名数据。雷达图层来自 RainViewer，底图数据 © OpenStreetMap contributors（ODbL）。商业发布前需确认 Open-Meteo 商业许可。' },
      { title: '完整许可证', body: '当前预览构建尚未随包提供完整第三方许可证清单；可在项目源码与各依赖包中查阅对应 LICENSE 文件。正式商业发布前需补齐完整清单并完成法务确认。' },
    ],
  },
  terms: {
    title: '服务条款',
    subtitle: '核心天气阅读永久免费。',
    sections: [
      { title: '免费范围', body: '今天、逐时预报、多日预报、日出日落、空气质量与灾害预警阅读保持免费，不设置账号门槛。' },
      { title: '信息性质', body: '天气数据存在时间与空间误差。本应用提供辅助信息，不替代气象主管部门发布的预报和预警。' },
      { title: '安全决定', body: '遇到灾害预警或危险天气，请以当地主管部门和现场指引为准，不要仅依赖应用内展示作出安全决定。' },
      { title: '订阅说明', body: '当前版本没有订阅、自动续费或应用内购买。未来若提供可选服务，会在购买前明确展示价格、周期、取消与退款方式。' },
      { title: '服务变化', body: '数据来源、可用地区和功能可能随上游服务调整。重大变化会通过版本说明告知。' },
    ],
  },
};

export function LegalScreen({ page }: { page: LegalPage }) {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const content = pages[page];
  const version = Constants.expoConfig?.version ?? '—';

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        {page === 'about' ? (
          <View style={{ alignItems: 'center', paddingHorizontal: layout.pageMarginHero, marginTop: 32, marginBottom: 18, gap: 8 }}>
            <Image source={require('../../../assets/icon.png')} style={{ width: 76, height: 76, borderRadius: radius.tile }} />
            <T role="largeTitle">{content.title}</T>
            <T role="note" style={{ textAlign: 'center' }}>{content.subtitle}</T>
            <T role="caption">版本 {version}</T>
          </View>
        ) : (
          <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
            <T role="largeTitle">{content.title}</T>
            <T role="note" style={{ marginTop: 4 }}>{content.subtitle}</T>
          </View>
        )}
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18, gap: layout.panelGap }}>
          {page === 'about' ? (
            <Panel variant="list" padded={false}>
              <Row first icon="file" title="服务条款" chevron onPress={() => router.push('/terms')} />
              <Row icon="book" title="开源许可" chevron onPress={() => router.push('/licenses')} />
            </Panel>
          ) : null}
          {content.sections.map((section) => (
            <Panel key={section.title}>
              <T role="panelTitle">{section.title}</T>
              <T role="note" style={{ marginTop: 8 }}>{section.body}</T>
            </Panel>
          ))}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}
