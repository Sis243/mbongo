'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { adminLogin, adminMe } from '@/lib/api';

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    localStorage.removeItem('mbongo_admin_token');

    adminMe()
      .then((profile) => {
        if (!active) return;
        localStorage.setItem('mbongo_admin_profile', JSON.stringify(profile));
        router.replace(process.env.NEXT_PUBLIC_TOLL_DEMO_ONLY === 'true' ? '/toll-admin' : profile.needsPasswordChange ? '/password' : '/dashboard');
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('mbongo_admin_token');
        localStorage.removeItem('mbongo_admin_profile');
      });
    return () => { active = false; };
  }, [router]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = (await adminLogin(phone, pin, totpCode)) as { admin?: { needsPasswordChange?: boolean } };
      if (response.admin) {
        localStorage.setItem('mbongo_admin_profile', JSON.stringify(response.admin));
      }
      router.replace(process.env.NEXT_PUBLIC_TOLL_DEMO_ONLY === 'true' ? '/toll-admin' : response.admin?.needsPasswordChange ? '/password' : '/dashboard');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Connexion admin impossible'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-10 text-foreground">
      <section className="w-full max-w-[520px] rounded-3xl border border-[#D8D8DC] bg-white p-8 shadow-xl shadow-slate-200/80">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 overflow-hidden rounded-3xl shadow-lg shadow-[#1FB7FF]/20" style={{ width: 80, height: 80 }}>
            <Image unoptimized src="/mbongo_logo.png" alt="Mbongo" width={80} height={80} style={{ objectFit: 'cover', width: 80, height: 80 }} />
          </div>
          <p className="text-sm font-black uppercase text-[#111111]">MBONGO Admin</p>
          <h1 className="mt-2 text-3xl font-black">Connexion backoffice</h1>
          {process.env.NEXT_PUBLIC_TOLL_DEMO_ONLY === 'true' && <p className="mt-3 font-bold">Démonstration Péage · données et montants fictifs</p>}
          <p className="mt-3 text-sm font-semibold leading-6 text-[#5B6C83]">
            Accès sécurisé au panneau d&apos;administration de l&apos;écosystème MBONGO.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <label className="block">
            <span className="text-sm font-black text-[#111111]">Téléphone admin</span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-2 h-12 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold text-[#111111] outline-none placeholder:text-[#9CA3AF] focus:border-[#111111]"
              placeholder="0979710633"
            />
          </label>

          <label className="block">
            <span className="text-sm font-black text-[#111111]">Mot de passe ou ancien PIN</span>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              type="password"
              autoComplete="current-password"
              maxLength={128}
              className="mt-2 h-12 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold text-[#111111] outline-none placeholder:text-[#9CA3AF] focus:border-[#111111]"
              placeholder="Votre mot de passe ou PIN initial"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold">Code d’authentification</span>
            <input value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              className="mt-2 h-12 w-full rounded-lg border border-border bg-card px-4 outline-none focus:ring-2 focus:ring-ring"
              placeholder="6 chiffres, si la 2FA est activée" />
          </label>
          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-12 w-full rounded-xl bg-[#111111] px-6 font-black text-white shadow-sm disabled:opacity-60"
          >
            {loading ? 'Connexion...' : 'Se connecter'}
          </button>

          <div className="text-center">
            <Link href="/peage" className="mb-3 block text-sm font-semibold text-[#173F64]">Accès utilisateurs Péage</Link>
            <Link href="/forgot-pin" className="text-sm font-semibold text-[#5B6C83] hover:text-[#111111] transition-colors">
              PIN oublié ?
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
