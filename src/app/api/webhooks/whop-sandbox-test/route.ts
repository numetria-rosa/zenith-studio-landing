/* TEMPORARY, delete after the Whop sandbox trial test (first charge 2026-12-05). The sandbox webhook posts here only so Whop sees a
   200 and does not switch the webhook off after 72 hours of failures. It reads and stores nothing: the payloads are read in Whop's
   own delivery log. Nothing here acts on an event, so it needs no signature check. */
export const POST = () => new Response("ok");
