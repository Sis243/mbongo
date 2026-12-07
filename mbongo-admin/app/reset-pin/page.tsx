'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { adminResetPin } from '@/lib/api';

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function ResetPinForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';

  const [newPin, setNewPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) setError('Lien invalide ou expiré. Recommencez la procédure.');
  }, [token]);

  const rules = [
    { label: 'De 8 à 128 caractères', ok: newPin.length >= 8 && newPin.length <= 128 && newPin.trim().length >= 8 && !/^([\s\S])\1+$/.test(newPin) },
    { label: 'Les mots de passe correspondent', ok: newPin.length >= 8 && newPin === confirm },
  ];
  const allOk = rules.every((r) => r.ok);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!allOk || !token) return;
    setLoading(true);
    setError('');
    try {
      await adminResetPin(token, newPin);
      localStorage.removeItem('mbongo_admin_token');
      localStorage.removeItem('mbongo_admin_profile');
      setDone(true);
      setTimeout(() => router.replace('/'), 2500);
    } catch (err) {
      setError(getErrorMessage(err, 'Erreur lors de la réinitialisation'));
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 px-5 py-4 text-sm font-semibold text-green-700">
        PIN réinitialisé avec succès. Redirection en cours…
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <label className="block">
        <span className="text-sm font-black text-[#111111]">Nouveau mot de passe</span>
        <input
          value={newPin}
          onChange={(e) => setNewPin(e.target.value)}
          type="password"
          autoComplete="new-password"
          maxLength={128}
          minLength={8}
          className="mt-2 h-12 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold text-[#111111] outline-none placeholder:text-[#9CA3AF] focus:border-[#111111]"
          placeholder="8 caractères minimum"
          required
        />
      </label>

      <label className="block">
        <span className="text-sm font-black text-[#111111]">Confirmer le mot de passe</span>
        <input
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          type="password"
          autoComplete="new-password"
          maxLength={128}
          minLength={8}
          className="mt-2 h-12 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold text-[#111111] outline-none placeholder:text-[#9CA3AF] focus:border-[#111111]"
          placeholder="Répéter le mot de passe"
          required
        />
      </label>

      {newPin.length > 0 && (
        <ul className="space-y-1">
          {rules.map((r) => (
            <li key={r.label} className={`text-xs font-semibold ${r.ok ? 'text-green-600' : 'text-[#9CA3AF]'}`}>
              {r.ok ? '✓' : '○'} {r.label}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !allOk || !token}
        className="h-12 w-full rounded-xl bg-[#111111] px-6 font-black text-white shadow-sm disabled:opacity-60"
      >
        {loading ? 'Enregistrement...' : 'Enregistrer le nouveau mot de passe'}
      </button>

      <div className="text-center">
        <Link href="/" className="text-sm font-semibold text-[#5B6C83] hover:text-[#111111] transition-colors">
          Retour à la connexion
        </Link>
      </div>
    </form>
  );
}

export default function ResetPinPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top_left,rgba(31,183,255,0.14),transparent_30%),linear-gradient(180deg,#FFFFFF_0%,#F5F7FB_58%,#EEF4FF_100%)] px-5 py-10 text-[#111111]">
      <section className="w-full max-w-[520px] rounded-3xl border border-[#D8D8DC] bg-white p-8 shadow-xl shadow-slate-200/80">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 overflow-hidden rounded-3xl shadow-lg shadow-[#1FB7FF]/20" style={{ width: 80, height: 80 }}>
            <img src="/mbongo_logo.png" alt="Mbongo" width={80} height={80} style={{ objectFit: 'cover', width: 80, height: 80 }} />
          </div>
          <p className="text-sm font-black uppercase text-[#111111]">MBONGO Admin</p>
          <h1 className="mt-2 text-3xl font-black">Nouveau mot de passe</h1>
          <p className="mt-3 text-sm font-semibold leading-6 text-[#5B6C83]">
            Définissez un nouveau mot de passe pour votre compte administrateur.
          </p>
        </div>

        <Suspense fallback={<div className="text-center text-sm text-[#5B6C83]">Chargement…</div>}>
          <ResetPinForm />
        </Suspense>
      </section>
    </main>
  );
}
