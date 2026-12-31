import "server-only";

/** Passes a saved lead on to LEAD_WEBHOOK_URL, if set. Never throws: the lead is already stored. */
export async function sendLead(lead: { id: string } & Record<string, unknown>) {
  const url = process.env.LEAD_WEBHOOK_URL;
  if (!url) return;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "lead.created", lead }),
      // A redirect could carry a buyer's details somewhere unexpected.
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error(`Lead ${lead.id} not accepted by the webhook: ${response.status}`);
  } catch (error) {
    console.error(`Lead ${lead.id} not sent to the webhook: ${(error as Error).name}`);
  }
}
