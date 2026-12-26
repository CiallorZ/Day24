import type { Alert } from '@day24/contract';

export const alertLevelText = (level: Alert['level']) => ({ blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色', unknown: '未分级' })[level];

type GuidanceKind =
  | 'ice'
  | 'coldWave'
  | 'cold'
  | 'dust'
  | 'fire'
  | 'visibility'
  | 'tornado'
  | 'thunder'
  | 'wind'
  | 'heat'
  | 'rain'
  | 'general';

function guidanceKind(type: string): GuidanceKind {
  const normalized = type.normalize('NFKC').toLowerCase();
  if (/冰雪|道路结冰|冰冻|暴雪|雪灾|大雪|小雪|降雪|雨夹雪|雪|winter storm|winter weather|blizzard|snow|ice storm|freezing rain|freezing drizzle|sleet/.test(normalized)) return 'ice';
  if (/寒潮|cold wave|arctic blast|extreme cold/.test(normalized)) return 'coldWave';
  if (/寒冷|低温|霜冻|cold weather|wind chill|freeze warning|frost|hard freeze|light freeze/.test(normalized)) return 'cold';
  if (/沙尘|dust storm|blowing dust|sandstorm/.test(normalized)) return 'dust';
  if (/火险|red flag|fire weather|wildfire/.test(normalized)) return 'fire';
  if (/大雾|霾|雾|dense fog|freezing fog|fog|smoke|haze|air quality|visibility/.test(normalized)) return 'visibility';
  if (/龙卷风|tornado/.test(normalized)) return 'tornado';
  if (/雷电|雷阵雨|雷|thunderstorm|thunder|lightning/.test(normalized)) return 'thunder';
  if (/台风|大风|飓风|typhoon|hurricane|tropical storm|high wind|wind advisory|wind warning|lake wind|gale/.test(normalized)) return 'wind';
  if (/高温|炎热|heat advisory|excessive heat|heat warning|hot weather/.test(normalized)) return 'heat';
  if (/暴雨|洪水|山洪|洪涝|积水|强降水|大雨|中雨|小雨|降雨|雨|flash flood|coastal flood|flood|hydrologic|rain|shower|precipitation/.test(normalized)) return 'rain';
  return 'general';
}

const GUIDANCE: Record<GuidanceKind, { urgent: string[]; prepare: string[] }> = {
  ice: {
    urgent: [
      '尽量留在室内，必须出门时穿防滑鞋，避开结冰路面和背阴处。',
      '服从当地应急和交通管制，留意封路、停运与供电信息。',
      '老人、儿童和心脑血管人群减少外出，注意保暖。',
    ],
    prepare: [
      '出门放慢脚步，远离结冰路面、屋檐和临时搭建物。',
      '提前检查取暖、防滑和出行安排，关注后续道路结冰更新。',
      '老人、儿童外出时尽量有人陪同。',
    ],
  },
  coldWave: {
    urgent: [
      '寒潮影响期间尽量留在室内，必须外出时做好头颈和手脚保暖。',
      '留意当地应急、供暖与交通通知，照顾好老人、儿童和户外工作者。',
      '使用取暖设备时保持通风，谨防一氧化碳中毒。',
    ],
    prepare: [
      '早晚明显偏冷，出门多加一层，重点护住头颈和手脚。',
      '提前检查取暖和用水设施，关注发布台站的降温更新。',
      '老人、儿童和慢性病人群减少清晨、夜间外出。',
    ],
  },
  cold: {
    urgent: [
      '天气寒冷时尽量减少长时间户外停留，出门做好保暖，戴好帽子、围巾和手套。',
      '照顾好老人、儿童和户外工作者，留意当地气象台发布的后续更新。',
      '使用取暖设备时注意通风，离开房间前关闭电源。',
    ],
    prepare: [
      '早晚偏冷，出门多加一层，重点护住头颈和手脚。',
      '室内外温差较大，进出时及时增减衣物，注意保暖。',
      '老人、儿童和慢性病人群减少清晨、夜间外出。',
    ],
  },
  dust: {
    urgent: [
      '沙尘影响时尽量留在室内，关好门窗，必须外出时戴好口罩和护目镜。',
      '留意当地应急和交通信息，减少户外运动与高空作业。',
      '驾车保持车距、开启相应灯光，回家后及时清洁口鼻。',
    ],
    prepare: [
      '外出戴好口罩，缩短在户外停留的时间，回家及时清洁口鼻。',
      '关好门窗，收回阳台易被吹落的物品。',
      '呼吸道敏感人群和儿童尽量减少户外活动。',
    ],
  },
  fire: {
    urgent: [
      '火险天气期间不要野外用火，停止焚烧、烧烤等可能产生火源的活动。',
      '把易燃物远离房屋和车辆，留意当地禁火、疏散和交通通知。',
      '发现烟雾、明火或电力设施起火，尽快离开并联系当地紧急部门。',
    ],
    prepare: [
      '天干物燥，户外不要随意用火，妥善处理烟头和易燃物。',
      '提前清理房屋周边干草和杂物，关注当地禁火通知。',
      '有烟雾时减少外出，驾车留意能见度变化。',
    ],
  },
  visibility: {
    urgent: [
      '雾霾明显时减少外出，必须出门时戴好口罩，尽量避开能见度低的路段。',
      '驾车减速、保持车距并开启雾灯，留意交通管制信息。',
      '关好门窗，敏感人群减少户外活动，必要时开启空气净化设备。',
    ],
    prepare: [
      '出门留意能见度变化，驾车减速并保持车距。',
      '雾霾时段减少长时间户外运动，敏感人群戴好口罩。',
      '关注发布台站的后续更新和交通提示。',
    ],
  },
  tornado: {
    urgent: [
      '收到龙卷风预警时，立即前往地下室或建筑内最坚固的无窗房间，远离门窗和外墙。',
      '如果来不及进入坚固建筑，不要留在车辆或活动板房中，尽快寻找低洼处并保护头颈。',
      '照看老人、儿童和行动不便者，继续留意当地应急部门的转移指令。',
    ],
    prepare: [
      '龙卷风可能发生时，先确认附近最安全的室内避难点，准备好手机和必要药物。',
      '听到警报立即进入坚固室内躲避，不要靠近门窗或外出围观。',
      '持续关注当地应急部门发布的路径与解除信息。',
    ],
  },
  thunder: {
    urgent: [
      '雷电影响时先留在安全室内，远离窗边、金属管线和大树、广告牌。',
      '暂停户外活动和高空、水上作业，服从当地应急指引。',
      '如果正在空旷地带，尽快进入有防雷设施的建筑物内。',
    ],
    prepare: [
      '听到雷声就尽快进入室内，远离大树、水面和金属设施。',
      '雷雨时段减少户外活动，留意短时大风和积水。',
      '关注发布台站的后续更新。',
    ],
  },
  wind: {
    urgent: [
      '台风或大风影响时尽量留在室内，远离海边、窗边、广告牌和临时搭建物。',
      '提前固定阳台物品，服从当地停课、停工与交通管制安排。',
      '储备必要的水、食物和照明用品，保持通信畅通。',
    ],
    prepare: [
      '出门避开广告牌、临时搭建物和树木，留意高空坠物。',
      '收回阳台易被吹落的物品，固定门窗与室外设施。',
      '关注当地应急和交通部门的后续信息。',
    ],
  },
  heat: {
    urgent: [
      '高温时段尽量留在阴凉或空调环境，避免正午前后外出和剧烈运动。',
      '必须外出时做好遮阳，及时补水，留意中暑征兆。',
      '关照老人、儿童和户外工作者，出现不适立即转移到阴凉处并求助。',
    ],
    prepare: [
      '午后气温较高，减少正午户外活动，出门带水并做好遮阳。',
      '运动安排在清晨或傍晚，及时补充水分和电解质。',
      '关注发布台站的后续高温更新。',
    ],
  },
  rain: {
    urgent: [
      '强降雨时尽量留在室内，远离低洼路段、河道、地下空间和临时搭建物。',
      '服从当地防汛与交通管制，不要涉水驾车或步行通过积水路段。',
      '留意山洪、滑坡和内涝提示，必要时提前转移到安全地点。',
    ],
    prepare: [
      '雨大时先在室内等一等，避开积水、井盖和广告牌。',
      '出门前看一眼路况和车次信息，给自己留点余量。',
      '持续关注发布台站的后续更新。',
    ],
  },
  general: {
    urgent: [
      '尽量留在室内，必须外出时避开危险区域并留意现场警示。',
      '留意当地应急部门的最新通知，按现场指引行动。',
      '如果已经在危险区域，先转移到安全地方，再联系当地应急部门。',
    ],
    prepare: [
      '天气有变化，出门前给自己留五分钟看一眼预报。',
      '关注发布台站的后续信息。',
      '遇到危险情况，以现场指引为准。',
    ],
  },
};

export function alertGuidance(type: string, level: Alert['level']): string[] {
  const kind = guidanceKind(type);
  return level === 'red' || level === 'orange' ? GUIDANCE[kind].urgent : GUIDANCE[kind].prepare;
}
