// ============================================
// LOCKD.IN — Core Type Definitions
// ============================================

// --- User & Auth ---
export type UserRole = 'student' | 'moderator' | 'admin';
export type UserStatus = 'pending' | 'approved' | 'suspended' | 'banned';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  nickname: string | null;
  avatar_url: string | null;
  avatar_key?: string | null;
  avatar_storage_path?: string | null;
  avatar_status?: 'preset' | 'approved' | 'removed' | null;
  semester: number;
  batch_id?: string | null;
  current_semester_id?: string | null;
  academic_semester_id?: string | null;
  role: UserRole;
  status: UserStatus;
  /** When the college email was proven by opening our mail. */
  college_verified_at?: string | null;
  onboarding_completed: boolean;
  is_public: boolean;
  theme_preference?: 'light' | 'dark' | null;
  preferred_mode?: 'guide' | 'classic' | null;
  created_at: string;
  updated_at: string;
}

// --- Subjects ---
export type ContentStatus = 'draft' | 'published' | 'archived';

export interface Subject {
  id: string;
  name: string;
  code: string;
  slug: string;
  semester: number;
  description: string | null;
  status: ContentStatus;
  sort_order: number;
  created_at: string;
  updated_at: string;
  units?: Unit[];
}

export interface Unit {
  id: string;
  subject_id: string;
  name: string;
  unit_number: number;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  topics?: Topic[];
}

export interface Topic {
  id: string;
  unit_id: string;
  name: string;
  description: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  completed?: boolean;
}

