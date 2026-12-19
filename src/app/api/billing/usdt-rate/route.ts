import { NextResponse } from "next/server";

// Deprecated: USDT/Tether pricing has been removed. Plans are priced manually
// in Toman by the admin. Legacy invoices keep their stored USDT fields for
// reading, but no live exchange-rate endpoint is called anymore.
export async function GET() {
  return NextResponse.json(
    { error: "پشتیبانی از قیمت‌گذاری تتر حذف شده است. مبالغ به‌صورت دستی به تومان/ریال تعیین می‌شوند.", code: "USDT_DEPRECATED" },
    { status: 410 }
  );
}

export async function POST() {
  return NextResponse.json({ error: "USDT pricing is deprecated", code: "USDT_DEPRECATED" }, { status: 410 });
}
