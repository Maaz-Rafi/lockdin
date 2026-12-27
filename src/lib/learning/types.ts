export type Publication = 'draft' | 'published' | 'archived';
export type MaterialCategory =
  | 'professor'
  | 'premium_lockdin'
  | 'short_written';
export interface LearningSubject {
  id: string;
  name: string;
  code: string;
  slug: string;
  semester: number;
  credits?: number | null;
  description: string;
  status: Publication;
  sort_order: number;
}
export interface Chapter {
  id: string;
  subject_id: string;
  name: string;
  unit_number: number;
  display_label?: string | null;
  description: string;
  status: Publication;
  sort_order: number;
}
export interface LearningTopic {
  chapter_coverage?: boolean;
  id: string;
  unit_id: string;
  name: string;
  description: string;
  status: Publication;
  sort_order: number;
}
export interface LearningResource {
  id: string;
  subject_id: string;
  unit_id: string | null;
  title: string;
  description: string;
  category: 'teacher' | 'student' | 'premium' | MaterialCategory;
  file_kind: 'pdf' | 'ppt' | 'pptx' | 'docx' | 'xlsx' | 'jpeg' | 'png' | 'link';
  reference_url: string | null;
  source_attribution: string;
  distribution_approved: boolean;
  distribution_permission: string;
  preview_enabled: boolean;
  requires_subscription: boolean;
  is_ai_enabled: boolean;
  status: Publication;
  active_version_id: string | null;
  pending_version_id: string | null;
  accessible?: boolean;
  downloadable?: boolean;
  download_enabled?: boolean;
  page_count?: number | null;
}
export interface Entitlement {
  student_id: string;
  starts_at: string;
  expires_at: string;
  revoked_at: string | null;
  note: string;
}
export interface ExamEvent {
  id: string;
  name: string;
  semester: number;
  exam_type: 'mid_sem' | 'end_sem';
  start_date: string;
  start_time: string | null;
  end_date: string | null;
  timezone: 'Asia/Kolkata';
  active: boolean;
  featured: boolean;
  status: Publication;
  updated_at: string;
}
export interface SyllabusRevision {
  id: string;
  subject_id: string;
  exam_type: 'mid_sem' | 'end_sem';
  title: string;
  instructions: string;
  status: Publication;
  sort_order: number;
  updated_at: string;
  document?: { file_name: string; file_size: number } | null;
}
export interface SyllabusItem {
  id: string;
  syllabus_id: string;
  topic_id: string;
  included: boolean;
  note: string;
  sort_order: number;
}
export interface AcademicBatch {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: 'active' | 'archived';
  current_semester_id: string | null;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}
export interface AcademicSemester {
  id: string;
  batch_id?: string | null;
  name: string;
  semester_number: number;
  academic_year: string;
  batch_label: string;
  description: string;
  status: Publication;
  sort_order: number;
  is_current: boolean;
  created_at?: string;
  updated_at?: string;
}
export interface SemesterSubject {
  semester_id: string;
  subject_id: string;
  sort_order: number;
}
export interface DashboardContinueItem {
  href: string;
  label: string;
  detail: string;
  percent: number | null;
  remainingMinutes: number | null;
  sourceType: 'document' | 'session' | 'chapter';
}
export interface DashboardLeaderboardRow {
  rank: number;
  nickname: string;
  xp: number;
  own: boolean;
  avatar_seed?: string | null;
  avatar_key?: string | null;
  avatar_url?: string | null;
  avatar_status?: 'preset' | 'approved' | 'rejected' | null;
}
export interface DashboardExtras {
  continueItem: DashboardContinueItem | null;
  studyStreakDays: number;
  leaderboardTop: DashboardLeaderboardRow[];
  myLeaderboardRow: DashboardLeaderboardRow | null;
  lockieAssets: {
    hasWave: boolean;
    hasSmile: boolean;
  };
}
export interface Catalog {
  batches?: AcademicBatch[];
  semesters?: AcademicSemester[];
  semesterSubjects?: SemesterSubject[];
  effectiveSemester?: {
    id: string | null;
    number: number;
    name: string;
    batchId: string | null;
    batchName: string | null;
    isViewingOverride?: boolean;
  };
  subjects: LearningSubject[];
  chapters: Chapter[];
  topics: LearningTopic[];
  resources: LearningResource[];
  syllabi: SyllabusRevision[];
  syllabusItems: SyllabusItem[];
  progress: string[];
  chapterProgress: string[];
  paid: boolean;
  entitlement: Entitlement | null;
  /** Where the student stopped reading (the Vault only). */
  lastStop?: { resourceId: string; page: number } | null;
}
