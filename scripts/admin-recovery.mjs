#!/usr/bin/env node
// Admin recovery CLI — guarantees a platform super_admin can never be
// permanently locked out (lost authenticator / forgotten password / throttling).
//
// Usage:
//   node scripts/admin-recovery.mjs list
//   node scripts/admin-recovery.mjs disable-2fa <email> --confirm
//   node scripts/admin-recovery.mjs unlock <email>
//   NEW_PASSWORD='...' node scripts/admin-recovery.mjs reset-password <email> --confirm
//
// Never prints or logs secrets. Every mutation writes an AuditLog entry.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

// Load DATABASE_URL from .env when not provided by the environment.
if (!process.env.DATABASE_URL) {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL\s*=\s*"?([^"\n]+)"?/m);
    if (m) process.env.DATABASE_URL = m[1].trim();
  }
}
if (process.env.DATABASE_URL?.startsWith("file:./")) {
  process.env.DATABASE_URL = "file:" + path.resolve(process.cwd(), process.env.DATABASE_URL.slice(7));
}

const db = new PrismaClient();
const args = process.argv.slice(2);
const cmd = args[0];

function usage(code = 1) {
  console.error(`Admin recovery CLI (Botler / باتلر)
Commands:
  list
  disable-2fa <email> --confirm
  unlock <email>
  NEW_PASSWORD='<new password>' reset-password <email> --confirm`);
  process.exit(code);
}

async function audit(action, targetId, before, after) {
  await db.auditLog.create({
    data: {
      actorId: null,
      actorEmail: "cli:admin-recovery",
      actorRole: "system",
      action,
      targetType: "user",
      targetId,
      beforeJson: JSON.stringify(before || {}),
      afterJson: JSON.stringify(after || {}),
    },
  });
}

async function findAdmin(email) {
  const user = await db.user.findFirst({ where: { email: String(email || "").toLowerCase().trim(), role: "super_admin" } });
  if (!user) {
    console.error("Super admin not found for this email.");
    process.exit(1);
  }
  return user;
}

try {
  if (cmd === "list") {
    const admins = await db.user.findMany({
      where: { role: "super_admin" },
      select: { id: true, email: true, name: true, twoFactorEnabled: true, deletedAt: true, lastLoginAt: true, _count: { select: { recoveryCodes: true } } },
      orderBy: { email: "asc" },
    });
    for (const a of admins) {
      const remaining = await db.recoveryCode.count({ where: { userId: a.id, usedAt: null } });
      console.log(JSON.stringify({
        email: a.email, name: a.name, twoFactorEnabled: a.twoFactorEnabled,
        recoveryCodesTotal: a._count.recoveryCodes, recoveryCodesRemaining: remaining,
        disabled: !!a.deletedAt, lastLoginAt: a.lastLoginAt?.toISOString() || null,
      }));
    }
    process.exit(0);
  }

  if (cmd === "disable-2fa") {
    const email = args[1];
    const confirmed = args.includes("--confirm");
    if (!email || !confirmed) { console.error("Refusing to change 2FA without --confirm"); usage(); }
    const user = await findAdmin(email);
    const before = { twoFactorEnabled: user.twoFactorEnabled, recoveryCodes: await db.recoveryCode.count({ where: { userId: user.id } }) };
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorSecret: "", tokenVersion: { increment: 1 } } }),
      db.recoveryCode.deleteMany({ where: { userId: user.id } }),
      db.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      db.rateLimitBucket.deleteMany({}),
    ]);
    await audit("admin.cli_disable_2fa", user.id, before, { twoFactorEnabled: false, recoveryCodes: 0, sessionsRevoked: true });
    console.log(`2FA disabled for ${user.email}. On next login the admin must enroll a new authenticator and will receive new recovery codes.`);
    process.exit(0);
  }

  if (cmd === "unlock") {
    const email = args[1];
    if (!email) usage();
    const user = await findAdmin(email);
    const deleted = await db.rateLimitBucket.deleteMany({});
    await audit("admin.cli_unlock", user.id, { rateLimitBuckets: deleted.count }, { rateLimitBuckets: 0 });
    console.log(`Cleared ${deleted.count} rate-limit bucket(s) and unlocked login for ${user.email}.`);
    process.exit(0);
  }

  if (cmd === "reset-password") {
    const email = args[1];
    const confirmed = args.includes("--confirm");
    const newPassword = process.env.NEW_PASSWORD || "";
    if (!email || !confirmed || newPassword.length < 8) {
      console.error("Provide --confirm and NEW_PASSWORD env var (min 8 chars)."); usage();
    }
    const user = await findAdmin(email);
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
      db.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      db.rateLimitBucket.deleteMany({}),
    ]);
    await audit("admin.cli_reset_password", user.id, { tokenVersion: user.tokenVersion }, { tokenVersion: user.tokenVersion + 1, sessionsRevoked: true });
    console.log(`Password reset for ${user.email}; all sessions revoked. Use the new password to log in (2FA still required if enabled).`);
    process.exit(0);
  }

  usage();
} catch (e) {
  console.error("admin-recovery failed:", e?.message || String(e));
  process.exit(1);
} finally {
  await db.$disconnect().catch(() => {});
}
