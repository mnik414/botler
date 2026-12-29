// Minimal S3-compatible client using AWS Signature Version 4 (no external SDK).
// Supports path-style and virtual-hosted endpoints so AWS S3, Arvan, Liara,
// MinIO and other S3-compatible object stores work from admin settings.
import { createHash, createHmac } from "node:crypto";

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  prefix: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export interface S3ObjectInfo {
  key: string;
  lastModified: string;
  size: number;
}

export class S3Error extends Error {
  status: number;
  code: string;
  constructor(message: string, opts: { status?: number; code?: string } = {}) {
    super(message);
    this.name = "S3Error";
    this.status = opts.status || 0;
    this.code = opts.code || "S3_ERROR";
  }
}

function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

// RFC 3986 encoding required by SigV4 (encodeURIComponent leaves !'()*).
export function rfc3986Encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function encodeS3KeyPath(key: string): string {
  return String(key || "")
    .split("/")
    .map((seg) => rfc3986Encode(seg))
    .join("/");
}

function canonicalQuery(query: Record<string, string>): string {
  return Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [rfc3986Encode(k), rfc3986Encode(String(v))] as const)
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
}

export function buildS3RequestUrl(
  cfg: Pick<S3Config, "endpoint" | "region" | "bucket" | "forcePathStyle">,
  key: string,
  query: Record<string, string> = {},
): { url: string; host: string; canonicalUri: string; canonicalQuery: string } {
  const rawEndpoint = (cfg.endpoint || `https://s3.${cfg.region}.amazonaws.com`).replace(/\/+$/, "");
  const u = new URL(rawEndpoint);
  const basePath = u.pathname.replace(/\/+$/, "");
  let path: string;
  if (cfg.forcePathStyle) {
    path = `${basePath}/${rfc3986Encode(cfg.bucket)}${key ? `/${encodeS3KeyPath(key)}` : ""}`;
  } else {
    u.hostname = `${cfg.bucket}.${u.hostname}`;
    path = `${basePath}${key ? `/${encodeS3KeyPath(key)}` : "/"}`;
  }
  const canonicalUri = path.startsWith("/") ? path : `/${path}`;
  const cq = canonicalQuery(query);
  u.pathname = canonicalUri;
  u.search = cq ? `?${cq}` : "";
  return { url: u.toString(), host: u.host, canonicalUri, canonicalQuery: cq };
}

export interface SignedS3HeadersInput {
  method: string;
  cfg: Pick<S3Config, "endpoint" | "region" | "bucket" | "forcePathStyle" | "accessKeyId" | "secretAccessKey">;
  key: string;
  query?: Record<string, string>;
  body?: Buffer | string;
  contentType?: string;
  now?: Date;
}

export function buildSignedS3Request(input: SignedS3HeadersInput): {
  url: string;
  headers: Record<string, string>;
  payloadHash: string;
} {
  const method = input.method.toUpperCase();
  const bodyBuf = input.body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body, "utf8");
  const payloadHash = sha256Hex(bodyBuf);
  const now = input.now || new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const dateStamp = amzDate.slice(0, 8);
  const { url, host, canonicalUri, canonicalQuery } = buildS3RequestUrl(input.cfg, input.key, input.query || {});

  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (input.contentType) headers["content-type"] = input.contentType;

  const sortedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderNames.map((k) => `${k}:${String(headers[k]).trim().replace(/\s+/g, " ")}\n`).join("");
  const signedHeaders = sortedHeaderNames.join(";");
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${input.cfg.region || "us-east-1"}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = hmac(`AWS4${input.cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, input.cfg.region || "us-east-1");
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${input.cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  // fetch uses the signed host; keep header names lowercase except standard ones.
  const outHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (k === "host") continue;
    outHeaders[k === "content-type" ? "Content-Type" : k] = v;
  }
  return { url, headers: outHeaders, payloadHash };
}

function xmlDecode(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

async function s3Fetch(
  cfg: S3Config,
  method: string,
  key: string,
  opts: { query?: Record<string, string>; body?: Buffer | string; contentType?: string; timeoutMs?: number } = {},
): Promise<{ status: number; text: string }> {
  if (!cfg.bucket) throw new S3Error("نام باکت S3 تنظیم نشده است", { code: "S3_NOT_CONFIGURED" });
  if (!cfg.accessKeyId || !cfg.secretAccessKey) throw new S3Error("کلیدهای دسترسی S3 تنظیم نشده است", { code: "S3_NOT_CONFIGURED" });
  const req = buildSignedS3Request({
    method,
    cfg,
    key,
    query: opts.query,
    body: opts.body,
    contentType: opts.contentType,
  });
  let res: Response;
  try {
    res = await fetch(req.url, {
      method,
      headers: req.headers,
      body: opts.body !== undefined ? new Uint8Array(Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body)) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
    });
  } catch (e: any) {
    throw new S3Error(`خطای شبکه در اتصال به S3: ${e?.message || String(e)}`, { code: "S3_NETWORK" });
  }
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    const safe = text.replace(/\s+/g, " ").slice(0, 300);
    let code = `S3_HTTP_${res.status}`;
    const codeMatch = text.match(/<Code>([^<]+)<\/Code>/);
    if (codeMatch) code = codeMatch[1].slice(0, 80);
    const msgMatch = text.match(/<Message>([^<]+)<\/Message>/);
    const msg = msgMatch ? xmlDecode(msgMatch[1]).slice(0, 200) : safe || res.statusText;
    throw new S3Error(`S3 (${res.status}${codeMatch ? ` ${code}` : ""}): ${msg}`, { status: res.status, code });
  }
  return { status: res.status, text };
}

export async function putS3Object(cfg: S3Config, key: string, body: Buffer, contentType = "application/octet-stream"): Promise<void> {
  await s3Fetch(cfg, "PUT", key, { body, contentType, timeoutMs: 120_000 });
}

export async function deleteS3Object(cfg: S3Config, key: string): Promise<void> {
  await s3Fetch(cfg, "DELETE", key, { timeoutMs: 30_000 });
}

export async function listS3Objects(cfg: S3Config, prefix: string): Promise<S3ObjectInfo[]> {
  const out: S3ObjectInfo[] = [];
  let token = "";
  for (let page = 0; page < 20; page++) {
    const query: Record<string, string> = { "list-type": "2", prefix, "max-keys": "1000" };
    if (token) query["continuation-token"] = token;
    const { text } = await s3Fetch(cfg, "GET", "", { query, timeoutMs: 30_000 });
    const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g;
    let m: RegExpExecArray | null;
    while ((m = contentsRe.exec(text))) {
      const block = m[1];
      const keyM = block.match(/<Key>([\s\S]*?)<\/Key>/);
      if (!keyM) continue;
      const lmM = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/);
      const sizeM = block.match(/<Size>(\d+)<\/Size>/);
      out.push({
        key: xmlDecode(keyM[1]),
        lastModified: lmM ? xmlDecode(lmM[1]) : "",
        size: sizeM ? Number(sizeM[1]) || 0 : 0,
      });
    }
    const truncated = /<IsTruncated>true<\/IsTruncated>/i.test(text);
    const nextM = text.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
    if (!truncated || !nextM) break;
    token = xmlDecode(nextM[1]);
  }
  return out;
}

export async function testS3Connection(cfg: S3Config): Promise<{ ok: true }> {
  const key = `${cfg.prefix || ""}.botler-connection-test-${Date.now()}`;
  await putS3Object(cfg, key, Buffer.from("botler s3 connection test", "utf8"), "text/plain; charset=utf-8");
  await deleteS3Object(cfg, key).catch(() => {});
  return { ok: true };
}
