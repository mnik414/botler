import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { applyVerifiedTrial } from "@/lib/accounts";

const ROLES = ["super_admin", "business_owner", "operator", "end_user"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    const existing = await db.user.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    if (typeof body.newPassword === "string") {
      return NextResponse.json({ error: "تغییر رمز کاربران توسط مدیر پلتفرم مجاز نیست" }, { status: 403 });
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
    if (Object.keys(data).length === 0) return NextResponse.json({ error: "تغییری ارسال نشد" }, { status: 400 });
    if (data.tokenVersion || data.deletedAt !== undefined) {
      await db.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    const updated = await db.user.update({
      where: { id },
      data,
      select: { id: true, email: true, name: true, role: true, tenantId: true, emailVerifiedAt: true, twoFactorEnabled: true, deletedAt: true },
    });
    if (body.verifyEmail === true && existing.role === "business_owner" && existing.tenantId && !existing.emailVerifiedAt) {
      await applyVerifiedTrial(existing.tenantId);
    }
    await writeAudit({
      req, actor: auth, tenantId: updated.tenantId,
      action: body.deleted === true ? "admin.user_suspended" : "admin.user_updated",
      targetType: "user", targetId: id,
      before: { role: existing.role, tenantId: existing.tenantId, deletedAt: existing.deletedAt, emailVerifiedAt: existing.emailVerifiedAt },
      after: { role: updated.role, tenantId: updated.tenantId, deletedAt: updated.deletedAt, emailVerifiedAt: updated.emailVerifiedAt },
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
