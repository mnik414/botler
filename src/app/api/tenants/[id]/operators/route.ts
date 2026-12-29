import { NextResponse } from "next/server";
import { parseJsonLimited } from "@/lib/http";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { writeAudit } from "@/lib/audit";
import { handleRouteError } from "@/lib/http";
import { isResponse, requireTenantOwner } from "@/lib/auth";
import { guardCount } from "@/lib/plan-guards";
import { normalizePhone } from "@/lib/ai-engine";
import { isPhoneAssignedToOtherUser } from "@/lib/sms-auth";

const ALLOWED_ROLES = ["operator", "business_owner"];

// List operators (and other users) for a tenant
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireTenantOwner(req, id);
  if (isResponse(auth)) return auth;

  const users = await db.user.findMany({
    where: { tenantId: auth.tenantId },
    select: { id: true, email: true, name: true, role: true, phone: true, createdAt: true, avatarUrl: true },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(users);
}

// Create a new operator (or business_owner) for a tenant
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireTenantOwner(req, id);
  if (isResponse(auth)) return auth;

  const body = await parseJsonLimited<any>(req, 64 * 1024).catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });
  }

  const { name, email, password, phone = "", role = "operator" } = body;
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string" || !name.trim() || !email.trim() || !password) {
    return NextResponse.json({ error: "name, email, password required" }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "ایمیل معتبر وارد کنید" }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "رمز عبور باید حداقل ۸ کاراکتر باشد" }, { status: 400 });
  }
  if (typeof role !== "string" || !ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ error: "نقش کاربر نامعتبر است" }, { status: 400 });
  }
  // Only super admins may create additional business owners
  if (role === "business_owner" && auth.user.role !== "super_admin") {
    return NextResponse.json({ error: "فقط مدیر پلتفرم می‌تواند مالک کسب‌وکار جدید بسازد" }, { status: 403 });
  }

  if (role === "operator") {
    const opCount = await db.user.count({ where: { tenantId: auth.tenantId, role: "operator", deletedAt: null } });
    const opGuard = await guardCount(auth.tenantId, "operatorsLimit", opCount);
    if (!opGuard.ok) return NextResponse.json({ error: opGuard.error, code: opGuard.code }, { status: 403 });
  }
  const normalizedEmail = email.toLowerCase().trim();
  const existing = await db.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
  if (existing) return NextResponse.json({ error: "این ایمیل قبلاً ثبت شده است" }, { status: 409 });
  let normalizedPhone = "";
  if (typeof phone === "string" && phone.trim()) {
    normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
    if (await isPhoneAssignedToOtherUser(normalizedPhone)) {
      return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await db.user.create({
    data: {
      name: name.trim().slice(0, 200),
      email: normalizedEmail,
      passwordHash,
      role,
      tenantId: auth.tenantId,
      phone: normalizedPhone,
      emailVerifiedAt: new Date(),
    },
    select: { id: true, email: true, name: true, role: true, phone: true, createdAt: true },
  });
  await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "owner.team_member_created", targetType: "user", targetId: user.id, after: { email: user.email, role: user.role } });
  return NextResponse.json(user, { status: 201 });
}

// Delete an operator
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireTenantOwner(req, id);
  if (isResponse(auth)) return auth;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "userId required" }, { status: 400 });

  const target = await db.user.findFirst({ where: { id: userId, tenantId: auth.tenantId } });
  if (!target) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (target.role === "business_owner") {
    if (auth.user.role !== "super_admin") {
      return NextResponse.json({ error: "حذف مالک کسب‌وکار فقط توسط مدیر پلتفرم امکان‌پذیر است" }, { status: 403 });
    }
    // Count + delete in one transaction so two concurrent requests cannot both
    // observe two owners and delete the last two.
    const removed = await db.$transaction(async (tx) => {
      const owners = await tx.user.count({ where: { tenantId: auth.tenantId, role: "business_owner" } });
      if (owners <= 1) return false;
      await tx.user.delete({ where: { id: userId } });
      return true;
    });
    if (!removed) return NextResponse.json({ error: "نمی‌توان آخرین صاحب کسب‌وکار را حذف کرد" }, { status: 400 });
    await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "owner.team_member_deleted", targetType: "user", targetId: userId, before: { email: target.email, role: target.role } });
    return NextResponse.json({ ok: true });
  }
  await db.user.delete({ where: { id: userId } });
  await writeAudit({ req, actor: auth, tenantId: auth.tenantId, action: "owner.team_member_deleted", targetType: "user", targetId: userId, before: { email: target.email, role: target.role } });
  return NextResponse.json({ ok: true });
}

