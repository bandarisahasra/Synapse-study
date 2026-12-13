
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq, asc } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  documentChunks,
  quizzes,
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

// GET: Retrieve previously generated quizzes.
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

    const savedQuizzes = await db
      .select()
      .from(quizzes)
      .where(eq(quizzes.documentId, document.id))
      .orderBy(asc(quizzes.createdAt));

    return NextResponse.json({
      success: true,
      quizzes: savedQuizzes,
    });
  } catch (error) {
    console.error("Get quizzes error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve quizzes." },
      { status: 500 }
    );
  }
}

// POST: Generate and save a quiz from the selected PDF.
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

    const questionCount =
      typeof body.questionCount === "number"
        ? body.questionCount
        : 10;

    if (typeof documentId !== "string" || !documentId.trim()) {
      return NextResponse.json(
        { error: "Document ID is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(questionCount) ||
      questionCount < 5 ||
      questionCount > 20
    ) {
      return NextResponse.json(
        { error: "Question count must be between 5 and 20." },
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

    // Retrieve the processed content of the selected PDF.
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
            "This PDF has not been processed yet. Please process it before generating a quiz.",
        },
        { status: 404 }
      );
    }

    // Prepare the source material for Gemini.
    const documentContext = chunks
      .map(
        (chunk) =>
          `Page ${chunk.pageNumber ?? "Unknown"}:\n${chunk.content}`
      )
      .join("\n\n")
      .slice(0, 40000);

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
You are Synapse Study, an AI quiz generator.

Generate exactly ${questionCount} multiple-choice questions
based ONLY on the provided document content.

DOCUMENT NAME:
${document.name}

DOCUMENT CONTENT:
${documentContext}

STRICT REQUIREMENTS:
1. Generate exactly ${questionCount} questions.
2. Each question must have exactly four options.
3. Only one option must be correct.
4. Questions should test understanding, not just memorization.
5. Include a clear explanation for every correct answer.
6. Do not use information outside the document.
7. Avoid duplicate or repetitive questions.
8. Include the source page number when possible.
9. correctAnswer must be a zero-based option index (0, 1, 2, or 3).

Return ONLY valid JSON in this exact format:

{
  "questions": [
    {
      "question": "Question text",
      "options": [
        "Option A",
        "Option B",
        "Option C",
        "Option D"
      ],
      "correctAnswer": 0,
      "explanation": "Explanation based on the document.",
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
      throw new Error("Gemini returned an empty quiz.");
    }

    const parsed = JSON.parse(responseText);

    if (
      !parsed.questions ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length !== questionCount
    ) {
      throw new Error("Gemini returned an invalid number of questions.");
    }

    // Validate every generated question.
    const validatedQuestions = parsed.questions.map(
      (question: any, index: number) => {
        if (
          typeof question.question !== "string" ||
          !question.question.trim() ||
          !Array.isArray(question.options) ||
          question.options.length !== 4 ||
          !question.options.every(
            (option: unknown) =>
              typeof option === "string" && option.trim()
          ) ||
          !Number.isInteger(question.correctAnswer) ||
          question.correctAnswer < 0 ||
          question.correctAnswer > 3 ||
          typeof question.explanation !== "string"
        ) {
          throw new Error(
            `Invalid question format at question ${index + 1}.`
          );
        }

        return {
          question: question.question.trim(),
          options: question.options.map((option: string) =>
            option.trim()
          ),
          correctAnswer: question.correctAnswer,
          explanation: question.explanation.trim(),
          pageNumber:
            typeof question.pageNumber === "number"
              ? question.pageNumber
              : null,
        };
      }
    );

    const title = `${document.name} - AI Quiz`;

    // Save the generated quiz in PostgreSQL.
    const [savedQuiz] = await db
      .insert(quizzes)
      .values({
        documentId: document.id,
        title,
        questions: validatedQuestions,
      })
      .returning();

    return NextResponse.json({
      success: true,
      message: "Quiz generated successfully.",
      quiz: savedQuiz,
    });
  } catch (error) {
    console.error("Quiz generation error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate quiz.",
      },
      { status: 500 }
    );
  }
}
