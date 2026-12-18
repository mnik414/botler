import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { sendMail } from "@/lib/mailer";

// Admin-initiated password reset. Returns a one-time temporary password (never stored/logged).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const body = await parseJsonLimited<any>(req, 4096).catch(() => ({}));
    const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true, tenantId: true } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    const tempPassword = typeof body.password === "string" && body.password.length >= 8
      ? body.password
      : `Bt-${randomBytes(6).toString("base64url")}9`;
    const hash = await bcrypt.hash(tempPassword, 12);
    await db.user.update({ where: { id }, data: { passwordHash: hash, tokenVersion: { increment: 1 } } });
    await db.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit({ req, actor: auth, tenantId: user.tenantId, action: "admin.password_reset", targetType: "user", targetId: id });
    if (body.sendEmail) {
      await sendMail(user.email, "بازنشانی رمز عبور توسط مدیر پلتفرم", `رمز عبور موقت شما: ${tempPassword}\nلطفاً پس از ورود آن را تغییر دهید.`);
    }
    return NextResponse.json({ ok: true, temporaryPassword: tempPassword, message: "رمز عبور بازنشانی شد و همه نشست‌های کاربر باطل شدند." });
  } catch (e) {
    return handleRouteError(e, "admin/users/reset-password");
  }
}
