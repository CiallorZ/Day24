import type { Place } from '../../../packages/contract/src/index.js';
import { toSimplifiedChinese } from '@day24/core';

const PLACE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  bj: ['beijing', 'peking'],
  sh: ['shanghai'],
  gz: ['guangzhou', 'canton'],
  sz: ['shenzhen'],
  cd: ['chengdu'],
  hz: ['hangzhou'],
  nj: ['nanjing'],
  wh: ['wuhan'],
  xa: ['xian', "xi'an"],
  cq: ['chongqing'],
  tj: ['tianjin'],
  cs: ['changsha'],
  zz: ['zhengzhou'],
  jn: ['jinan'],
  qd: ['qingdao', 'tsingtao'],
  sy: ['shenyang'],
  dl: ['dalian'],
  hrb: ['harbin'],
  cc: ['changchun'],
  km: ['kunming'],
  gy: ['guiyang'],
  nn: ['nanning'],
  fz: ['fuzhou'],
  xm: ['xiamen', 'amoy'],
  hf: ['hefei'],
  nc: ['nanchang'],
  sjz: ['shijiazhuang'],
  ty: ['taiyuan'],
  hhht: ['hohhot'],
  lz: ['lanzhou'],
  xn: ['xining'],
  yc: ['yinchuan'],
  wlmq: ['urumqi'],
  ls: ['lhasa'],
  haikou: ['haikou'],
  sanya: ['sanya'],
  hongkong: ['hong kong', 'hongkong', 'xianggang'],
  macau: ['macau', 'macao'],
  taipei: ['taipei', 'taibei'],
  sg: ['singapore'],
  tyo: ['tokyo'],
};

function normalizeSearchText(value: string): string {
  return toSimplifiedChinese(value).normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/gu, ' ');
}

function withoutCitySuffix(value: string): string {
  return value.replace(/市$/u, '');
}

