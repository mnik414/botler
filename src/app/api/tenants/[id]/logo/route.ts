import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { readFormLimited, handleRouteError } from "@/lib/http";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";

const MAX_LOGO_BYTES = 800 * 1024;

function detectImage(buf: Buffer): string | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const limit = await rateLimit(`logo-upload:${clientIp(req)}`, 20, 10 * 60_000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSec);
    const auth = await requireTenantOwner(req, id);
    if (isResponse(auth)) return auth;
    const form = await readFormLimited(req, MAX_LOGO_BYTES + 64 * 1024);
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "فایلی انتخاب نشده است" }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "فایل خالی است" }, { status: 400 });
    if (file.size > MAX_LOGO_BYTES) return NextResponse.json({ error: "حداکثر حجم لوگو ۸۰۰ کیلوبایت است" }, { status: 413 });
    const buf = Buffer.from(await file.arrayBuffer());
    const mime = detectImage(buf);
    if (!mime) return NextResponse.json({ error: "فقط تصاویر PNG، JPEG یا WebP مجاز هستند" }, { status: 400 });
    const logoUrl = `data:${mime};base64,${buf.toString("base64")}`;
    await db.tenant.update({ where: { id }, data: { logoUrl } });
    await writeAudit({ req, actor: auth, tenantId: id, action: "owner.logo_uploaded", targetType: "tenant", targetId: id, after: { bytes: buf.length, mime } });
    return NextResponse.json({ ok: true, logoUrl });
  } catch (e) {
    return handleRouteError(e, "tenants/logo");
  }
}
