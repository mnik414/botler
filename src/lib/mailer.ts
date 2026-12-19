// Pluggable mailer: SMTP via SMTP_URL, otherwise DB OutboxEmail + console fallback.
// Dependency-free SMTP client (PLAIN/LOGIN over plain/STARTTLS/TLS).
import net from "node:net";
import tls from "node:tls";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getSiteUrl, readRuntimeEnv } from "@/lib/branding";

export interface MailResult {
  delivered: boolean;
  fallback: boolean;
  error?: string;
}

function parseSmtpUrl(raw: string) {
  const u = new URL(raw);
  const secure = u.protocol === "smtps:" || u.port === "465";
  return {
    host: u.hostname,
    port: Number(u.port || (secure ? 465 : 587)),
    secure,
    user: decodeURIComponent(u.username || ""),
    pass: decodeURIComponent(u.password || ""),
    from: u.searchParams.get("from") || u.username ? `${decodeURIComponent(u.username || "noreply")}@${u.hostname}` : `noreply@${u.hostname}`,
    rejectUnauthorized: u.searchParams.get("insecure") !== "1",
  };
}

function smtpSend(opts: {
  host: string; port: number; secure: boolean; user: string; pass: string; from: string; rejectUnauthorized: boolean;
  to: string; subject: string; body: string;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    let socket: net.Socket = opts.secure
      ? tls.connect({ host: opts.host, port: opts.port, rejectUnauthorized: opts.rejectUnauthorized })
      : net.connect({ host: opts.host, port: opts.port });
    let buffer = "";
    let step = 0;
    const expect: RegExp[] = [];
    const actions: (() => void)[] = [];
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("SMTP timeout"));
    }, 15000);

    const finish = (err?: Error) => {
      clearTimeout(timer);
      try { socket.write("QUIT\r\n"); socket.end(); } catch {}
      if (err) reject(err);
      else resolve();
    };

    const sendLine = (line: string) => socket.write(line + "\r\n");
    const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

    function handleResponse(codeLine: string) {
      const code = Number(codeLine.slice(0, 3));
      if (code >= 400) return finish(new Error(`SMTP error: ${codeLine.slice(0, 200)}`));
      if (code === 220 && step === 0) {
        step++;
        sendLine("EHLO botler.local");
        return;
      }
      if (code === 250 && step === 1) {
        step++;
        // Require TLS upgrade on plain connections if server offers STARTTLS.
        if (!opts.secure && /STARTTLS/i.test(buffer)) {
          sendLine("STARTTLS");
        } else {
          authOrFrom();
        }
        return;
      }
      if (code === 220 && step === 2) {
        // TLS upgraded
        socket = tls.connect({ socket: socket as any, servername: opts.host, rejectUnauthorized: opts.rejectUnauthorized });
        socket.on("data", onData);
        socket.on("error", (e) => finish(e));
        buffer = "";
        step++;
        sendLine("EHLO botler.local");
        return;
      }
      if (code === 250 && step === 3) {
        step++;
        authOrFrom();
        return;
      }
      if (code === 235) { // auth ok
        sendLine(`MAIL FROM:<${opts.from}>`);
        return;
      }
      if (code === 250) {
        if (/^250.*MAIL FROM/i.test(codeLine) || buffer.includes("MAIL FROM")) {
          // fallthrough handled by step counter below
        }
      }
      // Simple state machine after auth/from
      handleFlow(codeLine);
    }

    let flowState = "boot";
    function authOrFrom() {
      flowState = "auth";
      if (opts.user) {
        if (/LOGIN/i.test(buffer)) {
          sendLine("AUTH LOGIN");
          flowState = "auth_user";
        } else {
          sendLine(`AUTH PLAIN ${b64(`\0${opts.user}\0${opts.pass}`)}`);
          flowState = "auth_wait";
        }
      } else {
        sendLine(`MAIL FROM:<${opts.from}>`);
        flowState = "mail_from";
      }
    }
    function handleFlow(codeLine: string) {
      const code = Number(codeLine.slice(0, 3));
      if (flowState === "auth_user" && code === 334) {
        sendLine(b64(opts.user));
        flowState = "auth_pass";
      } else if (flowState === "auth_pass" && code === 334) {
        sendLine(b64(opts.pass));
        flowState = "auth_wait";
      } else if (flowState === "auth_wait" && code === 235) {
        sendLine(`MAIL FROM:<${opts.from}>`);
        flowState = "mail_from";
      } else if (flowState === "mail_from" && code === 250) {
        sendLine(`RCPT TO:<${opts.to}>`);
        flowState = "rcpt";
      } else if (flowState === "rcpt" && (code === 250 || code === 251)) {
        sendLine("DATA");
        flowState = "data";
      } else if (flowState === "data" && code === 354) {
        const headers = [
          `From: <${opts.from}>`,
          `To: <${opts.to}>`,
          `Subject: =?UTF-8?B?${b64(opts.subject)}?=`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=UTF-8",
          "Content-Transfer-Encoding: 8bit",
        ].join("\r\n");
        const body = opts.body.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
        socket.write(`${headers}\r\n\r\n${body}\r\n.\r\n`);
        flowState = "data_done";
      } else if (flowState === "data_done" && code === 250) {
        finish();
      }
    }

    function onData(chunk: Buffer) {
      buffer += chunk.toString("utf8");
      let idx: number;
      while ((idx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, "");
        buffer = buffer.slice(idx + 1);
        // Multi-line responses have '-' at position 3; accumulate until final line.
        if (line.length >= 4 && line[3] === "-") continue;
        handleResponse(line);
        if (flowState === "auth_wait" || flowState === "mail_from" || flowState === "rcpt" || flowState === "data" || flowState === "data_done" || flowState === "auth_user" || flowState === "auth_pass") {
          handleFlow(line);
        }
      }
    }

    socket.on("data", onData);
    socket.on("error", (e) => finish(e));
    socket.on("close", () => {});
  });
}

