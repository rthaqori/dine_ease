"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  CheckCircle,
  XCircle,
  Loader2,
  MapPin,
  Phone,
  Wifi,
} from "lucide-react";
import Link from "next/link";

export default function VerifyEmailPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading",
  );
  const [message, setMessage] = useState("");

  const token = searchParams.get("token");
  const success = searchParams.get("success");
  const error = searchParams.get("error");

  useEffect(() => {
    if (success === "true") {
      setStatus("success");
      setMessage("Your email has been verified successfully!");
    } else if (error || !token) {
      setStatus("error");
      setMessage(error || "Invalid or expired verification link.");
    } else {
      // Token is present, API will handle verification via redirect
      // The API already redirects to this page with success/error params
      setStatus("loading");
    }
  }, [success, error, token]);

  return (
    <div className="min-h-screen  flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <Card className="rounded-2xl p-0 w-md shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 p-6 text-white text-center">
            <h1 className="text-2xl font-bold">Email Verification</h1>
          </div>

          <CardContent className="p-6 text-center">
            {status === "loading" && (
              <>
                <Loader2 className="w-16 h-16 text-amber-500 animate-spin mx-auto mb-4" />
                <h2 className="text-xl font-semibold text-gray-900 mb-2">
                  Verifying...
                </h2>
                <p className="text-gray-600">
                  Please wait while we verify your email.
                </p>
              </>
            )}

            {status === "success" && (
              <>
                <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                <h2 className="text-xl font-semibold text-gray-900 mb-2">
                  Email Verified!
                </h2>
                <p className="text-gray-600 mb-6">{message}</p>
                <Link href="/login">
                  <Button className="w-full bg-amber-500 hover:bg-amber-600 rounded-xl">
                    Login to Your Account
                  </Button>
                </Link>
              </>
            )}

            {status === "error" && (
              <>
                <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
                <h2 className="text-xl font-semibold text-gray-900 mb-2">
                  Verification Failed
                </h2>
                <p className="text-gray-600 mb-6">{message}</p>
                <div className="space-y-3">
                  <Link href="/forgot-password">
                    <Button variant="outline" className="w-full rounded-xl">
                      Request New Link
                    </Button>
                  </Link>
                  <Link href="/login">
                    <Button className="w-full bg-amber-500 hover:bg-amber-600 rounded-xl">
                      Back to Login
                    </Button>
                  </Link>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
