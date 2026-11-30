export const config = { runtime: "edge" };

import { getPayPalConfig, getAccessToken } from "./_paypal.js";

// Shows only the start and end of the client ID (it is public anyway, since
// the browser loads it) so it can be compared with developer.paypal.com.
function maskId(id) {
  if (!id) return null;
  return id.length > 10 ? `${id.slice(0, 6)}…${id.slice(-4)}` : "(too short)";
}

export default async function handler() {
  const { mode, clientId, clientSecret } = getPayPalConfig();
  const configured = !!(clientId && clientSecret);
  const frontendClientId = process.env.VITE_PAYPAL_CLIENT_ID?.trim();

  let authOk = false;
  let reason = null;
  if (configured) {
    try {
      await getAccessToken();
      authOk = true;
    } catch (error) {
      reason = error?.reason ?? (error instanceof Error ? error.message : "unknown error");
    }
  }

  // Common paste mistakes in Vercel, checked without revealing the secret.
  const secretLooksQuoted = !!clientSecret && /^["']|["']$/.test(clientSecret);

  return Response.json({
    mode,
    configured,
    authOk,
    reason,
    clientId: maskId(clientId),
    frontendClientId: maskId(frontendClientId),
    clientIdMatchesFrontend: frontendClientId ? frontendClientId === clientId : null,
    secretLooksQuoted,
    hint: authOk
      ? "PayPal credentials are valid."
      : configured
        ? `Auth failed in ${mode} mode. PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET must both come from the same ${mode === "live" ? "Live" : "Sandbox"} app on developer.paypal.com.`
        : "Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in Vercel env vars.",
  });
}
