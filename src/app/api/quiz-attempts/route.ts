
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  quizzes,
  quizAttempts,
} from "@/lib/schema";

export const runtime = "nodejs";

type QuizQuestion = {
  question: string;
  options: string[];
  correctAnswer: number;
};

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
    const { quizId, answers } = body;

    if (
      typeof quizId !== "string" ||
      !quizId.trim() ||
      !answers ||
      typeof answers !== "object" ||
      Array.isArray(answers)
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid quiz submission." },
        { status: 400 }
      );
    }

    // Verify that this quiz belongs to the signed-in user.
    const [result] = await db
      .select({
        quiz: quizzes,
      })
      .from(quizzes)
      .innerJoin(documents, eq(quizzes.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(
        and(
          eq(quizzes.id, quizId),
          eq(collections.userId, userId)
        )
      )
      .limit(1);

    if (!result) {
      return NextResponse.json(
        { success: false, error: "Quiz not found." },
        { status: 404 }
      );
    }

    const questions = result.quiz.questions as QuizQuestion[];

    if (
      !Array.isArray(questions) ||
      questions.length === 0 ||
      questions.some(
        (question) =>
          !question ||
          !Array.isArray(question.options) ||
          !Number.isInteger(question.correctAnswer)
      )
    ) {
      return NextResponse.json(
        { success: false, error: "The saved quiz has invalid questions." },
        { status: 400 }
      );
    }

    // Validate every submitted answer and calculate the score on the server.
    const submittedIndexes = Object.keys(answers);

    if (
      submittedIndexes.length !== questions.length ||
      questions.some((_, index) => {
        const answer = answers[String(index)];
        return (
          !Number.isInteger(answer) ||
          answer < 0 ||
          answer >= questions[index].options.length
        );
      })
    ) {
      return NextResponse.json(
        { success: false, error: "Please answer every question." },
        { status: 400 }
      );
    }

    const score = questions.reduce((total, question, index) => {
      return total + (
        answers[String(index)] === question.correctAnswer ? 1 : 0
      );
    }, 0);

    const [attempt] = await db
      .insert(quizAttempts)
      .values({
        quizId,
        userId,
        score,
        totalQuestions: questions.length,
        answers,
      })
      .returning();

    return NextResponse.json({
      success: true,
      attempt,
    });
  } catch (error) {
    console.error("Quiz attempt error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to save quiz attempt." },
      { status: 500 }
    );
  }
}

