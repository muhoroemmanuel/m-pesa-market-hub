/**
 * M-Pesa service layer (Daraja-ready).
 * Today it simulates STK Push. To go live, replace `stkPush` / `queryStatus` bodies with calls to a
 * server function that hits Safaricom Daraja (oauth -> /mpesa/stkpush/v1/processrequest -> callback).
 */
export const PHONE_RE = /^2547\d{8}$/;

export function normalizePhone(input: string): string {
  const d = input.replace(/\D/g, "");
  if (d.startsWith("07") && d.length === 10) return "254" + d.slice(1);
  if (d.startsWith("7") && d.length === 9) return "254" + d;
  return d;
}

export interface StkResult {
  ok: boolean;
  checkoutRequestId: string;
  receipt?: string | undefined;
  message: string;
}

const rid = (p: string) => p + Math.random().toString(36).slice(2, 10).toUpperCase();

export async function stkPush(phone: string, amount: number, reference: string): Promise<StkResult> {
  if (!PHONE_RE.test(phone)) throw new Error("Phone must be in 2547XXXXXXXX format");
  const checkoutRequestId = rid("ws_CO_");
  await new Promise((r) => setTimeout(r, 3500));
  // Simulation: numbers ending in 000 are declined, otherwise ~90% succeed.
  const fail = phone.endsWith("000") || Math.random() < 0.1;
  void amount; void reference;
  return fail
    ? { ok: false, checkoutRequestId, message: "Request cancelled by user" }
    : { ok: true, checkoutRequestId, receipt: rid("S").slice(0, 10), message: "The service request is processed successfully." };
}
