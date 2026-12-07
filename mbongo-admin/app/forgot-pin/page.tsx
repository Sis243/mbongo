'use client';

import Link from 'next/link';
import { useState } from 'react';
import { adminForgotPin } from '@/lib/api';

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function ForgotPinPage() {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await adminForgotPin(phone.trim());
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Une erreur est survenue'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top_left,rgba(31,183,255,0.14),transparent_30%),linear-gradient(180deg,#FFFFFF_0%,#F5F7FB_58%,#EEF4FF_100%)] px-5 py-10 text-[#111111]">
      <section className="w-full max-w-[520px] rounded-3xl border border-[#D8D8DC] bg-white p-8 shadow-xl shadow-slate-200/80">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 overflow-hidden rounded-3xl shadow-lg shadow-[#1FB7FF]/20" style={{ width: 80, height: 80 }}>
            <img src="/mbongo_logo.png" alt="Mbongo" width={80} height={80} style={{ objectFit: 'cover', width: 80, height: 80 }} />
          </div>
          <p className="text-sm font-black uppercase text-[#111111]">MBONGO Admin</p>
          <h1 className="mt-2 text-3xl font-black">PIN oublié</h1>
          <p className="mt-3 text-sm font-semibold leading-6 text-[#5B6C83]">
            Entrez votre numéro de téléphone admin. Si un email est associé, un lien de réinitialisation vous sera envoyé.
          </p>
        </div>

        {sent ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-green-200 bg-green-50 px-5 py-4 text-sm font-semibold text-green-700">
              Si votre compte possède un email configuré, un lien de réinitialisation a été envoyé. Vérifiez votre boîte mail.
            </div>
            <Link
              href="/"
              className="block h-12 w-full rounded-xl bg-[#111111] px-6 text-center font-black leading-[48px] text-white"
            >
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block">
              <span className="text-sm font-black text-[#111111]">Téléphone admin</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-2 h-12 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold text-[#111111] outline-none placeholder:text-[#9CA3AF] focus:border-[#111111]"
                placeholder="0979710633"
                required
              />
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
              {loading ? 'Envoi...' : 'Envoyer le lien'}
            </button>

            <div className="text-center">
              <Link href="/" className="text-sm font-semibold text-[#5B6C83] hover:text-[#111111] transition-colors">
                Retour à la connexion
              </Link>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
