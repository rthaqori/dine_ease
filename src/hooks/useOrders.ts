import { ordersApis } from "@/lib/api/orders";
import { ApiError } from "@/lib/api/http";
import { startOnlinePayment } from "@/lib/api/payments";
import { cartKeys, orderKeys } from "@/lib/query-keys";
import { OrderStatus, PaymentMethod, PaymentStatus } from "@/types/enums";
import { OrderDetail } from "@/types/orderDetails";
import {
  OrderFilters,
  OrderResponse,
  OrdersResponse,
  PlaceOrderRequest,
  PlaceOrderResponse,
  UpdateOrderPaymentStatusParams,
  UpdateOrderStatusParams,
} from "@/types/orders";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
  QueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** The order exists, but the gateway page could not be opened. */
class PaymentStartError extends Error {
  constructor(
    message: string,
    public orderId: string,
  ) {
    super(message);
    this.name = "PaymentStartError";
  }
}

/**
 * Places an order and, for eSewa / Khalti, sends the customer on to the
 * payment gateway.
 *
 * The cart is only emptied for cash orders. For online payments the server
 * keeps the cart until the gateway confirms the payment, so a cancelled or
 * failed payment never costs the customer their cart.
 */
export const usePlaceOrder = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation<PlaceOrderResponse, Error, PlaceOrderRequest>({
    mutationFn: async (request) => {
      const result = await ordersApis.placeOrder(request);
      const order = result.order;

      if (order && result.paymentInfo?.requiresPayment) {
        try {
          await startOnlinePayment(order.id, result.paymentInfo.paymentMethod);
        } catch (error) {
          throw new PaymentStartError(
            error instanceof Error
              ? error.message
              : "Could not open the payment page",
            order.id,
          );
        }
      }

      return result;
    },

    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.user });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });

      if (data.paymentInfo?.requiresPayment) {
        // The browser is on its way to the gateway; the cart stays as it is.
        toast.info("Order created", {
          description: "Taking you to the payment page...",
        });
        return;
      }

      // Cash order: the server has emptied the cart.
      queryClient.removeQueries({ queryKey: cartKeys.summary() });
      queryClient.setQueryData(cartKeys.all, null);

      toast.success(data.message || "Order placed successfully!", {
        description: `Order #${data.order?.orderNumber}`,
        duration: 5000,
      });

      if (data.nextSteps && data.nextSteps.length > 0) {
        setTimeout(() => {
          toast.info("Next Steps", {
            description: data.nextSteps?.join(" • "),
            duration: 8000,
          });
        }, 1000);
      }

      router.push("/orders");
    },

    onError: (error) => {
      if (error instanceof PaymentStartError) {
        toast.error(error.message, {
          description:
            "Your order was created. You can retry the payment now.",
          duration: 6000,
        });
        router.push(`/payment?orderId=${error.orderId}`);
        return;
      }

      toast.error(error.message || "Failed to place order", {
        duration: 5000,
      });
    },
  });
};

export const useOrders = (params: OrderFilters = {}) => {
  return useQuery({
    queryKey: orderKeys.list(params),
    queryFn: () => ordersApis.getOrders(params),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
};

export const useOrderDetail = (id: string) => {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: async () => {
      const res = await ordersApis.getOrdersById(id);
      return res.data;
    },
    enabled: !!id,
    retry: (failureCount, error) => {
      // A missing order will not appear by retrying.
      if (error instanceof ApiError && error.status === 404) return false;
      return failureCount < 2;
    },
    // Order and payment status change while a customer watches the order.
    staleTime: 1000 * 30,
    gcTime: 1000 * 60 * 10,
  });
};

type OrderSnapshot = {
  previousOrder: OrderDetail | undefined;
  previousLists: [readonly unknown[], OrdersResponse | undefined][];
};

/** The fields shared by the detail and list shapes that we patch optimistically. */
type OrderPatch = {
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod;
  cancellationReason?: string;
};

/** Optimistically patch one order in its detail cache and in every list. */
async function patchOrderCaches(
  queryClient: QueryClient,
  id: string,
  patch: OrderPatch,
): Promise<OrderSnapshot> {
  await queryClient.cancelQueries({ queryKey: orderKeys.detail(id) });
  await queryClient.cancelQueries({ queryKey: orderKeys.all });

  const previousOrder = queryClient.getQueryData<OrderDetail>(
    orderKeys.detail(id),
  );
  const previousLists = queryClient.getQueriesData<OrdersResponse>({
    queryKey: orderKeys.all,
  });

  queryClient.setQueryData<OrderDetail>(orderKeys.detail(id), (old) =>
    old ? { ...old, ...patch } : old,
  );

  queryClient.setQueriesData<OrdersResponse>(
    { queryKey: orderKeys.all },
    (old) =>
      old
        ? {
            ...old,
            data: old.data.map((order) =>
              order.id === id ? { ...order, ...patch } : order,
            ),
          }
        : old,
  );

  return { previousOrder, previousLists };
}

function rollbackOrderCaches(
  queryClient: QueryClient,
  id: string,
  snapshot: OrderSnapshot | undefined,
) {
  if (!snapshot) return;
  if (snapshot.previousOrder) {
    queryClient.setQueryData(orderKeys.detail(id), snapshot.previousOrder);
  }
  for (const [key, data] of snapshot.previousLists) {
    queryClient.setQueryData(key, data);
  }
}

export const useUpdateOrderStatus = () => {
  const queryClient = useQueryClient();

  return useMutation<
    OrderResponse,
    Error,
    UpdateOrderStatusParams,
    OrderSnapshot
  >({
    mutationFn: ordersApis.updateOrderStatus,

    // Only the status is patched optimistically (never the timestamps).
    onMutate: (variables) =>
      patchOrderCaches(queryClient, variables.id, {
        status: variables.status,
        ...(variables.cancellationReason && {
          cancellationReason: variables.cancellationReason,
        }),
      }),

    onError: (error, variables, snapshot) => {
      toast.error(error.message || "Failed to update status");
      rollbackOrderCaches(queryClient, variables.id, snapshot);
    },

    onSettled: (_data, _error, variables) => {
      // Always refetch so the server stays the source of truth.
      queryClient.invalidateQueries({ queryKey: orderKeys.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: orderKeys.all });
      queryClient.invalidateQueries({ queryKey: orderKeys.station });
      queryClient.invalidateQueries({ queryKey: orderKeys.user });
    },
  });
};

export const useUpdateOrderPaymentStatus = () => {
  const queryClient = useQueryClient();

  return useMutation<
    OrderResponse,
    Error,
    UpdateOrderPaymentStatusParams,
    OrderSnapshot
  >({
    mutationFn: ordersApis.updateOrderPaymentStatus,

    onMutate: (variables) =>
      patchOrderCaches(queryClient, variables.id, {
        paymentStatus: "PAID",
        paymentMethod: variables.paymentMethod,
      }),

    onError: (error, variables, snapshot) => {
      toast.error(error.message || "Failed to update payment status");
      rollbackOrderCaches(queryClient, variables.id, snapshot);
    },

    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({ queryKey: orderKeys.detail(variables.id) });
      queryClient.invalidateQueries({ queryKey: orderKeys.all });
      queryClient.invalidateQueries({ queryKey: orderKeys.user });
    },
  });
};
