import { useEffect, useState, useCallback } from 'react';
import { apiGet, apiPut } from '@/lib/api';

export function useAppSetting<T>(key: string, defaultValue: T) {
  const [data, setData] = useState<T>(defaultValue);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiGet(`/backoffice/settings/${key}`)
      .then((res: { key: string; value: T | null }) => {
        if (res.value !== null && res.value !== undefined) {
          setData(res.value);
        }
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [key]);

  const save = useCallback(async (override?: T) => {
    const toSave = override ?? data;
    setSaving(true);
    setError(null);
    try {
      await apiPut(`/backoffice/settings/${key}`, { value: toSave });
      if (override !== undefined) setData(override);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde');
      return false;
    } finally {
      setSaving(false);
    }
  }, [key, data]);

  const saveLabel = saving ? 'Sauvegarde...' : saved ? 'Sauvegardé ✓' : 'Sauvegarder';

  return { data, setData, loading, saving, saved, save, saveLabel, error };
}
