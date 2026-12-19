// Shared HTTP helpers: bounded body reading before parsing, JSON errors, request IDs.
import { NextResponse } from "next/server";
import { redactError } from "@/lib/redact";

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function jsonError(status: number, error: string, extra: Record<string, any> = {}): NextResponse {
  return NextResponse.json({ error, ...extra }, { status });
}

export function requestId(req: Request): string {
  return req.headers.get("x-request-id") || cryptoRandom();
}

export function cryptoRandom(): string {
  // global crypto is available in Node 18+ and Edge
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function readBodyLimited(req: Request, maxBytes: number): Promise<Buffer> {
  const cl = req.headers.get("content-length");
  if (cl !== null) {
    const n = Number(cl);
    if (Number.isFinite(n) && n > maxBytes) throw new HttpError(413, "حجم بدنه درخواست بیش از حد مجاز است");
  }
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        throw new HttpError(413, "حجم بدنه درخواست بیش از حد مجاز است");
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

export async function readTextLimited(req: Request, maxBytes: number): Promise<string> {
  const buf = await readBodyLimited(req, maxBytes);
  return buf.toString("utf8");
}

export async function parseJsonLimited<T = any>(req: Request, maxBytes = 64 * 1024): Promise<T> {
  const text = await readTextLimited(req, maxBytes);
  if (!text.trim()) throw new HttpError(400, "بدنه درخواست خالی است");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, "بدنه درخواست نامعتبر است");
  }
}

export async function readFormLimited(req: Request, maxBytes: number): Promise<FormData> {
  const body = await readBodyLimited(req, maxBytes);
  const ct = req.headers.get("content-type") || "";
  try {
    const wrapped = new Request("http://local/upload", {
      method: "POST",
      headers: { "content-type": ct },
      body: new Uint8Array(body),
    });
    return await wrapped.formData();
  } catch {
    throw new HttpError(400, "فرم آپلود نامعتبر است");
  }
}

export function withRequestId(res: NextResponse, id: string): NextResponse {
  res.headers.set("x-request-id", id);
  return res;
}

export function handleRouteError(e: any, tag: string): NextResponse {
  if (e instanceof HttpError) return jsonError(e.status, e.message, e.code ? { code: e.code } : {});
  // Redact query secrets (e.g. webhook keys) before writing to stdout/stderr.
  console.error(`[${tag}] unexpected error`, redactError(e));
  return jsonError(500, "خطای سرور");
}

export function parseCsvList(raw: string | null | undefined): string[] {
  return String(raw || "")
    .split(/[\n,]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