export interface StudentTopicProgress {
  id: string;
  student_id: string;
  topic_id: string;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

// --- Resources ---
export type ResourceType =
  | 'notes'
  | 'presentation'
  | 'pdf'
  | 'study_guide'
  | 'formula_sheet'
  | 'past_paper'
  | 'reference_link'
  | 'supplementary';

export interface Resource {
  id: string;
  subject_id: string;
  unit_id: string | null;
  title: string;
  description: string | null;
  file_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
  resource_type: ResourceType;
  source_attribution: string | null;
  distribution_permission: string;
  tags: string[];
  download_count: number;
  status: ContentStatus;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

// --- Prompts ---
export type PromptCategory =
  | 'explanation'
  | 'notes'
  | 'revision'
  | 'five_mark'
  | 'ten_mark'
  | 'flashcards'
  | 'practice'
  | 'formula'
  | 'case_study'
  | 'doubt'
  | 'last_minute';

export interface PromptTemplate {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  content: string;
  category: PromptCategory;
  target_tool: string;
  tags: string[];
  is_featured: boolean;
  status: ContentStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// --- Rescue Kit ---
export type RescueItemType =
  | 'summary'
  | 'definition'
  | 'formula'
  | 'concept'
  | 'practice'
  | 'checklist';

export interface RescueKit {
  id: string;
  subject_id: string;
  title: string;
  description: string | null;
  is_featured: boolean;
  status: ContentStatus;
  sort_order: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  items?: RescueKitItem[];
}

export interface RescueKitItem {
  id: string;
  rescue_kit_id: string;
  title: string;
  content: string;
  item_type: RescueItemType;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// --- Topper's Corner ---
export type AdviceType = 'general' | 'subject' | 'revision' | 'mistakes' | 'interview';

export interface TopperAdvice {
  id: string;
  subject_id: string | null;
  contributor_name: string;
  contributor_batch: string | null;
  contributor_pseudonym: string | null;
  title: string;
  content: string;
  advice_type: AdviceType;
  video_url: string | null;
  is_featured: boolean;
  status: 'draft' | 'pending_review' | 'published' | 'archived';
  submitted_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

// --- Doubt Drop ---
export type DoubtStatus = 'open' | 'resolved' | 'closed' | 'flagged';

export interface DoubtPost {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  content: string;
  tags: string[];
  status: DoubtStatus;
  is_anonymous: boolean;
  author_id: string;
  accepted_answer_id: string | null;
  view_count: number;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, 'nickname' | 'avatar_url'>;
  answer_count?: number;
}

export interface DoubtAnswer {
  id: string;
  post_id: string;
  content: string;
  author_id: string;
  is_accepted: boolean;
  vote_count: number;
  status: 'visible' | 'hidden' | 'flagged';
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, 'nickname' | 'avatar_url'>;
}

// --- Quiz ---
export type Difficulty = 'easy' | 'medium' | 'hard';
export type QuestionSourceType = 'ai_generated' | 'manual' | 'demo';
export type QuestionStatus = 'draft' | 'review' | 'approved' | 'rejected' | 'archived';

export interface Question {
  id: string;
  subject_id: string;
  topic_id: string | null;
  question_text: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  difficulty: Difficulty;
  source_type: QuestionSourceType;
  source_reference: string | null;
  ai_model: string | null;
  status: QuestionStatus;
  review_notes: string | null;
  reviewed_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuizAttempt {
  id: string;
  user_id: string;
  subject_id: string;
  topic_id: string | null;
  difficulty: string;
  total_questions: number;
  correct_answers: number;
  score: number;
  time_taken_seconds: number | null;
  completed_at: string;
  created_at: string;
}

// --- Battle Arena ---
export type BattleStatus = 'waiting' | 'ready' | 'active' | 'completed' | 'cancelled' | 'forfeited';

export interface BattleRoom {
  id: string;
  subject_id: string;
  topic_id: string | null;
  difficulty: string;
  question_count: number;
  time_per_question: number;
  max_score: number;
  room_code: string;
  status: BattleStatus;
  created_by: string;
  winner_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  subject?: Subject;
  participants?: BattleParticipant[];
}

export interface BattleParticipant {
  id: string;
  room_id: string;
  user_id: string;
  is_ready: boolean;
  score: number;
  total_time_ms: number;
  joined_at: string;
  profile?: Pick<Profile, 'nickname' | 'avatar_url' | 'full_name'>;
}

export interface BattleQuestion {
  id: string;
  room_id: string;
  question_id: string;
  question_order: number;
  revealed_at: string | null;
  created_at: string;
  question?: Omit<Question, 'correct_answer'>;
}

export interface BattleAnswer {
  id: string;
  room_id: string;
  question_id: string;
  user_id: string;
  selected_answer: number | null;
  is_correct: boolean;
  time_taken_ms: number;
  answered_at: string;
}

// --- Gamification ---
export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: 'academic' | 'social' | 'battle' | 'contribution';
  requirement_type: string;
  requirement_value: number;
  xp_reward: number;
  created_at: string;
}

export interface XPEvent {
  id: string;
  user_id: string;
  amount: number;
  source_type: 'quiz' | 'battle' | 'contribution' | 'achievement' | 'admin';
  source_id: string | null;
  description: string;
  created_at: string;
}

// --- Tournaments ---
export type TournamentStatus = 'draft' | 'registration' | 'active' | 'completed' | 'cancelled';

export interface Tournament {
  id: string;
  name: string;
  description: string | null;
  subject_id: string | null;
  difficulty: string;
  max_participants: number;
  status: TournamentStatus;
  registration_deadline: string;
  starts_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// --- Announcements ---
export interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: 'normal' | 'important' | 'urgent';
  is_active: boolean;
  expires_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// --- Bookmarks ---
export interface Bookmark {
  id: string;
  user_id: string;
  bookmarkable_type: string;
  bookmarkable_id: string;
  created_at: string;
}

// --- Offline Packs ---
export interface OfflinePack {
  id: string;
  subject_id: string | null;
  title: string;
  description: string | null;
  version: string;
  status: ContentStatus;
  pack_data: { resource_ids: string[] };
  download_count: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// --- Invitations ---
export interface Invitation {
  id: string;
  code: string;
  email: string | null;
  role: UserRole;
  uses_remaining: number;
  expires_at: string;
  created_by: string;
  used_by: string | null;
  created_at: string;
}

// --- API / Utility Types ---
export interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface NavItem {
  title: string;
  href: string;
  icon: string;
  badge?: string | number;
  children?: NavItem[];
}

// --- AI Study Companion & RAG Studio ---
export interface DocumentChunk {
  id: string;
  resource_id: string;
  subject_id: string;
  unit_id: string | null;
  chunk_index: number;
  page_number: number | null;
  section_title: string | null;
  content: string;
  token_count: number;
  is_ai_enabled: boolean;
  created_at: string;
}

export interface StudyCitation {
  id: string;
  documentTitle: string;
  pageNumber: number | null;
  section: string | null;
  snippet: string;
  resourceId?: string;
  versionId?: string | null;
  paragraph?: number;
}

export interface StudyChatSession {
  id: string;
  user_id: string;
  subject_id: string | null;
  title: string;
  selected_resource_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface StudyChatMessage {
  id: string;
  session_id: string;
  user_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  citations: StudyCitation[];
  model_used: string;
  created_at: string;
}

export type StudioToolType =
  | 'flashcards'
  | 'notes'
  | 'revision'
  | 'questions'
  | 'explain_simply'
  | 'problem_solver';

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
  key_principle: string;
  citation?: string;
}

export interface PracticeQuestionItem {
  id: string;
  question: string;
  scenario?: string;
  marking_scheme: string[];
  solution: string;
  citation?: string;
}

export interface ProblemSolverItem {
  title: string;
  problem_statement: string;
  steps: { step_number: number; instruction: string; rationale: string; output: string }[];
  final_summary: string;
}

export interface StudioArtifact {
  id: string;
  session_id?: string;
  user_id: string;
  tool_type: StudioToolType;
  title: string;
  content: {
    flashcards?: FlashcardItem[];
    notes_markdown?: string;
    revision_summary?: {
      core_concept: string;
      definitions: { term: string; definition: string }[];
      top_traps: string[];
      formulas?: string[];
    };
    practice_questions?: PracticeQuestionItem[];
    plain_explanation?: {
      headline: string;
      simple_analogy: string;
      key_takeaways: string[];
      common_misconception: string;
    };
    problem_solution?: ProblemSolverItem;
  };
  selected_resource_ids: string[];
  created_at: string;
}


