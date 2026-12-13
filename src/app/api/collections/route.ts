
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { collections } from "@/lib/schema";
import { eq, desc } from "drizzle-orm";
import { ensureUser } from "@/lib/ensure-user";

// GET: Fetch collections
export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    await ensureUser();

    const result = await db
      .select()
      .from(collections)
      .where(eq(collections.userId, userId))
      .orderBy(desc(collections.createdAt));

    return NextResponse.json({ collections: result });
  } catch (error) {
    console.error("Fetch collections error:", error);

    return NextResponse.json(
      { error: "Failed to fetch collections" },
      { status: 500 }
    );
  }
}

// POST: Create collection
export async function POST(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const name =
      typeof body.name === "string" ? body.name.trim() : "";

    if (!name || name.length > 100) {
      return NextResponse.json(
        { error: "Enter a collection name (maximum 100 characters)" },
        { status: 400 }
      );
    }

    await ensureUser();

    const [newCollection] = await db
      .insert(collections)
      .values({
        userId,
        name,
      })
      .returning();

    return NextResponse.json(
      { collection: newCollection },
      { status: 201 }
    );
  } catch (error) {
    console.error("Create collection error:", error);

    return NextResponse.json(
      { error: "Failed to create collection" },
      { status: 500 }
    );
  }
}
