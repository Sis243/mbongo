export type TollUser = {
  operator: {
    id: string;
    name: string;
    phone: string;
    roles: string[];
    mustChangePassword: boolean;
    assignments: {
      siteId: string;
      site: { id: string; name: string; timezone: string };
    }[];
  };
  company: {
    id: string;
    name: string;
    currency: string;
    mode: string;
    cashPolicy: string;
  };
};
export type Shift = {
  id: string;
  operatorId: string;
  siteId: string;
  status: string;
  openingAmount: string;
  declaredCash: string | null;
  expectedCash: string | null;
  cashVariance: string | null;
  remittedCash: string | null;
  site: { name: string };
};
export type Ticket = {
  id: string;
  reference: string;
  company: string;
  site: string;
  category: string | null;
  plate: string | null;
  amount: string;
  fee: string;
  total: string;
  currency: string;
  expiresAt: string;
  digest: string;
  methods: string[];
};
export type Attempt = {
  id: string;
  shiftId: string;
  ticket: string;
  company: string;
  site: string;
  category?: string;
  agentReference: string;
  method: string;
  amount: string;
  fee: string;
  total: string;
  currency: string;
  paymentStatus: string;
  settlementStatus: string;
  passageStatus: string;
  receiptReference: string | null;
  receiptUrl: string | null;
  confirmedAt: string | null;
  createdAt: string;
  timezone: string;
  demoPayerUrl?: string;
  synchronisation?: { kind: string; status: string; attempts: number }[];
};
export class TollApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function tollApi<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch("/api/peage/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok)
    throw new TollApiError(
      res.status,
      typeof data.message === "string"
        ? data.message
        : "Vérifiez les champs de la demande.",
    );
  return data as T;
}
export function money(value: string, currency: string) {
  const [whole, frac = "00"] = String(value).split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
    "," +
    frac.padEnd(2, "0") +
    " " +
    currency
  );
}
export const methods: Record<string, string> = {
  CASH: "Espèces · remise ultérieure",
  PREFUNDED: "Espèces · dispositif préfinancé fictif",
  DEMO_DIGITAL: "Paiement numérique fictif",
};
export const states: Record<string, string> = {
  CONFIRMED: "Confirmé",
  UNKNOWN: "À vérifier",
  PROCESSING: "En traitement",
  CREATED: "Créé",
  DECLINED: "Refusé",
  REFUNDED: "Remboursé",
  PENDING: "En attente",
  EXCEPTION: "Écart à examiner",
  REVERSED: "Contre-écriture",
  AVAILABLE: "Disponible",
  CONSUMED: "Consommé",
  UNAVAILABLE: "Indisponible",
  REVOKED: "Révoqué",
  OPEN: "Ouvert",
  SUBMITTED: "Remis pour contrôle",
  CLOSED: "Clôturé",
};
