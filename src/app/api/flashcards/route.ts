
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq, asc } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  documentChunks,
  flashcards,
} from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 60;

// Check whether the signed-in user owns the document.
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

// GET: Retrieve previously generated flashcards.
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

    const savedFlashcards = await db
      .select()
      .from(flashcards)
      .where(eq(flashcards.documentId, document.id))
      .orderBy(asc(flashcards.createdAt));

    return NextResponse.json({
      success: true,
      flashcards: savedFlashcards,
    });
  } catch (error) {
    console.error("Get flashcards error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve flashcards." },
      { status: 500 }
    );
  }
}

// POST: Generate and save flashcards from the selected PDF.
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
    const { documentId } = body;

    const cardCount =
      typeof body.cardCount === "number"
        ? body.cardCount
        : 10;

    if (typeof documentId !== "string" || !documentId.trim()) {
      return NextResponse.json(
        { error: "Document ID is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(cardCount) ||
      cardCount < 5 ||
      cardCount > 20
    ) {
      return NextResponse.json(
        { error: "Flashcard count must be between 5 and 20." },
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

    // Retrieve processed PDF content.
    const chunks = await db
      .select({
        content: documentChunks.content,
        pageNumber: documentChunks.pageNumber,
      })
      .from(documentChunks)
      .where(eq(documentChunks.documentId, document.id))
      .orderBy(asc(documentChunks.pageNumber));

    if (chunks.length === 0) {
      return NextResponse.json(
        {
          error:
            "This PDF has not been processed yet. Please process it before generating flashcards.",
        },
        { status: 404 }
      );
    }

    const documentContext = chunks
      .map(
        (chunk) =>
          `Page ${chunk.pageNumber ?? "Unknown"}:\n${chunk.content}`
      )
      .join("\n\n")
      .slice(0, 40000);

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
You are Synapse Study, an AI flashcard generator.

Generate exactly ${cardCount} useful study flashcards
based ONLY on the provided document content.

DOCUMENT NAME:
${document.name}

DOCUMENT CONTENT:
${documentContext}

STRICT REQUIREMENTS:
1. Generate exactly ${cardCount} flashcards.
2. Each question must be clear and focused.
3. Each answer must be accurate and useful for studying.
4. Answers should explain the concept, not just give one word.
5. Do not use information outside the document.
6. Avoid duplicate or repetitive flashcards.
7. Cover different important concepts from the document.
8. Include the source page number when possible.
9. Keep questions and answers concise enough for revision.

Return ONLY valid JSON in this exact format:

{
  "flashcards": [
    {
      "question": "What is demand?",
      "answer": "Demand is the quantity of a product consumers are willing and able to purchase at different prices.",
      "pageNumber": 1
    }
  ]
}
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const responseText = response.text?.trim();

    if (!responseText) {
      throw new Error("Gemini returned empty flashcards.");
    }

    const parsed = JSON.parse(responseText);

    if (
      !parsed.flashcards ||
      !Array.isArray(parsed.flashcards) ||
      parsed.flashcards.length !== cardCount
    ) {
      throw new Error(
        "Gemini returned an invalid number of flashcards."
      );
    }

    const validatedFlashcards = parsed.flashcards.map(
      (card: any, index: number) => {
        if (
          typeof card.question !== "string" ||
          !card.question.trim() ||
          typeof card.answer !== "string" ||
          !card.answer.trim()
        ) {
          throw new Error(
            `Invalid flashcard format at card ${index + 1}.`
          );
        }

        return {
          question: card.question.trim(),
          answer: card.answer.trim(),
        };
      }
    );

    // Save generated flashcards in PostgreSQL.
    const savedFlashcards = await db
      .insert(flashcards)
      .values(
        validatedFlashcards.map((card: { question: string; answer: string }) => ({
          documentId: document.id,
          question: card.question,
          answer: card.answer,
        }))
      )
      .returning();

    return NextResponse.json({
      success: true,
      message: "Flashcards generated successfully.",
      flashcards: savedFlashcards,
    });
  } catch (error) {
    console.error("Flashcard generation error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate flashcards.",
      },
      { status: 500 }
    );
  }
}