/** A small local place catalog keeps city search independent of weather-provider credentials. */
export const PLACES: Place[] = [
  { id: 'bj', name: '北京', admin: '北京市', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
  { id: 'sh', name: '上海', admin: '上海市', lat: 31.2304, lon: 121.4737, tz: 'Asia/Shanghai' },
  { id: 'gz', name: '广州', admin: '广东省', lat: 23.1291, lon: 113.2644, tz: 'Asia/Shanghai' },
  { id: 'sz', name: '深圳', admin: '广东省', lat: 22.5431, lon: 114.0579, tz: 'Asia/Shanghai' },
  { id: 'cd', name: '成都', admin: '四川省', lat: 30.5728, lon: 104.0668, tz: 'Asia/Shanghai' },
  { id: 'hz', name: '杭州', admin: '浙江省', lat: 30.2741, lon: 120.1551, tz: 'Asia/Shanghai' },
  { id: 'nj', name: '南京', admin: '江苏省', lat: 32.0603, lon: 118.7969, tz: 'Asia/Shanghai' },
  { id: 'wh', name: '武汉', admin: '湖北省', lat: 30.5928, lon: 114.3055, tz: 'Asia/Shanghai' },
  { id: 'xa', name: '西安', admin: '陕西省', lat: 34.3416, lon: 108.9398, tz: 'Asia/Shanghai' },
  { id: 'cq', name: '重庆', admin: '重庆市', lat: 29.563, lon: 106.5516, tz: 'Asia/Shanghai' },
  { id: 'tj', name: '天津', admin: '天津市', lat: 39.3434, lon: 117.3616, tz: 'Asia/Shanghai' },
  { id: 'cs', name: '长沙', admin: '湖南省', lat: 28.2282, lon: 112.9388, tz: 'Asia/Shanghai' },
  { id: 'zz', name: '郑州', admin: '河南省', lat: 34.7466, lon: 113.6254, tz: 'Asia/Shanghai' },
  { id: 'jn', name: '济南', admin: '山东省', lat: 36.6512, lon: 117.1201, tz: 'Asia/Shanghai' },
  { id: 'qd', name: '青岛', admin: '山东省', lat: 36.0671, lon: 120.3826, tz: 'Asia/Shanghai' },
  { id: 'sy', name: '沈阳', admin: '辽宁省', lat: 41.8057, lon: 123.4315, tz: 'Asia/Shanghai' },
  { id: 'dl', name: '大连', admin: '辽宁省', lat: 38.914, lon: 121.6147, tz: 'Asia/Shanghai' },
  { id: 'hrb', name: '哈尔滨', admin: '黑龙江省', lat: 45.8038, lon: 126.5349, tz: 'Asia/Shanghai' },
  { id: 'cc', name: '长春', admin: '吉林省', lat: 43.8171, lon: 125.3235, tz: 'Asia/Shanghai' },
  { id: 'km', name: '昆明', admin: '云南省', lat: 25.0389, lon: 102.7183, tz: 'Asia/Shanghai' },
  { id: 'gy', name: '贵阳', admin: '贵州省', lat: 26.647, lon: 106.6302, tz: 'Asia/Shanghai' },
  { id: 'nn', name: '南宁', admin: '广西壮族自治区', lat: 22.817, lon: 108.3669, tz: 'Asia/Shanghai' },
  { id: 'fz', name: '福州', admin: '福建省', lat: 26.0745, lon: 119.2965, tz: 'Asia/Shanghai' },
  { id: 'xm', name: '厦门', admin: '福建省', lat: 24.4798, lon: 118.0894, tz: 'Asia/Shanghai' },
  { id: 'hf', name: '合肥', admin: '安徽省', lat: 31.8206, lon: 117.2272, tz: 'Asia/Shanghai' },
  { id: 'nc', name: '南昌', admin: '江西省', lat: 28.682, lon: 115.8579, tz: 'Asia/Shanghai' },
  { id: 'sjz', name: '石家庄', admin: '河北省', lat: 38.0428, lon: 114.5149, tz: 'Asia/Shanghai' },
  { id: 'ty', name: '太原', admin: '山西省', lat: 37.8706, lon: 112.5489, tz: 'Asia/Shanghai' },
  { id: 'hhht', name: '呼和浩特', admin: '内蒙古自治区', lat: 40.8426, lon: 111.7492, tz: 'Asia/Shanghai' },
  { id: 'lz', name: '兰州', admin: '甘肃省', lat: 36.0611, lon: 103.8343, tz: 'Asia/Shanghai' },
  { id: 'xn', name: '西宁', admin: '青海省', lat: 36.6171, lon: 101.7782, tz: 'Asia/Shanghai' },
  { id: 'yc', name: '银川', admin: '宁夏回族自治区', lat: 38.4872, lon: 106.2309, tz: 'Asia/Shanghai' },
  { id: 'wlmq', name: '乌鲁木齐', admin: '新疆维吾尔自治区', lat: 43.8256, lon: 87.6168, tz: 'Asia/Shanghai' },
  { id: 'ls', name: '拉萨', admin: '西藏自治区', lat: 29.652, lon: 91.1721, tz: 'Asia/Shanghai' },
  { id: 'haikou', name: '海口', admin: '海南省', lat: 20.044, lon: 110.1999, tz: 'Asia/Shanghai' },
  { id: 'sanya', name: '三亚', admin: '海南省', lat: 18.2528, lon: 109.5119, tz: 'Asia/Shanghai' },
  { id: 'foshan', name: '佛山', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' },
  { id: 'hongkong', name: '香港', admin: '香港特别行政区', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' },
  { id: 'macau', name: '澳门', admin: '澳门特别行政区', lat: 22.1987, lon: 113.5439, tz: 'Asia/Macau' },
  { id: 'taipei', name: '台北', admin: '台湾省', lat: 25.033, lon: 121.5654, tz: 'Asia/Taipei' },
  { id: 'sg', name: '新加坡', admin: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' },
  { id: 'tyo', name: '东京', admin: '日本', lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
];

/** 本地城市名、拼音或英文别名与查询完全一致时，无需再等待远端模糊检索。 */
export function matchesPlaceExactly(place: Place, query: string): boolean {
  const term = normalizeSearchText(query);
  if (!term) return false;
  const name = normalizeSearchText(place.name);
  const admin = normalizeSearchText(place.admin ?? '');
  const aliases = PLACE_ALIASES[place.id] ?? [];
  return term === name
    || withoutCitySuffix(term) === name
    || term === place.id
    || term === admin
    || aliases.includes(term);
}

export function searchPlaces(query: string): Place[] {
  const term = normalizeSearchText(query);
  if (!term) return [];
  const bareTerm = withoutCitySuffix(term);
  return PLACES.filter((place) => {
    const name = normalizeSearchText(place.name);
    const admin = normalizeSearchText(place.admin ?? '');
    const aliases = PLACE_ALIASES[place.id] ?? [];
    return name.includes(term)
      || (bareTerm.length >= 2 && name === bareTerm)
      || (term.length >= 2 && place.id.includes(term))
      || admin.includes(term)
      || aliases.includes(term);
  }).slice(0, 10);
}
