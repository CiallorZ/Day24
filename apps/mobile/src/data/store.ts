/**
 * 全局设置（客户端状态）。服务器状态一律在 TanStack Query 里，两者不混。
 */
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { AqiScale, Place, Units, WeatherCode } from '@day24/contract';
import type { ThemePreference } from '@/design/theme';
import { KEYS, kv } from './storage';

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
  setPlace: (p: Place) => void;
  addPlace: (p: Place) => void;
  removePlace: (id: string) => void;
  setUnits: (u: Units) => void;
  setHour12: (v: boolean) => void;
  setAqiScale: (s: AqiScale) => void;
  setAppearance: (a: ThemePreference) => void;
  setMockWeather: (weather: WeatherCode | 'auto') => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      place: SINGAPORE,
      places: [SINGAPORE, { id: 'hk', name: '香港', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' }],
      units: 'metric',
      aqiScale: 'cn',
      hour12: false,
      appearance: 'system',
      mockWeather: 'auto',
      setPlace: (place) => set({ place }),
      addPlace: (p) =>
        set({
          places: get().places.some((x) => x.id === p.id) ? get().places : [...get().places, p],
          place: p,
        }),
      removePlace: (id) =>
        set({
          places: get().places.filter((p) => p.id !== id),
          place: get().place.id === id ? (get().places[0] ?? SINGAPORE) : get().place,
        }),
      setUnits: (units) => set({ units }),
      setHour12: (hour12) => set({ hour12 }),
      setAqiScale: (aqiScale) => set({ aqiScale }),
      setAppearance: (appearance) => set({ appearance }),
      setMockWeather: (mockWeather) => set({ mockWeather }),
    }),
    { name: KEYS.settings, storage: createJSONStorage(() => zustandStorage) }
  )
);
