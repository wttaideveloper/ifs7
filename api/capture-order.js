export const config = { runtime: "edge" };

import { getAccessToken } from "./_paypal.js";

async function capturePayPalOrder(orderID) {
  const { accessToken, apiBase } = await getAccessToken();
  const response = await fetch(
    `${apiBase}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    },
  );

  // Pass PayPal's own status and body through, even on failure, so the client
  // can tell a declined card (INSTRUMENT_DECLINED → retry) from other errors.
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("PayPal capture failed:", JSON.stringify(data));
  }
  return { status: response.status, data };
}

export default async function handler(request) {
  if (request.method !== "POST") {
    return Response.json({ message: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = await request.json();
    const orderID = body?.orderID;

    if (!orderID) {
      return Response.json({ message: "Order ID is required" }, { status: 400 });
    }

    const { status, data } = await capturePayPalOrder(orderID);
    return Response.json(data, { status });
  } catch (error) {
    console.error("PayPal capture-order error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to capture PayPal payment";
    const status = message.includes("not configured") ? 503 : 500;
    return Response.json({ message }, { status });
  }
}
