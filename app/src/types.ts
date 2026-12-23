export type MistakeCategory =
  | 'Conceptual Gap'
  | 'Silly / Calculation'
  | 'Formula Forgotten'
  | 'Time Pressure';

export interface MistakeLog {
  id: string;
  user_id?: string;
  subject_id?: string | null;
  mock_test_id?: string | null;
  title: string;
  category: MistakeCategory;
  fix_note?: string | null;
  image_url?: string | null;
  is_resolved: boolean;
  created_at: string;
}

export interface GateSubject {
  id: string;
  name: string;
  color: string;
}

export interface GateTopic {
  id: string;
  subject_id: string;
  topic_name: string;
}

export interface AppConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  userId: string;
  geminiApiKey: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceMistake: string;
}
