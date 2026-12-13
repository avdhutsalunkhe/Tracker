import { convertPdfToMarkdown } from './pdfToMarkdown';
import { AgentActionItem, AgentImagePart } from './geminiClient';
import {
  GateSubject,
  HabitTimeSlot,
  MistakeCategory,
  MistakeLog,
  PriorityLevel,
  TimetableBlock,
} from '../types';

/**
 * Extracts text/markdown from a PDF strictly in browser memory (never uploaded to DB/Storage).
 */
export async function extractLocalPdfText(file: File): Promise<{ text: string; pageCount: number }> {
  const res = await convertPdfToMarkdown(file);
  return {
    text: res.markdown,
    pageCount: res.pageCount,
  };
}

/**
 * Converts a local screenshot/image File into an in-memory base64 part for Gemini multimodal.
 */
export async function fileToBase64Part(file: File): Promise<AgentImagePart> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read image ${file.name}`));
    reader.readAsDataURL(file);
  });
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return {
    name: file.name,
    mimeType: file.type || 'image/png',
    dataBase64: base64,
  };
}

export interface AgentExecutionContext {
  subjects: GateSubject[];
  addTask: (title: string, priority: PriorityLevel, date?: string) => Promise<void>;
  addHabit: (title: string, time_slot: HabitTimeSlot) => Promise<void>;
  addTimetableBlock: (
    block: Omit<TimetableBlock, 'id' | 'user_id' | 'created_at'>
  ) => Promise<void>;
  addMistake: (
    data: Omit<MistakeLog, 'id' | 'user_id' | 'is_resolved' | 'created_at'>
  ) => Promise<void>;
  addFlashcard: (subjectId: string | null, frontPrompt: string, backAnswer: string) => Promise<void>;
}

export interface ExecutedActionResult {
  id: string;
  status: 'done' | 'failed';
  message: string;
}

function resolveSubjectId(subjects: GateSubject[], name?: string): string {
  if (!subjects.length) return '';
  const target = (name || '').trim().toLowerCase();
  if (!target) return subjects[0].id;
  const found =
    subjects.find((s) => s.name.toLowerCase() === target) ||
    subjects.find((s) => s.name.toLowerCase().includes(target) || target.includes(s.name.toLowerCase()));
  return found?.id || subjects[0].id;
}

const VALID_MISTAKE_CATEGORIES: MistakeCategory[] = [
  'Conceptual Gap',
  'Silly / Calculation',
  'Formula Forgotten',
  'Time Pressure',
];

export async function executeAgentAction(
  action: AgentActionItem,
  ctx: AgentExecutionContext
): Promise<ExecutedActionResult> {
  const p = action.payload || {};
  try {
    if (action.type === 'add_task') {
      const title = String(p.title || action.label || '').trim();
      if (!title) throw new Error('Task title missing');
      const prio: PriorityLevel =
        p.priority === 'High' || p.priority === 'Low' ? p.priority : 'Medium';
      const dateStr = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : undefined;
      await ctx.addTask(title, prio, dateStr);
      return { id: action.id, status: 'done', message: `Task added: ${title}` };
    }

    if (action.type === 'add_habit') {
      const title = String(p.title || action.label || '').trim();
      if (!title) throw new Error('Habit title missing');
      const slot: HabitTimeSlot =
        p.time_slot === 'Morning' ||
        p.time_slot === 'Afternoon' ||
        p.time_slot === 'Evening'
          ? p.time_slot
          : 'Anytime';
      await ctx.addHabit(title, slot);
      return { id: action.id, status: 'done', message: `Habit added: ${title}` };
    }

    if (action.type === 'add_timetable_block') {
      const title = String(p.title || action.label || '').trim();
      if (!title) throw new Error('Timetable block title missing');
      await ctx.addTimetableBlock({
        title,
        start_time: String(p.start_time || '09:00'),
        end_time: String(p.end_time || '10:00'),
        day_type:
          p.day_type === 'Weekday' || p.day_type === 'Weekend' ? p.day_type : 'All Days',
        category:
          p.category === 'Fixed' ||
          p.category === 'Rest' ||
          p.category === 'Commute' ||
          p.category === 'Personal'
            ? p.category
            : 'Fixed',
      });
      return { id: action.id, status: 'done', message: `Timetable block added: ${title}` };
    }

    if (action.type === 'add_mistake') {
      const title = String(p.title || action.label || '').trim();
      if (!title) throw new Error('Mistake title missing');
      const cat: MistakeCategory = VALID_MISTAKE_CATEGORIES.includes(p.category)
        ? p.category
        : 'Conceptual Gap';
      const subjId = resolveSubjectId(ctx.subjects, p.subjectName);
      await ctx.addMistake({
        subject_id: subjId,
        title,
        category: cat,
        fix_note: String(p.fix_note || ''),
      });
      return { id: action.id, status: 'done', message: `Mistake logged: ${title}` };
    }

    if (action.type === 'add_flashcard') {
      const front = String(p.front_prompt || action.label || '').trim();
      const back = String(p.back_answer || '').trim();
      if (!front || !back) throw new Error('Flashcard front/back missing');
      const subjId = resolveSubjectId(ctx.subjects, p.subjectName) || null;
      await ctx.addFlashcard(subjId, front, back);
      return { id: action.id, status: 'done', message: `Flashcard saved: ${front.slice(0, 40)}` };
    }

    return { id: action.id, status: 'failed', message: `Unsupported action: ${action.type}` };
  } catch (err: any) {
    return {
      id: action.id,
      status: 'failed',
      message: err?.message || 'Execution failed',
    };
  }
}
