import { useEffect, useRef } from "react";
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
  status?: string;
  message?: string;
  details?: CaptureDetail[];
};

export default function PayPalDonateButton({
  amount,
  successTitle = "Thank you for your donation!",
  successDescription,
}: PayPalDonateButtonProps) {
  const { toast } = useToast();

  // PayPal's button keeps the callbacks from its first render, so read the
  // latest amount/messages through a ref instead of remounting the SDK.
  const latest = useRef({ amount, successTitle, successDescription });
  useEffect(() => {
    latest.current = { amount, successTitle, successDescription };
  }, [amount, successTitle, successDescription]);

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

          const { amount: paid, successTitle: title, successDescription: desc } =
            latest.current;
          toast({
            title,
            description:
              desc ?? `Your payment of $${paid.toFixed(2)} was received successfully.`,
          });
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
