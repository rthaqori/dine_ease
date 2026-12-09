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
import { ApiResponse } from "@/types/response";
import { apiFetch } from "./http";

type FilterValue = string | string[] | undefined;

/** Accepts a single value or a list and serialises it as `a,b,c`. */
const joinFilter = (value: FilterValue): string | undefined => {
  if (!value) return undefined;
  if (Array.isArray(value)) return value.length > 0 ? value.join(",") : undefined;
  return value;
};

export const ordersApis = {
  async getOrders({
    page = 1,
    limit = 10,
    search,
    status,
    paymentStatus,
    orderType,
    startDate,
    endDate,
    userId,
  }: OrderFilters): Promise<OrdersResponse> {
    const params = new URLSearchParams({
      page: page.toString(),
      limit: limit.toString(),
    });

    const optional: Record<string, string | undefined> = {
      search,
      status: joinFilter(status),
      paymentStatus: joinFilter(paymentStatus),
      orderType: joinFilter(orderType),
      startDate,
      endDate,
      userId,
    };

    for (const [key, value] of Object.entries(optional)) {
      if (value) params.set(key, value);
    }

    return apiFetch<OrdersResponse>(
      `/api/orders?${params.toString()}`,
      {},
      "Failed to fetch orders",
    );
  },

  async getOrdersById(id: string): Promise<ApiResponse<OrderDetail>> {
    return apiFetch<ApiResponse<OrderDetail>>(
      `/api/orders/${id}`,
      {},
      "Failed to fetch order details",
    );
  },

  async placeOrder(orderData: PlaceOrderRequest): Promise<PlaceOrderResponse> {
    return apiFetch<PlaceOrderResponse>(
      "/api/orders/place",
      { method: "POST", json: orderData },
      "Failed to place order",
    );
  },

  async updateOrderStatus({
    id,
    status,
    cancellationReason,
  }: UpdateOrderStatusParams): Promise<OrderResponse> {
    return apiFetch<OrderResponse>(
      "/api/orders/status",
      { method: "PATCH", json: { id, status, cancellationReason } },
      "Failed to update order status",
    );
  },

  async updateOrderPaymentStatus({
    id,
    paymentMethod,
  }: UpdateOrderPaymentStatusParams): Promise<OrderResponse> {
    return apiFetch<OrderResponse>(
      "/api/orders/payment",
      { method: "PATCH", json: { id, paymentMethod } },
      "Failed to update payment status",
    );
  },
};
