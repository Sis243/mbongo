import type { Metadata } from "next";
import "./peage.css";
export const metadata: Metadata = {
  title: "MBONGO · Péage",
  description: "Espace métier Péage MBONGO",
  robots: { index: false, follow: false },
};
export default function TollLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="toll-app">{children}</div>;
}
