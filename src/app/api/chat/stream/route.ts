import { NextResponse } from "next/server";
import { POST as chatPost } from "../route";
import { readTextLimited, HttpError } from "@/lib/http";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";

const encoder = new TextEncoder();

// POST /api/chat/stream — Server-Sent Events variant of /api/chat used by the
// widget. Sends an immediate status event, then streams the reply in chunks
// and finishes with a `done` event containing the full ChatResponse.
export async function POST(req: Request) {
  try {
    const rl = await rateLimit(`chat-stream:${clientIp(req)}`, 120, 60_000);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSec);
    const raw = await readTextLimited(req, 32 * 1024);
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

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const send = (event: string, data: any) => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { closed = true; }
        };
        try {
          send("status", { phase: "thinking" });
          const inner = new Request("http://internal/api/chat", { method: "POST", headers, body: raw });
          const upstream = await chatPost(inner);
          if (!upstream.ok) {
            let body: any = null;
            try { body = await upstream.json(); } catch {}
            send("error", { status: upstream.status, body: body || { error: "خطای سرور در پردازش پیام" } });
            controller.close();
            closed = true;
            return;
          }
          const data: any = await upstream.json();
          const { reply, ...meta } = data;
          send("meta", meta);
          const chunks = String(reply || "").match(/[\s\S]{1,24}/g) || [""];
          for (const text of chunks) {
            send("delta", { text });
            await new Promise((r) => setTimeout(r, 10));
          }
          send("done", data);
        } catch (e: any) {
          console.error("[chat/stream] error", e);
          send("error", { status: 500, body: { error: "خطای سرور در پردازش پیام" } });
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
