
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { quizAttempts, quizzes, documents, collections } from "@/lib/schema";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const history = await db
      .select({
        attemptId: quizAttempts.id,
        quizId: quizzes.id,
        quizTitle: quizzes.title,
        questions: quizzes.questions,
        documentId: documents.id,
        documentName: documents.name,
        collectionName: collections.name,
        score: quizAttempts.score,
        totalQuestions: quizAttempts.totalQuestions,
        answers: quizAttempts.answers,
        completedAt: quizAttempts.completedAt,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .innerJoin(documents, eq(quizzes.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(quizAttempts.userId, userId))
      .orderBy(desc(quizAttempts.completedAt));

    return NextResponse.json({
      success: true,
      history,
    });
  } catch (error) {
    console.error("Quiz history error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch quiz history",
      },
      { status: 500 }
    );
  }
}
