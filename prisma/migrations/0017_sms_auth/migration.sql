-- Phone-based login verification (Kavenegar SMS OTP).
ALTER TABLE "User" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "phoneVerifiedAt" DATETIME;
CREATE INDEX "User_phone_idx" ON "User"("phone");

CREATE TABLE "SmsOtpChallenge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" DATETIME,
    "ip" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SmsOtpChallenge_userId_idx" ON "SmsOtpChallenge"("userId");
CREATE INDEX "SmsOtpChallenge_phone_createdAt_idx" ON "SmsOtpChallenge"("phone", "createdAt");
CREATE INDEX "SmsOtpChallenge_expiresAt_idx" ON "SmsOtpChallenge"("expiresAt");
