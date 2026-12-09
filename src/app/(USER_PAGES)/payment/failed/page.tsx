"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  XCircle,
  MapPin,
  Phone,
  Wifi,
  AlertTriangle,
  RefreshCw,
  CreditCard,
  HelpCircle,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/formatters";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function PaymentFailedPage() {
  return (
    <Suspense fallback={<PaymentFailedSkeleton />}>
      <PaymentFailedPageContent />
    </Suspense>
  );
}

const FAILURE_MESSAGES: Record<string, string> = {
  cancelled: "You cancelled the payment.",
  expired: "The payment link expired. Please start the payment again.",
  amount_mismatch:
    "The amount paid didn't match your order, so it wasn't accepted.",
  verification_failed: "We couldn't verify this payment with the provider.",
  invalid_callback: "We received an invalid response from the payment provider.",
  server_error: "We couldn't confirm the payment. Please try again.",
};

interface PaymentFailedData {
  orderId?: string;
  orderNumber?: string;
  amount?: number;
  paymentMethod?: string;
  errorCode?: string;
  errorMessage?: string;
  retryUrl?: string;
}

function PaymentFailedPageContent() {
  const searchParams = useSearchParams();
  const [paymentData, setPaymentData] = useState<PaymentFailedData | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const pidx = searchParams.get("pidx");
    const orderId = searchParams.get("orderId");
    const reason = searchParams.get("reason");
    const message =
      searchParams.get("error") ||
      (reason && FAILURE_MESSAGES[reason]) ||
      "Payment was not completed successfully.";

    let cancelled = false;

    const fetchPaymentDetails = async () => {
      try {
        if (!pidx && !orderId) {
          setPaymentData({ errorMessage: message });
          return;
        }

        const params = new URLSearchParams();
        if (pidx) params.set("pidx", pidx);
        if (orderId) params.set("orderId", orderId);

        const response = await fetch(`/api/payment/verify?${params}`);
        const body = await response.json().catch(() => null);

        if (cancelled) return;

        if (response.ok && body?.success) {
          // The payment may have gone through after all.
          if (body.data.status === "SUCCESS") {
            window.location.replace(
              `/payment/success?orderId=${body.data.orderId}`,
            );
            return;
          }

          setPaymentData({
            ...body.data,
            errorCode: reason ?? body.data.errorCode,
            errorMessage: message,
          });
        } else {
          setPaymentData({
            orderId: orderId ?? undefined,
            errorMessage: message,
          });
        }
      } catch {
        if (!cancelled) {
          setPaymentData({
            errorMessage: "Something went wrong. Please contact support.",
          });
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchPaymentDetails();

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  // Paying again re-uses the same order and keeps the cart untouched.
  const handleRetry = () => {
    if (paymentData?.retryUrl) {
      window.location.href = paymentData.retryUrl;
    } else if (paymentData?.orderId) {
      window.location.href = `/payment?orderId=${paymentData.orderId}`;
    } else {
      window.location.href = "/cart";
    }
  };

  if (isLoading) {
    return <PaymentFailedSkeleton />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd] p-2 sm:p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          {/* Error Header */}
          <div className="relative bg-gradient-to-r from-red-500 to-rose-600 p-6 text-white text-center">
            <div className="inline-flex items-center justify-center w-20 h-20 bg-white/20 rounded-full mb-4">
              <XCircle className="w-10 h-10" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-2">
              Payment Failed
            </h1>
            <p className="text-white/90 text-sm">
              We couldn&apos;t process your payment
            </p>
          </div>

          {/* Restaurant Info Bar */}
          <div className="bg-gray-50 border-b border-gray-100 px-4 py-3">
            <div className="flex items-center justify-between text-sm text-gray-600">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-500" />
                <span className="hidden sm:inline">
                  123 Main Street, Kathmandu
                </span>
                <span className="sm:hidden">Kathmandu</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-500" />
                <span>+977 9801234567</span>
              </div>
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-amber-500" />
                <span className="hidden sm:inline">WiFi: DineEase</span>
                <span className="sm:hidden">WiFi</span>
              </div>
            </div>
          </div>

          <div className="p-6">
            {/* Error Animation */}
            <div className="text-center mb-6 animate-shake">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-red-100 rounded-full">
                <AlertTriangle className="w-8 h-8 text-red-600" />
              </div>
            </div>

            {/* Error Message */}
            <Card className="mb-6 border-red-200 bg-red-50">
              <CardContent className="p-5">
                <p className="text-red-700 text-center font-medium">
                  {paymentData?.errorMessage ||
                    "Your payment could not be processed. Please try again or use a different payment method."}
                </p>
                {paymentData?.errorCode && (
                  <p className="text-red-600 text-sm text-center mt-2">
                    Error Code: {paymentData.errorCode}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Order Info (if available) */}
            {paymentData?.orderNumber && (
              <div className="bg-gray-50 rounded-xl p-5 mb-6">
                <h3 className="font-semibold text-gray-900 mb-3">
                  Order Information
                </h3>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Order Number</span>
                    <span className="font-medium">
                      #{paymentData.orderNumber}
                    </span>
                  </div>
                  {paymentData.amount && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Amount</span>
                      <span className="font-medium">
                        {formatCurrency(paymentData.amount)}
                      </span>
                    </div>
                  )}
                  {paymentData.paymentMethod && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Payment Method</span>
                      <span className="capitalize">
                        {paymentData.paymentMethod}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Common Issues */}
            <div className="mb-6">
              <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-amber-500" />
                Common Issues & Solutions
              </h3>
              <div className="space-y-3">
                <div className="p-3 bg-gray-50 rounded-lg">
                  <p className="font-medium text-gray-800">
                    Insufficient Balance
                  </p>
                  <p className="text-sm text-gray-600 mt-1">
                    Please check your wallet balance or try another payment
                    method.
                  </p>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg">
                  <p className="font-medium text-gray-800">Network Issue</p>
                  <p className="text-sm text-gray-600 mt-1">
                    Check your internet connection and try again.
                  </p>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg">
                  <p className="font-medium text-gray-800">Payment Timeout</p>
                  <p className="text-sm text-gray-600 mt-1">
                    The payment session expired. Please start a new payment.
                  </p>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                onClick={handleRetry}
                className="h-12 flex-1 rounded-xl bg-amber-500 text-white hover:bg-amber-600"
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Try Again
              </Button>
              <Link href="/cart" className="flex-1">
                <Button
                  variant="outline"
                  className="h-12 w-full rounded-xl border-gray-200 text-gray-700 hover:bg-gray-50"
                >
                  Back to Cart
                </Button>
              </Link>
            </div>

            {/* Alternative Payment Options */}
            <div className="mt-6 p-4 bg-gray-50 rounded-xl">
              <p className="text-sm text-gray-600 text-center">
                Having trouble? Try using a different payment method or contact
                our support team at{" "}
                <a
                  href="tel:+9779801234567"
                  className="text-amber-600 font-medium"
                >
                  +977 9801234567
                </a>
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="text-center py-4 border-t border-gray-100 bg-gray-50/50">
            <p className="text-xs text-gray-400">Powered by QR Menu System</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PaymentFailedSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f5f1ed] to-[#e8e3dd] p-2 sm:p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-red-500 to-rose-600 p-6">
            <div className="w-20 h-20 bg-white/20 rounded-full animate-pulse mx-auto mb-4"></div>
            <div className="h-8 w-48 bg-white/20 rounded-lg animate-pulse mx-auto mb-2"></div>
            <div className="h-4 w-64 bg-white/20 rounded-lg animate-pulse mx-auto"></div>
          </div>
          <div className="p-6 space-y-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
