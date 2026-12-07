'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { adminLogout, adminMe, ApiError } from '@/lib/api';
import NextImage from 'next/image';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  AtSign,
  Bell,
  Bookmark,
  BookOpen,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  Cookie,
  CreditCard,
  FileText,
  Flag,
  Gift,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Key,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Layers,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Package,
  Percent,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Server,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Sliders,
  Store,
  Sun,
  ToggleLeft,
  TrendingUp,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { adminNavGroups } from '../lib/modules';

/* ── Icon map by href ────────────────────────────────────── */
const NAV_ICONS: Record<string, ReactNode> = {
  /* Pilotage */
  '/dashboard':          <LayoutDashboard  size={16} />,
  '/analytics':          <TrendingUp       size={16} />,
  '/reconciliation':     <ClipboardList    size={16} />,

  /* Finances */
  '/wallet':             <Wallet           size={16} />,
  '/users':              <Users            size={16} />,
  '/deposits':           <ArrowDownToLine  size={16} />,
  '/withdrawals':        <ArrowUpFromLine  size={16} />,
  '/transfers':          <ArrowLeftRight   size={16} />,
  '/currencies':         <CircleDollarSign size={16} />,
  '/exchange-rates':     <TrendingUp       size={16} />,
  '/fees':               <Percent          size={16} />,
  '/money-logs':         <BookOpen         size={16} />,

  /* Sécurité */
  '/kyc':                <Shield           size={16} />,
  '/admins':             <UserCog          size={16} />,
  '/role-management':    <Key              size={16} />,
  '/audit-logs':         <ClipboardList    size={16} />,
  '/country-restriction':<Flag             size={16} />,
  '/support':            <LifeBuoy         size={16} />,

  /* Services financiers */
  '/bill-payments':      <Receipt          size={16} />,
  '/bill-pay-methods':   <Layers           size={16} />,
  '/mobile-topups':      <Smartphone       size={16} />,
  '/remittance':         <Send             size={16} />,
  '/virtual-cards':      <CreditCard       size={16} />,
  '/virtual-card-api':   <Zap             size={16} />,
  '/gift-cards':         <Gift             size={16} />,
  '/giftcard-api':       <Package          size={16} />,
  '/payment-links':      <Link2            size={16} />,
  '/payment-link-api':   <Globe            size={16} />,
  '/deposit-methods':    <ArrowDownToLine  size={16} />,
  '/withdraw-methods':   <ArrowUpFromLine  size={16} />,
  '/merchants':          <Store            size={16} />,
  '/merchant-keys':      <Key              size={16} />,
  '/merchant-care':      <Share2           size={16} />,
  '/agents':             <UserCheck        size={16} />,
  '/agent-care':         <Phone            size={16} />,
  '/agent-float':        <Wallet           size={16} />,

  /* Paramètres plateforme */
  '/system-settings':    <Settings         size={16} />,
  '/maintenance':        <Wrench           size={16} />,
  '/modules-setup':      <ToggleLeft       size={16} />,
  '/app-urls':           <Link2            size={16} />,
  '/referral-settings':  <Share2           size={16} />,
  '/languages':          <Globe            size={16} />,
  '/seo':                <Search           size={16} />,
  '/image-assets':       <ImageIcon        size={16} />,
  '/splash-screen':      <Monitor          size={16} />,
  '/onboard-screen':     <Sliders          size={16} />,
  '/smtp':               <AtSign           size={16} />,
  '/pages':              <FileText         size={16} />,
  '/useful-links':       <Bookmark         size={16} />,
  '/cinetpay':           <CreditCard        size={16} />,
  '/extensions':         <RefreshCw        size={16} />,

  /* Communication */
  '/notifications':      <Bell             size={16} />,
  '/newsletter':         <Mail             size={16} />,
  '/contact-messages':   <MessageSquare    size={16} />,
  '/faq':                <HelpCircle       size={16} />,
  '/support-tickets':    <LifeBuoy         size={16} />,

  /* Compte admin */
  '/profile':            <User             size={16} />,
  '/password':           <Lock             size={16} />,
  '/two-factor':         <ShieldCheck      size={16} />,
  '/cookie-rgpd':        <Cookie           size={16} />,
  '/server-info':        <Server           size={16} />,
  '/error-logs':         <AlertTriangle    size={16} />,
};

