export const studyPrompts = [
  { id: 'key-concepts', title: 'Understand the key concepts', prompt: 'Explain the main concepts in my selected sources.' },
  { id: 'compare', title: 'Compare two concepts', prompt: 'Compare two important concepts from my selected sources.' },
  { id: 'example', title: 'Work through an example', prompt: 'Give a short worked example grounded in my selected sources.' },
  { id: 'revision', title: 'Revise for my next exam', prompt: 'What should I focus on when revising these selected sources?' },
  { id: 'quiz', title: 'Quiz me', prompt: 'Quiz me on the selected material.' },
] as const;
