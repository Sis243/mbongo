"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AdminShell } from "../components/AdminShell";
import { apiGet, apiPost, apiPatch } from "@/lib/api";
import { money, states } from "../peage/toll-api";
import "../peage/peage.css";
import StationForm, { StationRecord } from './station-form';
type Site = {
  id: string;
  name: string;
  timezone: string;
  terminals: { id: string; label: string; reference: string }[];
};
type Company = StationRecord & {
  registryKind?:string;
  id: string;
  name: string;
  currency: string;
  status: string;
  mode: string;
  cashPolicy: string;
  bankStatus: string;
  bankReference: string | null;
  pendingBankReference: string | null;
  sites: Site[];
  funding: { available: string; ownerReference: string } | null;
};
type Operator = {
  id: string;
  companyId: string;
  name: string;
  phone: string;
  roles: string[];
  perPaymentLimit: string;
  active: boolean;
  mustChangePassword: boolean;
  assignments: { siteId: string; site: Site }[];
};
type Attempt = {
  id: string;
  company: string;
  site: string;
  ticket: string;
  total: string;
  currency: string;
  paymentStatus: string;
  settlementStatus: string;
  passageStatus: string;
  receiptReference: string | null;
};
type Data = {
  companies: Company[];
  operators: Operator[];
  attempts: Attempt[];
  shifts: {
    id: string;
    status: string;
    site: Site;
    expectedCash: string | null;
    declaredCash: string | null;
    cashVariance: string | null;
    depositReference: string | null;
  }[];
  incidents: {
    id: string;
    attemptId: string;
    kind: string;
    lastError: string | null;
    status: string;
  }[];
  totals: {
    currency: string;
    collected: string;
    settled: string;
    cash: string;
    count: number;
  }[];
  audit: {
    id: string;
    actorId: string;
    action: string;
    targetId: string;
    createdAt: string;
  }[];
};
export default function TollAdminPage() {
  const platform = process.env.NEXT_PUBLIC_TOLL_PLATFORM_ENABLED === 'true';
  const [editingStation,setEditingStation]=useState<StationRecord|null>(null);
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState("entreprises");
  const [companyName, setCompanyName] = useState(""),
    [currency, setCurrency] = useState("CDF"),
    [companyId, setCompanyId] = useState(""),
    [siteName, setSiteName] = useState(""),
    [bankRef, setBankRef] = useState("");
  const [operatorName, setOperatorName] = useState(""),
    [operatorPhone, setOperatorPhone] = useState(""),
    [roles, setRoles] = useState<string[]>(["TOLL_AGENT"]),
    [editingId, setEditingId] = useState(""),
    [siteIds, setSiteIds] = useState<string[]>([]),
    [limit, setLimit] = useState("100000.00"),
    [temporary, setTemporary] = useState<{
      password: string;
      expiresAt: string;
      phone: string;
    } | null>(null);
  const [terminalSite, setTerminalSite] = useState(""),
    [terminalName, setTerminalName] = useState(""),
    [terminalRef, setTerminalRef] = useState("");
  const load = useCallback(async () => {
    const d = (await apiGet("/backoffice/toll")) as Data;
    setData(d);
    setCompanyId((old) => old || d.companies[0]?.id || "");
  }, []);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action indisponible");
    } finally {
      setBusy(false);
    }
  }
  const roleLabels: Record<string, string> = {
    TOLL_AGENT: "Agent Péage",
    TOLL_SUPERVISOR: "Superviseur Péage",
    TOLL_CONTROLLER: "Contrôleur de passage",
    TOLL_VIEWER: platform ? 'Consultation des recettes du péage' : "Consultation entreprise",
  };
  const [search, setSearch] = useState(""),
    [paymentFilter, setPaymentFilter] = useState("");
  const selected = data?.companies.find((c) => c.id === companyId);
  async function createOperator(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      if (editingId) {
        await apiPost("/backoffice/toll/operators/" + editingId + "/access", {
          roles,
          siteIds,
          perPaymentLimit: limit,
        });
        setEditingId("");
        setMessage(
          "Habilitations modifiées. Toutes les sessions de cet accès sont révoquées.",
        );
        return;
      }
      const result = await apiPost("/backoffice/toll/operators", {
        companyId,
        name: operatorName,
        phone: operatorPhone,
        roles,
        siteIds,
        perPaymentLimit: limit,
      });
      setTemporary({
        password: result.temporaryPassword,
        expiresAt: result.expiresAt,
        phone: result.operator.phone,
      });
      setMessage(
        "Accès individuel créé. Le mot de passe ne peut être relu après fermeture.",
      );
    });
  }
  async function exportCsv() {
    await run(async () => {
      const res = await fetch("/api/proxy/backoffice/toll/export", {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Export non autorisé ou indisponible");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "peage-200-dernieres-operations.csv";
      a.click();
      URL.revokeObjectURL(url);
    });
  }
  return (
    <AdminShell title="Péage" breadcrumb="Péage">
      <div className="toll-app" style={{ minHeight: 0 }}>
        <div className="demo-banner">
          {platform ? 'MODULE PÉAGE MBONGO · Péages, bénéficiaires, agents et recettes' : 'NOUVEAU MODULE · DÉMONSTRATION ISOLÉE · AUCUN RÈGLEMENT RÉEL ACTIVÉ'}
        </div>
        <div className="shell" style={{ padding: 20 }}>
          <div className="row between">
            <div>
              <h1>Administration du Péage</h1>
              <p className="muted">
                {platform ? 'Enregistrement des péages, comptes bénéficiaires et affectation des agents.' : 'Entreprises, habilitations et traçabilité des encaissements.'}
              </p>
            </div>
            <a href="/peage" target="_blank" rel="noreferrer">
              Ouvrir l’espace métier →
            </a>
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="success">
              {message}
            </p>
          )}
          {data && <section aria-label="Aperçu du Péage" style={{marginTop:20}}>
            <h2>Aperçu du Péage</h2>
            <p className="muted">{platform ? 'Montants' : 'Montants fictifs'} des 200 dernières opérations chargées, séparés par devise. Caisses et incidents : les 100 derniers éléments chargés.</p>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12,marginBottom:16}}>
              <div className="card"><strong>{platform?'Péages enregistrés':'Entreprises actives'}</strong><div className="amount">{platform?data.companies.length:<>{data.companies.filter(c=>c.status==='ACTIVE').length} / {data.companies.length}</>}</div></div>
              <div className="card"><strong>Agents et accès actifs</strong><div className="amount">{data.operators.filter(o=>o.active).length}</div></div>
              <div className="card"><strong>Caisses ouvertes ou à contrôler</strong><div className="amount">{data.shifts.filter(s=>s.status!=='CLOSED').length}</div></div>
              <div className="card"><strong>Résultats incertains et notifications à traiter</strong><div className="amount">{data.attempts.filter(a=>a.paymentStatus==='UNKNOWN').length + data.incidents.length}</div></div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:12,marginBottom:20}}>
              {['CDF','USD'].map(currency=>{const total=data.totals.find(t=>t.currency===currency);return <div className="card" key={currency}>
                <h3>{currency} · aperçu financier{platform ? '' : ' fictif'}</h3>
                <p>Encaissements confirmés : <strong>{money(total?.collected??'0.00',currency)}</strong></p>
                <p>Règlements confirmés : <strong>{money(total?.settled??'0.00',currency)}</strong></p>
                <p>Espèces collectées : <strong>{money(total?.cash??'0.00',currency)}</strong></p>
              </div>})}
            </div>
          </section>}
          <nav className="tabs" aria-label="Rubriques du péage">
            {[
              "entreprises",
              "agents",
              "terminaux",
              "opérations",
              "caisse",
              "incidents",
              "audit",
            ].map((t) => (
              <button
                key={t}
                aria-current={tab === t ? "page" : undefined}
                onClick={() => setTab(t)}
              >
                {platform && t === 'agents' ? 'Utilisateurs' : platform && t === 'entreprises' ? 'Péages' : t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
            <button disabled={busy} onClick={() => run(load)}>
              Actualiser
            </button>
          </nav>
          {tab === "entreprises" && (
            <>
              <div className="grid">
                {platform ? <StationForm key={editingStation?.id??'new'} initial={editingStation} onCancel={()=>setEditingStation(null)} onSave={async input=>{
                  const saved=editingStation?await apiPatch('/backoffice/toll/stations/'+editingStation.id,input):await apiPost('/backoffice/toll/stations',input);
                  await load();setCompanyId(saved.id);setEditingStation(null);setMessage('Péage enregistré. Affectez maintenant ses utilisateurs ; le compte bénéficiaire reste à vérifier.');
                }}/> : <form
                  className="card"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () => {
                      await apiPost("/backoffice/toll/companies", {
                        name: companyName,
                        currency,
                      });
                      setCompanyName("");
                    });
                  }}
                >
                  <h2>Créer une entreprise</h2>
                  <label>
                    Raison sociale
                    <input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      required
                      maxLength={120}
                    />
                  </label>
                  <label>
                    Devise de règlement
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    >
                      <option>CDF</option>
                      <option>USD</option>
                    </select>
                  </label>
                  <p className="notice">
                    L’entreprise démarre en brouillon, avec un compte à
                    vérifier. Aucun règlement n’est activé à sa création.
                  </p>
                  <button className="primary" disabled={busy}>
                    Créer le brouillon
                  </button>
                </form>}
                <form
                  className="card"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () => {
                      await apiPost(
                        "/backoffice/toll/companies/" + companyId + "/sites",
                        { name: siteName, timezone: "Africa/Kinshasa" },
                      );
                      setSiteName("");
                    });
                  }}
                >
                  <h2>{platform ? 'Ajouter un poste au péage' : 'Ajouter un site'}</h2>
                  <label>
                    {platform?'Péage concerné':'Entreprise'}
                    <select
                      disabled={!!editingId}
                      value={companyId}
                      onChange={(e) => {
                        setCompanyId(e.target.value);
                        setSiteIds([]);
                      }}
                      required
                    >
                      {data?.companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.currency}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {platform?'Nom du poste':'Nom du site'}
                    <input
                      value={siteName}
                      onChange={(e) => setSiteName(e.target.value)}
                      required
                    />
                  </label>
                  <p className="muted">
                    Fuseau du poste : Africa/Kinshasa.
                  </p>
                  <button disabled={busy || !companyId}>{platform?'Ajouter le poste':'Créer le site'}</button>
                </form>
              </div>
              {data?.companies.map((c) => (
                <article className="card" key={c.id}>
                  <div className="row between">
                    <h2>{c.name}</h2>
                    {platform && c.registryKind==='TOLL_STATION' && <button onClick={()=>{setEditingStation(c);document.getElementById('toll-station-form')?.scrollIntoView({behavior:'smooth'});}}>Modifier le péage</button>}
                    <span className="pill">
                      {c.currency} ·{" "}
                      {c.status === "ACTIVE"
                        ? "Actif"
                        : c.status === "SUSPENDED"
                          ? "Suspendu"
                          : "Brouillon"}{" "}
                      · {c.mode === "DEMO" ? "Démo" : "Non connecté"}
                    </span>
                  </div>
                  <div className="grid">
                    <div>
                      {platform && <>
                        <div className="detail"><span>Adresse du péage</span><strong>{[c.address,c.city,c.province].filter(Boolean).join(', ')||'À renseigner'}</strong></div>
                        <div className="detail"><span>Bénéficiaire des recettes</span><strong>{c.beneficiaryName||'À renseigner'}</strong></div>
                        <div className="detail"><span>Banque et compte à vérifier</span><strong>{c.beneficiaryBankName||'—'} · {c.pendingBankReference||c.bankReference||'À renseigner'}</strong></div>
                        <div className="detail"><span>Circuit des recettes</span><strong>{c.collectionRoute==='PLATFORM_THEN_SETTLEMENT'?'MBONGO puis reversement':c.collectionRoute==='DIRECT_TO_BENEFICIARY'?'Versement direct':'À définir par la direction'}</strong></div>
                      </>}
                      <div className="detail">
                        <span>Rattachement bancaire</span>
                        <strong>
                          {c.bankStatus === "DEMO_VERIFIED"
                            ? "Vérifié uniquement dans le registre fictif"
                            : c.bankStatus === "TO_VERIFY"
                              ? "À vérifier"
                              : "Non vérifié"}
                        </strong>
                      </div>
                      <div className="detail">
                        <span>Référence bénéficiaire</span>
                        <strong>{c.bankReference ?? "Non activée"}</strong>
                      </div>
                      <div className="detail">
                        <span>Politique d’espèces</span>
                        <strong>
                          {c.cashPolicy === "DEFERRED"
                            ? "Espèces à remettre"
                            : c.cashPolicy === "PREFUNDED"
                              ? "Préfinancement fictif"
                              : "Non activée"}
                        </strong>
                      </div>
                      {c.funding && (
                        <div className="detail">
                          <span>Préfinancement fictif</span>
                          <strong>
                            {money(c.funding.available, c.currency)}
                          </strong>
                        </div>
                      )}
                      <p className="notice">
                        {platform ? 'Un changement de compte bénéficiaire exige une nouvelle vérification avant tout versement.' : 'Changer le compte suspend la mise en service de l’entreprise. La validation doit être faite par un autre administrateur et par un service bancaire autorisé.'}
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(async () => {
                            await apiPost(
                              "/backoffice/toll/companies/" +
                                c.id +
                                "/bank-request",
                              { reference: bankRef },
                            );
                            setBankRef("");
                          });
                        }}
                      >
                        <label>
                          Référence de compte à vérifier
                          <input
                            value={companyId === c.id ? bankRef : ""}
                            onFocus={() => {
                              if (companyId !== c.id) {
                                setCompanyId(c.id);
                                setBankRef("");
                              }
                            }}
                            onChange={(e) => {
                              setCompanyId(c.id);
                              setBankRef(e.target.value);
                            }}
                            placeholder={platform ? 'Numéro de compte CADECO à vérifier' : 'DEMO-CADECO-CDF-A'}
                            required
                          />
                        </label>
                        <button disabled={busy}>
                          Soumettre le rattachement
                        </button>
                      </form>
                      {c.pendingBankReference && (
                        <p className="muted">
                          En attente : {c.pendingBankReference}
                        </p>
                      )}
                      {!platform && <div className="row" style={{ marginTop: 14 }}>
                        <button
                          disabled={busy || !c.pendingBankReference}
                          onClick={() =>
                            run(async () => {
                              await apiPost(
                                "/backoffice/toll/companies/" +
                                  c.id +
                                  "/bank-verify-demo",
                                {},
                              );
                            })
                          }
                        >
                          Vérifier dans le registre fictif
                        </button>
                        <button
                          disabled={busy || c.bankStatus !== "DEMO_VERIFIED"}
                          onClick={() =>
                            run(async () => {
                              await apiPost(
                                "/backoffice/toll/companies/" +
                                  c.id +
                                  "/policy-demo",
                                { cashPolicy: "DEFERRED" },
                              );
                            })
                          }
                        >
                          Activer cash à remettre · démo
                        </button>
                        <button
                          disabled={
                            busy ||
                            !c.funding ||
                            c.bankStatus !== "DEMO_VERIFIED"
                          }
                          onClick={() =>
                            run(async () => {
                              await apiPost(
                                "/backoffice/toll/companies/" +
                                  c.id +
                                  "/policy-demo",
                                { cashPolicy: "PREFUNDED" },
                              );
                            })
                          }
                        >
                          Activer préfinancement · démo
                        </button>
                      </div>}
                    </div>
                    <div>
                      <h3>{platform?'Postes du péage':'Sites autorisés'}</h3>
                      {c.status !== "DRAFT" && (
                        <button
                          className="danger"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await apiPatch(
                                "/backoffice/toll/companies/" + c.id,
                                { active: c.status !== "ACTIVE" },
                              );
                            })
                          }
                        >
                          {c.status === "ACTIVE"
                            ? "Suspendre l’entreprise"
                            : "Réactiver l’entreprise"}
                        </button>
                      )}
                      {c.sites.map((s) => (
                        <div
                          key={s.id}
                          style={{
                            padding: "14px 0",
                            borderBottom: "1px solid #d7e0e8",
                          }}
                        >
                          <strong>{s.name}</strong>
                          <p className="muted">
                            {s.timezone} · {s.terminals.length} terminal(aux)
                            déclaré(s)
                          </p>
                          {!platform && <button
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await apiPost(
                                  "/backoffice/toll/sites/" +
                                    s.id +
                                    "/demo-tickets",
                                  {},
                                );
                                setMessage(
                                  "Tickets fictifs préparés pour ce site. Les tickets déjà traités restent inchangés.",
                                );
                              })
                            }
                          >
                            Préparer les tickets fictifs
                          </button>}
                        </div>
                      ))}
                      {!c.sites.length && (
                        <p className="muted">Aucun site déclaré.</p>
                      )}
                      <p className="muted" style={{ marginTop: 20 }}>
                        {platform ? 'Les utilisateurs peuvent consulter uniquement leur entreprise et les postes autorisés. La vérification bancaire et les encaissements nécessitent les connecteurs CADECO et tickets.' : 'Les comptes fictifs connus sont fournis par le script local. L’existence d’un compte CADECO réel n’est pas vérifiée ici.'}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </>
          )}
          {tab === "agents" && (
            <>
              <div className="grid">
                <form className="card" onSubmit={createOperator}>
                  <h2>
                    {editingId
                      ? "Modifier les habilitations"
                      : "Créer une habilitation Péage"}
                  </h2>
                  <label>
                    {platform?'Péage d’affectation':'Entreprise'}
                    <select
                      disabled={!!editingId}
                      value={companyId}
                      onChange={(e) => {
                        setCompanyId(e.target.value);
                        setSiteIds([]);
                      }}
                      required
                    >
                      {data?.companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.currency}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Nom
                    <input
                      disabled={!!editingId}
                      value={operatorName}
                      onChange={(e) => setOperatorName(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Téléphone de connexion
                    <input
                      disabled={!!editingId}
                      type="tel"
                      value={operatorPhone}
                      onChange={(e) => setOperatorPhone(e.target.value)}
                      required
                    />
                  </label>
                  <fieldset>
                    <legend>Habilitations explicites</legend>
                    {Object.entries(roleLabels).map(([value, label]) => (
                      <label key={value} style={{ margin: "8px 0" }}>
                        <input
                          type="checkbox"
                          checked={roles.includes(value)}
                          onChange={(e) =>
                            setRoles((old) =>
                              e.target.checked
                                ? [...old, value]
                                : old.filter((x) => x !== value),
                            )
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </fieldset>
                  <fieldset>
                    <legend>Sites autorisés</legend>
                    {selected?.sites.map((s) => (
                      <label key={s.id} style={{ margin: "9px 0" }}>
                        <input
                          type="checkbox"
                          checked={siteIds.includes(s.id)}
                          onChange={(e) =>
                            setSiteIds((old) =>
                              e.target.checked
                                ? [...old, s.id]
                                : old.filter((x) => x !== s.id),
                            )
                          }
                        />
                        {s.name}
                      </label>
                    ))}
                  </fieldset>
                  <label>
                    Plafond par paiement ({selected?.currency})
                    <input
                      inputMode="decimal"
                      value={limit}
                      onChange={(e) => setLimit(e.target.value)}
                      required
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={busy || !siteIds.length || !roles.length}
                  >
                    {editingId
                      ? "Enregistrer les habilitations"
                      : "Créer l’accès individuel"}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId("");
                        setOperatorName("");
                        setOperatorPhone("");
                        setSiteIds([]);
                        setRoles(["TOLL_AGENT"]);
                      }}
                    >
                      Annuler la modification
                    </button>
                  )}
                </form>
                <section className="card">
                  <h2>Mot de passe temporaire</h2>
                  {temporary ? (
                    <>
                      <p>
                        Téléphone : <strong>{temporary.phone}</strong>
                      </p>
                      <p>Mot de passe individuel, affiché une seule fois :</p>
                      <p
                        style={{
                          overflowWrap: "anywhere",
                          fontFamily: "monospace",
                          fontSize: 18,
                        }}
                      >
                        {temporary.password}
                      </p>
                      <p className="muted">
                        Expiration :{" "}
                        {new Date(temporary.expiresAt).toLocaleString("fr-FR")}
                      </p>
                      <p className="notice">
                        Transmettez-le individuellement par un canal autorisé.
                        Aucun SMS ni courriel n’est envoyé automatiquement.
                      </p>
                      <button onClick={() => setTemporary(null)}>
                        Effacer cet affichage
                      </button>
                    </>
                  ) : (
                    <p className="muted">
                      Aucun mot de passe enregistré ne peut être relu. Une
                      réinitialisation produit un nouveau secret et révoque les
                      sessions.
                    </p>
                  )}
                </section>
              </div>
              <section className="card">
                <h2>Comptes péage</h2>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Nom / téléphone</th>
                        <th>Habilitations</th>
                        <th>État</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.operators.map((o) => (
                        <tr key={o.id}>
                          <td>
                            {o.name}
                            <br />
                            {o.phone}
                          </td>
                          <td>
                            {o.roles.map((r) => roleLabels[r] ?? r).join(", ")}
                            <br />
                            <small>
                              {o.assignments.map((a) => a.site.name).join(", ")}
                            </small>
                          </td>
                          <td>
                            {o.active ? "Actif" : "Suspendu"}
                            {o.mustChangePassword
                              ? " · Mot de passe à changer"
                              : ""}
                          </td>
                          <td>
                            <div className="row">
                              <button
                                disabled={busy}
                                onClick={() => {
                                  setEditingId(o.id);
                                  setCompanyId(o.companyId);
                                  setOperatorName(o.name);
                                  setOperatorPhone(o.phone);
                                  setRoles(o.roles);
                                  setSiteIds(
                                    o.assignments.map((a) => a.siteId),
                                  );
                                  setLimit(o.perPaymentLimit);
                                  window.scrollTo({
                                    top: 0,
                                    behavior: "smooth",
                                  });
                                }}
                              >
                                Modifier les habilitations
                              </button>
                              <button
                                disabled={busy}
                                onClick={() =>
                                  run(async () => {
                                    await apiPatch(
                                      "/backoffice/toll/operators/" + o.id,
                                      { active: !o.active },
                                    );
                                  })
                                }
                              >
                                {o.active ? "Suspendre" : "Réactiver"}
                              </button>
                              <button
                                disabled={busy}
                                onClick={() =>
                                  run(async () => {
                                    const r = await apiPost(
                                      "/backoffice/toll/operators/" +
                                        o.id +
                                        "/reset-password",
                                      {},
                                    );
                                    setTemporary({
                                      password: r.temporaryPassword,
                                      expiresAt: r.expiresAt,
                                      phone: o.phone,
                                    });
                                  })
                                }
                              >
                                Réinitialiser le mot de passe et les sessions
                              </button>
                              <button
                                disabled={busy}
                                onClick={() =>
                                  run(async () => {
                                    await apiPost(
                                      "/backoffice/toll/operators/" + o.id + "/revoke-sessions",
                                      {},
                                    );
                                    setMessage("Sessions réinitialisées. L’utilisateur doit se reconnecter avec son mot de passe actuel.");
                                  })
                                }
                              >
                                Réinitialiser les sessions
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {tab === "terminaux" && (
            <div className="grid">
              <form
                className="card"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    await apiPost(
                      "/backoffice/toll/sites/" + terminalSite + "/terminals",
                      { label: terminalName, reference: terminalRef },
                    );
                    setTerminalName("");
                    setTerminalRef("");
                  });
                }}
              >
                <h2>Déclarer un terminal</h2>
                <label>
                  Site
                  <select
                    value={terminalSite}
                    onChange={(e) => setTerminalSite(e.target.value)}
                    required
                  >
                    <option value="">Choisir un site</option>
                    {data?.companies.flatMap((c) =>
                      c.sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {c.name} · {s.name}
                        </option>
                      )),
                    )}
                  </select>
                </label>
                <label>
                  Libellé
                  <input
                    value={terminalName}
                    onChange={(e) => setTerminalName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Référence interne
                  <input
                    value={terminalRef}
                    onChange={(e) => setTerminalRef(e.target.value)}
                    required
                  />
                </label>
                <button disabled={busy}>Enregistrer le terminal</button>
              </form>
              <section className="card">
                <h2>Capacités déclarées</h2>
                <p>
                  Scan clavier ou caméra selon le navigateur. Impression
                  navigateur/PDF de démonstration.
                </p>
                <p className="notice">
                  Aucun SDK constructeur, acquisition carte bancaire ou
                  imprimante physique n’est connecté.
                </p>
                {data?.companies.flatMap((c) =>
                  c.sites.flatMap((s) =>
                    s.terminals.map((t) => (
                      <div className="detail" key={t.id}>
                        <span>{t.label}</span>
                        <strong>{t.reference}</strong>
                      </div>
                    )),
                  ),
                )}
              </section>
            </div>
          )}
          {tab === "opérations" && (
            <section className="card">
              <div className="row between">
                <h2>200 dernières opérations</h2>
                <button onClick={exportCsv} disabled={busy}>
                  Exporter CSV · accès contrôlé
                </button>
              </div>
              <div className="row" style={{ margin: "18px 0" }}>
                <label>
                  {platform?'Rechercher un ticket, un péage ou un poste':'Rechercher un ticket, une entreprise ou un site'}
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={platform?'Référence, péage, poste…':'Référence, entreprise, site…'}
                  />
                </label>
                <label>
                  État du paiement
                  <select
                    aria-label="État du paiement"
                    value={paymentFilter}
                    onChange={(e) => setPaymentFilter(e.target.value)}
                  >
                    <option value="">Tous les états</option>
                    {["CONFIRMED", "UNKNOWN", "DECLINED", "REFUNDED"].map(
                      (v) => (
                        <option key={v} value={v}>
                          {states[v]}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{platform?'Péage / poste':'Entreprise / site'}</th>
                      <th>Ticket</th>
                      <th>Total</th>
                      <th>Paiement</th>
                      <th>Règlement</th>
                      <th>Passage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.attempts
                      .filter(
                        (a) =>
                          (!paymentFilter ||
                            a.paymentStatus === paymentFilter) &&
                          (!search ||
                            [a.ticket, a.company, a.site]
                              .join(" ")
                              .toLocaleLowerCase("fr")
                              .includes(search.toLocaleLowerCase("fr"))),
                      )
                      .map((a) => (
                        <tr key={a.id}>
                          <td>
                            {a.company}
                            <br />
                            {a.site}
                          </td>
                          <td>{a.ticket}</td>
                          <td>{money(a.total, a.currency)}</td>
                          <td>{states[a.paymentStatus]}</td>
                          <td>{states[a.settlementStatus]}</td>
                          <td>{states[a.passageStatus]}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <p className="notice">
                Les corrections passent par un remboursement tracé dans l’espace
                superviseur. Les montants d’origine ne sont pas réécrits.
              </p>
            </section>
          )}
          {tab === "caisse" && (
            <section className="card">
              <h2>Services, remises et écarts</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Site</th>
                      <th>État</th>
                      <th>Attendu</th>
                      <th>Déclaré</th>
                      <th>Écart</th>
                      <th>Dépôt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.shifts.map((s) => (
                      <tr key={s.id}>
                        <td>{s.id.slice(0, 8)}</td>
                        <td>{s.site.name}</td>
                        <td>{states[s.status]}</td>
                        <td>{s.expectedCash ?? "—"}</td>
                        <td>{s.declaredCash ?? "—"}</td>
                        <td>{s.cashVariance ?? "—"}</td>
                        <td>{s.depositReference ?? "Non confirmé"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="notice">
                Le superviseur contrôle la remise depuis son accès Péage dédié.
                Les écarts restent visibles et ne sont jamais compensés par les
                fonds d’un client.
              </p>
            </section>
          )}
          {tab === "incidents" && (
            <section className="card">
              <h2>Éléments à vérifier</h2>
              {data?.attempts
                .filter((a) =>
                  ["UNKNOWN", "PROCESSING"].includes(a.paymentStatus),
                )
                .map((a) => (
                  <p className="notice" key={a.id}>
                    Paiement incertain : {a.ticket} · {a.company}. Consulter la
                    tentative existante.
                  </p>
                ))}
              {data?.incidents.map((i) => (
                <p className="notice" key={i.id}>
                  Notification {i.kind} · {i.status} :{" "}
                  {i.lastError ?? "En attente de transmission fictive"}
                </p>
              ))}
              {data?.shifts
                .filter(
                  (s) =>
                    s.cashVariance && !/^-?0(?:\.0+)?$/.test(s.cashVariance),
                )
                .map((s) => (
                  <p className="notice" key={s.id}>
                    Écart de caisse : {s.site.name} · {s.cashVariance}.
                    Consulter le dossier de remise.
                  </p>
                ))}
              <p className="muted">
                Les règlements restent en attente tant que leur financement et
                leur confirmation ne sont pas établis.
              </p>
            </section>
          )}
          {tab === "audit" && (
            <section className="card">
              <h2>Journal d’audit du module</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Action</th>
                      <th>Acteur</th>
                      <th>Référence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.audit.map((a) => (
                      <tr key={a.id}>
                        <td>{new Date(a.createdAt).toLocaleString("fr-FR")}</td>
                        <td>{a.action}</td>
                        <td>{a.actorId}</td>
                        <td>{a.targetId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
