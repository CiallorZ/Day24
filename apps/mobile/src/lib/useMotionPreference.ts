import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const listeners = new Set<() => void>();
let current: boolean | undefined;
let subscription: { remove(): void } | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!subscription) {
    let changed = false;
    const update = (value: boolean) => {
      changed = true;
      current = value;
      listeners.forEach(notify => notify());
    };
    const active = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    subscription = active;
    // A delayed initial read must not overwrite a newer system event.
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (!changed && subscription === active) update(value);
    }).catch(() => { /* Keep the synchronous startup preference. */ });
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      subscription?.remove();
      subscription = undefined;
    }
  };
}

const snapshot = () => current;

export function useMotionPreference() {
  const initial = useReducedMotion();
  return useSyncExternalStore(subscribe, snapshot, snapshot) ?? initial;
}
