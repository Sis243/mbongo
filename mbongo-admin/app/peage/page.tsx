"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ScanLine, ShieldCheck, ReceiptText } from "lucide-react";
import TollScanner from "./scanner";
import TollReceipt from "./receipt";
import {
  Attempt,
  methods,
  money,
  Shift,
  states,
  Ticket,
  TollApiError,
  tollApi,
  TollUser,
} from "./toll-api";
type Totals = {
  currency: string;
  collected: string;
  settled: string;
  cash: string;
  count: number;
};
function Status({ value }: { value: string }) {
  return (
    <span
      className={
        "pill " +
        (value === "CONFIRMED"
          ? "good"
          : ["REFUNDED", "DECLINED", "REVOKED"].includes(value)
            ? "bad"
            : "wait")
      }
    >
      {states[value] ?? value}
    </span>
  );
}
export default function TollWorkspace() {
  const platform = process.env.NEXT_PUBLIC_TOLL_PLATFORM_ENABLED === 'true';
  const actionLock = useRef(false);
  const [user, setUser] = useState<TollUser | null>(null),
    [boot, setBoot] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [online, setOnline] = useState(true);
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [newPassword, setNewPassword] = useState("");
  const [shifts, setShifts] = useState<Shift[]>([]),
    [history, setHistory] = useState<Attempt[]>([]),
    [totals, setTotals] = useState<Totals[]>([]),
    [tab, setTab] = useState("accueil"),
    [siteId, setSiteId] = useState(""),
    [opening, setOpening] = useState("0.00");
  const [scan, setScan] = useState(""),
    [camera, setCamera] = useState(false),
    [ticket, setTicket] = useState<Ticket | null>(null),
    [method, setMethod] = useState(""),
    [cashReceived, setCashReceived] = useState(false),
    [attempt, setAttempt] = useState<Attempt | null>(null),
    [receipt, setReceipt] = useState<Attempt | null>(null);
  const [uncertainKey, setUncertainKey] = useState("");
  const [declared, setDeclared] = useState(""),
    [reviewId, setReviewId] = useState(""),
    [remitted, setRemitted] = useState(""),
    [reviewReason, setReviewReason] = useState(""),
    [demoDeposit, setDemoDeposit] = useState(false),
    [passToken, setPassToken] = useState("");
  const activeShift = shifts.find(
    (s) => s.operatorId === user?.operator.id && s.status !== "CLOSED",
  );
  const isAgent = !platform && user?.operator.roles.includes("TOLL_AGENT"),
    isSupervisor = !platform && user?.operator.roles.includes("TOLL_SUPERVISOR"),
    isController = !platform && user?.operator.roles.includes("TOLL_CONTROLLER");
  const reload = useCallback(async () => {
    const u = await tollApi<TollUser>("auth/me");
    setSiteId((old) => old || u.operator.assignments[0]?.siteId || "");
    if (!u.operator.mustChangePassword) {
      const [s, h] = await Promise.all([
        tollApi<{ data: Shift[] }>("shifts"),
        tollApi<{ data: Attempt[]; totals: Totals[] }>("history"),
      ]);
      setShifts(s.data);
      setHistory(h.data);
      setTotals(h.totals);
    }
    setUser(u);
  }, []);
  useEffect(() => {
    let alive = true;
    reload()
      .catch((e) => {
        if (alive && !(e instanceof TollApiError && e.status === 401))
          setError(e.message);
      })
      .finally(() => {
        if (alive) setBoot(false);
      });
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      alive = false;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, [reload]);
  useEffect(() => {
    if (!user || user.operator.mustChangePassword || !isAgent) return;
    const key = sessionStorage.getItem(
      "mbongo_toll_pending_" + user.operator.id,
    );
    if (key) {
      setUncertainKey(key);
      tollApi<Attempt>("attempts/by-key/" + encodeURIComponent(key))
        .then((a) => {
          setAttempt(a);
          setUncertainKey("");
          setTab("scanner");
        })
        .catch(() =>
          setMessage(
            "Une demande interrompue reste à vérifier avec sa référence de reprise.",
          ),
        );
    }
  }, [user?.operator.id, user?.operator.mustChangePassword, isAgent]);
  async function run(work: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!navigator.onLine)
        throw new Error(
          "Hors ligne : aucun encaissement ni passage ne peut être confirmé.",
        );
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Opération indisponible");
      if (e instanceof TollApiError && e.status === 401) setUser(null);
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }
  async function login(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      await tollApi("auth/login", { phone, password });
      setPassword("");
      await reload();
    });
  }
  async function changePassword(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      await tollApi("auth/password", {
        currentPassword: password,
        newPassword,
      });
      setPassword("");
      setNewPassword("");
      await reload();
    });
  }
  async function lookup(value: string) {
    if (!activeShift) return;
    await run(async () => {
      const t = await tollApi<Ticket>("tickets/lookup", {
        shiftId: activeShift.id,
        scan: value,
      });
      setTicket(t);
      setAttempt(null);
      setMethod(t.methods[0]);
      setCashReceived(false);
      setTab("scanner");
    });
  }
  const scanned = useCallback(
    (value: string) => {
      setCamera(false);
      setScan(value);
      void lookup(value);
    },
    [activeShift?.id, busy],
  );
  async function pay() {
    if (!ticket || !activeShift || !user || uncertainKey || actionLock.current) return;
    const key = crypto.randomUUID();
    sessionStorage.setItem("mbongo_toll_pending_" + user.operator.id, key);
    await run(async () => {
      try {
        const a = await tollApi<Attempt>("attempts", {
          ticketId: ticket.id,
          shiftId: activeShift.id,
          digest: ticket.digest,
          method,
          idempotencyKey: key,
          ...(method !== "DEMO_DIGITAL" ? { cashReceived } : {}),
        });
        setAttempt(a);
        setTicket(null);
        await reload();
      } catch (e) {
        if (e instanceof TollApiError && e.status < 500) {
          sessionStorage.removeItem("mbongo_toll_pending_" + user.operator.id);
          throw e;
        }
        setUncertainKey(key);
        try {
          const a = await tollApi<Attempt>("attempts/by-key/" + key);
          setAttempt(a);
          setTicket(null);
          setUncertainKey("");
          setMessage("Demande retrouvée. Consultez son statut ci-dessous ; aucun second encaissement n’a été créé.");
          return;
        } catch {
          setMessage(
            "Résultat incertain. Conservez cette page et vérifiez la demande existante ; ne relancez pas un encaissement.",
          );
        }
        throw e;
      }
    });
  }
  async function refreshAttempt() {
    if (!attempt) return;
    await run(async () => {
      const a = await tollApi<Attempt>("attempts/" + attempt.id);
      setAttempt(a);
      if (
        !["UNKNOWN", "PROCESSING", "CREATED"].includes(a.paymentStatus) &&
        user
      )
        sessionStorage.removeItem("mbongo_toll_pending_" + user.operator.id);
      await reload();
    });
  }
  function resetScan() {
    if (
      attempt &&
      ["UNKNOWN", "PROCESSING", "CREATED"].includes(attempt.paymentStatus)
    ) {
      setError("Cette opération reste à vérifier avant de quitter son suivi.");
      return;
    }
    if (user)
      sessionStorage.removeItem("mbongo_toll_pending_" + user.operator.id);
    setTicket(null);
    setAttempt(null);
    setScan("");
    if (!isAgent) setTab("historique");
  }
  async function consume() {
    let value = passToken.trim();
    if (value.startsWith("http")) {
      const url = new URL(value);
      if (
        url.origin !== location.origin ||
        !url.pathname.startsWith("/peage/verifier/")
      )
        throw new Error("QR provenant d’un domaine non autorisé");
      value = url.pathname.split("/").pop() ?? "";
    }
    const result = await tollApi<{ message: string }>("passages/consume", {
      receiptToken: value,
    });
    setMessage(result.message);
    setPassToken("");
  }
  if (boot)
    return (
      <div className="narrow card" role="status">
        Vérification de l’accès Péage…
      </div>
    );
  return (
    <>
      <div className="demo-banner no-print">
        {platform ? 'PÉAGE MBONGO · Accès limité à votre péage et à vos postes autorisés' : 'DÉMONSTRATION ISOLÉE · Aucun encaissement réel · Core Banking et imprimante POS non connectés'}
      </div>
      <header className="topbar no-print">
        <div className="brand">
          MBONGO <small>ESPACE PÉAGE</small>
        </div>
        <div className="row">
          <span className={online ? "online" : "online offline"}>
            {online ? "En ligne" : "Hors ligne"}
          </span>
          {user && (
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await tollApi("auth/logout", {});
                  setUser(null);
                  setAttempt(null);
                  setTicket(null);
                  setReceipt(null);
                  setShifts([]);
                  setHistory([]);
                })
              }
            >
              Déconnexion
            </button>
          )}
        </div>
      </header>
      {platform && user && !user.operator.mustChangePassword && <p className="notice" role="status">Votre compte Péage est actif. Les recettes affichées sont limitées à votre entreprise et à vos postes autorisés. Les encaissements seront disponibles après connexion de l’émetteur de tickets et des services CADECO.</p>}
      {!user ? (
        <main className="narrow card">
          <div className="eyebrow">Accès réservé aux habilitations péage</div>
          <h1>{platform ? 'Votre espace Péage' : 'Votre poste d’encaissement'}</h1>
          <p className="muted">
            Connectez-vous avec le numéro et le mot de passe transmis
            individuellement par l’administration.
          </p>
          <form onSubmit={login}>
            <label>
              Téléphone
              <input
                autoComplete="username"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+243…"
                required
              />
            </label>
            <label>
              Mot de passe
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            <button
              className="primary"
              style={{ width: "100%" }}
              disabled={busy || !online}
            >
              Accéder au Péage
            </button>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <p className="notice">
            Cet espace est distinct du compte client, du marchand et de l’agent
            généraliste.
          </p>
        </main>
      ) : user.operator.mustChangePassword ? (
        <main className="narrow card">
          <ShieldCheck size={32} />
          <h1>Créer votre mot de passe</h1>
          <p className="muted">
            Le mot de passe temporaire doit être remplacé avant toute opération.
          </p>
          <form onSubmit={changePassword}>
            <label>
              Mot de passe temporaire
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              Nouveau mot de passe
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
              />
            </label>
            <p className="muted">
              Au moins 8 caractères. Ne réutilisez pas le mot de passe
              temporaire.
            </p>
            <button className="primary" disabled={busy}>
              Enregistrer et continuer
            </button>
          </form>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </main>
      ) : (
        <main className="shell">
          {receipt ? (
            <TollReceipt attempt={receipt} onClose={() => setReceipt(null)} />
          ) : (
            <>
              <section className="no-print">
                <div className="row between">
                  <div>
                    <div className="eyebrow">{user.company.name}</div>
                    <h1>Bonjour, {user.operator.name}</h1>
                    <p className="muted">
                      {activeShift
                        ? `${activeShift.site.name} · Service ${states[activeShift.status].toLowerCase()}`
                        : "Choisissez votre site pour ouvrir le service."}
                    </p>
                  </div>
                  <span className="pill">
                    {user.company.currency}{platform ? ' · Péage' : ' · Démonstration'}
                  </span>
                </div>
                <nav className="tabs" aria-label="Navigation Péage">
                  {[
                    "accueil",
                    ...(isAgent ? ["scanner"] : []),
                    "historique",
                    ...(isAgent || isSupervisor ? ["caisse"] : []),
                    ...(isController ? ["contrôle"] : []),
                  ].map((t) => (
                    <button
                      key={t}
                      aria-current={tab === t ? "page" : undefined}
                      onClick={() => {
                        setTab(t);
                        setCamera(false);
                      }}
                    >
                      {t[0].toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </nav>
              </section>
              {error && (
                <p role="alert" className="error no-print">
                  {error}
                </p>
              )}
              {message && (
                <p role="status" className="notice no-print">
                  {message}
                </p>
              )}
              {uncertainKey && (
                <section className="notice">
                  <strong>Demande interrompue à vérifier</strong>
                  <p>
                    Aucun nouvel encaissement ne sera lancé depuis cette page
                    tant que son résultat reste incertain.
                  </p>
                  <button
                    disabled={busy || !online}
                    onClick={() =>
                      run(async () => {
                        const a = await tollApi<Attempt>(
                          "attempts/by-key/" + encodeURIComponent(uncertainKey),
                        );
                        setAttempt(a);
                        setUncertainKey("");
                        setTicket(null);
                        setTab("scanner");
                        await reload();
                      })
                    }
                  >
                    Retrouver la demande existante
                  </button>
                </section>
              )}
              {!online && (
                <p role="status" className="error">
                  Connexion interrompue. Les nouveaux encaissements et passages
                  sont bloqués.
                </p>
              )}
              {tab === "accueil" && (
                <div className="grid">
                  <section>
                    <div className="card hero">
                      <div className="eyebrow">Votre service de caisse</div>
                      <h2>
                        {activeShift
                          ? "Un ticket, une vérification, un encaissement."
                          : "Commencer votre service"}
                      </h2>
                      <p className="muted">
                        Contrôlez le ticket avant confirmation. L’état du
                        paiement reste distinct du règlement à l’entreprise.
                      </p>
                      {isAgent && activeShift?.status === "OPEN" && (
                        <button
                          className="scan-button"
                          disabled={busy || !online}
                          onClick={() => setTab("scanner")}
                        >
                          <ScanLine size={31} />
                          Scanner un ticket
                        </button>
                      )}
                    </div>
                    {totals.map((t) => (
                      <div className="stats" key={t.currency}>
                        <div className="stat">
                          <span>Encaissé · {t.currency}</span>
                          <strong>{money(t.collected, t.currency)}</strong>
                        </div>
                        <div className="stat">
                          <span>Réglé · démo</span>
                          <strong>{money(t.settled, t.currency)}</strong>
                        </div>
                        <div className="stat">
                          <span>Paiements confirmés</span>
                          <strong>{t.count}</strong>
                        </div>
                      </div>
                    ))}
                    <p className="muted">
                      Synthèse des 200 dernières opérations autorisées. Les
                      devises sont séparées.
                    </p>
                  </section>
                  <section className="card">
                    {isAgent && !activeShift ? (
                      <>
                        <h2>Ouvrir la caisse</h2>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            run(async () => {
                              await tollApi("shifts", {
                                siteId,
                                openingAmount: opening,
                              });
                              await reload();
                            });
                          }}
                        >
                          <label>
                            Site autorisé
                            <select
                              aria-label="Site autorisé"
                              value={siteId}
                              onChange={(e) => setSiteId(e.target.value)}
                              required
                            >
                              {user.operator.assignments.map((a) => (
                                <option key={a.siteId} value={a.siteId}>
                                  {a.site.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Fond de caisse déclaré ({user.company.currency})
                            <input
                              inputMode="decimal"
                              value={opening}
                              onChange={(e) => setOpening(e.target.value)}
                              required
                            />
                          </label>
                          <p className="notice">
                            Ce fond de caisse est une déclaration d’espèces, pas
                            un crédit bancaire.
                          </p>
                          <button
                            className="primary"
                            disabled={busy || !online}
                          >
                            Ouvrir le service
                          </button>
                        </form>
                      </>
                    ) : (
                      <>
                        <h2>Repères du poste</h2>
                        <div className="detail">
                          <span>Identification</span>
                          <strong>{user.operator.phone}</strong>
                        </div>
                        <div className="detail">
                          <span>{platform?"P?age":"Entreprise"}</span>
                          <strong>{user.company.name}</strong>
                        </div>
                        <div className="detail">
                          <span>Statut caisse</span>
                          <strong>
                            {activeShift
                              ? states[activeShift.status]
                              : "Aucune caisse personnelle"}
                          </strong>
                        </div>
                        <p className="notice">
                          Les scanners clavier peuvent saisir une référence. La
                          disponibilité de la caméra dépend du navigateur.
                          L’impression est un aperçu navigateur/PDF.
                        </p>
                      </>
                    )}
                  </section>
                </div>
              )}
              {tab === "scanner" && (isAgent || !!attempt) && (
                <div className="grid">
                  <section>
                    {!attempt && activeShift?.status !== "OPEN" ? (
                      <div className="card">
                        <h2>Service de caisse requis</h2>
                        <p>
                          Ouvrez votre service depuis l’accueil avant de traiter
                          un ticket.
                        </p>
                      </div>
                    ) : attempt ? (
                      <div className="card">
                        <div className="eyebrow">Suivi de l’opération</div>
                        <h2>Ticket {attempt.ticket}</h2>
                        <div className="amount">
                          {money(attempt.total, attempt.currency)}
                        </div>
                        <div className="detail">
                          <span>Paiement</span>
                          <Status value={attempt.paymentStatus} />
                        </div>
                        <div className="detail">
                          <span>Règlement bancaire</span>
                          <Status value={attempt.settlementStatus} />
                        </div>
                        <div className="detail">
                          <span>Passage</span>
                          <Status value={attempt.passageStatus} />
                        </div>
                        {attempt.demoPayerUrl && (
                          <p className="notice">
                            Autorisation du payeur :{" "}
                            <a
                              href={attempt.demoPayerUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              ouvrir l’instrument fictif de paiement
                            </a>
                            . Aucun wallet client n’est débité.
                          </p>
                        )}
                        {attempt.paymentStatus === "CONFIRMED" ? (
                          <p className="success">
                            <strong>Paiement confirmé en démonstration.</strong>
                            <br />
                            Le règlement bancaire et le passage gardent leurs
                            propres statuts.
                          </p>
                        ) : (
                          <p className="notice">
                            Ne réencaissez pas ce ticket. Consultez le résultat
                            existant, y compris après une coupure réseau.
                          </p>
                        )}
                        <div className="row">
                          <button onClick={refreshAttempt} disabled={busy}>
                            Vérifier le statut
                          </button>
                          {attempt.receiptUrl && (
                            <button
                              className="primary"
                              onClick={() => setReceipt(attempt)}
                            >
                              Voir le reçu
                            </button>
                          )}
                          <button
                            onClick={resetScan}
                            disabled={
                              busy ||
                              ["UNKNOWN", "PROCESSING", "CREATED"].includes(
                                attempt.paymentStatus,
                              )
                            }
                          >
                            Ticket suivant
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="card">
                          <h2>Identifier un ticket</h2>
                          <button
                            className="scan-button"
                            onClick={() => setCamera(true)}
                            disabled={busy || !online}
                          >
                            <ScanLine size={30} />
                            Scanner un ticket
                          </button>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              lookup(scan);
                            }}
                            style={{ marginTop: 24 }}
                          >
                            <label>
                              Référence ou scanner du terminal
                              <input
                                value={scan}
                                onChange={(e) => setScan(e.target.value)}
                                placeholder="DEMO-001"
                                maxLength={512}
                                autoComplete="off"
                                required
                              />
                            </label>
                            <button disabled={busy || !online}>
                              Vérifier le ticket
                            </button>
                          </form>
                          <p className="muted" style={{ marginTop: 12 }}>
                            Exemples fictifs : DEMO-001, DEMO-002. Aucune URL
                            scannée n’est ouverte.
                          </p>
                        </div>
                        {camera && (
                          <TollScanner
                            onCode={scanned}
                            onClose={() => setCamera(false)}
                          />
                        )}
                      </>
                    )}
                  </section>
                  <section>
                    {ticket && !attempt ? (
                      <div className="card">
                        <div className="row between">
                          <h2>Ticket vérifié</h2>
                          <span className="pill">Source fictive fiable</span>
                        </div>
                        <div className="detail">
                          <span>{platform?"P?age":"Entreprise"}</span>
                          <strong>{ticket.company}</strong>
                        </div>
                        <div className="detail">
                          <span>Site</span>
                          <strong>{ticket.site}</strong>
                        </div>
                        <div className="detail">
                          <span>Numéro</span>
                          <strong>{ticket.reference}</strong>
                        </div>
                        {ticket.category && (
                          <div className="detail">
                            <span>Catégorie</span>
                            <strong>{ticket.category}</strong>
                          </div>
                        )}
                        {ticket.plate && (
                          <div className="detail">
                            <span>Plaque</span>
                            <strong>{ticket.plate}</strong>
                          </div>
                        )}
                        <div className="detail">
                          <span>Montant</span>
                          <strong>
                            {money(ticket.amount, ticket.currency)}
                          </strong>
                        </div>
                        <div className="detail">
                          <span>Frais</span>
                          <strong>{money(ticket.fee, ticket.currency)}</strong>
                        </div>
                        <div className="amount">
                          {money(ticket.total, ticket.currency)}
                        </div>
                        <label>
                          Mode d’encaissement
                          <select
                            aria-label="Mode d’encaissement"
                            value={method}
                            onChange={(e) => {
                              setMethod(e.target.value);
                              setCashReceived(false);
                            }}
                          >
                            {ticket.methods.map((m) => (
                              <option key={m} value={m}>
                                {methods[m]}
                              </option>
                            ))}
                          </select>
                        </label>
                        {method !== "DEMO_DIGITAL" && (
                          <label style={{ margin: "18px 0" }}>
                            <input
                              type="checkbox"
                              checked={cashReceived}
                              onChange={(e) =>
                                setCashReceived(e.target.checked)
                              }
                            />
                            Je confirme la remise des espèces dans le scénario
                            fictif.
                          </label>
                        )}
                        <button
                          className="primary"
                          disabled={
                            busy ||
                            !online ||
                            !!uncertainKey ||
                            (method !== "DEMO_DIGITAL" && !cashReceived)
                          }
                          onClick={pay}
                        >
                          Confirmer {money(ticket.total, ticket.currency)}
                        </button>
                      </div>
                    ) : (
                      <div className="card">
                        <ShieldCheck size={30} />
                        <h2>Avant de confirmer</h2>
                        <p>
                          Vérifiez l’entreprise, le site, le numéro du ticket et
                          le total. L’agent ne choisit pas le compte bancaire
                          bénéficiaire.
                        </p>
                        <p className="notice">
                          Une coupure réseau ne signifie pas un échec de
                          paiement. Vérifiez d’abord l’opération existante.
                        </p>
                      </div>
                    )}
                  </section>
                </div>
              )}
              {tab === "historique" && (
                <section className="card">
                  <div className="row between">
                    <h2>Historique autorisé</h2>
                    <button disabled={busy} onClick={() => run(reload)}>
                      Actualiser
                    </button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Ticket</th>
                          <th>Total</th>
                          <th>Paiement</th>
                          <th>Règlement</th>
                          <th>Passage</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.map((a) => (
                          <tr key={a.id}>
                            <td>
                              {a.ticket}
                              <br />
                              <small>{a.site}</small>
                            </td>
                            <td>{money(a.total, a.currency)}</td>
                            <td>
                              <Status value={a.paymentStatus} />
                            </td>
                            <td>
                              <Status value={a.settlementStatus} />
                            </td>
                            <td>{states[a.passageStatus]}</td>
                            <td>
                              <div className="row">
                                <button
                                  onClick={() =>
                                    run(async () => {
                                      const updated = await tollApi<Attempt>(
                                        "attempts/" + a.id,
                                      );
                                      setAttempt(updated);
                                      setTab("scanner");
                                      await reload();
                                    })
                                  }
                                >
                                  Vérifier
                                </button>
                                {a.receiptUrl && (
                                  <button onClick={() => setReceipt(a)}>
                                    Reçu
                                  </button>
                                )}
                                {isSupervisor &&
                                  a.paymentStatus === "CONFIRMED" &&
                                  a.settlementStatus !== "CONFIRMED" && (
                                    <button
                                      onClick={() =>
                                        run(async () => {
                                          await tollApi(
                                            "attempts/" + a.id + "/settle",
                                            {},
                                          );
                                          await reload();
                                          setMessage(
                                            "Règlement fictif confirmé, avec référence de financement.",
                                          );
                                        })
                                      }
                                    >
                                      Régler · démo
                                    </button>
                                  )}
                                {isSupervisor &&
                                  a.paymentStatus === "CONFIRMED" &&
                                  a.passageStatus !== "CONSUMED" && (
                                    <button
                                      onClick={() => {
                                        const why = window.prompt(
                                          "Motif précis du remboursement fictif (10 caractères minimum)",
                                        );
                                        if (why)
                                          run(async () => {
                                            await tollApi(
                                              "attempts/" + a.id + "/refund",
                                              {
                                                reason: why,
                                                cashReturned:
                                                  a.method !== "DEMO_DIGITAL"
                                                    ? window.confirm(
                                                        "Confirmez la restitution des espèces dans le scénario fictif.",
                                                      )
                                                    : false,
                                              },
                                            );
                                            await reload();
                                          });
                                      }}
                                    >
                                      Rembourser · démo
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!history.length && (
                      <div className="empty">
                        <ReceiptText
                          size={30}
                          style={{ margin: "0 auto 10px" }}
                        />
                        Aucune opération dans votre périmètre.
                      </div>
                    )}
                  </div>
                </section>
              )}
              {tab === "caisse" && (
                <div className="grid">
                  <section className="card">
                    <h2>Services de caisse</h2>
                    {shifts.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          borderBottom: "1px solid #d9e2e9",
                          padding: "16px 0",
                        }}
                      >
                        <div className="row between">
                          <strong>{s.site.name}</strong>
                          <Status value={s.status} />
                        </div>
                        <p className="muted">{s.id.slice(0, 8)}</p>
                        {s.expectedCash !== null && (
                          <div className="detail">
                            <span>Attendu / déclaré</span>
                            <strong>
                              {money(s.expectedCash, user.company.currency)} /{" "}
                              {money(
                                s.declaredCash ?? "0",
                                user.company.currency,
                              )}
                            </strong>
                          </div>
                        )}
                        {s.cashVariance !== null && (
                          <div className="detail">
                            <span>Écart conservé</span>
                            <strong>
                              {money(s.cashVariance, user.company.currency)}
                            </strong>
                          </div>
                        )}
                        {isSupervisor && s.status === "SUBMITTED" && (
                          <button
                            onClick={() => {
                              setReviewId(s.id);
                              setRemitted(s.declaredCash ?? "");
                              setDemoDeposit(false);
                            }}
                          >
                            Contrôler la remise
                          </button>
                        )}
                      </div>
                    ))}
                  </section>
                  <section>
                    {isAgent && activeShift?.status === "OPEN" && (
                      <form
                        className="card"
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(async () => {
                            await tollApi(
                              "shifts/" + activeShift.id + "/submit",
                              { declaredCash: declared },
                            );
                            await reload();
                            setMessage(
                              "Caisse soumise au contrôle. Les nouveaux encaissements sont bloqués.",
                            );
                          });
                        }}
                      >
                        <h2>Remettre votre caisse</h2>
                        <label>
                          Espèces déclarées ({user.company.currency})
                          <input
                            value={declared}
                            onChange={(e) => setDeclared(e.target.value)}
                            inputMode="decimal"
                            required
                          />
                        </label>
                        <p className="notice">
                          Déclarez le montant réellement compté. Un écart sera
                          conservé pour le contrôle du superviseur.
                        </p>
                        <button className="primary" disabled={busy}>
                          Soumettre au superviseur
                        </button>
                      </form>
                    )}
                    {isSupervisor && reviewId && (
                      <form
                        className="card"
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(async () => {
                            await tollApi("shifts/" + reviewId + "/review", {
                              remittedCash: remitted,
                              reason: reviewReason,
                              ...(demoDeposit
                                ? {
                                    depositReference:
                                      "DEMO-DEPOSIT-" + reviewId,
                                  }
                                : {}),
                            });
                            setReviewId("");
                            await reload();
                          });
                        }}
                      >
                        <h2>Contrôler et clôturer</h2>
                        <label>
                          Espèces effectivement remises ({user.company.currency}
                          )
                          <input
                            value={remitted}
                            onChange={(e) => setRemitted(e.target.value)}
                            inputMode="decimal"
                            required
                          />
                        </label>
                        <label>
                          Constat et motif du contrôle
                          <input
                            value={reviewReason}
                            onChange={(e) => setReviewReason(e.target.value)}
                            minLength={10}
                            required
                          />
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={demoDeposit}
                            onChange={(e) => setDemoDeposit(e.target.checked)}
                          />
                          Simuler la confirmation du dépôt bancaire
                        </label>
                        <p className="notice">
                          La clôture conserve les écarts. Un dépôt insuffisant
                          ne peut pas couvrir un crédit bancaire fictif
                          supérieur.
                        </p>
                        <button className="primary" disabled={busy}>
                          Valider la clôture
                        </button>
                      </form>
                    )}
                    {isSupervisor && (
                      <div className="card">
                        <h2>Notifications aux émetteurs</h2>
                        <p className="muted">
                          Les événements non transmis restent dans une file
                          durable. Leur reprise ne crée pas un second paiement.
                        </p>
                        <button
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await tollApi("synchronise", {});
                              setMessage(
                                "Reprise de la file de notification fictive exécutée.",
                              );
                              await reload();
                            })
                          }
                        >
                          Reprendre la synchronisation
                        </button>
                      </div>
                    )}
                  </section>
                </div>
              )}
              {tab === "contrôle" && isController && (
                <section className="card" style={{ maxWidth: 650 }}>
                  <h2>Contrôle de passage</h2>
                  <p>
                    La vérification publique ne consomme aucun droit. Ce poste
                    authentifié peut enregistrer un passage, une seule fois, sur
                    un site autorisé.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(consume);
                    }}
                  >
                    <label>
                      Jeton ou URL du reçu
                      <input
                        value={passToken}
                        onChange={(e) => setPassToken(e.target.value)}
                        required
                        autoComplete="off"
                      />
                    </label>
                    <button className="primary" disabled={busy || !online}>
                      Contrôler et consommer le passage
                    </button>
                  </form>
                  <p className="notice">
                    Aucune barrière physique n’est connectée. Le résultat
                    confirme uniquement l’enregistrement du contrôle dans
                    MBONGO.
                  </p>
                </section>
              )}
            </>
          )}
        </main>
      )}
    </>
  );
}
