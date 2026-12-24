// Hybrid RAG retrieval: Persian-normalized BM25 + per-tenant DB embeddings
// (cosine similarity) fused with reciprocal-rank fusion, calibrated relevance
// threshold and cache invalidation. Vector DB can replace the embedding table
// behind this interface later.
import { db } from "@/lib/db";
import { normalizePersian, tokenize, buildChunks, cosineSimilarity, expandFinglish } from "@/lib/text";
import { getPlatformSettings } from "@/lib/config";
import { resolveEmbeddingProvider } from "@/lib/ai-providers";
import { getEmbeddings } from "@/lib/llm-providers";
import { logger } from "@/lib/logger";
import type { KnowledgeChunk, RagResult, RagSource } from "@/lib/types";

export const MIN_RELEVANCE_DEFAULT = 0.18;

interface CachedChunk {
  itemId: string;
  title: string;
  question: string;
  type: string;
  chunkIndex: number;
  text: string;
  keywords: string[];
  embedding: number[] | null;
  embeddingModel: string;
}

interface TenantCacheEntry {
  at: number;
  chunks: CachedChunk[];
  retrievalMode: "hybrid" | "lexical";
}
const CACHE_TTL_MS = 30_000;
const cache = new Map<string, TenantCacheEntry>();

export function invalidateKnowledgeCache(tenantId?: string): void {
  if (!tenantId) cache.clear();
  else cache.delete(tenantId);
}

