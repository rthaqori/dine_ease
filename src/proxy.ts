import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getUserSessionById } from "./cores/session";

// Route definitions
const publicRoutes = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/cart",
  "/faq",
  "/chat",
  "/login",
];

// User accessible routes (authenticated users)
const userRoutes = [
  "/checkout",
  "/profile",
  "/orders",
  "/user/addresses",
  "/user/reservations",
  "/loyalty",
  "/notifications",
  "/chat",
];

// Staff accessible routes
const staffRoutes = [
  "/cashier",
  "/cashier/orders",
  "/cashier/reservations",
  "/cashier/tables",
  "/station",
  "/station/[station]",
  "/waiter",
  "/waiter/reservations",
  "/waiter/tables",
];

// Admin only routes
const adminRoutes = [
  "/admin",
  "/admin/dashboard",
  "/admin/users",
  "/admin/orders",
  "/admin/menu",
  "/admin/tables",
  "/admin/inventory",
  "/admin/staff",
  "/admin/reports",
  "/admin/settings",
];

function matchesAnyRoute(pathname: string, routes: string[]): boolean {
  return routes.some((route) => {
    if (route === pathname) return true;
    if (route !== "/" && pathname.startsWith(route + "/")) return true;
    return false;
  });
}

export async function proxy(request: NextRequest) {
  const token = request.cookies.get("authToken")?.value;
  const { pathname } = request.nextUrl;

  // Skip static files
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // Allow ALL API routes to pass through (they handle their own auth)
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  // Allow public routes
  if (matchesAnyRoute(pathname, publicRoutes)) {
    return NextResponse.next();
  }

  // Redirect to login if not authenticated
  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Get user role from token (no database call!)
  const userRole = await getUserSessionById(token)
    .then((session) => session?.role)
    .catch(() => null);

  // If token is invalid, redirect to login
  if (!userRole) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Check admin routes
  if (matchesAnyRoute(pathname, adminRoutes) && userRole !== "ADMIN") {
    return NextResponse.redirect(new URL("/unauthorized", request.url));
  }

  // Check staff routes
  if (matchesAnyRoute(pathname, staffRoutes)) {
    const allowedRoles = ["ADMIN", "MANAGER", "CHEF", "BARTENDER", "WAITER"];
    if (!allowedRoles.includes(userRole)) {
      return NextResponse.redirect(new URL("/unauthorized", request.url));
    }
  }

  // Check user routes
  if (matchesAnyRoute(pathname, userRoutes)) {
    const allowedRoles = [
      "ADMIN",
      "MANAGER",
      "CHEF",
      "BARTENDER",
      "WAITER",
      "USER",
    ];
    if (!allowedRoles.includes(userRole)) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:ico|png|jpg|jpeg|gif|svg|css|js)$).*)",
  ],
};
