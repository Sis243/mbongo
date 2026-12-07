'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { ApiError, apiGet, apiPatch, apiPost } from '@/lib/api';
import { permissionLabel, roleLabel, rolePresets } from '@/lib/admin-permissions';

type Permission = {
  id: string;
  name: string;
};

type Role = {
  id: string;
  name: string;
  description?: string | null;
  usersCount?: number;
  permissions: Permission[];
};

type AdminUser = {
  id: string;
  phone: string;
  email?: string | null;
  isActive: boolean;
  createdAt: string;
  roles: Role[];
};

type AdminSnapshot = {
  admins: AdminUser[];
  roles: Role[];
  permissions: Permission[];
  summary: {
    admins: number;
    activeAdmins: number;
    roles: number;
    permissions: number;
  };
};

const emptySnapshot: AdminSnapshot = {
  admins: [],
  roles: [],
  permissions: [],
  summary: { admins: 0, activeAdmins: 0, roles: 0, permissions: 0 },
};

function formatDate(value?: string) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('fr-FR');
}

export default function AdminsPage() {
  const [snapshot, setSnapshot] = useState<AdminSnapshot>(emptySnapshot);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [adminForm, setAdminForm] = useState({
    phone: '',
    pin: '',
    email: '',
    roleIds: [] as string[],
  });
  const [roleForm, setRoleForm] = useState({
    name: '',
    description: '',
    permissionIds: [] as string[],
  });
  const [presetWarning, setPresetWarning] = useState('');
  function applyRolePreset(preset: typeof rolePresets[number]) {
    const missing = preset.permissions.filter(name => !snapshot.permissions.some(permission => permission.name === name));
    setPresetWarning(missing.length ? `Autorisations indisponibles : ${missing.map(permissionLabel).join(', ')}. Vérifiez le catalogue avant de créer ce rôle.` : 'Modèle chargé. Vérifiez les permissions avant de créer le rôle.');
    setRoleForm({ name: preset.name, description: preset.description, permissionIds: snapshot.permissions.filter(permission => preset.permissions.some(name => name === permission.name)).map(permission => permission.id) });
  }
  const [editEmail, setEditEmail] = useState<{ id: string; value: string } | null>(null);

  async function saveAdminEmail() {
    if (!editEmail) return;
    setActionId(editEmail.id);
    try {
      await apiPatch(`/backoffice/admins/${editEmail.id}/email`, { email: editEmail.value });
      setSnapshot((s) => ({
        ...s,
        admins: s.admins.map((a) => a.id === editEmail.id ? { ...a, email: editEmail.value || null } : a),
      }));
      setEditEmail(null);
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : 'Erreur mise à jour email');
    } finally {
      setActionId(null);
    }
  }

  const loadSnapshot = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const response = await apiGet('/backoffice/admins') as AdminSnapshot;
      if (!Array.isArray(response.admins) || !Array.isArray(response.roles) || !Array.isArray(response.permissions)) throw new Error('Réponse administrateurs invalide.');
      setSnapshot(response); return true;
    } catch (error) {
      setLoadError(error instanceof ApiError && error.status === 403
        ? 'Votre compte ne possède pas le droit « Gérer le paramétrage et les administrateurs ». Un super administrateur doit vous attribuer un rôle autorisé.'
        : error instanceof ApiError && error.status === 401 ? 'Votre session a expiré ou a été révoquée. Reconnectez-vous.'
        : error instanceof Error ? error.message : 'Chargement impossible.');
      return false;
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadSnapshot(); }, [loadSnapshot]);

  const filteredAdmins = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return snapshot.admins;

    return snapshot.admins.filter((admin) =>
      [
        admin.phone,
        admin.email,
        admin.isActive ? 'actif' : 'inactif',
        ...admin.roles.map((role) => roleLabel(role.name)),
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [query, snapshot.admins]);

  async function createAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setFormError(''); setFormSuccess('');
    if (loadError || loading) return;
    if (!adminForm.roleIds.length) { setFormError('Sélectionnez au moins un rôle administrateur.'); return; }
    setActionId('create-admin');

    try {
      await apiPost('/backoffice/admins', {
        phone: adminForm.phone.trim().replace(/[\s().-]/g, ''),
        pin: adminForm.pin,
        email: adminForm.email.trim() || undefined,
        roleIds: adminForm.roleIds,
      });
      setAdminForm((current) => ({ ...current, phone: '', pin: '', email: '', roleIds: [] }));
      const refreshed = await loadSnapshot();
      setFormSuccess(refreshed ? 'Compte créé. Il apparaît dans la liste ci-dessous.' : 'Compte créé. Actualisez la liste pour le retrouver.');
      setMessage(refreshed ? 'Administrateur créé. Il se connecte avec son téléphone et son PIN initial, puis choisit son mot de passe personnel.' : 'Administrateur créé. Actualisez la liste pour le retrouver.');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Création impossible');
    } finally {
      setActionId(null);
    }
  }

  async function toggleAdmin(admin: AdminUser) {
    setMessage('');
    setActionId(admin.id);

    try {
      await apiPatch(`/backoffice/admins/${admin.id}/status`, {
        isActive: !admin.isActive,
      });
      await loadSnapshot();
      setMessage(!admin.isActive ? 'Admin activé.' : 'Admin désactivé.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  async function setAdminRoles(admin: AdminUser, roleIds: string[]) {
    setMessage('');
    setActionId(admin.id);

    try {
      await apiPatch(`/backoffice/admins/${admin.id}/roles`, { roleIds });
      await loadSnapshot();
      setMessage('Rôles mis à jour.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Mise à jour impossible');
    } finally {
      setActionId(null);
    }
  }

  function toggleAdminRole(admin: AdminUser, roleId: string) {
    const current = admin.roles.map((r) => r.id);
    const updated = current.includes(roleId)
      ? current.filter((id) => id !== roleId)
      : [...current, roleId];
    setAdminRoles(admin, updated);
  }

  async function createRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setActionId('create-role');

    try {
      await apiPost('/backoffice/admin-roles', roleForm);
      setRoleForm({ name: '', description: '', permissionIds: [] });
      setPresetWarning('');
      await loadSnapshot();
      setMessage('Rôle créé.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation role impossible');
    } finally {
      setActionId(null);
    }
  }

  function togglePermission(permissionId: string) {
    setRoleForm((current) => ({
      ...current,
      permissionIds: current.permissionIds.includes(permissionId)
        ? current.permissionIds.filter((id) => id !== permissionId)
        : [...current.permissionIds, permissionId],
    }));
  }

  return (
    <AdminShell title="Admins et roles" breadcrumb="Roles">
      <div className="space-y-6">
        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Admins et roles</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                Ces comptes servent à gérer la plateforme. Ils sont distincts des comptes clients de l’application mobile.
              </p>
              {message && <p role="status" className="mt-3 text-sm text-foreground">{message}</p>}{loadError && <p role="alert" className="mt-3 text-sm text-destructive">{loadError}</p>}<button type="button" disabled={loading} onClick={() => void loadSnapshot()} className="mt-3 rounded-md border border-border px-3 py-2 text-sm">{loading ? "Chargement…" : "Actualiser"}</button>
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-muted px-4 text-[#7C8CA3] xl:w-[420px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-muted-foreground"
                placeholder="Rechercher un admin"
              />
            </label>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            ['Administrateurs', loading || loadError ? '—' : snapshot.summary.admins.toString()],
            ['Actifs', loading || loadError ? '—' : snapshot.summary.activeAdmins.toString()],
            ['Roles', loading || loadError ? '—' : snapshot.summary.roles.toString()],
            ['Permissions', loading || loadError ? '—' : snapshot.summary.permissions.toString()],
          ].map(([label, value]) => (
            <article key={label} className="rounded-lg border border-border bg-card p-5 ">
              <p className="text-sm font-black uppercase text-foreground">{label}</p>
              <p className="mt-3 text-2xl font-semibold text-foreground">{value}</p>
            </article>
          ))}
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <form onSubmit={createAdmin} onInvalidCapture={(event) => {
            const field = event.target as HTMLInputElement;
            setFormSuccess('');
            setFormError(field.getAttribute('aria-label') === 'PIN administrateur'
              ? 'Le PIN doit contenir 4 à 8 chiffres.'
              : field.type === 'email' ? 'Renseignez une adresse email valide, ou laissez ce champ vide.'
              : 'Renseignez le téléphone de l’administrateur.');
          }} className="rounded-lg border border-border bg-card p-6 ">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-xl font-black">Créer un admin</h2>
              <Pill tone="blue">Accès administration</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-xl border border-border bg-muted px-4 py-3 font-semibold outline-none" aria-label="Téléphone administrateur" type="tel" placeholder="Ex. +243 800 000 001" value={adminForm.phone} onChange={(event) => setAdminForm((current) => ({ ...current, phone: event.target.value }))} required />
              <input className="rounded-xl border border-border bg-muted px-4 py-3 font-semibold outline-none" aria-label="PIN administrateur" placeholder="PIN de 4 à 8 chiffres" type="password" inputMode="numeric" pattern="[0-9]{4,8}" minLength={4} maxLength={8} autoComplete="new-password" value={adminForm.pin} onChange={(event) => setAdminForm((current) => ({ ...current, pin: event.target.value }))} required />
              <input className="rounded-xl border border-border bg-muted px-4 py-3 font-semibold outline-none col-span-full md:col-span-1" aria-label="Email administrateur" type="email" placeholder="Email (optionnel)" value={adminForm.email} onChange={(event) => setAdminForm((current) => ({ ...current, email: event.target.value }))} />
            </div>
            <div className="mt-4">
              <p className="mb-2 text-sm font-semibold text-foreground">Rôles à assigner · obligatoire</p><p className="mb-3 text-xs text-muted-foreground">Sélectionnez au moins un rôle. Les permissions de ce rôle seront appliquées côté serveur.</p>
              {snapshot.roles.filter(role => adminForm.roleIds.includes(role.id)).some(role => role.name !== "SUPER_ADMIN" && !role.permissions.length) && <p className="mb-3 text-sm text-muted-foreground">Un rôle sélectionné ne possède aucune permission. Vérifiez ses droits avant de créer le compte.</p>}<div className="flex flex-wrap gap-2">
                {snapshot.roles.map((role) => {
                  const active = adminForm.roleIds.includes(role.id);
                  return (
                    <button
                      key={role.id}
                      aria-pressed={active}
                      type="button"
                      onClick={() => setAdminForm((cur) => ({
                        ...cur,
                        roleIds: active
                          ? cur.roleIds.filter((id) => id !== role.id)
                          : [...cur.roleIds, role.id],
                      }))}
                      className={`rounded-xl border px-3 py-2 text-sm font-black transition-colors ${
                        active
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-border bg-muted text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {roleLabel(role.name)}
                    </button>
                  );
                })}
                {!snapshot.roles.length && <p className="text-sm font-semibold text-muted-foreground">Aucun rôle disponible : créez un rôle ci-contre puis sélectionnez-le ici.</p>}
              </div>
            </div>
            {formError && <p role="alert" className="mt-4 text-sm text-destructive">{formError}</p>}{formSuccess && <p role="status" className="mt-4 text-sm text-foreground">{formSuccess}</p>}<button type="submit" aria-busy={actionId === 'create-admin'} disabled={loading || !!loadError || !snapshot.roles.length || actionId === 'create-admin'} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:bg-[#9CA3AF]">
              {actionId === 'create-admin' ? 'Création en cours…' : 'Créer admin'}
            </button>
          </form>

          <form onSubmit={createRole} className="rounded-lg border border-border bg-card p-6 ">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-xl font-black">Créer un rôle</h2>
              <Pill tone="orange">Permissions</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input className="rounded-xl border border-border bg-muted px-4 py-3 font-semibold outline-none" aria-label="Nom du rôle" placeholder="Nom du rôle" value={roleForm.name} onChange={(event) => setRoleForm((current) => ({ ...current, name: event.target.value }))} required />
              <input className="rounded-xl border border-border bg-muted px-4 py-3 font-semibold outline-none" aria-label="Description du rôle" placeholder="Description" value={roleForm.description} onChange={(event) => setRoleForm((current) => ({ ...current, description: event.target.value }))} />
            </div>
            <fieldset className="mt-4 rounded-xl border p-3"><legend className="px-2 text-sm font-semibold">Modèles de fonctions</legend><p className="mb-3 text-xs text-muted-foreground">Un modèle prépare le formulaire. Il n’attribue aucun droit tant que le rôle n’a pas été créé et affecté à un administrateur.</p><div className="flex flex-wrap gap-2">{rolePresets.map(preset => <button type="button" key={preset.name} disabled={loading || !!loadError} onClick={() => applyRolePreset(preset)} className="rounded-lg border px-3 py-2 text-xs">{preset.label}</button>)}</div>{presetWarning && <p role="status" className="mt-3 text-sm">{presetWarning}</p>}</fieldset>
            <p className="mt-4 text-xs text-muted-foreground">Choisissez les permissions nécessaires. Un rôle sans permission ne donne accès à aucun module protégé.</p>
            <div className="mt-4 flex max-h-44 flex-wrap gap-2 overflow-y-auto">
              {snapshot.permissions.map((permission) => (
                <button
                  key={permission.id}
                  type="button"
                  aria-pressed={roleForm.permissionIds.includes(permission.id)}
                  onClick={() => togglePermission(permission.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-black ${
                    roleForm.permissionIds.includes(permission.id)
                      ? 'border-[#111111] bg-muted text-foreground'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {permissionLabel(permission.name)}
                </button>
              ))}
            </div>
            <button type="submit" aria-busy={actionId === 'create-role'} disabled={loading || !!loadError || actionId === 'create-role'} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:bg-[#9CA3AF]">
              {actionId === 'create-role' ? 'Création du rôle…' : 'Créer rôle'}
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-sm font-black uppercase text-foreground">
                  <th className="py-4">Admin</th>
                  <th>Email</th>
                  <th>Role principal</th>
                  <th>Permissions</th>
                  <th>Création</th>
                  <th>Statut</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAdmins.map((admin, index) => (
                  <tr key={admin.id} className={`border-b border-border ${index % 2 ? 'bg-muted' : 'bg-card'}`}>
                    <td className="py-5 font-bold text-foreground">{admin.phone}</td>
                    <td className="font-semibold text-muted-foreground">
                      {editEmail?.id === admin.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            autoFocus
                            type="email"
                            value={editEmail.value}
                            onChange={(e) => setEditEmail({ id: admin.id, value: e.target.value })}
                            onKeyDown={(e) => { if (e.key === 'Enter') saveAdminEmail(); if (e.key === 'Escape') setEditEmail(null); }}
                            className="h-8 w-40 rounded-lg border border-[#111111] bg-card px-2 text-sm font-semibold text-foreground outline-none"
                          />
                          <button onClick={saveAdminEmail} disabled={actionId === admin.id} className="rounded-lg bg-[#111111] px-2 py-1 text-xs font-black text-[#C9A84C] disabled:opacity-60">✓</button>
                          <button onClick={() => setEditEmail(null)} className="rounded-lg border border-border px-2 py-1 text-xs font-black text-muted-foreground">✕</button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setEditEmail({ id: admin.id, value: admin.email ?? '' })}
                          title="Modifier l'email"
                          className="group flex items-center gap-1 hover:text-foreground"
                        >
                          <span>{admin.email ?? '—'}</span>
                          <span className="hidden text-[10px] group-hover:inline">✏️</span>
                        </button>
                      )}
                    </td>
                    <td className="max-w-[260px]">
                      <div className="flex flex-wrap gap-1">
                        {snapshot.roles.map((role) => {
                          const assigned = admin.roles.some((r) => r.id === role.id);
                          return (
                            <button
                              key={role.id}
                              disabled={actionId === admin.id}
                              onClick={() => toggleAdminRole(admin, role.id)}
                              title={assigned ? `Retirer ${roleLabel(role.name)}` : `Ajouter ${roleLabel(role.name)}`}
                              className={`rounded-lg border px-2 py-1 text-xs font-black transition-colors disabled:opacity-60 ${
                                assigned
                                  ? 'border-[#111111] bg-muted text-foreground'
                                  : 'border-border bg-card text-muted-foreground hover:border-[#111111] hover:text-foreground'
                              }`}
                            >
                              {roleLabel(role.name)}
                            </button>
                          );
                        })}
                        {!snapshot.roles.length && <span className="text-xs text-muted-foreground">-</span>}
                      </div>
                    </td>
                    <td className="max-w-[300px] font-semibold text-muted-foreground">
                      <details><summary className="cursor-pointer text-sm">{new Set(admin.roles.flatMap(role => role.permissions.map(permission => permission.id))).size} permission(s) · Voir les attributions</summary><ul className="mt-2 list-disc space-y-1 pl-4 text-xs">{[...new Map(admin.roles.flatMap(role => role.permissions).map(permission => [permission.id, permission])).values()].map(permission => <li key={permission.id}>{permissionLabel(permission.name)}</li>)}</ul></details>
                    </td>
                    <td className="font-semibold text-muted-foreground">{formatDate(admin.createdAt)}</td>
                    <td><Pill tone={admin.isActive ? 'green' : 'red'}>{admin.isActive ? 'Actif' : 'Inactif'}</Pill></td>
                    <td className="text-right">
                      <button disabled={actionId === admin.id} onClick={() => toggleAdmin(admin)} className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white disabled:bg-[#9CA3AF]">
                        {admin.isActive ? 'Désactiver' : 'Activer'}
                      </button>
                    </td>
                  </tr>
                ))}

                {!loading && !loadError && !filteredAdmins.length && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-muted-foreground">Aucun admin à afficher.</td></tr>
                )}
                {loading && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-muted-foreground">Chargement des admins...</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
