import { NextRequest, NextResponse } from 'next/server';
import { executeRAGQuery } from '@/lib/rag/gemini-rag';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { question, selectedResourceIds = [], chatHistory = [] } = body;

    if (!question || typeof question !== 'string') {
      return NextResponse.json(
        { error: 'A valid question string is required.' },
        { status: 400 }
      );
    }

    const result = await executeRAGQuery(question, selectedResourceIds, chatHistory);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error('Error in /api/study-companion/chat:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process AI Study Companion query.' },
      { status: 500 }
    );
  }
}

