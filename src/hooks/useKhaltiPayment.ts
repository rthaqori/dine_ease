import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/http";
import { KhaltiInitiateResponse, paymentsApi } from "@/lib/api/payments";
import { orderKeys } from "@/lib/query-keys";

interface UseKhaltiPaymentOptions {
  /** Send the browser to Khalti once the payment is created (default true). */
  onSuccessRedirect?: boolean;
  onSuccess?: (data: KhaltiInitiateResponse) => void;
  onError?: (error: ApiError) => void;
}

/** Start (or resume) the Khalti payment of an existing order. */
export const useKhaltiPayment = (options?: UseKhaltiPaymentOptions) => {
  const queryClient = useQueryClient();

  return useMutation<KhaltiInitiateResponse, ApiError, string>({
    mutationFn: (orderId) => paymentsApi.initiateKhalti(orderId),

    onSuccess: (data, orderId) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
      options?.onSuccess?.(data);

      if (options?.onSuccessRedirect !== false && data.payment_url) {
        window.location.assign(data.payment_url);
      }
    },

    onError: (error) => options?.onError?.(error),
  });
};
