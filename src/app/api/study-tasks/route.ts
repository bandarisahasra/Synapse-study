
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { and, desc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { collections, studyTasks } from "@/lib/schema";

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

    const tasks = await db
      .select({
        id: studyTasks.id,
        title: studyTasks.title,
        description: studyTasks.description,
        dueDate: studyTasks.dueDate,
        priority: studyTasks.priority,
        estimatedMinutes: studyTasks.estimatedMinutes,
        isCompleted: studyTasks.isCompleted,
        completedAt: studyTasks.completedAt,
        collectionId: studyTasks.collectionId,
        createdAt: studyTasks.createdAt,
        collectionName: collections.name,
      })
      .from(studyTasks)
      .leftJoin(
        collections,
        eq(studyTasks.collectionId, collections.id)
      )
      .where(eq(studyTasks.userId, userId))
      .orderBy(desc(studyTasks.dueDate));

    return NextResponse.json({ success: true, tasks });
  } catch (error) {
    console.error("Get study tasks error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to load study tasks." },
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

    const title =
      typeof body.title === "string" ? body.title.trim() : "";

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : null;

    const dueDate =
      typeof body.dueDate === "string" ? body.dueDate : "";

    const priority =
      typeof body.priority === "string" ? body.priority : "medium";

    const estimatedMinutes = Number(body.estimatedMinutes ?? 30);

    const collectionId =
      typeof body.collectionId === "string" && body.collectionId
        ? body.collectionId
        : null;

    if (!title || title.length > 200) {
      return NextResponse.json(
        { success: false, error: "Enter a task title (maximum 200 characters)." },
        { status: 400 }
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json(
        { success: false, error: "Enter a valid due date." },
        { status: 400 }
      );
    }

    const parsedDate = new Date(`${dueDate}T00:00:00.000Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== dueDate
    ) {
      return NextResponse.json(
        { success: false, error: "Enter a valid calendar date." },
        { status: 400 }
      );
    }

    if (!["low", "medium", "high"].includes(priority)) {
      return NextResponse.json(
        { success: false, error: "Invalid priority." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(estimatedMinutes) ||
      estimatedMinutes < 5 ||
      estimatedMinutes > 1440
    ) {
      return NextResponse.json(
        { success: false, error: "Study duration must be between 5 and 1440 minutes." },
        { status: 400 }
      );
    }

    if (collectionId) {
      const [collection] = await db
        .select({ id: collections.id })
        .from(collections)
        .where(
          and(
            eq(collections.id, collectionId),
            eq(collections.userId, userId)
          )
        )
        .limit(1);

      if (!collection) {
        return NextResponse.json(
          { success: false, error: "Collection not found." },
          { status: 404 }
        );
      }
    }

    const [task] = await db
      .insert(studyTasks)
      .values({
        userId,
        collectionId,
        title,
        description,
        dueDate,
        priority,
        estimatedMinutes,
      })
      .returning();

    return NextResponse.json(
      { success: true, task },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create study task error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to create study task." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const taskId =
      typeof body.taskId === "string" ? body.taskId : "";

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Task ID is required." },
        { status: 400 }
      );
    }

    const updates: {
      title?: string;
      description?: string | null;
      dueDate?: string;
      priority?: string;
      estimatedMinutes?: number;
      collectionId?: string | null;
      isCompleted?: boolean;
      completedAt?: Date | null;
    } = {};

    if (body.title !== undefined) {
      if (
        typeof body.title !== "string" ||
        !body.title.trim() ||
        body.title.trim().length > 200
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid task title." },
          { status: 400 }
        );
      }
      updates.title = body.title.trim();
    }

    if (body.description !== undefined) {
      if (
        body.description !== null &&
        typeof body.description !== "string"
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid description." },
          { status: 400 }
        );
      }
      updates.description =
        typeof body.description === "string"
          ? body.description.trim()
          : null;
    }

    if (body.dueDate !== undefined) {
      if (
        typeof body.dueDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid due date." },
          { status: 400 }
        );
      }

      const parsedDate = new Date(`${body.dueDate}T00:00:00.000Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== body.dueDate
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid calendar date." },
          { status: 400 }
        );
      }

      updates.dueDate = body.dueDate;
    }

    if (body.priority !== undefined) {
      if (
        typeof body.priority !== "string" ||
        !["low", "medium", "high"].includes(body.priority)
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid priority." },
          { status: 400 }
        );
      }
      updates.priority = body.priority;
    }

    if (body.estimatedMinutes !== undefined) {
      const minutes = Number(body.estimatedMinutes);

      if (
        !Number.isInteger(minutes) ||
        minutes < 5 ||
        minutes > 1440
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid study duration." },
          { status: 400 }
        );
      }
      updates.estimatedMinutes = minutes;
    }

    if (body.collectionId !== undefined) {
      const collectionId =
        typeof body.collectionId === "string" && body.collectionId
          ? body.collectionId
          : null;

      if (collectionId) {
        const [collection] = await db
          .select({ id: collections.id })
          .from(collections)
          .where(
            and(
              eq(collections.id, collectionId),
              eq(collections.userId, userId)
            )
          )
          .limit(1);

        if (!collection) {
          return NextResponse.json(
            { success: false, error: "Collection not found." },
            { status: 404 }
          );
        }
      }

      updates.collectionId = collectionId;
    }

    if (body.isCompleted !== undefined) {
      if (typeof body.isCompleted !== "boolean") {
        return NextResponse.json(
          { success: false, error: "Invalid completion status." },
          { status: 400 }
        );
      }

      updates.isCompleted = body.isCompleted;
      updates.completedAt = body.isCompleted ? new Date() : null;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid updates provided." },
        { status: 400 }
      );
    }

    const [task] = await db
      .update(studyTasks)
      .set(updates)
      .where(
        and(
          eq(studyTasks.id, taskId),
          eq(studyTasks.userId, userId)
        )
      )
      .returning();

    if (!task) {
      return NextResponse.json(
        { success: false, error: "Task not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, task });
  } catch (error) {
    console.error("Update study task error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to update study task." },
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
    const taskId = searchParams.get("taskId");

    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "Task ID is required." },
        { status: 400 }
      );
    }

    const [deletedTask] = await db
      .delete(studyTasks)
      .where(
        and(
          eq(studyTasks.id, taskId),
          eq(studyTasks.userId, userId)
        )
      )
      .returning({ id: studyTasks.id });

    if (!deletedTask) {
      return NextResponse.json(
        { success: false, error: "Task not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Study task deleted.",
    });
  } catch (error) {
    console.error("Delete study task error:", error);

    return NextResponse.json(
      { success: false, error: "Unable to delete study task." },
      { status: 500 }
    );
  }
}
