"use client";
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, AlertCircle, RefreshCw } from "lucide-react";
import { money, states, tollApi } from "./toll-api";
type PublicReceipt = {
  mode: string;
  valid: boolean;
  company: string;
  site: string;
  reference: string;
  ticket: string;
  total: string;
  currency: string;
  date: string;
  timezone: string;
  paymentStatus: string;
  settlementStatus: string;
  passageStatus: string;
  notice: string;
};
type Payer = {
  company: string;
  total: string;
  currency: string;
  status: string;
  notice: string;
};
export default function PublicTollStatus({
  token,
  payer = false,
}: {
  token: string;
  payer?: boolean;
}) {
  const [receipt, setReceipt] = useState<PublicReceipt | null>(null),
    [instrument, setInstrument] = useState<Payer | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [fresh, setFresh] = useState(false),
    [message, setMessage] = useState("");
  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    setFresh(false);
    try {
      if (!navigator.onLine)
        throw new Error(
          "Hors ligne : le statut actuel ne peut pas être confirmé.",
        );
      if (payer)
        setInstrument(await tollApi<Payer>("public/demo-payer/" + token));
      else setReceipt(await tollApi<PublicReceipt>("public/receipts/" + token));
      setFresh(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vérification indisponible");
    } finally {
      setBusy(false);
    }
  }, [token, payer]);
  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, 15000);
    window.addEventListener("online", refresh);
    const offline = () => {
      setFresh(false);
      setError("Hors ligne : le statut actuel ne peut pas être confirmé.");
    };
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, [refresh]);
  async function approve(decision: "CONFIRM" | "DECLINE") {
    setBusy(true);
    setError("");
    try {
      const r = await tollApi<{ message: string }>(
        "public/demo-payer/" + token,
        { decision },
      );
      setMessage(r.message);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confirmation indisponible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="demo-banner">DÉMONSTRATION · AUCUN PAIEMENT RÉEL</div>
      <header className="topbar">
        <div className="brand">
          MBONGO{" "}
          <small>{payer ? "INSTRUMENT FICTIF" : "VÉRIFICATION DU REÇU"}</small>
        </div>
        <ShieldCheck size={27} />
      </header>
      <main className="narrow card">
        <div className="eyebrow">
          {payer
            ? "Autorisation distincte du payeur"
            : "Statut consulté auprès du serveur"}
        </div>
        <h1>
          {payer
            ? "Paiement de test"
            : !fresh
              ? "Vérification nécessaire"
              : receipt?.valid
                ? "Reçu confirmé"
                : receipt?.paymentStatus === "REFUNDED"
                  ? "Reçu remboursé"
                  : "Statut du reçu"}
        </h1>
        {error && (
          <p role="alert" className="error">
            <AlertCircle
              size={18}
              style={{ display: "inline", verticalAlign: "middle" }}
            />{" "}
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {receipt && (
          <>
            <p>
              {receipt.company} · {receipt.site}
            </p>
            <div className="amount">
              {money(receipt.total, receipt.currency)}
            </div>
            <div className="detail">
              <span>Référence</span>
              <strong style={{ fontSize: 11 }}>{receipt.reference}</strong>
            </div>
            <div className="detail">
              <span>Ticket</span>
              <strong>{receipt.ticket}</strong>
            </div>
            <div className="detail">
              <span>Date</span>
              <strong>
                {new Intl.DateTimeFormat("fr-CD", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: receipt.timezone || "Africa/Kinshasa",
                }).format(new Date(receipt.date))}
              </strong>
            </div>
            <div className="detail">
              <span>Paiement</span>
              <strong>
                {fresh
                  ? states[receipt.paymentStatus]
                  : "Non confirmé en ligne"}
              </strong>
            </div>
            <div className="detail">
              <span>Règlement bancaire</span>
              <strong>
                {fresh ? states[receipt.settlementStatus] : "À vérifier"} · démo
              </strong>
            </div>
            <div className="detail">
              <span>Passage</span>
              <strong>
                {fresh ? states[receipt.passageStatus] : "À vérifier"}
              </strong>
            </div>
            <p className="notice">{receipt.notice}</p>
          </>
        )}
        {payer && instrument && (
          <>
            <p>{instrument.company}</p>
            <div className="amount">
              {money(instrument.total, instrument.currency)}
            </div>
            <p>
              <strong>
                {instrument.status === "AWAITING_PAYER"
                  ? "En attente de votre décision fictive"
                  : instrument.status === "CONFIRMED"
                    ? "Autorisation fictive confirmée"
                    : "Autorisation fictive refusée"}
              </strong>
            </p>
            <p className="notice">{instrument.notice}</p>
            {instrument.status === "AWAITING_PAYER" && fresh && (
              <div className="row">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => approve("CONFIRM")}
                >
                  Autoriser le paiement fictif
                </button>
                <button disabled={busy} onClick={() => approve("DECLINE")}>
                  Refuser
                </button>
              </div>
            )}
            <p className="muted" style={{ marginTop: 16 }}>
              Revenez ensuite au poste agent et vérifiez le statut. Cette page
              ne donne aucun accès aux fonds d’un client.
            </p>
          </>
        )}
        <button disabled={busy} onClick={refresh} style={{ marginTop: 20 }}>
          <RefreshCw size={16} style={{ display: "inline", marginRight: 8 }} />
          {busy ? "Vérification…" : "Actualiser le statut"}
        </button>
        <p className="muted" style={{ marginTop: 20 }}>
          Aucune donnée de compte bancaire ni profil du payeur n’est affiché.
          Consulter un reçu ne consomme pas un droit de passage.
        </p>
      </main>
    </>
  );
}
