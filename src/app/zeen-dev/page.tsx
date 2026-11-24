import { notFound } from "next/navigation";
import { Gallery } from "./Gallery";

export const metadata = { title: "Zeen travel foundation (development only)", robots: { index: false, follow: false } };

/** A page that shows every Zeen travel building block in each state, for checking against the design. Development only: it does not exist in production. */
export default function ZeenDevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
