
import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is missing. Check your .env.local file." },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const question = formData.get("question");

    if (!(file instanceof File) || !question) {
      return NextResponse.json(
        { error: "Please provide a PDF and a question." },
        { status: 400 }
      );
    }

    if (file.type !== "application/pdf") {
      return NextResponse.json(
        { error: "Only PDF files are supported." },
        { status: 400 }
      );
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Please upload a PDF smaller than 15 MB." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Pdf = buffer.toString("base64");

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: "application/pdf",
                data: base64Pdf,
              },
            },
            {
              text: `Answer using the uploaded PDF as your primary source.
If the answer is not in the PDF, clearly say so.

Question: ${String(question)}`,
            },
          ],
        },
      ],
    });

    return NextResponse.json({
      answer: response.text || "I couldn't generate an answer.",
    });
  } catch (error) {
    console.error("Gemini API error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown server error",
      },
      { status: 500 }
    );
  }
}