type AdminShellProps = {
  title: string;
  breadcrumb: string;
  children: ReactNode;
};

type ThemeMode = 'light' | 'dark';

function applyTheme(theme: ThemeMode) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  localStorage.setItem('mbongo_admin_theme', theme);
}

export function AdminShell({ title, breadcrumb, children }: AdminShellProps) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  const [theme, setTheme] = useState<ThemeMode>('light');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [adminName, setAdminName] = useState('Administration');
  const [adminInitials, setAdminInitials] = useState('SA');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => Object.fromEntries(
    adminNavGroups.map(group => [group.title, group.title !== 'Finances' && !group.items.some(item => item.href === pathname)])
  ));
  useEffect(() => {
    const saved = localStorage.getItem('mbongo_admin_theme');
    setTheme(saved === 'dark' ? 'dark' : 'light');
    try {
      const stored = JSON.parse(localStorage.getItem('mbongo_sidebar_collapsed') ?? '{}') as Record<string, boolean>;
      setCollapsed(previous => ({ ...previous, ...stored }));
    } catch { /* A malformed preference must not block navigation. */ }
    setPreferencesReady(true);
  }, []);
  const [secsLeft, setSecsLeft] = useState<number | null>(null);
  const lastActivityRef = useRef(Date.now());
  const TIMEOUT_MS = 15 * 60 * 1000;
  const WARN_MS = 2 * 60 * 1000;

  useEffect(() => {
    const resetTimer = () => { lastActivityRef.current = Date.now(); };
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((e) => document.addEventListener(e, resetTimer, { passive: true }));

    const tick = setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = TIMEOUT_MS - elapsed;
      if (remaining <= 0) {
        handleLogout();
      } else if (remaining <= WARN_MS) {
        setSecsLeft(Math.ceil(remaining / 1000));
      } else {
        setSecsLeft(null);
      }
    }, 1000);

    return () => {
      events.forEach((e) => document.removeEventListener(e, resetTimer));
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    localStorage.removeItem('mbongo_admin_token');
    void adminMe().then((profile: { name?: string; phone?: string }) => {
      const name = profile.name ?? profile.phone ?? 'Administrateur';
      setAdminName(name);
      const parts = name.trim().split(' ');
      setAdminInitials(parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase());
    }).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) window.location.replace('/');
    });
  }, []);

  const toggleCollapse = (groupTitle: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [groupTitle]: !prev[groupTitle] };
      localStorage.setItem('mbongo_sidebar_collapsed', JSON.stringify(next));
      return next;
    });
  };

  const query = search.trim().toLowerCase();
  const visibleGroups = adminNavGroups
    .map(group => process.env.NEXT_PUBLIC_TOLL_DEMO_ONLY === 'true' ? {...group, items:group.items.filter(item=>item.href==='/toll-admin')} : group)
    .map((group) => ({
      ...group,
      items: query
        ? group.items.filter((item) => item.label.toLowerCase().includes(query))
        : group.items,
    }))
    .filter((group) => group.items.length > 0);

  useEffect(() => {
    if (preferencesReady) applyTheme(theme);
  }, [theme, preferencesReady]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  async function handleLogout() {
    try { await adminLogout(); } catch {
      window.alert('Déconnexion non confirmée. Vérifiez la connexion puis réessayez.');
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- logout must discard in-memory administrative data
    window.location.href = '/';
  }

  const sidebar = (
    <aside
      className="mbongo-sidebar fixed top-0 left-0 z-30 flex h-full"
      style={{ width: 256 }}
    >
      {/* ── Sidebar content ───────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" style={{ borderLeft: '1px solid var(--sidebar-border)' }}>
        {/* Brand header */}
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <div>
            <p className="text-sm font-semibold" style={{ letterSpacing: 1, color: 'var(--brand)' }}>MBONGO</p>
            <p className="text-[10px] font-semibold text-muted-foreground">Administration</p>
          </div>
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border hover:bg-accent lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fermer le menu"
          >
            <X size={14} />
          </button>
        </div>

        {/* User card */}
        <div className="mx-3 mb-3 rounded-lg border border-border bg-muted px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <div
              className="grid shrink-0 rounded-md font-semibold text-primary-foreground"
              style={{ width: 36, height: 36, placeItems: 'center', fontSize: 11, background: 'var(--primary)' }}
            >
              {adminInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{adminName}</p>
              <p className="text-[11px] text-muted-foreground">Backoffice MBONGO</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Se déconnecter"
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-3 pb-2">
          <label className="flex items-center gap-2 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5">
            <Search size={13} className="shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Rechercher un module" placeholder="Rechercher un module…"
              className="w-full bg-transparent text-[12px] text-foreground placeholder:text-muted-foreground outline-none"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="shrink-0 text-muted-foreground hover:text-foreground">
                <X size={11} />
              </button>
            )}
          </label>
        </div>

        {/* Navigation */}
        <nav ref={navRef} className="flex-1 px-2 pb-4">
          {visibleGroups.map((group) => {
            const isCollapsed = !query && collapsed[group.title];
            return (
              <div key={group.title} className="mb-1">
                <button
                  type="button"
                  data-group={group.title}
                  aria-expanded={!isCollapsed}
                  onClick={() => !query && toggleCollapse(group.title)}
                  className="flex w-full items-center justify-between px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors rounded-md hover:bg-muted/40"
                >
                  <span>{group.title}</span>
                  {!query && (
                    <ChevronDown
                      size={12}
                      className={`transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`}
                    />
                  )}
                </button>
                {!isCollapsed && (
                  <div className="grid gap-0.5 mt-0.5">
                    {group.items.map((item) => {
                      const active = pathname === item.href;
                      const icon = NAV_ICONS[item.href];
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => { setSidebarOpen(false); setSearch(''); }}
                          className={`mbongo-nav-link${active ? ' active' : ''}`}
                        >
                          <span
                            className={`grid shrink-0 rounded-md transition-colors ${active ? 'text-primary' : 'text-muted-foreground'}`}
                            style={{ width: 28, height: 28, placeItems: 'center' }}
                          >
                            {icon}
                          </span>
                          <span className="truncate text-[13px]">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {query && visibleGroups.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">Aucun résultat pour &quot;{search}&quot;</p>
          )}
        </nav>
      </div>
    </aside>
  );

  return (
    <main className="mbongo-admin-shell">
      {/* Desktop sidebar */}
      <div className="hidden lg:block">{sidebar}</div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          {sidebar}
        </div>
      )}

      {/* Main content */}
      <section className="mbongo-content min-h-screen">
        {/* Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-card px-3 py-2.5 md:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Ouvrir le menu"
              >
                <Menu size={16} />
              </button>

              <div className="shrink-0 overflow-hidden rounded-md" style={{ width: 38, height: 38 }}>
                <NextImage unoptimized src="/mbongo_logo.png" alt="Mbongo" width={38} height={38} style={{ objectFit: 'cover', width: 38, height: 38 }} />
              </div>

              <div>
                <h1 className="text-base font-semibold leading-tight">{title}</h1>
                <p className="text-[11px] text-muted-foreground">
                  Panneau d&apos;administration - MBONGO
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {secsLeft !== null && (
                <span className="hidden items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive sm:inline-flex">
                  <AlertTriangle size={11} />
                  Session expire dans {Math.floor(secsLeft / 60)}:{String(secsLeft % 60).padStart(2, '0')}
                </span>
              )}
              <span
                className="hidden items-center rounded-full px-2.5 py-1 text-[11px] font-bold sm:inline-flex"
                style={{ color: 'var(--muted-foreground)' }}
              >
                {breadcrumb}
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-bold transition-colors hover:bg-accent"
                onClick={toggleTheme}
              >
                {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
                {theme === 'dark' ? 'Jour' : 'Nuit'}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Se déconnecter"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </header>

        <div className="p-3 md:p-5">{children}</div>
      </section>
    </main>
  );
}
