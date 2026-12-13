
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { asc, eq } from "drizzle-orm";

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

    const documentRows = await db
      .select({
        collectionId: collections.id,
        collectionName: collections.name,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(collections.userId, userId));

    const quizRows = await db
      .select({
        score: quizAttempts.score,
        totalQuestions: quizAttempts.totalQuestions,
        completedAt: quizAttempts.completedAt,
        quizTitle: quizzes.title,
        collectionId: collections.id,
        collectionName: collections.name,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .innerJoin(documents, eq(quizzes.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(quizAttempts.userId, userId))
      .orderBy(asc(quizAttempts.completedAt));

    const reviewRows = await db
      .select({
        knewAnswer: flashcardReviews.knewAnswer,
        reviewedAt: flashcardReviews.reviewedAt,
        collectionId: collections.id,
        collectionName: collections.name,
      })
      .from(flashcardReviews)
      .innerJoin(
        flashcards,
        eq(flashcardReviews.flashcardId, flashcards.id)
      )
      .innerJoin(documents, eq(flashcards.documentId, documents.id))
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(flashcardReviews.userId, userId));

    const dateKey = (date: Date) =>
      date.toISOString().slice(0, 10);

    // Collect every date on which the user performed an activity.
    const activeDates = new Set<string>();

    for (const document of documentRows) {
      if (document.createdAt) {
        activeDates.add(dateKey(new Date(document.createdAt)));
      }
    }

    for (const attempt of quizRows) {
      if (attempt.completedAt) {
        activeDates.add(dateKey(new Date(attempt.completedAt)));
      }
    }

    for (const review of reviewRows) {
      if (review.reviewedAt) {
        activeDates.add(dateKey(new Date(review.reviewedAt)));
      }
    }

    const sortedDates = Array.from(activeDates).sort();

    // Calculate the longest consecutive-day streak.
    let longestStreak = 0;
    let runningStreak = 0;
    let previousDate: Date | null = null;

    for (const dateString of sortedDates) {
      const currentDate = new Date(`${dateString}T00:00:00.000Z`);

      if (previousDate) {
        const difference =
          (currentDate.getTime() - previousDate.getTime()) /
          (1000 * 60 * 60 * 24);

        runningStreak =
          difference === 1 ? runningStreak + 1 : 1;
      } else {
        runningStreak = 1;
      }

      longestStreak = Math.max(longestStreak, runningStreak);
      previousDate = currentDate;
    }

    // Calculate the current streak.
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const todayKey = dateKey(today);

    const yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);

    const yesterdayKey = dateKey(yesterday);

    let currentStreak = 0;

    let streakDate = activeDates.has(todayKey)
      ? new Date(today)
      : activeDates.has(yesterdayKey)
        ? new Date(yesterday)
        : null;

    while (streakDate) {
      const key = dateKey(streakDate);

      if (!activeDates.has(key)) break;

      currentStreak += 1;
      streakDate.setUTCDate(streakDate.getUTCDate() - 1);
    }

    // Last seven days of activity.
    const activityMap = new Map<
      string,
      {
        date: string;
        documents: number;
        quizzes: number;
        flashcards: number;
      }
    >();

    for (let offset = 6; offset >= 0; offset--) {
      const date = new Date(today);
      date.setUTCDate(date.getUTCDate() - offset);

      const key = dateKey(date);

      activityMap.set(key, {
        date: key,
        documents: 0,
        quizzes: 0,
        flashcards: 0,
      });
    }

    for (const document of documentRows) {
      if (!document.createdAt) continue;

      const day = activityMap.get(
        dateKey(new Date(document.createdAt))
      );

      if (day) day.documents += 1;
    }

    for (const attempt of quizRows) {
      if (!attempt.completedAt) continue;

      const day = activityMap.get(
        dateKey(new Date(attempt.completedAt))
      );

      if (day) day.quizzes += 1;
    }

    for (const review of reviewRows) {
      if (!review.reviewedAt) continue;

      const day = activityMap.get(
        dateKey(new Date(review.reviewedAt))
      );

      if (day) day.flashcards += 1;
    }

    // Subject-wise analytics.
    const subjects = new Map<
      string,
      {
        collectionId: string;
        name: string;
        documents: number;
        quizAttempts: number;
        flashcardReviews: number;
      }
    >();

    for (const document of documentRows) {
      const current = subjects.get(document.collectionId) ?? {
        collectionId: document.collectionId,
        name: document.collectionName,
        documents: 0,
        quizAttempts: 0,
        flashcardReviews: 0,
      };

      current.documents += 1;
      subjects.set(document.collectionId, current);
    }

    for (const attempt of quizRows) {
      const current = subjects.get(attempt.collectionId) ?? {
        collectionId: attempt.collectionId,
        name: attempt.collectionName,
        documents: 0,
        quizAttempts: 0,
        flashcardReviews: 0,
      };

      current.quizAttempts += 1;
      subjects.set(attempt.collectionId, current);
    }

    for (const review of reviewRows) {
      const current = subjects.get(review.collectionId) ?? {
        collectionId: review.collectionId,
        name: review.collectionName,
        documents: 0,
        quizAttempts: 0,
        flashcardReviews: 0,
      };

      current.flashcardReviews += 1;
      subjects.set(review.collectionId, current);
    }

    const performance = quizRows
      .filter((attempt) => attempt.completedAt)
      .slice(-10)
      .map((attempt) => ({
        date: new Date(attempt.completedAt!).toISOString(),
        title: attempt.quizTitle,
        score:
          attempt.totalQuestions > 0
            ? Math.round(
                (attempt.score / attempt.totalQuestions) * 100
              )
            : 0,
      }));

    return NextResponse.json({
      success: true,
      analytics: {
        activity: Array.from(activityMap.values()),
        performance,
        subjects: Array.from(subjects.values()),
        streak: {
          current: currentStreak,
          longest: longestStreak,
          totalActiveDays: activeDates.size,
          activeDates: sortedDates,
        },
      },
    });
  } catch (error) {
    console.error("Analytics API error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to load analytics." },
      { status: 500 }
    );
  }
}
