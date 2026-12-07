'use client';

import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit2,
  FolderOpen,
  HelpCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';

// ── Types ──────────────────────────────────────────────────────────────────────

type FaqItem = {
  id: string;
  question: string;
  answer: string;
  order: number;
  isPublished: boolean;
  categoryId: string;
};

type FaqCategory = {
  id: string;
  name: string;
  slug: string;
  order: number;
  _count?: { items: number };
};

type FaqItemWithCategory = FaqItem & { category?: { name: string } };

// ── Helpers ────────────────────────────────────────────────────────────────────

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[àâä]/g, 'a')
    .replace(/[éèêë]/g, 'e')
    .replace(/[îï]/g, 'i')
    .replace(/[ôö]/g, 'o')
    .replace(/[ùûü]/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function FaqPage() {
  const [categories, setCategories] = useState<FaqCategory[]>([]);
  const [items, setItems] = useState<FaqItemWithCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // expanded categories
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // category modal state
  const [catModal, setCatModal] = useState<'add' | { id: string } | null>(null);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catOrder, setCatOrder] = useState('0');
  const [catErr, setCatErr] = useState('');
  const [catSaving, setCatSaving] = useState(false);

  // item modal state
  const [itemModal, setItemModal] = useState<'add' | { id: string } | null>(null);
  const [itemCatId, setItemCatId] = useState('');
  const [itemQuestion, setItemQuestion] = useState('');
  const [itemAnswer, setItemAnswer] = useState('');
  const [itemOrder, setItemOrder] = useState('0');
  const [itemPublished, setItemPublished] = useState(true);
  const [itemErr, setItemErr] = useState('');
  const [itemSaving, setItemSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [cats, its] = await Promise.all([
        apiGet('/backoffice/faq/categories'),
        apiGet('/backoffice/faq/items'),
      ]);
      setCategories(Array.isArray(cats) ? cats : []);
      setItems(Array.isArray(its) ? its : []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur chargement');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // ── Category actions ──────────────────────────────────────────────────────

  const openAddCat = () => {
    setCatName(''); setCatSlug(''); setCatOrder('0'); setCatErr('');
    setCatModal('add');
  };

  const openEditCat = (cat: FaqCategory) => {
    setCatName(cat.name); setCatSlug(cat.slug);
    setCatOrder(String(cat.order)); setCatErr('');
    setCatModal({ id: cat.id });
  };

  const saveCat = async () => {
    const name = catName.trim();
    const slug = catSlug.trim() || slugify(name);
    if (!name) { setCatErr('Nom requis'); return; }
    if (!slug) { setCatErr('Slug requis'); return; }
    setCatSaving(true); setCatErr('');
    try {
      if (catModal === 'add') {
        await apiPost('/backoffice/faq/categories', { name, slug, order: Number(catOrder) });
      } else if (catModal && typeof catModal === 'object') {
        await apiPut(`/backoffice/faq/categories/${catModal.id}`, { name, slug, order: Number(catOrder) });
      }
      setCatModal(null);
      await load();
    } catch (e: unknown) {
      setCatErr(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setCatSaving(false);
    }
  };

  const deleteCat = async (id: string) => {
    if (!confirm('Supprimer cette catégorie et toutes ses questions ?')) return;
    try {
      await apiDelete(`/backoffice/faq/categories/${id}`);
      await load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Erreur');
    }
  };

  // ── Item actions ──────────────────────────────────────────────────────────

  const openAddItem = (categoryId?: string) => {
    setItemCatId(categoryId ?? categories[0]?.id ?? '');
    setItemQuestion(''); setItemAnswer(''); setItemOrder('0');
    setItemPublished(true); setItemErr('');
    setItemModal('add');
  };

  const openEditItem = (item: FaqItem) => {
    setItemCatId(item.categoryId);
    setItemQuestion(item.question); setItemAnswer(item.answer);
    setItemOrder(String(item.order)); setItemPublished(item.isPublished);
    setItemErr('');
    setItemModal({ id: item.id });
  };

  const saveItem = async () => {
    if (!itemQuestion.trim()) { setItemErr('Question requise'); return; }
    if (!itemAnswer.trim()) { setItemErr('Réponse requise'); return; }
    if (!itemCatId) { setItemErr('Catégorie requise'); return; }
    setItemSaving(true); setItemErr('');
    try {
      if (itemModal === 'add') {
        await apiPost('/backoffice/faq/items', {
          categoryId: itemCatId,
          question: itemQuestion.trim(),
          answer: itemAnswer.trim(),
          order: Number(itemOrder),
          isPublished: itemPublished,
        });
      } else if (itemModal && typeof itemModal === 'object') {
        await apiPut(`/backoffice/faq/items/${itemModal.id}`, {
          categoryId: itemCatId,
          question: itemQuestion.trim(),
          answer: itemAnswer.trim(),
          order: Number(itemOrder),
          isPublished: itemPublished,
        });
      }
      setItemModal(null);
      await load();
    } catch (e: unknown) {
      setItemErr(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setItemSaving(false);
    }
  };

  const deleteItem = async (id: string) => {
    if (!confirm('Supprimer cette question ?')) return;
    try {
      await apiDelete(`/backoffice/faq/items/${id}`);
      await load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Erreur');
    }
  };

  const togglePublish = async (item: FaqItem) => {
    try {
      await apiPut(`/backoffice/faq/items/${item.id}`, { isPublished: !item.isPublished });
      await load();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Erreur');
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const itemsByCategory = (catId: string) =>
    items.filter((i) => i.categoryId === catId).sort((a, b) => a.order - b.order);

  return (
    <AdminShell title="FAQ" breadcrumb="FAQ">
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <HelpCircle size={22} className="text-[#C9A84C]" />
            <div>
              <h1 className="text-xl font-black text-white">FAQ</h1>
              <p className="text-sm text-[#9FB0CB]">
                {categories.length} catégorie{categories.length !== 1 ? 's' : ''} •{' '}
                {items.length} question{items.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={openAddCat}
              className="gap-1 border-[#C9A84C]/40 text-[#C9A84C] hover:bg-[#C9A84C]/10"
            >
              <FolderOpen size={14} />
              Catégorie
            </Button>
            <Button
              size="sm"
              onClick={() => openAddItem()}
              className="gap-1 bg-[#C9A84C] hover:bg-[#b8973d] text-black"
              disabled={categories.length === 0}
            >
              <Plus size={14} />
              Question
            </Button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="text-center py-16 text-[#9FB0CB]">Chargement…</div>
        )}

        {/* Empty */}
        {!loading && !error && categories.length === 0 && (
          <div className="text-center py-16">
            <HelpCircle size={48} className="mx-auto mb-4 text-[#9FB0CB]/40" />
            <p className="text-[#9FB0CB]">Aucune catégorie FAQ.</p>
            <p className="text-sm text-[#9FB0CB]/60 mt-1">
              Créez d’abord une catégorie, puis ajoutez des questions.
            </p>
          </div>
        )}

        {/* Categories */}
        {!loading && categories.map((cat) => {
          const catItems = itemsByCategory(cat.id);
          const isOpen = expanded.has(cat.id);
          return (
            <div
              key={cat.id}
              className="rounded-xl border border-[#30476F]/40 bg-[#111111] overflow-hidden"
            >
              {/* Category header */}
              <div className="flex items-center gap-3 p-4">
                <button
                  onClick={() =>
                    setExpanded((s) => {
                      const n = new Set(s);
                      if (n.has(cat.id)) n.delete(cat.id);
                      else n.add(cat.id);
                      return n;
                    })
                  }
                  className="flex-1 flex items-center gap-3 text-left"
                >
                  {isOpen ? (
                    <ChevronDown size={16} className="text-[#9FB0CB] shrink-0" />
                  ) : (
                    <ChevronRight size={16} className="text-[#9FB0CB] shrink-0" />
                  )}
                  <FolderOpen size={16} className="text-[#C9A84C] shrink-0" />
                  <span className="font-bold text-white">{cat.name}</span>
                  <span className="text-xs text-[#9FB0CB] bg-[#30476F]/30 px-2 py-0.5 rounded-full">
                    {catItems.length} question{catItems.length !== 1 ? 's' : ''}
                  </span>
                  <span className="text-xs text-[#9FB0CB]/50 font-mono">{cat.slug}</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openAddItem(cat.id)}
                    className="p-1.5 rounded text-[#C9A84C] hover:bg-[#C9A84C]/10 transition-colors"
                    title="Ajouter une question"
                  >
                    <Plus size={14} />
                  </button>
                  <button
                    onClick={() => openEditCat(cat)}
                    className="p-1.5 rounded text-[#9FB0CB] hover:bg-white/5 transition-colors"
                    title="Modifier"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    onClick={() => deleteCat(cat.id)}
                    className="p-1.5 rounded text-red-400/70 hover:bg-red-500/10 transition-colors"
                    title="Supprimer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Items */}
              {isOpen && (
                <div className="border-t border-[#30476F]/30">
                  {catItems.length === 0 ? (
                    <div className="px-6 py-4 text-sm text-[#9FB0CB]/60">
                      Aucune question.{' '}
                      <button
                        onClick={() => openAddItem(cat.id)}
                        className="text-[#C9A84C] hover:underline"
                      >
                        Ajouter
                      </button>
                    </div>
                  ) : (
                    catItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className={`px-6 py-3 flex items-start gap-3 ${
                          idx < catItems.length - 1
                            ? 'border-b border-[#30476F]/20'
                            : ''
                        }`}
                      >
                        <HelpCircle
                          size={14}
                          className="mt-0.5 shrink-0 text-[#C9A84C]/60"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-white leading-snug">
                            {item.question}
                          </p>
                          <p className="text-xs text-[#9FB0CB] mt-1 line-clamp-2 leading-relaxed">
                            {item.answer}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => togglePublish(item)}
                            className={`text-xs px-2 py-0.5 rounded-full font-semibold transition-colors ${
                              item.isPublished
                                ? 'bg-green-500/15 text-green-400 hover:bg-green-500/25'
                                : 'bg-[#30476F]/30 text-[#9FB0CB] hover:bg-[#30476F]/50'
                            }`}
                          >
                            {item.isPublished ? 'Publié' : 'Masqué'}
                          </button>
                          <button
                            onClick={() => openEditItem(item)}
                            className="p-1.5 rounded text-[#9FB0CB] hover:bg-white/5 transition-colors"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            onClick={() => deleteItem(item.id)}
                            className="p-1.5 rounded text-red-400/70 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Modal catégorie ────────────────────────────────────────────────── */}
      {catModal !== null && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] border border-[#30476F]/50 rounded-2xl p-6 w-full max-w-md space-y-4">
            <h2 className="text-lg font-black text-white">
              {catModal === 'add' ? 'Nouvelle catégorie' : 'Modifier la catégorie'}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Nom *</label>
                <Input
                  value={catName}
                  onChange={(e) => {
                    setCatName(e.target.value);
                    if (catModal === 'add') setCatSlug(slugify(e.target.value));
                  }}
                  placeholder="ex: Compte & Sécurité"
                  className="bg-[#0a0a0a] border-[#30476F]/50 text-white"
                />
              </div>
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Slug *</label>
                <Input
                  value={catSlug}
                  onChange={(e) => setCatSlug(e.target.value)}
                  placeholder="ex: compte-securite"
                  className="bg-[#0a0a0a] border-[#30476F]/50 text-white font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Ordre</label>
                <Input
                  type="number"
                  value={catOrder}
                  onChange={(e) => setCatOrder(e.target.value)}
                  className="bg-[#0a0a0a] border-[#30476F]/50 text-white w-24"
                />
              </div>
            </div>
            {catErr && <p className="text-red-400 text-sm">{catErr}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCatModal(null)}>
                Annuler
              </Button>
              <Button
                onClick={saveCat}
                disabled={catSaving}
                className="bg-[#C9A84C] hover:bg-[#b8973d] text-black"
              >
                {catSaving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal question ─────────────────────────────────────────────────── */}
      {itemModal !== null && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111111] border border-[#30476F]/50 rounded-2xl p-6 w-full max-w-lg space-y-4">
            <h2 className="text-lg font-black text-white">
              {itemModal === 'add' ? 'Nouvelle question' : 'Modifier la question'}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Catégorie *</label>
                <select
                  value={itemCatId}
                  onChange={(e) => setItemCatId(e.target.value)}
                  className="w-full bg-[#0a0a0a] border border-[#30476F]/50 rounded-lg px-3 py-2 text-white text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Question *</label>
                <Input
                  value={itemQuestion}
                  onChange={(e) => setItemQuestion(e.target.value)}
                  placeholder="Comment effectuer un virement ?"
                  className="bg-[#0a0a0a] border-[#30476F]/50 text-white"
                />
              </div>
              <div>
                <label className="text-xs text-[#9FB0CB] mb-1 block">Réponse *</label>
                <textarea
                  value={itemAnswer}
                  onChange={(e) => setItemAnswer(e.target.value)}
                  placeholder="Saisissez la réponse complète…"
                  rows={5}
                  className="w-full bg-[#0a0a0a] border border-[#30476F]/50 rounded-lg px-3 py-2 text-white text-sm resize-none focus:outline-none focus:border-[#C9A84C]/60"
                />
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <label className="text-xs text-[#9FB0CB] mb-1 block">Ordre</label>
                  <Input
                    type="number"
                    value={itemOrder}
                    onChange={(e) => setItemOrder(e.target.value)}
                    className="bg-[#0a0a0a] border-[#30476F]/50 text-white w-24"
                  />
                </div>
                <div className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    id="published"
                    checked={itemPublished}
                    onChange={(e) => setItemPublished(e.target.checked)}
                    className="accent-[#C9A84C]"
                  />
                  <label htmlFor="published" className="text-sm text-[#9FB0CB]">
                    Publié (visible dans l’app)
                  </label>
                </div>
              </div>
            </div>
            {itemErr && <p className="text-red-400 text-sm">{itemErr}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setItemModal(null)}>
                Annuler
              </Button>
              <Button
                onClick={saveItem}
                disabled={itemSaving}
                className="bg-[#C9A84C] hover:bg-[#b8973d] text-black"
              >
                {itemSaving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
