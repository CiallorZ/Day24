/// <reference types="jest" />
import { placeSubtitle } from './placeIdentity';

describe('placeSubtitle', () => {
  it('有行政区时显示行政区', () => {
    expect(placeSubtitle({ admin: ' 广东省 ' })).toBe('广东省');
  });

  it('缺少行政区时不显示英文时区占位', () => {
    expect(placeSubtitle({})).toBeUndefined();
    expect(placeSubtitle({ admin: '   ' })).toBeUndefined();
  });
});
