
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";

import { db } from "@/lib/db";
import { collections, documents } from "@/lib/schema";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

const BUCKET_NAME = "study-documents";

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
    const documentId = searchParams.get("id");

    if (!documentId) {
      return NextResponse.json(
        { error: "Document ID is required" },
        { status: 400 }
      );
    }

    const [document] = await db
      .select({
        id: documents.id,
        fileUrl: documents.fileUrl,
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

    if (!document || !document.fileUrl) {
      return NextResponse.json(
        { error: "Document not found" },
        { status: 404 }
      );
    }

    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(document.fileUrl, 60 * 5);

    if (error || !data?.signedUrl) {
      console.error("Signed URL error:", error);

      return NextResponse.json(
        { error: "Unable to access PDF" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      signedUrl: data.signedUrl,
    });
  } catch (error) {
    console.error("PDF retrieval error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve PDF" },
      { status: 500 }
    );
  }
}
