/**
 * Single source of truth for order pricing and loyalty maths.
 *
 * This module is pure (no server-only or browser-only imports) so the cart
 * page, the checkout summary API and the place-order API all produce exactly
 * the same numbers.
 */

export const VAT_RATE = 0.13;

/** 10 loyalty points are worth Rs. 1 when redeeming. */
export const POINTS_TO_CASH_RATE = 10;

/** Loyalty points can pay for at most 50% of the (pre-VAT) subtotal. */
export const MAX_LOYALTY_DISCOUNT_RATIO = 0.5;

/** 1 loyalty point is earned for every Rs. 10 of the final amount. */
export const POINTS_EARN_DIVISOR = 10;

export const roundToTwo = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export interface LoyaltyDiscountResult {
  /** Discount in rupees (always a whole rupee amount). */
  discountAmount: number;
  pointsUsed: number;
  pointsRemaining: number;
}

export function calculateLoyaltyDiscount({
  subtotal,
  availablePoints,
  apply,
}: {
  subtotal: number;
  availablePoints: number;
  apply: boolean;
}): LoyaltyDiscountResult {
  const points = Math.max(0, Math.floor(availablePoints));

  if (!apply || points <= 0 || subtotal <= 0) {
    return { discountAmount: 0, pointsUsed: 0, pointsRemaining: points };
  }

  const maxFromSubtotal = subtotal * MAX_LOYALTY_DISCOUNT_RATIO;
  const maxFromBalance = points / POINTS_TO_CASH_RATE;

  // Whole rupees only, so the points used always map to an exact amount.
  const discountAmount = Math.floor(Math.min(maxFromSubtotal, maxFromBalance));
  const pointsUsed = Math.min(discountAmount * POINTS_TO_CASH_RATE, points);

  return {
    discountAmount,
    pointsUsed,
    pointsRemaining: points - pointsUsed,
  };
}

export interface OrderTotals {
  subtotal: number;
  vatAmount: number;
  loyaltyDiscountAmount: number;
  totalAmount: number;
}

export function calculateOrderTotals({
  subtotal,
  loyaltyDiscountAmount = 0,
}: {
  subtotal: number;
  loyaltyDiscountAmount?: number;
}): OrderTotals {
  const roundedSubtotal = roundToTwo(subtotal);
  const vatAmount = roundToTwo(roundedSubtotal * VAT_RATE);
  const totalAmount = roundToTwo(
    Math.max(0, roundedSubtotal + vatAmount - loyaltyDiscountAmount),
  );

  return {
    subtotal: roundedSubtotal,
    vatAmount,
    loyaltyDiscountAmount,
    totalAmount,
  };
}

export const pointsEarnedFor = (totalAmount: number): number =>
  Math.max(0, Math.floor(totalAmount / POINTS_EARN_DIVISOR));
