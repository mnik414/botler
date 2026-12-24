import { NextResponse } from "next/server";
import { POST as chatPost } from "../route";
import { readTextLimited, HttpError } from "@/lib/http";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";

const encoder = new TextEncoder();

// POST /api/chat/stream — Server-Sent Events variant of /api/chat used by the
// widget. Validation/auth/quota errors are returned with their real HTTP
// status (so the widget can refresh a stale session token or surface 429/503
// correctly). Successful answers are delivered as ordered SSE events:
// `status` → `meta` → `delta` chunks → `done` (full ChatResponse).
export async function POST(req: Request) {
  try {
    const rl = await rateLimit(`chat-stream:${clientIp(req)}`, 120, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
    const raw = await readTextLimited(req, 128 * 1024);
    if (!raw.trim()) return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });
    let parsed: any;
    try { parsed = JSON.parse(raw); } catch { return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 }); }
    if (!parsed || typeof parsed !== "object") return NextResponse.json({ error: "بدنه درخواست نامعتبر است" }, { status: 400 });

    const headers = new Headers();
    for (const k of ["content-type", "cookie", "x-csrf-token", "x-forwarded-for", "x-real-ip", "user-agent", "origin", "referer", "host"]) {
      const v = req.headers.get(k);
      if (v) headers.set(k, v);
    }
    headers.set("content-type", "application/json");

    const inner = new Request("http://internal/api/chat", { method: "POST", headers, body: raw });
    const upstream = await chatPost(inner);
    if (!upstream.ok) {
      // Propagate real error status/body (401 token refresh, 403, 429, 503…).
      const text = await upstream.text();
      return new NextResponse(text, {
        status: upstream.status,
        headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" },
      });
    }
    const data: any = await upstream.json();
    const { reply, ...meta } = data;

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const send = (event: string, payload: any) => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)); } catch { closed = true; }
        };
        try {
          send("meta", meta);
          const chunks = reply ? (String(reply).match(/[\s\S]{1,24}/g) || [String(reply)]) : [];
          for (const text of chunks) {
            send("delta", { text });
            await new Promise((r) => setTimeout(r, 10));
          }
          send("done", data);
        } finally {
          if (!closed) { try { controller.close(); } catch {} }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (e: any) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    return NextResponse.json({ error: "خطای سرور در پردازش پیام" }, { status: 500 });
  }
}
