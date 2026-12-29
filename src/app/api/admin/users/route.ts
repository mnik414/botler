import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parsePagination } from "@/lib/pagination";
import { handleRouteError } from "@/lib/http";
import { effectiveTenantStatus } from "@/lib/tenant-status";
import { normalizePhone } from "@/lib/ai-engine";
import { isPhoneAssignedToOtherUser } from "@/lib/sms-auth";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().slice(0, 100);
    const role = searchParams.get("role") || "";
    const tenantId = searchParams.get("tenantId") || "";
    const includeDeleted = searchParams.get("includeDeleted") === "1";
    const { limit, offset } = parsePagination(searchParams, { limit: 100, max: 500 });
    const where: any = {};
    if (!includeDeleted) where.deletedAt = null;
    if (role && role !== "all") where.role = role;
    if (tenantId) where.tenantId = tenantId;
    if (q) where.OR = [{ name: { contains: q } }, { email: { contains: q } }];
    const [users, total] = await Promise.all([
      db.user.findMany({
        where,
        select: {
          id: true, email: true, name: true, role: true, tenantId: true, avatarUrl: true, phone: true, phoneVerifiedAt: true,
          emailVerifiedAt: true, twoFactorEnabled: true, deletedAt: true, lastLoginAt: true, createdAt: true,
          tenant: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } },
          _count: { select: { sessions: true } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      db.user.count({ where }),
    ]);
    return NextResponse.json({ users, total });
  } catch (e) {
    return handleRouteError(e, "admin/users");
  }
}

// POST /api/admin/users — create a user (admin only)
export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { parseJsonLimited } = await import("@/lib/http");
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const { email, name, password, phone = "", role = "super_admin", tenantId = null } = body;
    if (typeof email !== "string" || typeof name !== "string" || typeof password !== "string" || !email.trim() || !name.trim() || password.length < 8) {
      return NextResponse.json({ error: "ایمیل، نام و رمز عبور (حداقل ۸ کاراکتر) الزامی است" }, { status: 400 });
    }
    if (role !== "super_admin" || (tenantId !== null && tenantId !== undefined && tenantId !== "")) {
      return NextResponse.json(
        { error: "مدیر پلتفرم فقط می‌تواند مدیر سیستم بسازد؛ حساب‌های کسب‌وکار از مسیر ثبت‌نام یا پنل خود کسب‌وکار ساخته می‌شوند" },
        { status: 403 },
      );
    }
    const normalized = email.toLowerCase().trim();
    const exists = await db.user.findUnique({ where: { email: normalized }, select: { id: true } });
    if (exists) return NextResponse.json({ error: "این ایمیل قبلاً ثبت شده است" }, { status: 409 });
    let normalizedPhone = "";
    if (typeof phone === "string" && phone.trim()) {
      normalizedPhone = normalizePhone(phone);
      if (!normalizedPhone) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
      if (await isPhoneAssignedToOtherUser(normalizedPhone)) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
      }
    }
    const bcrypt = (await import("bcryptjs")).default;
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await db.user.create({
      data: { email: normalized, name: name.trim().slice(0, 200), passwordHash, role: "super_admin", tenantId: null, phone: normalizedPhone, emailVerifiedAt: new Date() },
      select: { id: true, email: true, name: true, role: true, tenantId: true, phone: true, createdAt: true },
    });
    const { writeAudit } = await import("@/lib/audit");
    await writeAudit({ req, actor: auth, tenantId: null, action: "admin.user_created", targetType: "user", targetId: user.id, after: { email: user.email, role: user.role, tenantId: user.tenantId } });
    return NextResponse.json(user, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "admin/users POST");
  }
}