function escapeHeader(s: string): string {
  return s.replace(/[\r\n]+/g, " ").slice(0, 300);
}

export async function sendMail(to: string, subject: string, body: string): Promise<MailResult> {
  const safeTo = String(to || "").trim().toLowerCase().slice(0, 200);
  const safeSubject = escapeHeader(subject || "");
  const safeBody = String(body || "").slice(0, 10000);
  if (!safeTo) return { delivered: false, fallback: false, error: "no recipient" };

  const smtpUrl = process.env.SMTP_URL || "";
  if (smtpUrl) {
    try {
      const cfg = parseSmtpUrl(smtpUrl);
      const from = cfg.from || `noreply@${cfg.host}`;
      await smtpSend({ ...cfg, from, to: safeTo, subject: safeSubject, body: safeBody });
      return { delivered: true, fallback: false };
    } catch (e: any) {
      logger.error("smtp delivery failed — storing in outbox", { to: safeTo, error: e?.message });
    }
  }
  // Dev/test fallback: persist to outbox (never silently dropped) + log link presence.
  try {
    await db.outboxEmail.create({ data: { to: safeTo, subject: safeSubject, body: safeBody } });
  } catch (e) {
    logger.error("outbox write failed", { error: String(e) });
  }
  if (process.env.NODE_ENV === "production" && !smtpUrl) {
    logger.warn("SMTP_URL is not configured — emails are stored in OutboxEmail only", { to: safeTo });
  } else {
    logger.info("mail stored in dev outbox", { to: safeTo, subject: safeSubject });
  }
  return { delivered: false, fallback: true };
}

export function appBaseUrl(req?: Request): string {
  const configured = readRuntimeEnv("NEXT_PUBLIC_SITE_URL") || readRuntimeEnv("NEXT_PUBLIC_BASE_URL") || "";
  if (configured) return (configured.startsWith("http") ? configured : `https://${configured}`).replace(/\/$/, "");
  if (req && (process.env.NODE_ENV !== "production" || process.env.TRUST_PROXY_HOST === "1")) {
    const host = req.headers.get("host");
    if (host) return `${host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https"}://${host}`;
  }
  return process.env.NODE_ENV === "production" ? getSiteUrl() : "http://localhost:3000";
}
