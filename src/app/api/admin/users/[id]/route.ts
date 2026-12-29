import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { applyVerifiedTrial } from "@/lib/accounts";
import { normalizePhone } from "@/lib/ai-engine";
import { isPhoneAssignedToOtherUser } from "@/lib/sms-auth";

const ROLES = ["super_admin", "business_owner", "operator", "end_user"];
const BUSINESS_ROLES = ["business_owner", "operator"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });

    // Superadmin can reset a business user's password on their request and
    // can set a missing phone number once (never overwrite an existing one).
    let passwordReset = false;
    let phoneSet = false;
    const canManageBusinessLogin = BUSINESS_ROLES.includes(existing.role);
    if (body.newPassword !== undefined) {
      if (typeof body.newPassword !== "string" || !body.newPassword) {
        return NextResponse.json({ error: "رمز عبور جدید نامعتبر است" }, { status: 400 });
      }
      if (!canManageBusinessLogin) {
        return NextResponse.json({ error: "تغییر رمز مدیران سیستم و کاربران غیرکسب‌وکار از این مسیر مجاز نیست" }, { status: 403 });
      }
      if (body.newPassword.length < 8 || body.newPassword.length > 128) {
        return NextResponse.json({ error: "رمز عبور جدید باید بین ۸ تا ۱۲۸ کاراکتر باشد" }, { status: 400 });
      }
      passwordReset = true;
    }

    let normalizedNewPhone = "";
    if (body.phone !== undefined) {
      if (!canManageBusinessLogin) {
        return NextResponse.json({ error: "تنظیم شماره موبایل فقط برای کاربران کسب‌وکار مجاز است" }, { status: 403 });
      }
      const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (rawPhone) {
        if ((existing.phone || "").trim()) {
          return NextResponse.json({ error: "شماره موبایل این کاربر قبلاً ثبت شده است و قابل تغییر نیست" }, { status: 409 });
        }
        normalizedNewPhone = normalizePhone(rawPhone);
        if (!normalizedNewPhone) {
          return NextResponse.json({ error: "شماره موبایل معتبر ایران وارد کنید" }, { status: 400 });
        }
        if (await isPhoneAssignedToOtherUser(normalizedNewPhone, existing.id)) {
          return NextResponse.json({ error: "این شماره موبایل قبلاً برای حساب دیگری ثبت شده است" }, { status: 409 });
        }
        phoneSet = true;
      }
    }
    if (typeof body.role === "string" && (body.role !== "super_admin" || existing.role !== "super_admin")) {
      return NextResponse.json({ error: "تغییر نقش کاربران کسب‌وکار توسط مدیر پلتفرم مجاز نیست" }, { status: 403 });
    }
    if (body.tenantId !== undefined && body.tenantId !== null && body.tenantId !== "") {
      return NextResponse.json({ error: "انتساب کاربر به کسب‌وکار از پنل مدیر پلتفرم مجاز نیست" }, { status: 403 });
    }
    if (body.tenantId !== undefined && existing.role !== "super_admin") {
      return NextResponse.json({ error: "تغییر کسب‌وکار کاربران کسب‌وکار مجاز نیست" }, { status: 403 });
    }
    const data: any = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 200);
    if (typeof body.role === "string") {
      if (!ROLES.includes(body.role)) return NextResponse.json({ error: "نقش نامعتبر است" }, { status: 400 });
      data.role = body.role;
      data.tokenVersion = { increment: 1 };
    }
    if (body.tenantId !== undefined) {
      data.tenantId = null;
    }
    if (body.deleted === true) { data.deletedAt = new Date(); data.tokenVersion = { increment: 1 }; }
    if (body.deleted === false) data.deletedAt = null;
    if (body.verifyEmail === true) {
      data.emailVerifiedAt = new Date();
    }
    if (passwordReset) {
      const bcrypt = (await import("bcryptjs")).default;
      data.passwordHash = await bcrypt.hash(body.newPassword, 12);
      data.tokenVersion = { increment: 1 };
    }
    if (phoneSet) {
      data.phone = normalizedNewPhone;
      data.phoneVerifiedAt = null;
    }
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    if (data.tokenVersion || data.deletedAt !== undefined) {
      await db.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    const updated = await db.user.update({
      where: { id },
      data,
      select: { id: true, email: true, name: true, role: true, tenantId: true, phone: true, phoneVerifiedAt: true, emailVerifiedAt: true, twoFactorEnabled: true, deletedAt: true },
    });
    if (body.verifyEmail === true && existing.role === "business_owner" && existing.tenantId && !existing.emailVerifiedAt) {
      await applyVerifiedTrial(existing.tenantId);
    }
    await writeAudit({
      req, actor: auth, tenantId: updated.tenantId,
      action: body.deleted === true
        ? "admin.user_suspended"
        : passwordReset
          ? "admin.user_password_reset"
          : phoneSet
            ? "admin.user_phone_set"
            : "admin.user_updated",
      targetType: "user", targetId: id,
      before: { role: existing.role, tenantId: existing.tenantId, deletedAt: existing.deletedAt, emailVerifiedAt: existing.emailVerifiedAt, phoneSet: !!(existing.phone || "").trim() },
      after: { role: updated.role, tenantId: updated.tenantId, deletedAt: updated.deletedAt, emailVerifiedAt: updated.emailVerifiedAt, phoneSet: !!(updated.phone || "").trim(), passwordReset, sessionsRevoked: passwordReset },
    });
    return NextResponse.json(updated);
  } catch (e) {
    return handleRouteError(e, "admin/users/[id]");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    if (id === auth.id) return NextResponse.json({ error: "نمی‌توانید حساب خود را حذف کنید" }, { status: 400 });
    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    await db.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await db.user.update({ where: { id }, data: { deletedAt: new Date(), tokenVersion: { increment: 1 } } });
    await writeAudit({ req, actor: auth, tenantId: existing.tenantId, action: "admin.user_soft_deleted", targetType: "user", targetId: id, before: { deletedAt: existing.deletedAt }, after: { deletedAt: new Date().toISOString() } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleRouteError(e, "admin/users/[id] DELETE");
  }
}
