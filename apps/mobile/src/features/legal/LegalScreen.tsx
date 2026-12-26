import { ScrollView, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Panel, Row, T } from '@/components/primitives';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { FloatingToolbar, toolbarContentTop } from '@/components/chrome';
import { provider } from '@/data/providers';
import { BottomSafeVeil } from '@/components/Immersive';

export type LegalPage = 'about' | 'privacy' | 'licenses' | 'terms';

const pages: Record<LegalPage, { title: string; subtitle: string; sections: Array<{ title: string; body: string }> }> = {
  about: {
    title: '关于廿四时',
    subtitle: '天气预报，不必热闹。',
    sections: [
      { title: '一眼看懂今天', body: '先看此刻与今天，细节再向下展开。' },
      { title: '数据来源', body: '配置后的和风天气提供实况、预报、空气和预警，彩云天气提供本地实况、生活指数与分钟降水，Open-Meteo 提供多模型预报补充及基于 GeoNames 的全球城市搜索，Copernicus CAMS 提供紫外线与空气能力，MET Norway 提供全球预报，NOAA NWS 在美国覆盖地区提供观测、预报与官方预警。聚合层会标注来源、缺测与融合置信状态。预警正文保持原样。' },
      { title: '精度说明', body: '天气数据来自多源预报与观测融合，受时间与空间分辨率影响，属于辅助信息，不构成官方预报。请以气象主管部门发布的信息为准。' },
    ],
  },
  privacy: {
    title: '隐私政策',
    subtitle: '看天气不需要账号。',
    sections: [
      { title: '定位用途', body: '只有你主动选择使用当前位置时，App 才申请使用期间定位。坐标用于获取附近天气，不用于广告、跟踪或后台定位。' },
      { title: '保存在设备上的数据', body: '城市列表、阅读设置和最近的天气快照保存在系统应用沙箱。定位坐标取整到约 1 公里后保存，原始坐标不写入本地。清除应用数据或卸载应用即可删除。' },
      { title: '本地日出提醒', body: '只有你主动开启日出提醒时才申请通知权限。城市、未来日出时间和开关状态仅用于系统本地通知，不经过远程推送服务器。撤回权限或关闭提醒后不再发送。' },
      { title: '远程降雨与预警提醒', body: '只有你主动开启降雨或预警提醒时，才申请通知权限并登记推送令牌。自建聚合层保存推送令牌或统一推送设备标识、当前城市名称与取整到约 1 公里的坐标、时区、语言、提醒偏好，以及用于去重、静默和每日节流的事件状态，不包含账号、精确位置或后台定位。没有统一推送标识时，推送请求经 HTTPS 发往 Expo Push Service，再经 Apple 或 Google 系统推送通道送达。Android 若已提供统一推送联盟设备标识，则改由聚合层经个推接口转发到手机厂商通道，不会再把同一标识发给 Expo。关闭提醒时会请求清理订阅；在系统设置撤回通知权限后，应用会在下次启动或回到前台时同步停止并清理订阅。' },
      { title: '不采集的信息', body: '不读取通讯录、剪贴板、相册列表，不申请后台定位，不接入广告或社交 SDK，不出售个人信息。' },
      { title: '网络与第三方', body: '真实天气模式下，取整后的城市坐标会经 HTTPS 发送到自建聚合层，再查询和风天气、彩云、Open-Meteo、CAMS、MET Norway，以及美国覆盖地区的 NOAA NWS。定位期间系统地理编码服务也会处理取整坐标。开启远程提醒后，聚合层会把 Expo 推送令牌交给 Expo Push Service，或把统一推送设备标识交给个推以转发到厂商通道，再由系统通知送达设备。开发预览的本地示例模式不需要上传位置，生产版本不会用示例数据替代真实请求。' },
      { title: '你的选择', body: '你可以拒绝定位并手动选择城市，也可以分别关闭日出、降雨和预警提醒。权限可在系统设置中随时撤回，拒绝定位或通知权限都不影响手动查看天气。' },
    ],
  },
  licenses: {
    title: '开源许可',
    subtitle: '主要依赖与署名',
    sections: [
      { title: '应用框架', body: 'Expo、React、React Native、Expo Router、React Native Safe Area Context 与 Gesture Handler。各自遵循仓库中的开源许可证。' },
      { title: '图形与状态', body: 'React Native Skia、React Native SVG、Reanimated、Worklets、TanStack Query、Zustand 与 Zod。' },
      { title: '中文转换', body: '城市地名简繁转换字符映射改编自 chinese-s2t 1.0.0（ISC License），Copyright (c) 2017 @foru17。' },
      { title: '数据与地理资料', body: '彩云天气遵循其服务条款。Open-Meteo 与 MET Norway 数据按 CC BY 4.0 署名并经聚合层加权、去重与单位转换。CAMS 数据由 Copernicus 提供。NOAA NWS 数据为美国政府开放数据。商业发布前需确认 Open-Meteo 商业许可。' },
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
  const build = Constants.expoConfig?.android?.versionCode ?? Constants.expoConfig?.ios?.buildNumber;
  const versionLabel = build === undefined ? version : `${version} (${build})`;

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">{content.title}</T>
          <T role="note" style={{ marginTop: 4 }}>{content.subtitle}</T>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18, gap: layout.panelGap }}>
          {page === 'about' ? (
            <Panel variant="list" padded={false}>
              <Row first icon="info" title="版本" value={versionLabel} />
              <Row icon="cloud" title="当前数据模式" value={provider.id === 'mock' ? '本地示例' : '天气服务'} />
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
      <FloatingToolbar width={width} back={() => router.back()} actions={[]} respectHorizontalInsets />
      <BottomSafeVeil />
    </View>
  );
}
