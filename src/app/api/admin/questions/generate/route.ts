import { NextResponse } from 'next/server';
import { generateQuestionsWithGemini } from '@/lib/gemini/client';
import { getAdminAccess } from '@/lib/auth/admin';

export async function POST(request: Request) {
  const access = await getAdminAccess();
  if (!access.authorized) return NextResponse.json({ error: 'Admin access required.' }, { status: access.status });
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

