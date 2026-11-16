export const feedbackCategories = {
  technical: 'Website Bug or Technical Problem',
  material: 'Incorrect Notes or Study Material',
  quiz: 'Incorrect Quiz Question or Answer',
  ai: 'Incorrect AI Explanation',
  subscription: 'Premium or Subscription Problem',
  suggestion: 'Feature Suggestion',
  general: 'General Feedback',
  other: 'Other',
} as const;

export const feedbackFeatures = {
  website: 'Website',
  vault: 'Notes Vault',
  quiz: 'Quiz Arena',
  study: 'AI Study Companion',
  rescue: 'Rescue Kit',
  premium: 'Premium',
  community: 'Community',
  battle: 'Battle Arena',
} as const;

export const feedbackStatuses = { new: 'New', review: 'Under Review', resolved: 'Resolved', closed: 'Closed' } as const;
export type FeedbackCategory = keyof typeof feedbackCategories;
export type FeedbackFeature = keyof typeof feedbackFeatures;
export type FeedbackStatus = keyof typeof feedbackStatuses;

export type FeedbackReport = {
  id: string;
  category: FeedbackCategory;
  feature: FeedbackFeature;
  title: string;
  description: string;
  page: string | null;
  extra_reference: string | null;
  reference: string | null;
  question_index: number | null;
  status: FeedbackStatus;
  response: string | null;
  created_at: string;
  updated_at: string;
  has_image: boolean;
  revision: number;
};

export type FeedbackChange = {
  id: string;
  actor: string;
  status: FeedbackStatus;
  note: string | null;
  resolution: string | null;
  response: string | null;
  created_at: string;
};

export const defaultIntroduction = [
  { heading: 'Your academic comeback starts here.', description: 'Find your course materials, revision tools, and quizzes in one place.' },
  { heading: 'Find your study resources', description: 'Open Notes Vault for professor PowerPoints, chapter-by-chapter notes, and revision materials.' },
  { heading: 'Study smarter', description: 'Ask AI Study Companion about your sources, practise in Quiz Arena, and revise with Last-Night Rescue Kit. Some features require Premium.' },
];
export type IntroductionStep = typeof defaultIntroduction[number];
