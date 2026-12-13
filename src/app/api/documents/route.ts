
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";

import { db } from "@/lib/db";
import {
  collections,
  documents,
  documentChunks,
} from "@/lib/schema";
import { ensureUser } from "@/lib/ensure-user";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const BUCKET_NAME = "study-documents";

// GET: Fetch documents and determine their processing status.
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
      .select({
        id: documents.id,
        name: documents.name,
        collectionId: documents.collectionId,
        collection: collections.name,
        fileUrl: documents.fileUrl,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .innerJoin(
        collections,
        eq(documents.collectionId, collections.id)
      )
      .where(eq(collections.userId, userId))
      .orderBy(desc(documents.createdAt));

    const documentIds = result.map((document) => document.id);

    let processedDocumentIds = new Set<string>();

    if (documentIds.length > 0) {
      const processedChunks = await db
        .selectDistinct({
          documentId: documentChunks.documentId,
        })
        .from(documentChunks)
        .where(inArray(documentChunks.documentId, documentIds));

      processedDocumentIds = new Set(
        processedChunks.map((chunk) => chunk.documentId)
      );
    }

    const documentsWithStatus = result.map((document) => ({
      ...document,
      isProcessed: processedDocumentIds.has(document.id),
    }));

    return NextResponse.json({
      documents: documentsWithStatus,
    });
  } catch (error) {
    console.error("Fetch documents error:", error);

    return NextResponse.json(
      { error: "Failed to fetch documents" },
      { status: 500 }
    );
  }
}

// POST: Upload PDF to Supabase Storage and save its database record.
export async function POST(request: Request) {
  let uploadedPath: string | null = null;

  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    await ensureUser();

    const formData = await request.formData();
    const file = formData.get("file");
    const collectionId = formData.get("collectionId");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a PDF file." },
        { status: 400 }
      );
    }

    if (
      typeof collectionId !== "string" ||
      !collectionId.trim()
    ) {
      return NextResponse.json(
        { error: "Please select a collection." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "PDF must be between 1 byte and 20 MB." },
        { status: 400 }
      );
    }

    if (
      !file.name.toLowerCase().endsWith(".pdf") ||
      file.type !== "application/pdf"
    ) {
      return NextResponse.json(
        { error: "Only PDF files are allowed." },
        { status: 400 }
      );
    }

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
        { error: "Collection not found or access denied." },
        { status: 404 }
      );
    }

    const safeFileName = file.name.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    uploadedPath =
      `${userId}/${collectionId}/${randomUUID()}-${safeFileName}`;

    const fileBuffer = Buffer.from(
      await file.arrayBuffer()
    );

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(uploadedPath, fileBuffer, {
        contentType: "application/pdf",
        upsert: false,
      });

    if (uploadError) {
      console.error(
        "SUPABASE STORAGE ERROR:",
        JSON.stringify(uploadError, null, 2)
      );

      return NextResponse.json(
        {
          error: `Supabase Storage: ${uploadError.message}`,
          details: uploadError,
        },
        { status: 500 }
      );
    }

    const [document] = await db
      .insert(documents)
      .values({
        collectionId,
        name: file.name,
        fileUrl: uploadedPath,
      })
      .returning();

    return NextResponse.json(
      {
        success: true,
        document,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Document upload error:", error);

    if (uploadedPath) {
      const { error: cleanupError } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .remove([uploadedPath]);

      if (cleanupError) {
        console.error("Storage cleanup error:", cleanupError);
      }
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong while uploading the PDF.",
      },
      { status: 500 }
    );
  }
}

// PATCH: Move a document to another collection.
export async function PATCH(request: Request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { documentId, collectionId } = body;

    if (
      typeof documentId !== "string" ||
      typeof collectionId !== "string"
    ) {
      return NextResponse.json(
        { error: "Document ID and collection ID are required." },
        { status: 400 }
      );
    }

    const [targetCollection] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(
        and(
          eq(collections.id, collectionId),
          eq(collections.userId, userId)
        )
      )
      .limit(1);

    if (!targetCollection) {
      return NextResponse.json(
        { error: "Target collection not found." },
        { status: 404 }
      );
    }

    const [ownedDocument] = await db
      .select({ id: documents.id })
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

    if (!ownedDocument) {
      return NextResponse.json(
        { error: "Document not found." },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(documents)
      .set({ collectionId })
      .where(eq(documents.id, documentId))
      .returning();

    return NextResponse.json({
      success: true,
      document: updated,
    });
  } catch (error) {
    console.error("Move document error:", error);

    return NextResponse.json(
      { error: "Failed to move document." },
      { status: 500 }
    );
  }
}

// DELETE: Delete document and its stored PDF.
export async function DELETE(request: Request) {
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
        { error: "Document ID is required." },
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

    if (!document) {
      return NextResponse.json(
        { error: "Document not found." },
        { status: 404 }
      );
    }

    if (document.fileUrl) {
      const { error } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .remove([document.fileUrl]);

      if (error) {
        console.error("Storage deletion error:", error);

        return NextResponse.json(
          { error: "Could not delete stored PDF." },
          { status: 500 }
        );
      }
    }

    await db
      .delete(documents)
      .where(eq(documents.id, documentId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete document error:", error);

    return NextResponse.json(
      { error: "Failed to delete document." },
      { status: 500 }
    );
  }
}
