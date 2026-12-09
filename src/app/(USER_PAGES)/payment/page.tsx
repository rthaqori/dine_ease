"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle,
  CreditCard,
  Package,
  ReceiptText,
  Shield,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { EsewaPaymentButton } from "@/components/buttons/EsewaPaymentButton";
import { KhaltiPaymentButton } from "@/components/buttons/KhaltiPaymentButton";
import { useOrderDetail } from "@/hooks/useOrders";
import { formatCurrency, formatPaymentMethod } from "@/lib/formatters";

/**
 * Pay for an existing order (`/payment?orderId=...`).
 * Reached when a payment was cancelled, failed or never finished, so the
 * customer can try again without placing the order a second time.
 */
export default function PaymentPage() {
  return (
    <Suspense fallback={<PaymentSkeleton />}>
      <PaymentContent />
    </Suspense>
  );
}

function PaymentContent() {
  const orderId = useSearchParams().get("orderId") ?? "";
  const { data: order, isLoading, error } = useOrderDetail(orderId);

  if (!orderId) {
    return (
      <StatusCard
        icon={<AlertCircle className="h-10 w-10 text-amber-500" />}
        title="No order selected"
        message="Open an order from your orders list to pay for it."
        actionLabel="View My Orders"
        actionHref="/orders"
      />
    );
  }

  if (isLoading) return <PaymentSkeleton />;

  if (error || !order) {
    return (
      <StatusCard
        icon={<XCircle className="h-10 w-10 text-red-500" />}
        title="Order not found"
        message="We couldn't find this order. It may have been removed."
        actionLabel="View My Orders"
        actionHref="/orders"
      />
    );
  }

  if (order.paymentStatus === "PAID") {
    return (
      <StatusCard
        icon={<CheckCircle className="h-10 w-10 text-green-500" />}
        title="Already paid"
        message={`Order #${order.orderNumber} has been paid for.`}
        actionLabel="View Receipt"
        actionHref={`/payment/success?orderId=${order.id}`}
      />
    );
  }

  if (order.status === "CANCELLED") {
    return (
      <StatusCard
        icon={<XCircle className="h-10 w-10 text-red-500" />}
        title="Order cancelled"
        message={`Order #${order.orderNumber} was cancelled, so it can't be paid anymore. Your cart is still available if you'd like to order again.`}
        actionLabel="Back to Cart"
        actionHref="/cart"
      />
    );
  }

  if (order.paymentMethod === "COD") {
    return (
      <StatusCard
        icon={<CheckCircle className="h-10 w-10 text-green-500" />}
        title="Pay on delivery"
        message={`Order #${order.orderNumber} is paid in cash, so there's nothing to pay online.`}
        actionLabel="View My Orders"
        actionHref="/orders"
      />
    );
  }

  const prefersEsewa = order.paymentMethod === "ESEWA";
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd] p-2 sm:p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          {/* Hero Header */}
          <div className="relative bg-gradient-to-r from-amber-500 to-orange-500 p-6 text-white">
            <div className="text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-white/20 rounded-full mb-4">
                <CreditCard className="w-8 h-8" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold mb-2">
                Complete Your Payment
              </h1>
              <p className="text-white/90 text-sm">
                Order #{order.orderNumber} is waiting for payment
              </p>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Order summary */}
            <div className="bg-gradient-to-br from-white to-amber-50/30 rounded-xl border border-amber-100 p-5">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-amber-100">
                <div className="w-8 h-8 bg-amber-100 rounded-full flex items-center justify-center">
                  <ReceiptText className="w-4 h-4 text-amber-600" />
                </div>
                <h2 className="font-semibold text-gray-900">Order Summary</h2>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="flex items-center gap-2 text-gray-600">
                    <Package className="h-4 w-4 text-amber-500" />
                    Items
                  </span>
                  <span className="text-gray-900">{itemCount}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="text-gray-900">
                    {formatCurrency(order.totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">VAT (13%)</span>
                  <span className="text-gray-900">
                    {formatCurrency(order.taxAmount)}
                  </span>
                </div>
                {order.discountAmount > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>Loyalty Discount</span>
                    <span>-{formatCurrency(order.discountAmount)}</span>
                  </div>
                )}
                <Separator className="bg-amber-100" />
                <div className="flex justify-between items-center pt-1">
                  <span className="font-semibold text-gray-900">
                    Total to pay
                  </span>
                  <span className="text-xl font-bold text-amber-600">
                    {formatCurrency(order.finalAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment options */}
            <div className="space-y-3">
              <p className="text-sm text-gray-600 text-center">
                You chose {formatPaymentMethod(order.paymentMethod)}. You can
                switch to the other method if you prefer.
              </p>

              {prefersEsewa ? (
                <>
                  <EsewaPaymentButton orderId={order.id} />
                  <KhaltiPaymentButton orderId={order.id} variant="outline" />
                </>
              ) : (
                <>
                  <KhaltiPaymentButton orderId={order.id} />
                  <EsewaPaymentButton orderId={order.id} variant="outline" />
                </>
              )}

              <Link href="/orders" className="block">
                <Button
                  variant="outline"
                  className="h-12 w-full rounded-xl border-gray-200 text-gray-700 hover:bg-gray-50"
                >
                  Pay Later
                </Button>
              </Link>
            </div>

            {process.env.VERCEL_ENV !== "production" && <SandboxHint />}

            <div className="flex items-center justify-center gap-2 text-gray-500">
              <Shield className="h-4 w-4" />
              <span className="text-xs">Secure Payment • 256-bit SSL</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Test wallet details, only shown outside production. */
function SandboxHint() {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4 text-xs text-gray-600">
      <p className="font-medium text-gray-700 mb-2">Test credentials</p>
      <p>
        <span className="font-medium">Khalti:</span> 9800000000 – 9800000005,
        MPIN 1111, OTP 987654
      </p>
      <p className="mt-1">
        <span className="font-medium">eSewa:</span> 9806800001 – 9806800005,
        password Nepal@123, OTP 123456
      </p>
    </div>
  );
}

function StatusCard({
  icon,
  title,
  message,
  actionLabel,
  actionHref,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
  actionLabel: string;
  actionHref: string;
}) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd] p-2 sm:p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden p-8 text-center">
          <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-6">
            {icon}
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">{title}</h2>
          <p className="text-gray-600 mb-6 max-w-md mx-auto">{message}</p>
          <Link href={actionHref} className="block">
            <Button className="h-12 w-full rounded-xl bg-amber-500 text-base text-white hover:bg-amber-600">
              {actionLabel}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

function PaymentSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd] p-2 sm:p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          <Skeleton className="h-40 w-full rounded-none" />
          <div className="p-6 space-y-4">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
