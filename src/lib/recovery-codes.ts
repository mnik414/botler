// Two-factor authentication recovery codes.
// Codes are single-use, high-entropy, stored only as SHA-256 hashes, and
// never logged. Used when an admin or owner loses access to their authenticator.
import { createHash, randomInt } from "node:crypto";
import { db } from "@/lib/db";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars, no ambiguous 0/O/1/I
export const RECOVERY_CODE_COUNT = 8;

export function normalizeRecoveryCode(code: string): string {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return createHash("sha256").update(`botler-recovery:${normalized}`).digest("hex");
}

export function formatRecoveryCode(raw: string): string {
  const n = normalizeRecoveryCode(raw);
  return n.length === 8 ? `${n.slice(0, 4)}-${n.slice(4)}` : n;
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  while (out.length < count) {
    let raw = "";
    for (let i = 0; i < 8; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
    if (seen.has(raw)) continue;
    seen.add(raw);
    out.push(formatRecoveryCode(raw));
  }
  return out;
}

// Replaces all existing recovery codes for a user and returns the plaintext
// codes ONCE (never stored in plaintext). Audit logging is done by callers.
export async function issueRecoveryCodes(userId: string, count = RECOVERY_CODE_COUNT): Promise<string[]> {
  const codes = generateRecoveryCodes(count);
  await db.$transaction([
    db.recoveryCode.deleteMany({ where: { userId } }),
    db.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })),
    }),
  ]);
  return codes;
}

export async function remainingRecoveryCodes(userId: string): Promise<number> {
  return db.recoveryCode.count({ where: { userId, usedAt: null } }).catch(() => 0);
}

// Single-use consumption. Returns true when a matching unused code existed.
export async function consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== 8) return false;
  const hash = hashRecoveryCode(code);
  const row = await db.recoveryCode.findFirst({ where: { userId, codeHash: hash, usedAt: null } });
  if (!row) return false;
  // Atomic single-use: only one concurrent request can claim the same code.
  const updated = await db.recoveryCode.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return updated.count === 1;
}
