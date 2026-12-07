"use client";
import { useEffect, useState } from "react";
import { Attempt, methods, money, states, tollApi } from "./toll-api";
export default function TollReceipt({
  attempt,
  onClose,
}: {
  attempt: Attempt;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(attempt),
    [fresh, setFresh] = useState(false);
  const [width, setWidth] = useState("80"),
    [duplicate, setDuplicate] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    tollApi<Attempt>("attempts/" + attempt.id)
      .then((a) => {
        if (active) {
          setCurrent(a);
          setFresh(true);
        }
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [attempt.id]);
  async function print() {
    setBusy(true);
    try {
      const result = await tollApi<{ duplicate: boolean; receipt: Attempt }>(
        "attempts/" + current.id + "/print",
        { outcome: "UNKNOWN" },
      );
      setCurrent(result.receipt);
      setFresh(true);
      setDuplicate(result.duplicate);
      setMessage(
        "Impression navigateur/PDF. La sortie papier n’est pas confirmée par un matériel connecté.",
      );
      setTimeout(() => window.print(), 100);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Impression indisponible");
    } finally {
      setBusy(false);
    }
  }
  const date = new Intl.DateTimeFormat("fr-CD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: current.timezone || "Africa/Kinshasa",
  }).format(new Date(current.confirmedAt ?? current.createdAt));
  return (
    <section className="receipt-host">
      <div className="row between no-print" style={{ marginBottom: 20 }}>
        <button onClick={onClose}>← Retour</button>
        <div className="row">
          <label>
            Largeur
            <select
              aria-label="Largeur"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
            >
              <option value="80">80 mm</option>
              <option value="58">58 mm</option>
            </select>
          </label>
          <button className="primary" disabled={busy || !fresh} onClick={print}>
            Imprimer / PDF
          </button>
        </div>
      </div>
      <style>{`@media print{@page{size:${width}mm 120mm;margin:3mm}}`}</style>
      <article
        className={"receipt print-" + width}
        aria-label="Reçu de paiement MBONGO"
      >
        <div className="brand">MBONGO</div>
        <div className="eyebrow" style={{ textAlign: "center", marginTop: 4 }}>
          Reçu d’encaissement · Péage
        </div>
        <p style={{ textAlign: "center", fontWeight: 700 }}>
          DÉMONSTRATION · AUCUN FONDS RÉEL
        </p>
        {duplicate && (
          <p style={{ textAlign: "center", fontWeight: 700 }}>DUPLICATA</p>
        )}
        <h2 style={{ textAlign: "center" }}>{current.company}</h2>
        <p className="muted" style={{ textAlign: "center" }}>
          {current.site}
        </p>
        <div className="amount" style={{ textAlign: "center" }}>
          {money(current.total, current.currency)}
        </div>
        <div className="detail">
          <span>Ticket d’origine</span>
          <strong>{current.ticket}</strong>
        </div>
        <div className="detail">
          <span>Date</span>
          <strong>{date}</strong>
        </div>
        <div className="detail">
          <span>Fuseau</span>
          <strong>{current.timezone}</strong>
        </div>
        <div className="detail">
          <span>Montant</span>
          <strong>{money(current.amount, current.currency)}</strong>
        </div>
        <div className="detail">
          <span>Frais</span>
          <strong>{money(current.fee, current.currency)}</strong>
        </div>
        <div className="detail">
          <span>Moyen</span>
          <strong>{methods[current.method]}</strong>
        </div>
        <div className="detail">
          <span>Agent</span>
          <strong>{current.agentReference}</strong>
        </div>
        <div className="detail">
          <span>Paiement</span>
          <strong>
            {fresh ? states[current.paymentStatus] : "Statut à vérifier"}
          </strong>
        </div>
        <div className="detail">
          <span>Règlement bancaire</span>
          <strong>{states[current.settlementStatus]} · démo</strong>
        </div>
        <div className="detail">
          <span>Passage</span>
          <strong>{states[current.passageStatus]}</strong>
        </div>
        {/* Native image keeps the authenticated QR endpoint on the same origin. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="qr"
          src={"/api/peage/attempts/" + current.id + "/qr"}
          alt="QR de vérification du reçu"
          width={170}
          height={170}
        />
        <p className="reference">{current.receiptReference}</p>
        <footer>
          Vérifiez le statut actuel avec le QR.
          <br />
          Un encaissement d’espèces ne prouve pas un crédit bancaire.
          <br />
          Cette démonstration ne commande aucune barrière.
        </footer>
      </article>
      {message && (
        <p role="status" className="notice no-print">
          {message}
        </p>
      )}
    </section>
  );
}
