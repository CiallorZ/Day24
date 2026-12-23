import type { LifeIndex } from '@day24/contract';

const includesAny = (value: string, words: readonly string[]) => words.some((word) => value.includes(word));

/**
 * 把上游简短的生活指数分类，翻成一句有温度、能照做的建议。
 * 上游描述仍原样保留在右侧，不替它改写事实。
 */
export function lifeAdvice(item: Pick<LifeIndex, 'key' | 'description'> & Partial<Pick<LifeIndex, 'index'>>): string {
  const description = `${item.index ?? ''} ${item.description}`.trim();

  if (item.key === 'comfort') {
    if (includesAny(description, ['寒冷', '冷'])) return '体感偏冷，出门记得多穿一层，别让风钻进领口。';
    if (includesAny(description, ['炎热', '热'])) return '体感偏热，穿透气的衣服，记得随时补水。';
    if (includesAny(description, ['舒适', '适宜'])) return '体感舒服，适合慢慢走一段路，晒晒太阳。';
    return '留意体感变化，热了减一件，凉了加一件。';
  }

  if (item.key === 'dressing') {
    if (includesAny(description, ['极冷', '寒冷', '严寒'])) return '今天偏冷，厚外套或羽绒服更稳妥，围巾也可以带上。';
    if (includesAny(description, ['较冷', '偏凉', '凉'])) return '早晚有点凉，薄外套放在手边，别等冷了才找。';
    if (includesAny(description, ['炎热', '较热', '热'])) return '穿轻便透气的衣服就好，室内空调房备一件薄外套。';
    return '按平常穿着出门，早晚多带一件薄外套。';
  }

  if (item.key === 'carWashing') {
    if (includesAny(description, ['不宜'])) return '今天不太适合洗车，降水或风沙可能会很快弄脏车身。';
    if (includesAny(description, ['适宜'])) return '想洗车可以安排，今天条件还不错；洗完记得擦干水痕。';
    return '如果最近有雨，洗车前再看一眼逐时预报。';
  }

  if (item.key === 'coldRisk') {
    if (includesAny(description, ['极易发', '易发'])) return '感冒风险偏高，早晚注意保暖，回家先喝口热水。';
    if (includesAny(description, ['较易发'])) return '天气变化有点大，别让汗湿的衣服贴身太久。';
    if (includesAny(description, ['不易发', '少发'])) return '感冒风险不高，正常作息就好，早晚还是别着凉。';
    return '留意早晚温差，及时增减衣物。';
  }

  return '天气有变化时，慢一点出门，给自己留点余量。';
}
