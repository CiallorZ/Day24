import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentRef, type ReactNode } from 'react';
import type { View } from 'react-native';

type SceneTarget = ComponentRef<typeof View>;

type SceneCaptureContextValue = {
  target: SceneTarget | null;
  setTarget: (target: SceneTarget | null) => void;
};

const SceneCaptureContext = createContext<SceneCaptureContextValue>({
  target: null,
  setTarget: () => undefined,
});

export function SceneCaptureProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<SceneTarget | null>(null);
  const updateTarget = useCallback((next: SceneTarget | null) => {
    setTarget((current) => (current === next ? current : next));
  }, []);
  const value = useMemo<SceneCaptureContextValue>(() => ({ target, setTarget: updateTarget }), [target, updateTarget]);
  return <SceneCaptureContext.Provider value={value}>{children}</SceneCaptureContext.Provider>;
}

export function SceneTargetSync({ target }: { target: SceneTarget | null }) {
  const { setTarget } = useContext(SceneCaptureContext);
  useEffect(() => {
    setTarget(target);
  }, [setTarget, target]);
  return null;
}

export function useSceneCaptureTarget(): SceneTarget | null {
  return useContext(SceneCaptureContext).target;
}
