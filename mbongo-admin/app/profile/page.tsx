'use client';

import { useEffect, useState } from 'react';
import { User, Save, Upload, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { apiGet, apiPatch } from '@/lib/api';
import { roleLabel } from '@/lib/admin-permissions';

type AdminProfile = { id: string; phone: string; email: string | null; isActive: boolean; roles: string[] };

export default function ProfilePage() {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet('/backoffice/admin/me')
      .then((data: AdminProfile) => { setProfile(data); setEmail(data.email ?? ''); })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true); setError(null);
    try {
      const updated = await apiPatch('/backoffice/admin/me', { email: email || null });
      setProfile((p) => p ? { ...p, ...updated } : p);
      setSaved(true); setTimeout(() => setSaved(false), 2500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell title="Mon profil" breadcrumb="Compte / Profil">
      <div className="max-w-2xl space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Photo de profil</span>
          </div>
          <div className="p-4 flex items-center gap-4">
            <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center font-black text-xl text-primary-foreground shrink-0">
              SA
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1.5 cursor-pointer rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-accent transition-colors w-fit">
                <Upload className="h-3.5 w-3.5" /> Changer la photo
                <input type="file" accept="image/*" className="sr-only" />
              </label>
              <p className="text-xs text-muted-foreground">PNG ou JPG, max 2 MB</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Informations du compte</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <div className="divide-y">
              <div className="px-4 py-3 flex items-center gap-4">
                <label className="text-sm font-medium w-40 shrink-0">Téléphone</label>
                <span className="text-sm font-mono text-muted-foreground">{profile?.phone}</span>
              </div>
              <div className="px-4 py-3 flex items-center gap-4">
                <label className="text-sm font-medium w-40 shrink-0">Email</label>
                <Input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  placeholder="admin@mbongo.app"
                  className="max-w-xs"
                />
              </div>
              <div className="px-4 py-3 flex items-center gap-4">
                <label className="text-sm font-medium w-40 shrink-0">Rôles</label>
                <div className="flex flex-wrap gap-1">
                  {(profile?.roles ?? []).map((r) => (
                    <Badge key={r} tone="blue">{roleLabel(r)}</Badge>
                  ))}
                  {!profile?.roles?.length && <Badge tone="blue">Aucun rôle attribué</Badge>}
                </div>
              </div>
              <div className="px-4 py-3 flex items-center gap-4">
                <label className="text-sm font-medium w-40 shrink-0">Statut</label>
                <Badge tone={profile?.isActive ? 'green' : 'red'}>{profile?.isActive ? 'Actif' : 'Désactivé'}</Badge>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button size="sm" className="gap-1" onClick={handleSave} disabled={loading || saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Sauvegarde...' : saved ? 'Sauvegardé ✓' : 'Sauvegarder'}
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
