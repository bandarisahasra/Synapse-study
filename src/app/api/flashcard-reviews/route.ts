
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  flashcards,
  flashcardReviews,
} from "@/lib/schema";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { flashcardId, knewAnswer } = body;

    if (
      typeof flashcardId !== "string" ||
      !flashcardId.trim() ||
      typeof knewAnswer !== "boolean"
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid flashcard review." },
        { status: 400 }
      );
    }

    const [card] = await db
      .select({ id: flashcards.id })
      .from(flashcards)
      .innerJoin(documents, eq(flashcards.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(
        and(
          eq(flashcards.id, flashcardId),
          eq(collections.userId, userId)
        )
      )
      .limit(1);

    if (!card) {
      return NextResponse.json(
        { success: false, error: "Flashcard not found." },
        { status: 404 }
      );
    }

    const [review] = await db
      .insert(flashcardReviews)
      .values({
        flashcardId,
        userId,
        knewAnswer,
      })
      .returning();

    return NextResponse.json({
      success: true,
      review,
    });
  } catch (error) {
    console.error("Flashcard review error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to save flashcard review." },
      { status: 500 }
    );
  }
}
