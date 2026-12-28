/**
 * 全局设置（客户端状态）。服务器状态一律在 TanStack Query 里，两者不混。
 */
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { AqiScale, Place, Units, WeatherCode } from '@day24/contract';
import type { ThemePreference } from '@/design/theme';
import { KEYS, kv } from './storage';
import { canonicalPlace, normalizeSavedPlaces, reconcilePlaceIdentity, samePlace } from './placeIdentity';

const zustandStorage: StateStorage = {
  getItem: (k) => kv.getItem(k),
  setItem: (k, v) => kv.setItem(k, v),
  removeItem: (k) => kv.removeItem(k),
};

// 空 ID 表示尚未选择城市。查询、提醒和推送在此状态下都不发起位置请求。
const UNSELECTED: Place = { id: '', name: '选择城市', lat: 0, lon: 0, tz: 'UTC' };


export type SettingsState = {
  place: Place;
  places: Place[];
  units: Units;
  aqiScale: AqiScale;
  hour12: boolean;
  appearance: ThemePreference;
  mockWeather: WeatherCode | 'auto';
  onboardingComplete: boolean;
  initialLocation: 'choose' | 'locating' | null;
  locationOptIn: boolean;
  // 自动定位增加的临时条目随位置移动，用户主动添加的收藏独立保留。
  automaticPlaceId?: string;
  cityChoiceRecorded?: boolean;
  nearbyLabel?: string;
  mockAgeMinutes: number;
  sunriseReminderEnabled: boolean;
  pushRainEnabled: boolean;
  pushAlertsEnabled: boolean;
  completeOnboarding: () => void;
  setLocationOptIn: (enabled: boolean) => void;
  setMockAgeMinutes: (minutes: number) => void;
  setPlace: (p: Place) => void;
  addPlace: (p: Place) => boolean;
  setLocatedPlace: (p: Place & { nearbyLabel?: string }) => boolean;
  removePlace: (id: string) => void;
  movePlace: (id: string, direction: -1 | 1) => void;
  reorderPlaces: (ids: string[]) => void;
  setUnits: (u: Units) => void;
  setHour12: (v: boolean) => void;
  setAqiScale: (s: AqiScale) => void;
  setAppearance: (a: ThemePreference) => void;
  setMockWeather: (weather: WeatherCode | 'auto') => void;
  setSunriseReminderEnabled: (enabled: boolean) => void;
  setPushRainEnabled: (enabled: boolean) => void;
  setPushAlertsEnabled: (enabled: boolean) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      place: UNSELECTED,
      places: [],
      units: 'metric',
      aqiScale: 'cn',
      hour12: false,
      appearance: 'system',
      mockWeather: 'auto',
      onboardingComplete: false,
      initialLocation: null,
      locationOptIn: false,
      cityChoiceRecorded: true,
      mockAgeMinutes: 0,
      sunriseReminderEnabled: false,
      pushRainEnabled: false,
      pushAlertsEnabled: false,
      completeOnboarding: () => set({ onboardingComplete: true, initialLocation: null }),
      setLocationOptIn: (locationOptIn) => set({ locationOptIn, initialLocation: null, nearbyLabel: undefined }),
      setMockAgeMinutes: (mockAgeMinutes) => set({ mockAgeMinutes }),
      setPlace: (place) => {
        const input = canonicalPlace(place);
        const matched = get().places.find((item) => samePlace(item, input)) ?? input;
        set({ place: matched, automaticPlaceId: undefined, locationOptIn: false, initialLocation: null, nearbyLabel: undefined });
      },
      addPlace: (input) => {
        const p = canonicalPlace(input);
        const places = normalizeSavedPlaces(get().places);
        const existing = places.findIndex((item) => samePlace(item, p));
        if (existing < 0 && places.length >= 12) return false;
        const next = existing < 0 ? [...places, p] : normalizeSavedPlaces([...places, p]);
        set({ places: next, automaticPlaceId: undefined, place: next[existing < 0 ? next.length - 1 : existing] ?? p, locationOptIn: false, initialLocation: null, nearbyLabel: undefined });
        return true;
      },
      setLocatedPlace: ({ nearbyLabel, ...input }) => {
        const p = canonicalPlace(input);
        const { automaticPlaceId, locationOptIn } = get();
        const kept = normalizeSavedPlaces(get().places);
        const autoIndex = locationOptIn ? kept.findIndex(item => item.id === automaticPlaceId) : -1;
        const places = autoIndex < 0 ? kept : kept.filter((_, i) => i !== autoIndex);
        const existing = places.findIndex((item) => samePlace(item, p));
        if (existing < 0 && places.length >= 12) return false;
        if (existing < 0) {
          places.splice(autoIndex < 0 ? 0 : autoIndex, 0, p);
          set({ places, place: p, automaticPlaceId: p.id, nearbyLabel, locationOptIn: true, initialLocation: null });
          return true;
        }
        const saved = places[existing]!;
        set({
          places,
          place: { ...saved, lat: p.lat, lon: p.lon },
          automaticPlaceId: undefined,
          nearbyLabel,
          locationOptIn: true,
          initialLocation: null,
        });
        return true;
      },
      removePlace: (id) => {
        const { places, place } = get();
        const remaining = places.filter(item => item.id !== id);
        if (!remaining.length) return;
        const removingCurrent = place.id === id;
        set({
          places: remaining,
          place: removingCurrent ? remaining[0]! : place,
          ...(removingCurrent ? { locationOptIn: false, initialLocation: null, nearbyLabel: undefined } : {}),
        });
      },
      movePlace: (id, direction) => {
        const { places } = get();
        const index = places.findIndex((item) => item.id === id);
        const next = index + direction;
        if (index < 0 || next < 0 || next >= places.length) return;
        const reordered = [...places];
        const [picked] = reordered.splice(index, 1);
        reordered.splice(next, 0, picked!);
        set({ places: reordered });
      },
      reorderPlaces: (ids) => {
        const { places } = get();
        const byId = new Map(places.map((item) => [item.id, item]));
        const next = ids.flatMap((id) => {
          const item = byId.get(id);
          return item ? [item] : [];
        });
        if (next.length !== places.length) return;
        set({ places: next });
      },
      setUnits: (units) => set({ units }),
      setHour12: (hour12) => set({ hour12 }),
      setAqiScale: (aqiScale) => set({ aqiScale }),
      setAppearance: (appearance) => set({ appearance }),
      setMockWeather: (mockWeather) => set({ mockWeather }),
      setSunriseReminderEnabled: (sunriseReminderEnabled) => set({ sunriseReminderEnabled }),
      setPushRainEnabled: (pushRainEnabled) => set({ pushRainEnabled }),
      setPushAlertsEnabled: (pushAlertsEnabled) => set({ pushAlertsEnabled }),
    }),
    {
      name: KEYS.settings,
      storage: createJSONStorage<Omit<SettingsState, 'initialLocation' | 'nearbyLabel'>>(() => zustandStorage),
      // 授权弹窗中进程被系统终止时，下次仍由用户选择，不自动请求权限。
      partialize: ({ nearbyLabel, initialLocation, ...settings }) => ({
        ...settings, ...(initialLocation ? { initialLocation: 'choose' as const } : {}),
      }),
      merge: (persisted, current) => {
        const settings = { ...current, ...(persisted as Partial<SettingsState> | undefined) };
        const reconciled = reconcilePlaceIdentity(settings.place, settings.places);
        // 只识别旧版原封未动的两条预置记录，不删除已编辑的城市或真实定位。
        const [first, second] = reconciled.places;
        const legacy = !(persisted as Partial<SettingsState> | undefined)?.cityChoiceRecorded;
        const seeded = legacy && !settings.locationOptIn && reconciled.place.id === 'sg' && reconciled.places.length === 2
          && first?.id === 'sg' && first.lat === 1.3521 && first.lon === 103.8198
          && second?.id === 'hongkong' && second.lat === 22.3193 && second.lon === 114.1694;
        if (seeded) return { ...settings, place: UNSELECTED, places: [], initialLocation: 'choose' };
        return { ...settings, ...reconciled, initialLocation: !reconciled.place.id || settings.initialLocation === 'choose' ? 'choose' : null };
      },
    }
  )
);
