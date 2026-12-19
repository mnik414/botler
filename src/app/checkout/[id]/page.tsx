import type { Metadata } from "next";
import { CheckoutView } from "@/components/dashboard/checkout";

export const metadata: Metadata = {
  title: "پرداخت فاکتور",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CheckoutView invoiceId={id} />;
}
