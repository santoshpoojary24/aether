import { checkRateLimit } from "@/lib/security/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { extractDocumentText, chunkText } from "@/lib/rag/parser";
import { generateEmbedding } from "@/lib/rag/embeddings";
import { logEvent } from "@/lib/observability/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const IS_VERCEL = Boolean(process.env.VERCEL);
const MAX_SIZE_BYTES = IS_VERCEL ? 4 * 1024 * 1024 : 25 * 1024 * 1024; // 4 MB on Vercel Serverless, 25 MB locally

export async function POST(req: NextRequest) {
  const __rlIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const __rlRes = await checkRateLimit(__rlIp, "upload");
  if (!__rlRes.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded. Please try again shortly." }, { status: 429 });
  }
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const projectId = (formData.get("projectId") as string | null) || null;
    const conversationId = (formData.get("conversationId") as string | null) || null;
    const incognito = formData.get("incognito") === "true";

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: IS_VERCEL ? "File exceeds 4 MB Vercel upload limit." : "File exceeds 25 MB limit." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const inferredMimeByExt: Record<string, string> = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      gif: "image/gif",
    };
    const resolvedMime =
      file.type && file.type !== "application/octet-stream"
        ? file.type
        : inferredMimeByExt[ext] || file.type || "application/octet-stream";
    const isImage = resolvedMime.startsWith("image/");

    // Extract text for PDF, DOCX, XLSX, CSV, TXT, MD, and code files
    const extractedText = isImage
      ? ""
      : await extractDocumentText(buffer, resolvedMime, file.name);

    const supabase = await createServerSupabase();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;

    let storagePath: string | undefined;
    let signedUrl: string | undefined;
    let documentId: string | undefined;
    let chunkCount = 0;

    // Persist to private Supabase Storage + pgvector RAG when authenticated & not incognito
    if (supabase && user && !incognito) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      storagePath = `${user.id}/${Date.now()}-${safeName}`;

      const { error: uploadErr } = await supabase.storage
        .from("attachments")
        .upload(storagePath, buffer, { contentType: resolvedMime, upsert: false });

      if (!uploadErr) {
        const { data: signed } = await supabase.storage
          .from("attachments")
          .createSignedUrl(storagePath, 3600);
        signedUrl = signed?.signedUrl;
      }

      if (extractedText) {
        const chunks = chunkText(extractedText);
        const { data: docRow } = await supabase
          .from("documents")
          .insert({
            user_id: user.id,
            project_id: projectId,
            conversation_id: conversationId,
            file_name: file.name,
            mime_type: file.type || "application/octet-stream",
            size_bytes: file.size,
            storage_path: storagePath ?? "inline",
            chunk_count: chunks.length,
          })
          .select("id")
          .single();

        documentId = docRow?.id;

        if (documentId && chunks.length > 0) {
          const maxChunks = Math.min(chunks.length, 40);
          const chunkRows: Array<{
            document_id: string;
            user_id: string;
            project_id: string | null;
            conversation_id: string | null;
            chunk_index: number;
            content: string;
            embedding: number[];
          }> = [];

          for (let start = 0; start < maxChunks; start += 5) {
            const slice = chunks.slice(start, Math.min(start + 5, maxChunks));
            const embeddings = await Promise.all(slice.map((c) => generateEmbedding(c)));
            embeddings.forEach((embedding, offset) => {
              if (embedding) {
                chunkRows.push({
                  document_id: documentId!,
                  user_id: user.id,
                  project_id: projectId,
                  conversation_id: conversationId,
                  chunk_index: start + offset,
                  content: slice[offset],
                  embedding,
                });
              }
            });
          }
          if (chunkRows.length > 0) {
            await supabase.from("document_chunks").insert(chunkRows);
            chunkCount = chunkRows.length;
          }
        }
      }
    }

    return NextResponse.json({
      id: documentId ?? crypto.randomUUID(),
      name: file.name,
      mimeType: resolvedMime,
      sizeBytes: file.size,
      storagePath,
      signedUrl,
      documentId,
      indexedChunks: chunkCount,
      extractedText: extractedText.slice(0, 24000),
      base64Data: isImage
        ? `data:${resolvedMime};base64,${buffer.toString("base64")}`
        : undefined,
    });
  } catch (err) {
    logEvent("error", "file_upload_failed", { error: String(err) });
    return NextResponse.json(
      { error: "Failed to parse or store file" },
      { status: 500 }
    );
  }
}
