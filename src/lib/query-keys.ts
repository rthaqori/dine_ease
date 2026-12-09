/**
 * Query key factories for the cart and order caches.
 *
 * Keys are hierarchical, so invalidating a parent key (e.g. `orderKeys.all`)
 * also refreshes every list stored under it. The literal values are shared by
 * every hook that touches these caches - always go through these helpers.
 */

export const cartKeys = {
  all: ["cart"] as const,
  summary: () => [...cartKeys.all, "summary"] as const,
};

export const orderKeys = {
  /** Every admin / staff order list. */
  all: ["orders"] as const,
  list: (params: object) => [...orderKeys.all, params] as const,
  /** Every order detail. */
  details: ["orderDetails"] as const,
  detail: (id: string) => [...orderKeys.details, id] as const,
  /** Every "my orders" list of the signed-in customer. */
  user: ["userOrders"] as const,
  station: ["station-orders"] as const,
};
