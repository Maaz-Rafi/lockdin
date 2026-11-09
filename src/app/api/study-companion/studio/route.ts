import { NextRequest, NextResponse } from 'next/server';
import { generateSyntheticStudioArtifact } from '@/lib/rag/knowledge-base';
import { StudioToolType } from '@/types';
import { getGeminiStatus } from '@/lib/gemini/client';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { searchKnowledgeBase } from '@/lib/rag/knowledge-base';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { toolType, selectedResourceIds = [], topic = 'Accounting Principles' } = body;

    const validTools: StudioToolType[] = [
      'flashcards',
      'notes',
      'revision',
      'questions',
      'explain_simply',
      'problem_solver',
    ];

    if (!validTools.includes(toolType)) {
      return NextResponse.json(
        { error: `Invalid toolType. Allowed values: ${validTools.join(', ')}` },
        { status: 400 }
      );
    }

    const geminiStatus = getGeminiStatus();

    // If live Gemini API is configured and key is present, we can generate dynamic artifacts
    if (geminiStatus.isConfigured && process.env.GEMINI_API_KEY) {
      try {
        const { chunks } = searchKnowledgeBase(topic, selectedResourceIds, 4);
        if (chunks.length > 0) {
          const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
          const model = genAI.getGenerativeModel({
            model: geminiStatus.model || 'gemini-2.0-flash',
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.3,
            },
          });

          const sourcesText = chunks
            .map((c) => `[${c.documentTitle}, p. ${c.pageNumber}]: ${c.content}`)
            .join('\n\n');

          const prompt = `You are LOCKD.IN's AI Study Studio for TAPMI BBA students.
Generate an academic study artifact of type "${toolType}" strictly based on the following authorized course materials:

SOURCES:
${sourcesText}

Format your response as a JSON object matching this structure for "${toolType}":
${
  toolType === 'flashcards'
    ? `{ "title": "Interactive Flashcards", "flashcards": [{ "id": "fc-1", "question": "Question", "answer": "Answer", "key_principle": "Principle", "citation": "Doc, p. X" }] }`
    : toolType === 'notes'
    ? `{ "title": "Chapter Study Notes", "notes_markdown": "Markdown text with headers, bullet points, and equations" }`
    : toolType === 'questions'
    ? `{ "title": "Practice Questions", "practice_questions": [{ "id": "pq-1", "question": "Question", "marking_scheme": ["Marking point 1", "Marking point 2"], "solution": "Full solution", "citation": "Doc, p. X" }] }`
    : toolType === 'explain_simply'
    ? `{ "title": "Plain English Breakdown", "plain_explanation": { "headline": "Headline", "simple_analogy": "Analogy", "key_takeaways": ["Point 1", "Point 2"], "common_misconception": "Misconception" } }`
    : `{ "title": "Step-by-Step Problem Solver", "problem_solution": { "title": "Worked Example", "problem_statement": "Problem text", "steps": [{ "step_number": 1, "instruction": "Step 1", "rationale": "Why", "output": "Result" }], "final_summary": "Conclusion" } }`
}`;

          const res = await model.generateContent(prompt);
          const parsed = JSON.parse(res.response.text());

          return NextResponse.json({
            success: true,
            artifact: {
              tool_type: toolType,
              title: parsed.title || `${toolType.toUpperCase()} Study Artifact`,
              content: parsed,
              selected_resource_ids: selectedResourceIds,
            },
          });
        }
      } catch (geminiErr) {
        console.warn('Live Gemini Studio call failed, using deterministic generation:', geminiErr);
      }
    }

    // High-quality deterministic generation fallback
    const result = generateSyntheticStudioArtifact(toolType, selectedResourceIds, topic);
    return NextResponse.json({
      success: true,
      artifact: {
        tool_type: toolType,
        ...result,
        selected_resource_ids: selectedResourceIds,
      },
    });
  } catch (error: any) {
    console.error('Error in /api/study-companion/studio:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate Study Studio artifact.' },
      { status: 500 }
    );
  }
}

