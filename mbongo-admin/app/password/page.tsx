'use client';

import { useState } from 'react';
import { Lock, Save, Eye, EyeOff, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiPost } from '@/lib/api';

export default function PasswordPage() {
  const [show, setShow] = useState({ current: false, new: false, confirm: false });
  const [values, setValues] = useState({ current: '', new: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules = [
    { label: 'De 8 à 128 caractères, lettres et symboles acceptés', ok: values.new.length >= 8 && values.new.length <= 128 && values.new.trim().length >= 8 && !/^([\s\S])\1+$/.test(values.new) },
    { label: 'Les mots de passe correspondent', ok: values.new.length > 0 && values.new === values.confirm },
    { label: 'Différent du mot de passe actuel', ok: values.new.length > 0 && values.new !== values.current },
  ];

  const allOk = rules.every((r) => r.ok);

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !allOk || !values.current.length) return;
    setSaving(true);
    setError(null);
    try {
      const response = await apiPost('/backoffice/admin/me/change-pin', { currentPin: values.current, newPin: values.new });
      if (response.changed !== true) throw new Error('La modification du mot de passe n’a pas été confirmée.');
      localStorage.removeItem('mbongo_admin_token');
      localStorage.removeItem('mbongo_admin_profile');
      setSaved(true);
      setValues({ current: '', new: '', confirm: '' });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du changement de mot de passe');
    } finally {
      setSaving(false);
    }
  };

  function reconnect() {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- discard cached administrative data after credential revocation
    window.location.assign('/');
  }

  if (saved) {
    return (
      <main className="grid min-h-screen place-items-center bg-background p-6">
        <section className="max-w-lg space-y-4 rounded-xl border bg-card p-6">
          <div role="status">
            <h1 className="text-xl font-semibold">Mot de passe modifié</h1>
            <p className="mt-2 text-muted-foreground">Reconnectez-vous avec votre nouveau mot de passe. Vos anciennes sessions ne sont plus valides.</p>
          </div>
          <Button onClick={reconnect}>Se reconnecter</Button>
        </section>
      </main>
    );
  }

  return (
    <AdminShell title="Mot de passe" breadcrumb="Compte / Mot de passe">
      <form onSubmit={handleSave} className="max-w-lg space-y-5">
        <p className="text-sm text-muted-foreground">Saisissez votre ancien PIN ou votre mot de passe actuel, puis choisissez un mot de passe personnel de 8 à 128 caractères. Vos comptes et rôles sont conservés. Une reconnexion sera nécessaire.</p>
        {error && (
          <div role="alert" className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Modifier le mot de passe</span>
          </div>
          <div className="p-4 space-y-4">
            {(
              [
                { key: 'current', label: 'Mot de passe actuel ou ancien PIN' },
                { key: 'new', label: 'Nouveau mot de passe' },
                { key: 'confirm', label: 'Confirmer le nouveau mot de passe' },
              ] as const
            ).map((f) => (
              <div key={f.key}>
                <label htmlFor={`admin-pin-${f.key}`} className="text-sm font-medium block mb-1">{f.label}</label>
                <div className="relative">
                  <Input
                    id={`admin-pin-${f.key}`}
                    type={show[f.key] ? 'text' : 'password'}
                    autoComplete={f.key === 'current' ? 'current-password' : 'new-password'}
                    minLength={f.key === 'current' ? 1 : 8}
                    required
                    disabled={saving}
                    value={values[f.key]}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    className="pr-10"
                    maxLength={128}
                  />
                  <button
                    type="button"
                    aria-label={`${show[f.key] ? 'Masquer' : 'Afficher'} ${f.label.toLowerCase()}`}
                    aria-pressed={show[f.key]}
                    disabled={saving}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShow((s) => ({ ...s, [f.key]: !s[f.key] }))}
                  >
                    {show[f.key] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {values.new.length > 0 && (
          <div className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30">
              <span className="text-sm font-medium">Règles de sécurité</span>
            </div>
            <div className="p-4 space-y-2">
              {rules.map((r) => (
                <div key={r.label} className="flex items-center gap-2">
                  {r.ok
                    ? <CheckCircle className="h-4 w-4 text-green-500 shrink-0" />
                    : <XCircle className="h-4 w-4 text-muted-foreground shrink-0" />
                  }
                  <span className={`text-sm ${r.ok ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground'}`}>{r.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            className="gap-1"
            disabled={!allOk || !values.current.length || saving}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Modification...' : 'Modifier le mot de passe'}
          </Button>
        </div>
      </form>
    </AdminShell>
  );
}
