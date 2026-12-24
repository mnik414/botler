import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { handleRouteError } from "@/lib/http";
import { applyVerifiedTrial } from "@/lib/accounts";
import { writeAudit } from "@/lib/audit";

// POST /api/admin/tenants/[id]/verify-email
// Manual email verification for a business owner (for installs without
// outbound email delivery). Mirrors the verify-email endpoint: marks the
// owner email verified and applies the configured verified-trial window.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const { id } = await params;
    const tenant = await db.tenant.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        users: {
          where: { role: "business_owner", deletedAt: null },
          select: { id: true, email: true, emailVerifiedAt: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!tenant) return NextResponse.json({ error: "کسب‌وکار یافت نشد" }, { status: 404 });
    if (!tenant.users.length) {
      return NextResponse.json({ error: "کاربر مالک برای این کسب‌وکار یافت نشد" }, { status: 400 });
    }

    const unverified = tenant.users.filter((u) => !u.emailVerifiedAt);
    if (!unverified.length) {
      return NextResponse.json({
        ok: true,
        alreadyVerified: true,
        verified: 0,
        message: "ایمیل مالک کسب‌وکار قبلاً تأیید شده است.",
      });
    }

    const now = new Date();
    const userIds = unverified.map((u) => u.id);
    await db.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { id: { in: userIds }, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      // Invalidate pending verification links for these users.
      await tx.verificationToken.updateMany({
        where: { userId: { in: userIds }, type: "verify_email", usedAt: null },
        data: { usedAt: now },
      });
    });

    await applyVerifiedTrial(id);
    await writeAudit({
      req,
      actor: auth,
      tenantId: id,
      action: "admin.tenant_email_verified",
      targetType: "tenant",
      targetId: id,
      before: { unverifiedUserIds: userIds },
      after: { verifiedUserIds: userIds, verifiedAt: now.toISOString(), mode: "manual_admin" },
    });

    return NextResponse.json({
      ok: true,
      verified: unverified.length,
      message: "ایمیل کسب‌وکار تأیید شد و دوره آزمایشی به‌روزرسانی شد.",
    });
  } catch (e) {
    return handleRouteError(e, "admin/tenants/verify-email");
  }
}
