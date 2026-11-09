// ============================================
// LOCKD.IN — Gemini RAG Engine
// Grounded retrieval-augmented generation for TAPMI course PDFs
// ============================================

import { GoogleGenerativeAI } from '@google/generative-ai';
import { getGeminiStatus } from '@/lib/gemini/client';
import { searchKnowledgeBase, INDEXED_CHUNKS } from './knowledge-base';
import { StudyCitation } from '@/types';

export interface RAGAnswerResult {
  answer: string;
  citations: StudyCitation[];
  isGrounded: boolean;
  suggestedQuestions: string[];
}

/**
 * Executes a grounded RAG query using selected sources and Gemini
 */
export async function executeRAGQuery(
  question: string,
  selectedResourceIds: string[],
  chatHistory: { role: 'user' | 'assistant'; content: string }[] = []
): Promise<RAGAnswerResult> {
  // 1. Retrieve relevant chunks strictly within selected sources
  const { chunks, citations } = searchKnowledgeBase(question, selectedResourceIds, 4);

  // If no chunks match or no sources selected
  if (chunks.length === 0) {
    return {
      answer: `The selected course sources do not contain sufficient information to answer your question about "${question}".

To find an accurate, syllabus-aligned answer:
1. Ensure the relevant subject is selected in the **Sources panel** on the left.
2. Check that the PDF covering this unit (e.g. Unit 1 Notes or Formula Sheets) has its checkbox enabled.
3. Try rephrasing your question using terms from your TAPMI BBA syllabus.`,
      citations: [],
      isGrounded: false,
      suggestedQuestions: [
        'What are the 3 Golden Rules of Accounting in Unit 1?',
        'How does Trade Discount differ from Cash Discount?',
        'Why are machinery installation wages capitalized?',
      ],
    };
  }

  // 2. Check Gemini status
  const geminiStatus = getGeminiStatus();

  // If live Gemini API is configured
  if (geminiStatus.isConfigured && process.env.GEMINI_API_KEY) {
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({
        model: geminiStatus.model || 'gemini-2.0-flash',
        generationConfig: {
          temperature: 0.2, // Low temperature for high factual accuracy
        },
      });

      const contextBlock = chunks
        .map(
          (c, idx) =>
            `[SOURCE ${idx + 1}: ${c.documentTitle} | Page ${c.pageNumber} | Section: ${c.sectionTitle}]\n${c.content}`
        )
        .join('\n\n---\n\n');

      const historyFormatted = chatHistory
        .slice(-4)
        .map((h) => `${h.role === 'user' ? 'Student' : 'AI Companion'}: ${h.content}`)
        .join('\n');

      const systemPrompt = `You are LOCKD.IN's AI Study Companion, an academic assistant designed exclusively for first-year Bachelor of Business Administration (BBA) students at TAPMI Bengaluru, India.

STRICT GROUNDING RULES:
1. You must answer the student's question EXCLUSIVELY using the verified course source documents provided below.
2. For every factual claim, definition, or formula, cite the specific source using bracketed format: [Source Name, p. X].
3. If the provided sources DO NOT contain the answer, explicitly state: "The selected course documents do not contain information on this topic." NEVER fabricate rules, exam dates, or professor guidelines.
4. Keep explanations pedagogical, clear, and structured with concise bullet points where appropriate.
5. End your response with 2 helpful, grounded follow-up study questions.

AUTHORIZED COURSE SOURCES:
${contextBlock}

${historyFormatted ? `RECENT CONVERSATION:\n${historyFormatted}\n` : ''}

STUDENT QUESTION:
${question}

Provide your grounded answer with citations now:`;

      const result = await model.generateContent(systemPrompt);
      const answer = result.response.text();

      return {
        answer,
        citations,
        isGrounded: true,
        suggestedQuestions: [
          'Can you show a worked adjustment example for this?',
          'What are the common exam pitfalls for this topic?',
          'How is this evaluated in mid-term marking rubrics?',
        ],
      };
    } catch (err) {
      console.warn('Gemini live call error, falling back to deterministic synthesis:', err);
      // Fall through to deterministic response
    }
  }

  // 3. Deterministic RAG response when API key is unconfigured or offline
  const primaryChunk = chunks[0];
  const secondaryChunk = chunks[1];

  let answerText = `Based on **${primaryChunk.documentTitle}** (p. ${primaryChunk.pageNumber}), here is the authoritative explanation:\n\n`;
  answerText += `${primaryChunk.content}\n\n`;

  if (secondaryChunk) {
    answerText += `Furthermore, as detailed in **${secondaryChunk.documentTitle}** (p. ${secondaryChunk.pageNumber}, *${secondaryChunk.sectionTitle}*):\n\n`;
    answerText += `${secondaryChunk.content}\n\n`;
  }

  answerText += `### Key Takeaway for TAPMI Exams:
* Ensure you reference the specific rule and note whether amounts are capitalized or expensed.
* Cite both the theoretical definition and its practical debit/credit or equation effect.`;

  return {
    answer: answerText,
    citations,
    isGrounded: true,
    suggestedQuestions: [
      'Show me 5 interactive flashcards on this topic',
      'Generate a practice exam question with marking scheme',
      'Explain this using a simple real-world analogy',
    ],
  };
}