async function loadChunks(tenantId: string): Promise<TenantCacheEntry> {
  const cached = cache.get(tenantId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached;

  const items = await db.knowledgeItem.findMany({
    where: { tenantId, status: { in: ["ready", "succeeded"] } },
    select: { id: true, title: true, content: true, question: true, type: true, chunksJson: true },
  });
  const embeddings = await db.knowledgeEmbedding.findMany({
    where: { tenantId },
    select: { knowledgeItemId: true, chunkIndex: true, vectorJson: true, model: true },
  });
  const embMap = new Map<string, { vector: number[]; model: string }>();
  for (const e of embeddings) {
    try {
      const vec = JSON.parse(e.vectorJson);
      if (Array.isArray(vec) && vec.length) embMap.set(`${e.knowledgeItemId}:${e.chunkIndex}`, { vector: vec, model: e.model });
    } catch {}
  }

  const chunks: CachedChunk[] = [];
  for (const item of items) {
    let parsed: KnowledgeChunk[] = [];
    try {
      const raw = JSON.parse(item.chunksJson || "[]");
      if (Array.isArray(raw)) parsed = raw;
    } catch {}
    if (!parsed.length && item.content) parsed = buildChunks(item.content, item.question || undefined) as any;
    parsed.forEach((c, idx) => {
      const index = typeof (c as any).index === "number" ? (c as any).index : idx;
      // Always re-derive searchable tokens from the current title/question/text.
      // Older seeded rows stored only a handful of question keywords, which made
      // natural paraphrases miss the retrieval gate and return the same refusal.
      const meta = `${item.title || ""} ${item.question || ""}`;
      const derived = tokenize(`${meta} ${c.text} ${expandFinglish(meta)}`);
      const stored = Array.isArray(c.keywords) ? c.keywords.flatMap((k) => tokenize(String(k))) : [];
      const keywords = Array.from(new Set([...derived, ...stored]));
      const emb = embMap.get(`${item.id}:${index}`);
      chunks.push({
        itemId: item.id,
        title: item.question || item.title,
        question: item.question,
        type: item.type,
        chunkIndex: index,
        text: c.text,
        keywords,
        embedding: emb?.vector || null,
        embeddingModel: emb?.model || "",
      });
    });
  }
  const hasEmbeddings = chunks.some((c) => c.embedding && c.embedding.length);
  const entry: TenantCacheEntry = { at: Date.now(), chunks, retrievalMode: hasEmbeddings ? "hybrid" : "lexical" };
  cache.set(tenantId, entry);
  if (cache.size > 500) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  return entry;
}

export async function embedQueryIfConfigured(tenantId: string, query: string): Promise<number[] | null> {
  try {
    const entry = await loadChunks(tenantId);
    if (entry.retrievalMode !== "hybrid") return null;
    const provider = await resolveEmbeddingProvider();
    if (!provider) return null;
    const [vec] = await getEmbeddings(provider, [query]);
    return Array.isArray(vec) && vec.length ? vec : null;
  } catch (e: any) {
    logger.warn("query embedding failed — lexical fallback", { tenantId, error: e?.message });
    return null;
  }
}

export async function getRetrievalMode(tenantId: string): Promise<"hybrid" | "lexical"> {
  const entry = await loadChunks(tenantId);
  return entry.retrievalMode;
}

// Persian colloquial → formal/domain synonym expansion. Lexical retrieval alone
// misses common paraphrases like «چیکار میتونی بکنی؟» or «چطور عضو بشم؟» and
// wrongly triggers the no-source refusal for on-topic questions.
const QUERY_SYNONYMS: Record<string, string[]> = {
  "چیکار": ["امکانات", "قابلیت", "کاری"],
  "چیکارا": ["امکانات", "قابلیت", "کاری"],
  "میتونی": ["امکانات", "قابلیت"],
  "میتوانی": ["امکانات", "قابلیت"],
  "بلدی": ["امکانات", "قابلیت"],
  "توانایی": ["امکانات", "قابلیت"],
  "کارایی": ["امکانات", "قابلیت", "کاری"],
  "کارهایی": ["امکانات", "قابلیت", "کاری"],
  "خدمات": ["خدمات", "امکانات"],
  "خدماتی": ["خدمات", "امکانات"],
  "خدماتتون": ["خدمات", "امکانات"],
  "عضو": ["ثبتنام", "ساخت"],
  "عضویت": ["ثبتنام", "ساخت"],
  "بشم": ["ثبتنام", "ساخت"],
  "ثبتنام": ["ثبتنام", "ساخت"],
  "نصب": ["قرار", "اتصال", "ویجت"],
  "اضافه": ["قرار", "اتصال"],
  "کمک": ["امکانات", "قابلیت", "کاری"],
  "چنده": ["چقدر"],
};

function tokenCouldMatch(t: string, vocab: Set<string>): boolean {
  if (vocab.has(t)) return true;
  if (t.length <= 2) return false;
  for (const k of vocab) {
    if (k.length > 2 && (k.startsWith(t) || t.startsWith(k) || k.endsWith(t) || k.includes(t))) return true;
  }
  return false;
}

function expandQueryTokens(tokens: string[], vocab: Set<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (t: string) => { if (t && !seen.has(t)) { seen.add(t); out.push(t); } };
  for (const t of tokens) {
    const inVocab = vocab.has(t);
    if (inVocab) push(t);
    const syn = QUERY_SYNONYMS[t];
    const matchedSyn = syn ? syn.map((s) => normalizePersian(s)).filter((s) => vocab.has(s)) : [];
    for (const s of matchedSyn) push(s);
    // Keep unknown tokens only when they can match a vocabulary term
    // (exact, prefix/suffix, or synonym). Conversational filler like «ارائه
    // میدید» must not dilute coverage; purely off-topic queries stay empty.
    if (!inVocab && !matchedSyn.length && tokenCouldMatch(t, vocab)) push(t);
  }
  return out;
}

export interface RetrieveOptions {
  topK?: number;
  threshold?: number;
  queryEmbedding?: number[] | null;
}

export async function retrieveHybrid(tenantId: string, query: string, opts: RetrieveOptions = {}): Promise<RagResult & { retrievalMode: "hybrid" | "lexical"; relevance: number }> {
  const settings = await getPlatformSettings();
  const threshold = opts.threshold ?? settings.retrievalThreshold ?? MIN_RELEVANCE_DEFAULT;
  const topK = opts.topK ?? 3;
  const finglishHints = expandFinglish(query);
  const queryTokens = tokenize(finglishHints ? `${query} ${finglishHints}` : query);
  if (!queryTokens.length) {
    const entry = await loadChunks(tenantId);
    return { sources: [], context: "", topScore: 0, retrievalMode: entry.retrievalMode, relevance: 0 };
  }
  const entry = await loadChunks(tenantId);
  if (!entry.chunks.length) {
    return { sources: [], context: "", topScore: 0, retrievalMode: entry.retrievalMode, relevance: 0 };
  }

  // BM25 statistics across tenant chunks
  const N = entry.chunks.length;
  const avgdl = entry.chunks.reduce((s, c) => s + Math.max(1, c.keywords.length), 0) / N || 1;
  const df = new Map<string, number>();
  for (const c of entry.chunks) {
    for (const k of new Set(c.keywords)) df.set(k, (df.get(k) || 0) + 1);
  }
  const vocab = new Set<string>();
  for (const c of entry.chunks) for (const k of c.keywords) vocab.add(k);
  const uniqueQuery = expandQueryTokens(queryTokens, vocab);
  if (!uniqueQuery.length) {
    return { sources: [], context: "", topScore: 0, retrievalMode: entry.retrievalMode, relevance: 0 };
  }
  const idf = (t: string) => Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
  const totalQueryWeight = uniqueQuery.reduce((s, t) => s + idf(t), 0) || 1;

  let queryEmbedding = opts.queryEmbedding ?? null;
  if (!queryEmbedding && entry.retrievalMode === "hybrid") {
    queryEmbedding = await embedQueryIfConfigured(tenantId, query);
  }

  interface Scored { chunk: CachedChunk; lexical: number; semantic: number | null; bm25: number; relevance: number }
  const scored: Scored[] = [];
  const k1 = 1.5, b = 0.75;
  for (const c of entry.chunks) {
    const tf = new Map<string, number>();
    for (const k of c.keywords) tf.set(k, (tf.get(k) || 0) + 1);
    let bm25 = 0;
    let coveredWeight = 0;
    for (const t of uniqueQuery) {
      const f = tf.get(t) || 0;
      if (f > 0) {
        const w = idf(t);
        coveredWeight += w * Math.min(1, 0.65 + 0.35 * Math.log(1 + f));
        bm25 += w * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (c.keywords.length / avgdl))));
      } else {
        // partial match (plural/suffix or ZWNJ compound like ثبت‌نام ↔ ثبت نام)
        // with lower weight
        const partial = c.keywords.some((k) =>
          k.length > 2 && t.length > 2 && (k.startsWith(t) || t.startsWith(k) || k.endsWith(t) || k.includes(t))
        );
        if (partial) {
          const w = idf(t);
          coveredWeight += w * 0.45;
          bm25 += w * 0.45;
        }
      }
    }
    const lexical = Math.min(1, coveredWeight / totalQueryWeight);
    let semantic: number | null = null;
    if (queryEmbedding && c.embedding && c.embedding.length === queryEmbedding.length) {
      semantic = Math.max(0, cosineSimilarity(queryEmbedding, c.embedding));
    }
    if (lexical <= 0 && (semantic === null || semantic < 0.2)) continue;
    const relevance = semantic !== null
      ? Math.min(1, 0.58 * semantic + 0.42 * lexical)
      : lexical;
    scored.push({ chunk: c, lexical, semantic, bm25, relevance });
  }

  if (!scored.length) {
    return { sources: [], context: "", topScore: 0, retrievalMode: entry.retrievalMode, relevance: 0 };
  }

  // Reciprocal-rank fusion over lexical (bm25) and semantic rankings, then threshold on calibrated relevance.
  const byBm25 = [...scored].sort((a, b) => b.bm25 - a.bm25);
  const bm25Rank = new Map(byBm25.map((s, i) => [s, i + 1]));
  const semRank = new Map<Scored, number>();
  if (queryEmbedding) {
    const bySem = [...scored].filter((s) => s.semantic !== null).sort((a, b) => (b.semantic || 0) - (a.semantic || 0));
    bySem.forEach((s, i) => semRank.set(s, i + 1));
  }
  const ranked = scored
    .map((s) => ({
      ...s,
      rrf: 1 / (60 + (bm25Rank.get(s) || 999)) + (semRank.has(s) ? 1 / (60 + (semRank.get(s) || 999)) : 0) + s.relevance * 0.01,
    }))
    .sort((a, b) => b.rrf - a.rrf);

  // Best chunk per knowledge item (prevents one document filling all slots).
  const bestPerItem = new Map<string, Scored>();
  for (const s of ranked) {
    if (!bestPerItem.has(s.chunk.itemId)) bestPerItem.set(s.chunk.itemId, s);
  }
  // Owner-curated knowledge (FAQ / text) always outranks crawled website copy
  // when both are relevant. The base relevance still gates threshold/confidence.
  const authority = (type: string) => (type === "faq" ? 1.12 : type === "page" ? 0.96 : type === "website" ? 0.9 : 1.04);
  const selected = Array.from(bestPerItem.values())
    .filter((s) => s.relevance >= threshold)
    .sort((a, b) => b.relevance * authority(b.chunk.type) - a.relevance * authority(a.chunk.type))
    .slice(0, topK);
  // Owner-curated knowledge (FAQ / manual text) is always ordered before
  // page snapshots and crawled website content in the model context.
  const precedence = (type: string) => (type === "website" ? 2 : type === "page" ? 1 : 0);
  const passing = [...selected].sort((a, b) => {
    const aw = precedence(a.chunk.type);
    const bw = precedence(b.chunk.type);
    if (aw !== bw) return aw - bw;
    return b.relevance * authority(b.chunk.type) - a.relevance * authority(a.chunk.type);
  });

  const topRelevance = selected[0]?.relevance ?? 0;
  const sourceLabel = (type: string) => type === "website" ? "وب‌سایت خزش‌شده — اولویت پایین‌تر" : type === "page" ? "بخش صفحه وب — مشاهده کاربر" : type === "faq" ? "سوال متداول — منبع رسمی" : "دانش دستی — منبع رسمی";
  const context = passing
    .map((s, i) => `[${i + 1}] (${sourceLabel(s.chunk.type)}) ${s.chunk.title}\n${s.chunk.text.slice(0, 1400)}`)
    .join("\n\n")
    .slice(0, 6000);

  const sources: RagSource[] = passing.map((s) => ({
    id: s.chunk.itemId,
    title: s.chunk.title,
    snippet: s.chunk.text.slice(0, 240),
    score: Number(s.relevance.toFixed(3)),
  }));

  return {
    sources,
    context,
    topScore: Number(topRelevance.toFixed(3)),
    retrievalMode: entry.retrievalMode,
    relevance: topRelevance,
  };
}

