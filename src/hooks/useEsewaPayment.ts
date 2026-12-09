import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/http";
import {
  EsewaInitiateResponse,
  paymentsApi,
  submitEsewaForm,
} from "@/lib/api/payments";
import { orderKeys } from "@/lib/query-keys";

interface UseEsewaPaymentOptions {
  onError?: (error: ApiError) => void;
}

/** Start (or resume) the eSewa payment of an existing order. */
export const useEsewaPayment = (options?: UseEsewaPaymentOptions) => {
  const queryClient = useQueryClient();

  return useMutation<EsewaInitiateResponse, ApiError, string>({
    mutationFn: (orderId) => paymentsApi.initiateEsewa(orderId),

    onSuccess: (data, orderId) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.detail(orderId) });
      // Hands the browser over to eSewa.
      submitEsewaForm(data);
    },

    onError: (error) => options?.onError?.(error),
  });
};
