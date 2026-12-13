
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq, asc } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";

import { db } from "@/lib/db";
import { collections, documents, chatMessages } from "@/lib/schema";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const maxDuration = 60;

// Verify that the signed-in user owns the document.
async function getOwnedDocument(documentId: string, userId: string) {
  const [document] = await db
    .select({
      id: documents.id,
      name: documents.name,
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

  return document;
}

// GET: Retrieve previous chat messages for a document.
export async function GET(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const documentId = searchParams.get("documentId");

    if (!documentId) {
      return NextResponse.json(
        { error: "Document ID is required." },
        { status: 400 }
      );
    }

    const document = await getOwnedDocument(documentId, userId);

    if (!document) {
      return NextResponse.json(
        { error: "Document not found or access denied." },
        { status: 404 }
      );
    }

    const messages = await db
      .select({
        id: chatMessages.id,
        role: chatMessages.role,
        content: chatMessages.content,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .where(eq(chatMessages.documentId, document.id))
      .orderBy(asc(chatMessages.createdAt));

    return NextResponse.json(
      {
        success: true,
        messages,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Chat history error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve chat history." },
      { status: 500 }
    );
  }
}

// POST: Ask a question using the selected PDF.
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
    const { documentId, question } = body;

    if (
      typeof documentId !== "string" ||
      typeof question !== "string" ||
      !question.trim()
    ) {
      return NextResponse.json(
        { error: "Document ID and question are required." },
        { status: 400 }
      );
    }

    if (question.length > 4000) {
      return NextResponse.json(
        { error: "Question must be under 4000 characters." },
        { status: 400 }
      );
    }

    const document = await getOwnedDocument(documentId, userId);

    if (!document) {
      return NextResponse.json(
        { error: "Document not found or access denied." },
        { status: 404 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    // Generate the question embedding.
    const embeddingResponse = await ai.models.embedContent({
      model: "gemini-embedding-001",
      contents: question.trim(),
      config: {
        taskType: "RETRIEVAL_QUERY",
        outputDimensionality: 768,
      },
    });

    const queryEmbedding =
      embeddingResponse.embeddings?.[0]?.values;

    if (!queryEmbedding || queryEmbedding.length !== 768) {
      throw new Error("Failed to generate question embedding.");
    }

    // Search the selected PDF.
    const { data: matches, error: searchError } =
      await supabaseAdmin.rpc("match_document_chunks", {
        query_embedding: `[${queryEmbedding.join(",")}]`,
        match_document_id: document.id,
        match_count: 5,
      });

    if (searchError) {
      console.error("Vector search error:", searchError);
      throw new Error("Failed to search document content.");
    }

    if (!matches || matches.length === 0) {
      return NextResponse.json(
        {
          error:
            "No processed content found. Please process this PDF first.",
        },
        { status: 404 }
      );
    }

    // Prepare document context.
    const context = matches
      .map(
        (
          match: {
            content: string;
            page_number: number | null;
          },
          index: number
        ) =>
          `Source ${index + 1} (Page ${match.page_number ?? "Unknown"}):\n${match.content}`
      )
      .join("\n\n");

    const prompt = `
You are Synapse Study, an AI study assistant.

Answer the student's question using ONLY the provided document excerpts.

Rules:
- Explain concepts clearly in student-friendly language.
- Do not invent information not present in the excerpts.
- If the excerpts do not contain the answer, say so.
- Cite relevant page numbers using [Page X].
- Use headings or bullet points when helpful.

DOCUMENT: ${document.name}

DOCUMENT EXCERPTS:
${context}

STUDENT QUESTION:
${question.trim()}
`;

    // Generate the answer.
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
    });

    const answer = response.text?.trim();

    if (!answer) {
      throw new Error("Gemini returned an empty answer.");
    }

    // Save the conversation in PostgreSQL.
    await db.insert(chatMessages).values({
      documentId: document.id,
      role: "user",
      content: question.trim(),
    });

    await db.insert(chatMessages).values({
      documentId: document.id,
      role: "assistant",
      content: answer,
    });

    return NextResponse.json({
      success: true,
      answer,
      sources: matches.map(
        (match: {
          page_number: number | null;
          similarity: number;
          content: string;
        }) => ({
          pageNumber: match.page_number,
          similarity: match.similarity,
          content: match.content,
        })
      ),
    });
  } catch (error) {
    console.error("AI chat error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate an answer.",
      },
      { status: 500 }
    );
  }
}