export async function retrieve(tenantId: string, query: string, topK = 3): Promise<RagResult> {
  const r = await retrieveHybrid(tenantId, query, { topK });
  return { sources: r.sources, context: r.context, topScore: r.topScore };
}

// Generate and persist embeddings for a knowledge item's chunks. Returns count.
export async function embedKnowledgeItem(tenantId: string, itemId: string, chunks: Array<{ text: string; keywords?: string[]; index?: number }>): Promise<{ embedded: number; model: string }> {
  const provider = await resolveEmbeddingProvider();
  if (!provider) return { embedded: 0, model: "" };
  try {
    const vectors = await getEmbeddings(provider, chunks.map((c) => c.text));
    if (!vectors.length) return { embedded: 0, model: provider.model };
    await db.knowledgeEmbedding.deleteMany({ where: { knowledgeItemId: itemId } });
    let count = 0;
    for (let i = 0; i < chunks.length && i < vectors.length; i++) {
      const vec = vectors[i];
      if (!Array.isArray(vec) || !vec.length) continue;
      const index = typeof chunks[i].index === "number" ? (chunks[i].index as number) : i;
      await db.knowledgeEmbedding.upsert({
        where: { knowledgeItemId_chunkIndex: { knowledgeItemId: itemId, chunkIndex: index } },
        create: { tenantId, knowledgeItemId: itemId, chunkIndex: index, model: provider.model, dims: vec.length, vectorJson: JSON.stringify(vec) },
        update: { model: provider.model, dims: vec.length, vectorJson: JSON.stringify(vec) },
      });
      count++;
    }
    invalidateKnowledgeCache(tenantId);
    return { embedded: count, model: provider.model };
  } catch (e: any) {
    logger.warn("embedding generation failed — item remains lexically searchable", { tenantId, itemId, error: e?.message });
    return { embedded: 0, model: provider.model };
  }
}
