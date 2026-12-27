import type { LifeIndex } from '@day24/contract';

/** 九格省略可见分类，读屏时补全短语里没有的分类。 */
export function lifeTileCopy(label: string, advice: string) {
  let text = advice;
  if (label === '洗车' && advice === '留意雨情') text = '洗车看雨情';
  if (label === '晾晒' && advice === '留意雨情') text = '晾晒防雨';
  if (label === '防晒' && advice === '指数暂缺') text = '紫外线暂缺';
  if (label === '运动' && advice === '可适量活动') text = '适量运动';
  return { text, accessibilityLabel: text.includes(label) ? text : `${label}，${text}` };
}

const includesAny = (value: string, words: readonly string[]) => words.some((word) => value.includes(word));

/**
 * 把上游简短的生活指数分类，翻成一句有温度、能照做的建议。
 * 原始分值只用于上游诊断，不直接展示给用户，也不参与语义判断。
 */
export function lifeAdvice(item: Pick<LifeIndex, 'key' | 'description'> & Partial<Pick<LifeIndex, 'index'>>): string {
  const description = item.description.trim();

  if (item.key === 'comfort') {
    if (includesAny(description, ['寒冷', '冷'])) return '体感偏冷，出门多穿一层。';
    if (includesAny(description, ['炎热', '热'])) return '体感偏热，穿透气衣物，及时补水。';
    if (includesAny(description, ['舒适', '适宜'])) return '体感舒适，适合散步。';
    return '留意体感变化，热了减一件，凉了加一件。';
  }

  if (item.key === 'dressing') {
    if (includesAny(description, ['极冷', '寒冷', '严寒'])) return '今天偏冷，穿厚外套或羽绒服。';
    if (includesAny(description, ['较冷', '偏凉', '凉', '冷'])) return '早晚偏凉，带件薄外套。';
    if (includesAny(description, ['炎热', '较热', '热'])) return '穿轻薄衣物，进空调房可加件外套。';
    return '按平常穿着出门，早晚多带一件薄外套。';
  }

  if (item.key === 'carWashing') {
    if (includesAny(description, ['不适宜', '不宜'])) return '今天不太适合洗车，建议改天再洗。';
    if (includesAny(description, ['适宜'])) return '想洗车可以安排在今天。';
    return '如果最近有雨，洗车前再看一眼逐时预报。';
  }

  if (item.key === 'coldRisk') {
    if (includesAny(description, ['不易发', '少发'])) return '感冒风险不高，保持规律作息。';
    if (includesAny(description, ['较易发'])) return '天气变化有点大，别让汗湿的衣服贴身太久。';
    if (includesAny(description, ['极易发', '易发'])) return '感冒风险偏高，早晚注意保暖。';
    return '留意早晚温差，及时增减衣物。';
  }

  return '天气有变化时，慢一点出门，给自己留点余量。';
}
