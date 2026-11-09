import { NextResponse } from 'next/server';
import { generateQuestionsWithGemini } from '@/lib/gemini/client';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { subjectName, topicName, difficulty, count, sourceText } = body;

    if (!subjectName || !topicName) {
      return NextResponse.json(
        { success: false, error: 'Subject and topic name are required.' },
        { status: 400 }
      );
    }

    const result = await generateQuestionsWithGemini({
      subjectName,
      topicName,
      difficulty: difficulty || 'medium',
      count: count || 5,
      sourceText,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json(
      { success: false, error: `Internal generation error: ${message}` },
      { status: 500 }
    );
  }
}

