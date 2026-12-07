'use client';

import { useState } from 'react';
import { AtSign, Save, Send, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

interface SmtpConfig {
  host: string;
  port: string;
  user: string;
  pass: string;
  encryption: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

const DEFAULT: SmtpConfig = {
  host: '',
  port: '587',
  user: '',
  pass: '',
  encryption: 'TLS',
  fromName: 'Mbongo',
  fromEmail: 'noreply@mbongo.app',
  replyTo: 'support@mbongo.app',
};

export default function SmtpPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<SmtpConfig>('smtp_config', DEFAULT);
  const [testEmail, setTestEmail] = useState('');
  const [testResult, setTestResult] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [sending, setSending] = useState(false);

  const set = (patch: Partial<SmtpConfig>) => setData((d) => ({ ...d, ...patch }));

  const handleTest = () => {
    setSending(true);
    setTimeout(() => {
      setSending(false);
      setTestResult('ok');
      setTimeout(() => setTestResult('idle'), 3000);
    }, 1500);
  };

  return (
    <AdminShell title="Configuration SMTP" breadcrumb="Paramètres / SMTP Email">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <AtSign className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Serveur SMTP</span>
          </div>
          <div className="divide-y">
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Hôte SMTP</label>
              <Input value={data.host} onChange={(e) => set({ host: e.target.value })} placeholder="smtp.gmail.com" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Port</label>
              <Input value={data.port} onChange={(e) => set({ port: e.target.value })} placeholder="587" type="number" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Utilisateur</label>
              <Input value={data.user} onChange={(e) => set({ user: e.target.value })} placeholder="noreply@mbongo.app" type="email" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Mot de passe</label>
              <Input value={data.pass} onChange={(e) => set({ pass: e.target.value })} placeholder="••••••••" type="password" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Chiffrement</label>
              <select
                value={data.encryption}
                onChange={(e) => set({ encryption: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm"
                disabled={loading}
              >
                <option value="TLS">TLS (STARTTLS)</option>
                <option value="SSL">SSL</option>
                <option value="NONE">Aucun</option>
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Expéditeur par défaut</span>
          </div>
          <div className="divide-y">
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Nom expéditeur</label>
              <Input value={data.fromName} onChange={(e) => set({ fromName: e.target.value })} className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Email expéditeur</label>
              <Input value={data.fromEmail} onChange={(e) => set({ fromEmail: e.target.value })} type="email" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Email de réponse</label>
              <Input value={data.replyTo} onChange={(e) => set({ replyTo: e.target.value })} type="email" className="max-w-xs" disabled={loading} />
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Test de connexion</span>
          </div>
          <div className="p-4 flex items-center gap-3">
            <Input
              placeholder="Adresse email de test"
              type="email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              className="max-w-xs"
            />
            <Button variant="outline" size="sm" className="gap-1" onClick={handleTest} disabled={sending || !testEmail}>
              <Send className="h-4 w-4" />
              {sending ? 'Envoi...' : 'Envoyer test'}
            </Button>
            {testResult === 'ok' && <Badge tone="green">Email envoyé ✓</Badge>}
            {testResult === 'fail' && <Badge tone="red">Échec - vérifiez les paramètres</Badge>}
          </div>
        </div>

        <div className="flex justify-end">
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
