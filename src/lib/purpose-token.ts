// Short-lived purpose-bound tokens (2FA setup / agent challenges).
import { SignJWT, jwtVerify } from "jose";
import { getJwtSecret } from "@/lib/auth";

export async function signPurposeToken(purpose: string, userId: string, minutes = 10): Promise<string> {
  return new SignJWT({ purpose, sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${minutes}m`)
    .sign(getJwtSecret());
}

export async function verifyPurposeToken(token: string, purpose: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.purpose !== purpose || typeof payload.sub !== "string") return null;
    return payload.sub;
  } catch {
    return null;
  }
}
