/* Whop's v1 webhooks come in two shapes. Endpoints made before 2026-11-20 (our production one) send objects: payment.plan,
   payment.membership, payment.user.email. Newer endpoints ("api_version_date": "2026-11-20", seen in the sandbox on 2026-12-05) send
   flat ids instead: variant_id (the plan id), membership_id, product_id, user_id and customer_email, and membership events carry no
   email at all. The handlers read the object shape, so this fills it in from the flat fields and leaves an old payload untouched. */

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" ? (v as Obj) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function withLegacyFields<T>(data: T): T {
  const d = obj(data);
  if (!d) return data;
  const planId = str(d.variant_id) ?? str(obj((d.line_items as unknown[] | undefined)?.[0])?.variant_id);
  const user = obj(d.user);
  const userId = str(user?.id) ?? str(d.user_id);
  const email = str(user?.email) ?? str(d.customer_email);
  return {
    ...d,
    plan: d.plan ?? (planId ? { id: planId } : null),
    // A payment names its membership in membership_id; a membership event is itself the membership, so it has no such field.
    membership: d.membership ?? (str(d.membership_id) ? { id: d.membership_id } : null),
    product: d.product ?? (str(d.product_id) ? { id: d.product_id } : null),
    user: userId || email ? { ...user, id: userId, email } : d.user,
  } as T;
}
