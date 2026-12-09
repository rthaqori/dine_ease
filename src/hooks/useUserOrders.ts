import { OrderFilters, OrdersResponse } from "@/types/orders";
import { useQuery, UseQueryOptions } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/http";
import { orderKeys } from "@/lib/query-keys";

const joinFilter = (value?: string | string[]) => {
  if (!value) return undefined;
  const list = Array.isArray(value) ? value : [value];
  return list.length > 0 ? list.join(",") : undefined;
};

// API function to fetch the signed-in customer's orders
function fetchUserOrders(filters?: OrderFilters): Promise<OrdersResponse> {
  const params = new URLSearchParams();

  const entries: [string, string | undefined][] = [
    ["page", filters?.page?.toString()],
    ["limit", filters?.limit?.toString()],
    ["status", joinFilter(filters?.status)],
    ["paymentStatus", joinFilter(filters?.paymentStatus)],
    ["orderType", joinFilter(filters?.orderType)],
    ["startDate", filters?.startDate],
    ["endDate", filters?.endDate],
    ["search", filters?.search],
  ];

  for (const [key, value] of entries) {
    if (value) params.append(key, value);
  }

  const queryString = params.toString();

  return apiFetch<OrdersResponse>(
    `/api/orders/my-orders${queryString ? `?${queryString}` : ""}`,
    {},
    "Failed to fetch orders",
  );
}

// Hook with options for customization
export function useUserOrders(
  filters?: OrderFilters,
  options?: Omit<
    UseQueryOptions<OrdersResponse, Error>,
    "queryKey" | "queryFn"
  >,
) {
  return useQuery<OrdersResponse, Error>({
    queryKey: [...orderKeys.user, filters],
    queryFn: () => fetchUserOrders(filters),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    ...options,
  });
}

// Hook for active orders only (not completed or cancelled)
export function useActiveOrders(limit: number = 10) {
  return useUserOrders({
    limit,
    status: ["PENDING", "CONFIRMED", "PREPARING", "READY", "SERVED"],
  });
}

// Hook for order history (completed orders)
export function useOrderHistory(page: number = 1, limit: number = 10) {
  return useUserOrders({
    page,
    limit,
    status: ["COMPLETED", "CANCELLED"],
  });
}