// PATCH /api/tenants/[id]/operators — update role/name or reset password for a team member.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requireTenantOwner(req, id);
    if (isResponse(auth)) return auth;
    const body = await (await import("@/lib/http")).parseJsonLimited<any>(req, 16 * 1024);
    const { userId, name, role, password, phone } = body;
    if (typeof userId !== "string" || !userId) return NextResponse.json({ error: "userId الزامی است" }, { status: 400 });
    const target = await db.user.findFirst({ where: { id: userId, tenantId: auth.tenantId, deletedAt: null } });
    if (!target) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    const isAdmin = auth.user.role === "super_admin";
    if ((target.role === "business_owner" || role === "business_owner") && !isAdmin) {
      return NextResponse.json({ error: "تغییر حساب صاحب کسب‌وکار فقط توسط مدیر پلتفرم امکان‌پذیر است" }, { status: 403 });
    }
    const data: any = {};
    if (typeof name === "string" && name.trim()) data.name = name.trim().slice(0, 200);
    if (typeof role === "string") {
      if (!ALLOWED_ROLES.includes(role)) return NextResponse.json({ error: "نقش نامعتبر است" }, { status: 400 });
      if (role !== target.role) {
        if (target.role === "business_owner") {
          const owners = await db.user.count({ where: { tenantId: auth.tenantId, role: "business_owner", deletedAt: null } });
          if (owners <= 1) return NextResponse.json({ error: "نمی‌توان نقش آخرین صاحب کسب‌وکار را تغییر داد" }, { status: 400 });
        }
        data.role = role;
        data.tokenVersion = { increment: 1 };
      }
    }
    if (typeof password === "string" && password) {
      if (password.length < 8) return NextResponse.json({ error: "رمز عبور باید حداقل ۸ کاراکتر باشد" }, { status: 400 });
      data.passwordHash = await bcrypt.hash(password, 12);
      data.tokenVersion = { increment: 1 };
    }
    if (phone !== undefined) {
      if (phone !== null && typeof phone !== "string") return NextResponse.json({ error: "شماره موبایل نامعتبر است" }, { status: 400 });
      const normalizedPhone = typeof phone === "string" && phone.trim() ? normalizePhone(phone) : "";
      if (typeof phone === "string" && phone.trim() && !normalizedPhone) {
        return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
      }
      if (normalizedPhone && (await isPhoneAssignedToOtherUser(normalizedPhone, userId))) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است" }, { status: 409 });
      }
      data.phone = normalizedPhone;
    }
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    if (data.tokenVersion) {
      await db.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    const updated = await db.user.update({
      where: { id: userId },
      data,
      select: { id: true, email: true, name: true, role: true, phone: true, createdAt: true },
    });
    await writeAudit({
      req, actor: auth, tenantId: auth.tenantId,
      action: "owner.team_member_updated", targetType: "user", targetId: userId,
      before: { name: target.name, role: target.role }, after: { name: updated.name, role: updated.role, passwordReset: !!data.passwordHash },
    });
    return NextResponse.json(updated);
  } catch (e: any) {
    if (e instanceof (await import("@/lib/http")).HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    return (await import("@/lib/http")).handleRouteError(e, "operators PATCH");
  }
}
