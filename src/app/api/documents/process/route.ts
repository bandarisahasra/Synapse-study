
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

import { db } from "@/lib/db";
import { collections, documents, documentChunks } from "@/lib/schema";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const BUCKET_NAME = "study-documents";
const EMBEDDING_MODEL = "gemini-embedding-001";
const EMBEDDING_DIMENSIONS = 768;
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 150;

function splitText(text: string) {
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);

    if (end < text.length) {
      const breakPoint = text.lastIndexOf(" ", end);
      if (breakPoint > start + CHUNK_SIZE * 0.6) {
        end = breakPoint;
      }
    }

    const chunk = text.slice(start, end).trim();

    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;

    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }

  return chunks;
}

async function generateEmbedding(
  ai: GoogleGenAI,
  content: string
): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: content,
    config: {
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  });

  const values = response.embeddings?.[0]?.values;

  if (!values || values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error("Gemini returned an invalid embedding.");
  }

  return values;
}

export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is missing." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const documentId = body.documentId;

    if (typeof documentId !== "string" || !documentId.trim()) {
      return NextResponse.json(
        { error: "A valid document ID is required." },
        { status: 400 }
      );
    }

    const [document] = await db
      .select({
        id: documents.id,
        name: documents.name,
        fileUrl: documents.fileUrl,
      })
      .from(documents)
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(
        and(
          eq(documents.id, documentId),
          eq(collections.userId, userId)
        )
      )
      .limit(1);

    if (!document) {
      return NextResponse.json(
        { error: "Document not found or access denied." },
        { status: 404 }
      );
    }

    if (!document.fileUrl) {
      return NextResponse.json(
        { error: "The document has no stored PDF file." },
        { status: 400 }
      );
    }

    const { data: pdfFile, error: downloadError } =
      await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .download(document.fileUrl);

    if (downloadError || !pdfFile) {
      throw new Error(
        downloadError?.message || "Could not download PDF."
      );
    }

    const pdfBuffer = Buffer.from(
      await pdfFile.arrayBuffer()
    );

    // Configure the local PDF.js worker.
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.join(
        process.cwd(),
        "node_modules",
        "pdfjs-dist",
        "legacy",
        "build",
        "pdf.worker.mjs"
      )
    ).href;

    // Load the PDF.
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });

    const pdf = await loadingTask.promise;

    // Extract text page by page.
    const extractedPages: {
      pageNumber: number;
      text: string;
    }[] = [];

    for (
      let pageNumber = 1;
      pageNumber <= pdf.numPages;
      pageNumber++
    ) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();

      const pageText = content.items
        .map((item) => {
          if ("str" in item) return item.str;
          return "";
        })
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (pageText) {
        extractedPages.push({
          pageNumber,
          text: pageText,
        });
      }
    }

    if (extractedPages.length === 0) {
      return NextResponse.json(
        {
          error:
            "No readable text found. This PDF may contain scanned images and require OCR.",
        },
        { status: 422 }
      );
    }

    // Split extracted text into chunks.
    const chunks = extractedPages.flatMap((page) =>
      splitText(page.text).map((content) => ({
        content,
        pageNumber: page.pageNumber,
      }))
    );

    // Generate Gemini embeddings.
    const ai = new GoogleGenAI({ apiKey });

    const processedChunks: {
      documentId: string;
      content: string;
      pageNumber: number;
      embedding: number[];
    }[] = [];

    for (const chunk of chunks) {
      const embedding = await generateEmbedding(
        ai,
        chunk.content
      );

      processedChunks.push({
        documentId: document.id,
        content: chunk.content,
        pageNumber: chunk.pageNumber,
        embedding,
      });
    }

    // Save chunks only after all embeddings succeed.
    await db.transaction(async (tx) => {
      await tx
        .delete(documentChunks)
        .where(eq(documentChunks.documentId, document.id));

      for (let i = 0; i < processedChunks.length; i += 50) {
        await tx
          .insert(documentChunks)
          .values(processedChunks.slice(i, i + 50));
      }
    });

    return NextResponse.json({
      success: true,
      message: "PDF processed successfully.",
      documentId: document.id,
      documentName: document.name,
      totalPages: pdf.numPages,
      extractedPages: extractedPages.length,
      totalChunks: processedChunks.length,
    });
  } catch (error) {
    console.error("PDF processing error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to process PDF.",
      },
      { status: 500 }
    );
  }
}
