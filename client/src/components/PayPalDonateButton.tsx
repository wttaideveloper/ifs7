import { useEffect, useRef, useState } from "react";
import { PayPalButtons, PayPalScriptProvider } from "@paypal/react-paypal-js";
import { useToast } from "@/hooks/use-toast";

type PayPalDonateButtonProps = {
  amount: number;
  successTitle?: string;
  successDescription?: string;
};

const clientId = import.meta.env.VITE_PAYPAL_CLIENT_ID as string | undefined;

type CaptureDetail = { issue?: string; description?: string };
type CaptureResponse = {
  id?: string;
  status?: string;
  message?: string;
  details?: CaptureDetail[];
  purchase_units?: {
    payments?: { captures?: { id?: string; status?: string }[] };
  }[];
};

type PaymentResult = {
  amount: number;
  title: string;
  description?: string;
  transactionId?: string;
  pending: boolean;
};

export default function PayPalDonateButton({
  amount,
  successTitle = "Thank you for your donation!",
  successDescription,
}: PayPalDonateButtonProps) {
  const { toast } = useToast();
  const [paid, setPaid] = useState<PaymentResult | null>(null);

  // PayPal's button keeps the callbacks from its first render, so read the
  // latest amount/messages through a ref instead of remounting the SDK.
  const latest = useRef({ amount, successTitle, successDescription });
  useEffect(() => {
    latest.current = { amount, successTitle, successDescription };
  }, [amount, successTitle, successDescription]);

  if (paid) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center"
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-green-600 text-2xl text-white">
          ✓
        </div>
        <h3 className="text-xl font-semibold text-green-800">{paid.title}</h3>
        <p className="mt-2 text-green-700">
          {paid.description ??
            `Your payment of $${paid.amount.toFixed(2)} was received successfully.`}
        </p>
        {paid.pending && (
          <p className="mt-2 text-sm text-amber-700">
            PayPal is still processing it. You'll get an email from PayPal when it's done.
          </p>
        )}
        {paid.transactionId && (
          <p className="mt-3 text-sm text-gray-600">
            Transaction ID: <span className="font-mono">{paid.transactionId}</span>
          </p>
        )}
        <p className="mt-1 text-sm text-gray-500">PayPal will email you a receipt.</p>
        <button
          type="button"
          onClick={() => setPaid(null)}
          className="mt-5 text-sm font-medium text-blue-700 underline hover:text-blue-900"
        >
          Make another payment
        </button>
      </div>
    );
  }

  if (!clientId) {
    return (
      <p className="text-sm text-red-600">
        PayPal is not configured. Add VITE_PAYPAL_CLIENT_ID to your .env file.
      </p>
    );
  }

  if (!(amount >= 1)) {
    return (
      <p className="text-sm text-gray-500">Enter at least $1 to enable PayPal checkout.</p>
    );
  }

  return (
    <PayPalScriptProvider
      options={{
        clientId,
        currency: "USD",
        intent: "capture",
      }}
    >
      <PayPalButtons
        style={{ layout: "vertical", color: "gold", shape: "rect", label: "donate" }}
        forceReRender={[amount]}
        createOrder={async () => {
          const response = await fetch("/api/create-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount: latest.current.amount }),
          });

          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.id) {
            throw new Error(data.message || "Could not start PayPal checkout");
          }
          return data.id as string;
        }}
        onApprove={async (data, actions) => {
          const response = await fetch("/api/capture-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderID: data.orderID }),
          });
          const result: CaptureResponse = await response.json().catch(() => ({}));
          const issue = result.details?.[0]?.issue;

          // Card/funding source declined: let the buyer pick another one.
          if (issue === "INSTRUMENT_DECLINED") {
            toast({
              title: "Payment method declined",
              description: "Please choose a different card or funding source.",
              variant: "destructive",
            });
            return actions.restart();
          }

          if (!response.ok || result.status !== "COMPLETED") {
            throw new Error(
              result.details?.[0]?.description ||
                result.message ||
                "Payment capture failed",
            );
          }

          const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
          const { amount: paidAmount, successTitle: title, successDescription: desc } =
            latest.current;
          setPaid({
            amount: paidAmount,
            title,
            description: desc,
            transactionId: capture?.id ?? result.id,
            pending: capture?.status === "PENDING",
          });
          toast({ title, description: `Payment of $${paidAmount.toFixed(2)} received.` });
        }}
        onError={(err) => {
          console.error("PayPal error:", err);
          toast({
            title: "Payment failed",
            description:
              err instanceof Error
                ? err.message
                : "Something went wrong with PayPal. Please try again.",
            variant: "destructive",
          });
        }}
        onCancel={() => {
          toast({
            title: "Payment cancelled",
            description: "You can try again whenever you're ready.",
          });
        }}
      />
    </PayPalScriptProvider>
  );
}
