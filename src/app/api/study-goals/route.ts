
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";

import { db } from "@/lib/db";
import { dailyStudyGoals } from "@/lib/schema";

export const runtime = "nodejs";

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export async function GET(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedDate = searchParams.get("date");

    if (requestedDate && !isValidDate(requestedDate)) {
      return NextResponse.json(
        { success: false, error: "Invalid date." },
        { status: 400 }
      );
    }

    const goals = await db
      .select()
      .from(dailyStudyGoals)
      .where(
        requestedDate
          ? and(
              eq(dailyStudyGoals.userId, userId),
              eq(dailyStudyGoals.goalDate, requestedDate)
            )
          : eq(dailyStudyGoals.userId, userId)
      )
      .orderBy(asc(dailyStudyGoals.goalDate));

    return NextResponse.json({
      success: true,
      goals,
    });
  } catch (error) {
    console.error("Get study goals error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to load study goals." },
      { status: 500 }
    );
  }
}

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

    const goalDate = body.goalDate;
    const targetMinutes = Number(body.targetMinutes);

    if (!isValidDate(goalDate)) {
      return NextResponse.json(
        { success: false, error: "Enter a valid goal date." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(targetMinutes) ||
      targetMinutes < 5 ||
      targetMinutes > 1440
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Study goal must be between 5 and 1440 minutes.",
        },
        { status: 400 }
      );
    }

    const [goal] = await db
      .insert(dailyStudyGoals)
      .values({
        userId,
        goalDate,
        targetMinutes,
      })
      .onConflictDoUpdate({
        target: [
          dailyStudyGoals.userId,
          dailyStudyGoals.goalDate,
        ],
        set: {
          targetMinutes,
        },
      })
      .returning();

    return NextResponse.json({
      success: true,
      goal,
    });
  } catch (error) {
    console.error("Save study goal error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to save study goal." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const goalDate = searchParams.get("date");

    if (!isValidDate(goalDate)) {
      return NextResponse.json(
        { success: false, error: "A valid goal date is required." },
        { status: 400 }
      );
    }

    const [deletedGoal] = await db
      .delete(dailyStudyGoals)
      .where(
        and(
          eq(dailyStudyGoals.userId, userId),
          eq(dailyStudyGoals.goalDate, goalDate)
        )
      )
      .returning({ id: dailyStudyGoals.id });

    if (!deletedGoal) {
      return NextResponse.json(
        { success: false, error: "Study goal not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Study goal deleted.",
    });
  } catch (error) {
    console.error("Delete study goal error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to delete study goal." },
      { status: 500 }
    );
  }
}
