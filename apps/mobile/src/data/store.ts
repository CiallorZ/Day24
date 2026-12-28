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

const SINGAPORE: Place = { id: 'sg', name: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };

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
      place: SINGAPORE,
      places: [SINGAPORE, { id: 'hongkong', name: '香港', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' }],
      units: 'metric',
      aqiScale: 'cn',
      hour12: false,
      appearance: 'system',
      mockWeather: 'auto',
      onboardingComplete: false,
      initialLocation: null,
      locationOptIn: false,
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
        set({ place: matched, locationOptIn: false, initialLocation: null, nearbyLabel: undefined });
      },
      addPlace: (input) => {
        const p = canonicalPlace(input);
        const places = normalizeSavedPlaces(get().places);
        const existing = places.findIndex((item) => samePlace(item, p));
        if (existing < 0 && places.length >= 12) return false;
        const next = existing < 0 ? [...places, p] : normalizeSavedPlaces([...places, p]);
        set({ places: next, place: next[existing < 0 ? next.length - 1 : existing] ?? p, locationOptIn: false, initialLocation: null, nearbyLabel: undefined });
        return true;
      },
      setLocatedPlace: ({ nearbyLabel, ...input }) => {
        const p = canonicalPlace(input);
        const places = normalizeSavedPlaces(get().places);
        const existing = places.findIndex((item) => samePlace(item, p));
        if (existing < 0 && places.length >= 12) return false;
        if (existing < 0) {
          set({ places: [...places, p], place: p, nearbyLabel, locationOptIn: true, initialLocation: null });
          return true;
        }
        const saved = places[existing]!;
        set({
          places,
          place: { ...saved, lat: p.lat, lon: p.lon },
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
        // 升级用户缺少该字段时沿用原有城市。
        return { ...settings, place: reconciled.place, places: reconciled.places, initialLocation: persisted == null || settings.initialLocation === 'choose' ? 'choose' : null };
      },
    }
  )
);
