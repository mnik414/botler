import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isResponse, requireRole } from "@/lib/auth";
import { parseJsonLimited, handleRouteError } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export async function GET(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const announcements = await db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return NextResponse.json(announcements);
  } catch (e) {
    return handleRouteError(e, "admin/announcements GET");
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 16 * 1024);
    if (typeof body.title !== "string" || typeof body.body !== "string" || !body.title.trim() || !body.body.trim()) {
      return NextResponse.json({ error: "عنوان و متن اطلاعیه الزامی است" }, { status: 400 });
    }
    const audience = ["all", "owners", "admins"].includes(body.audience) ? body.audience : "all";
    const ann = await db.announcement.create({
      data: {
        title: body.title.trim().slice(0, 200),
        body: body.body.slice(0, 5000),
        audience,
        active: body.active !== false,
        startsAt: body.startsAt ? new Date(body.startsAt) : null,
        endsAt: body.endsAt ? new Date(body.endsAt) : null,
      },
    });
    await writeAudit({ req, actor: auth, action: "admin.announcement_created", targetType: "announcement", targetId: ann.id });
    return NextResponse.json(ann, { status: 201 });
  } catch (e) {
    return handleRouteError(e, "admin/announcements POST");
  }
}

export async function PATCH(req: Request) {
  try {
    const auth = await requireRole(req, ["super_admin"]);
    if (isResponse(auth)) return auth;
    const body = await parseJsonLimited<any>(req, 4096);
    if (typeof body.id !== "string") return NextResponse.json({ error: "id الزامی است" }, { status: 400 });
    const data: any = {};
    if (typeof body.active === "boolean") data.active = body.active;
    if (typeof body.title === "string") data.title = body.title.slice(0, 200);
    if (typeof body.body === "string") data.body = body.body.slice(0, 5000);
    if (["all", "owners", "admins"].includes(body.audience)) data.audience = body.audience;
    const ann = await db.announcement.update({ where: { id: body.id }, data });
    await writeAudit({ req, actor: auth, action: "admin.announcement_updated", targetType: "announcement", targetId: body.id, after: data });
    return NextResponse.json(ann);
  } catch (e) {
    return handleRouteError(e, "admin/announcements PATCH");
  }
}
