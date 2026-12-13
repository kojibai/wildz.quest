import { ReceizHttpError } from "@receiz/sdk";

// Receiz refuses this registration before it calls the card provider. A lost
// response, in contrast, must leave the saved order in recovery.
export function rejectedCheckoutOrigin(error: unknown) {
  if (!(error instanceof ReceizHttpError) || error.status !== 400) return false;
  const body = error.payload as {ok?: unknown; error?: unknown} | null;
  return body?.ok === false && body.error === "payments_invalid_embed_origin";
}
