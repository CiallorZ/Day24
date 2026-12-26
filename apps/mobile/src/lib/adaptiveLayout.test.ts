import { adaptiveLayout, boundedSheetWidth, boundedWidth, NAVIGATION_RAIL_WIDTH } from './adaptiveLayout';

describe('HyperOS adaptive layout', () => {
  test('phone portrait and small floating windows keep bottom navigation', () => {
    expect(adaptiveLayout(393, 852)).toMatchObject({ navigation: 'bar', columns: 1, windowClass: 'compact' });
    expect(adaptiveLayout(520, 900)).toMatchObject({ navigation: 'bar', columns: 1 });
  });

  test('landscape phone uses bounded controls without forcing a rail into a short window', () => {
    const value = adaptiveLayout(852, 393);
    expect(value).toMatchObject({ navigation: 'bar', shortLandscape: true, columns: 2 });
    expect(boundedWidth(value.contentWidth)).toBe(560);
  });

  test('tablet primary tabs use a rail and two content columns', () => {
    const value = adaptiveLayout(1280, 800, undefined, 1, { navigationRail: true });
    expect(value).toMatchObject({ navigation: 'rail', railWidth: NAVIGATION_RAIL_WIDTH, columns: 2, windowClass: 'expanded' });
    expect(value.contentWidth).toBe(1080);
  });

  test('standalone routes do not reserve a rail they do not render', () => {
    const standalone = adaptiveLayout(1024, 768);
    const primary = adaptiveLayout(1024, 768, undefined, 1, { navigationRail: true });
    expect(standalone).toMatchObject({ navigation: 'bar', railWidth: 0, contentWidth: 1024 });
    expect(primary.contentWidth).toBe(standalone.contentWidth - NAVIGATION_RAIL_WIDTH);
  });

  test('foldable portrait and multi-window sizes are derived from the current window', () => {
    expect(adaptiveLayout(768, 1024, undefined, 1, { navigationRail: true })).toMatchObject({ navigation: 'rail', columns: 1, windowClass: 'medium' });
    expect(adaptiveLayout(600, 1000)).toMatchObject({ navigation: 'bar', columns: 1, windowClass: 'medium' });
  });

  test('large font scale never creates cramped columns', () => {
    expect(adaptiveLayout(1280, 800, { top: 0, right: 0, bottom: 0, left: 0 }, 1.5).columns).toBe(1);
  });

  test('display cutout insets and invalid dimensions cannot produce negative widths', () => {
    const value = adaptiveLayout(800, 600, { top: 0, right: 24, bottom: 0, left: 24 }, 1, { navigationRail: true });
    expect(value).toMatchObject({ navigation: 'rail', railWidth: NAVIGATION_RAIL_WIDTH, contentWidth: 664 });
    expect(adaptiveLayout(-1, 0).contentWidth).toBe(0);
    expect(boundedWidth(-10)).toBe(0);
  });

  test('sheets are bounded on large screens and remain usable on narrow windows', () => {
    expect(boundedSheetWidth(1440)).toBe(560);
    expect(boundedSheetWidth(320)).toBe(280);
  });
});
