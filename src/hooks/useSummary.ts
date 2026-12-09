import { OrderType } from "@/types/enums";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/http";
import { cartKeys } from "@/lib/query-keys";

export interface CartItemSummary {
  id: string;
  cartItemId: string;
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
  category?: string | null;
  total: number;
  isAvailable: boolean;
}

export interface UnavailableCartItem {
  id: string;
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  reason: string;
}

export interface DeliveryAddress {
  id: string;
  name: string;
  phone: string;
  city: string;
  street: string;
  state: string;
  country: string;
  postalCode: string;
}

export interface CartSummary {
  deliveryAddress: DeliveryAddress | null;
  specialInstruction?: string | null;
  itemCount: number;
  subtotal: number;
  vatAmount: number;
  discountAmount: number;
  loyaltyDiscountAmount: number;
  totalAmount: number;
  // Loyalty points info
  loyaltyPointsUsed: number;
  loyaltyPointsRemaining: number;
  pointsEarned: number;
  items: CartItemSummary[];
  unavailableItems: UnavailableCartItem[];
}

export interface Cart {
  id: string;
  userId?: string | null;
  sessionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CartSummaryResponse {
  success: boolean;
  message: string;
  cart: Cart | null;
  summary: CartSummary;
}

export interface FetchCartSummaryPayload {
  addressId?: string;
  specialInstruction?: string;
  orderType: OrderType;
  /** Redeem loyalty points against the order. */
  isPointsApplied?: boolean;
}

/**
 * Fetch the cart summary (prices, VAT, loyalty discount) the checkout page
 * shows. The server computes it with the same maths it uses to place the
 * order, so the total shown is the total charged.
 */
export const fetchCartSummary = (
  data: FetchCartSummaryPayload,
): Promise<CartSummaryResponse> =>
  apiFetch<CartSummaryResponse>(
    "/api/cart/summary",
    {
      method: "POST",
      json: {
        addressId: data.addressId,
        orderType: data.orderType,
        specialInstruction: data.specialInstruction,
        isPointsApplied: data.isPointsApplied ?? false,
      },
    },
    "Failed to fetch cart summary",
  );

/**
 * @example
 * const { data, isLoading, error } = useCartSummary({
 *   orderType: "DINE_IN",
 *   isPointsApplied: true,
 * });
 */
export const useCartSummary = (data: FetchCartSummaryPayload) => {
  return useQuery<CartSummaryResponse, Error>({
    // Everything the server uses to build the summary must be part of the key,
    // otherwise changing it would keep showing the previous summary.
    queryKey: [
      ...cartKeys.summary(),
      data.orderType,
      data.isPointsApplied ?? false,
      data.addressId ?? null,
      data.specialInstruction ?? null,
    ],
    queryFn: () => fetchCartSummary(data),
    enabled: !!data.orderType,
    // Prices, availability and loyalty points can change at any time, so a
    // checkout page always shows a fresh summary.
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
};
