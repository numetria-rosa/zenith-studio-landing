import { splitBold, splitPrices } from "@/lib/zeen/inbox";

const prices = (text: string) => splitPrices(text).map((part, i) => (i % 2 ? <b key={i} className="text-mint-text">{part}</b> : part));

/** A message as the customer sees it: WhatsApp's *bold* is bold (not shown as asterisks), and prices stand out so the team
    can check them at a glance. */
export function WithPrices({ text }: { text: string }) {
  return <>{splitBold(text).map((part, i) => (i % 2 ? <b key={i}>{prices(part)}</b> : <span key={i}>{prices(part)}</span>))}</>;
}
