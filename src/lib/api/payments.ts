import { PaymentMethod } from "@/types/enums";
import { apiFetch } from "./http";

export interface KhaltiInitiateResponse {
  success: boolean;
  pidx: string;
  payment_url: string;
  expires_at: string;
  expires_in: number;
  order_id: string;
  order_number: string;
}

export interface EsewaInitiateResponse {
  success: boolean;
  /** Gateway URL the form must be POSTed to. */
  formUrl: string;
  /** Signed form fields - the amount comes from the order, not the browser. */
  fields: Record<string, string>;
}

export const paymentsApi = {
  initiateKhalti(orderId: string): Promise<KhaltiInitiateResponse> {
    return apiFetch<KhaltiInitiateResponse>(
      "/api/khalti/initiate",
      { method: "POST", json: { orderId } },
      "Unable to start the Khalti payment",
    );
  },

  initiateEsewa(orderId: string): Promise<EsewaInitiateResponse> {
    return apiFetch<EsewaInitiateResponse>(
      "/api/esewa/initiate",
      { method: "POST", json: { orderId } },
      "Unable to start the eSewa payment",
    );
  },
};

/** eSewa only accepts a form POST, so build one and submit it. */
export function submitEsewaForm({ formUrl, fields }: EsewaInitiateResponse) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = formUrl;
  form.style.display = "none";

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}

/**
 * Send the customer to the payment gateway chosen for an existing order.
 * Resolves once the browser has been handed over to the gateway.
 */
export async function startOnlinePayment(
  orderId: string,
  method: PaymentMethod,
) {
  if (method === "KHALTI") {
    const { payment_url } = await paymentsApi.initiateKhalti(orderId);
    window.location.assign(payment_url);
    return;
  }

  if (method === "ESEWA") {
    submitEsewaForm(await paymentsApi.initiateEsewa(orderId));
    return;
  }

  throw new Error("This order is paid on delivery");
}
