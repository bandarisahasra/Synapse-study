
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  quizzes,
  quizAttempts,
  flashcards,
  flashcardReviews,
} from "@/lib/schema";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Total documents belonging to the user.
    const [documentStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(documents)
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(collections.userId, userId));

    // Total quiz attempts and average score percentage.
    const [quizStats] = await db
      .select({
        totalAttempts: sql<number>`count(*)::int`,
        averageScore: sql<number>`
          coalesce(
            avg(
              case
                when ${quizAttempts.totalQuestions} > 0
                then (${quizAttempts.score}::numeric /
                      ${quizAttempts.totalQuestions}) * 100
                else 0
              end
            ),
            0
          )::float
        `,
        totalCorrect: sql<number>`coalesce(sum(${quizAttempts.score}), 0)::int`,
        totalQuestions: sql<number>`coalesce(sum(${quizAttempts.totalQuestions}), 0)::int`,
      })
      .from(quizAttempts)
      .where(eq(quizAttempts.userId, userId));

    // Total flashcard reviews and correct responses.
    const [flashcardStats] = await db
      .select({
        totalReviews: sql<number>`count(*)::int`,
        knownAnswers: sql<number>`
          count(*) filter (
            where ${flashcardReviews.knewAnswer} = true
          )::int
        `,
      })
      .from(flashcardReviews)
      .where(eq(flashcardReviews.userId, userId));

    // Number of quizzes created for the user's documents.
    const [quizCount] = await db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(quizzes)
      .innerJoin(documents, eq(quizzes.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(collections.userId, userId));

    const totalDocuments = documentStats.total;
    const totalAttempts = quizStats.totalAttempts;
    const totalReviews = flashcardStats.totalReviews;

    return NextResponse.json({
      success: true,
      progress: {
        totalDocuments,
        totalQuizzes: quizCount.total,
        totalQuizAttempts: totalAttempts,
        averageQuizScore: Number(quizStats.averageScore.toFixed(1)),
        totalCorrectAnswers: quizStats.totalCorrect,
        totalQuestionsAttempted: quizStats.totalQuestions,
        totalFlashcardReviews: totalReviews,
        knownFlashcardAnswers: flashcardStats.knownAnswers,
        overallActivity: totalDocuments + totalAttempts + totalReviews,
      },
    });
  } catch (error) {
    console.error("Progress API error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to fetch study progress." },
      { status: 500 }
    );
  }
}
