import { useCallback, useEffect, useState } from 'react';
import { createDefaultConfig } from '@shared/defaults';
import type { BeautifierConfig } from '@shared/types';

export function applyConfigToDom(cfg: BeautifierConfig): void {
  const root = document.documentElement;
  root.dataset.theme = cfg.theme;
  root.dataset.accent = cfg.accent;
  root.dataset.reduceMotion = cfg.reduceMotion ? 'true' : 'false';
  root.style.setProperty('--glass-alpha', String(cfg.glassOpacity));
}

export function useBeautifierConfig() {
  const [config, setConfig] = useState<BeautifierConfig>(() => createDefaultConfig());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    const api = window.desktopApi;
    if (!api) {
      applyConfigToDom(createDefaultConfig());
      setLoaded(true);
      return;
    }

    void api.config.get().then((cfg) => {
      if (!mounted) return;
      applyConfigToDom(cfg);
      setConfig(cfg);
      setLoaded(true);
    });

    const unsub = api.config.onChange((next) => {
      if (!mounted) return;
      applyConfigToDom(next);
      setConfig(next);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const updateConfig = useCallback(async (patch: Partial<BeautifierConfig>) => {
    const api = window.desktopApi;
    if (!api) {
      setConfig((prev) => {
        const next = { ...prev, ...patch };
        applyConfigToDom(next);
        return next;
      });
      return;
    }
    const next = await api.config.update(patch);
    applyConfigToDom(next);
    setConfig(next);
  }, []);

  const resetConfig = useCallback(async () => {
    const api = window.desktopApi;
    if (!api) return;
    const next = await api.config.reset();
    applyConfigToDom(next);
    setConfig(next);
  }, []);

  return { config, loaded, updateConfig, resetConfig };
}
