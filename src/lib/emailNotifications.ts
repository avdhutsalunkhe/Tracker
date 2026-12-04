import { format } from 'date-fns';
import { GateTopic, MistakeLog, Flashcard, DailyTask, GateSubject } from '../types';
import { getRevisionStage } from './constants';

const EMAIL_PREFS_KEY = 'avdhut_smtp_email_prefs_v1';
const LAST_AUTO_EMAIL_KEY = 'avdhut_last_auto_email_date_v1';

export interface EmailNotificationPrefs {
  enabled: boolean;
  recipientEmail: string;
  includeRevisions: boolean;
  includeTasks: boolean;
  includeMistakesAndFormulas: boolean;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
}

export function loadEmailPrefs(defaultEmail = ''): EmailNotificationPrefs {
  try {
    const raw = localStorage.getItem(EMAIL_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        enabled: Boolean(parsed.enabled),
        recipientEmail: parsed.recipientEmail || defaultEmail,
        includeRevisions: parsed.includeRevisions !== false,
        includeTasks: parsed.includeTasks !== false,
        includeMistakesAndFormulas: parsed.includeMistakesAndFormulas !== false,
        smtpHost: parsed.smtpHost || '',
        smtpPort: Number(parsed.smtpPort || 465),
        smtpUser: parsed.smtpUser || '',
        smtpPass: parsed.smtpPass || '',
      };
    }
  } catch {
    // ignore
  }
  return {
    enabled: false,
    recipientEmail: defaultEmail,
    includeRevisions: true,
    includeTasks: true,
    includeMistakesAndFormulas: true,
    smtpHost: '',
    smtpPort: 465,
    smtpUser: '',
    smtpPass: '',
  };
}

export function saveEmailPrefs(prefs: EmailNotificationPrefs): void {
  try {
    localStorage.setItem(EMAIL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export async function sendSmtpEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  prefs?: EmailNotificationPrefs;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const smtp =
      params.prefs?.smtpHost && params.prefs?.smtpUser && params.prefs?.smtpPass
        ? {
            host: params.prefs.smtpHost,
            port: params.prefs.smtpPort || 465,
            user: params.prefs.smtpUser,
            pass: params.prefs.smtpPass,
          }
        : undefined;

    const resp = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
        smtp,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: (err as Error).message };
  }
}

export function buildStudyDigestEmail(params: {
  topics: GateTopic[];
  subjects: GateSubject[];
  tasks: DailyTask[];
  mistakes: MistakeLog[];
  flashcards: Flashcard[];
  prefs: EmailNotificationPrefs;
}): { subject: string; html: string; text: string; hasContent: boolean } {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const subjectMap = new Map(params.subjects.map((s) => [s.id, s.name]));

  const dueRevisions = params.prefs.includeRevisions
    ? params.topics.filter(
        (t) => t.next_revision_date && t.next_revision_date <= todayStr
      )
    : [];

  const pendingTasks = params.prefs.includeTasks
    ? params.tasks.filter((t) => t.task_date === todayStr && !t.completed)
    : [];

  const unresolvedMistakes = params.prefs.includeMistakesAndFormulas
    ? params.mistakes.filter((m) => !m.is_resolved)
    : [];

  const reviewFormulas = params.prefs.includeMistakesAndFormulas
    ? params.flashcards.filter((f) => f.needs_review)
    : [];

  const hasContent =
    dueRevisions.length > 0 ||
    pendingTasks.length > 0 ||
    unresolvedMistakes.length > 0 ||
    reviewFormulas.length > 0;

  const subject = `GATE Tracker (${todayStr}): ${dueRevisions.length} Revisions Due · ${pendingTasks.length} Tasks`;

  const revHtml =
    dueRevisions.length > 0
      ? `<h3 style="color:#4f46e5;margin:16px 0 8px;">Due & Overdue Revisions (${dueRevisions.length})</h3>
         <ul style="padding-left:18px;margin:0;">
           ${dueRevisions
             .map((t) => {
               const stage = getRevisionStage(t.revision_count || 0);
               const subName = subjectMap.get(t.subject_id) || 'General';
               return `<li style="margin-bottom:8px;">
                 <strong>${t.topic_name}</strong> (${subName}) — <em>${stage.title} · ${stage.timing}</em><br/>
                 <span style="color:#475569;font-size:13px;">${stage.action}</span>
               </li>`;
             })
             .join('')}
         </ul>`
      : '';

  const taskHtml =
    pendingTasks.length > 0
      ? `<h3 style="color:#0284c7;margin:16px 0 8px;">Today's Pending Tasks (${pendingTasks.length})</h3>
         <ul style="padding-left:18px;margin:0;">
           ${pendingTasks.map((t) => `<li style="margin-bottom:4px;">${t.title}</li>`).join('')}
         </ul>`
      : '';

  const extraHtml =
    unresolvedMistakes.length > 0 || reviewFormulas.length > 0
      ? `<h3 style="color:#d97706;margin:16px 0 8px;">Mistakes & Formulas to Review</h3>
         <p style="margin:0;color:#475569;font-size:13px;">
           Unresolved Mistakes: <strong>${unresolvedMistakes.length}</strong> · Formulas marked for review: <strong>${reviewFormulas.length}</strong>
         </p>`
      : '';

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">
      <h2 style="margin:0 0 4px;color:#1e293b;">GATE Study & Revision Digest</h2>
      <p style="margin:0 0 16px;font-size:13px;color:#64748b;">Date: ${todayStr}</p>
      ${revHtml || '<p style="font-size:13px;color:#64748b;">No revisions due today.</p>'}
      ${taskHtml}
      ${extraHtml}
    </div>
  `;

  const textLines = [
    `GATE Study & Revision Digest (${todayStr})`,
    '',
    `Due Revisions (${dueRevisions.length}):`,
    ...dueRevisions.map((t) => {
      const stage = getRevisionStage(t.revision_count || 0);
      return `- ${t.topic_name} [${stage.title} · ${stage.timing}]: ${stage.action}`;
    }),
    '',
    `Pending Tasks (${pendingTasks.length}):`,
    ...pendingTasks.map((t) => `- ${t.title}`),
    '',
    `Unresolved Mistakes: ${unresolvedMistakes.length} | Formulas for Review: ${reviewFormulas.length}`,
  ];

  return { subject, html, text: textLines.join('\n'), hasContent };
}

export async function maybeSendAutoDailyEmail(params: {
  topics: GateTopic[];
  subjects: GateSubject[];
  tasks: DailyTask[];
  mistakes: MistakeLog[];
  flashcards: Flashcard[];
  defaultEmail?: string;
}): Promise<void> {
  const prefs = loadEmailPrefs(params.defaultEmail || '');
  if (!prefs.enabled || !prefs.recipientEmail.trim()) return;

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  try {
    if (localStorage.getItem(LAST_AUTO_EMAIL_KEY) === todayStr) return;
  } catch {
    return;
  }

  const digest = buildStudyDigestEmail({ ...params, prefs });
  if (!digest.hasContent) return;

  const res = await sendSmtpEmail({
    to: prefs.recipientEmail.trim(),
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
    prefs,
  });

  if (res.ok) {
    try {
      localStorage.setItem(LAST_AUTO_EMAIL_KEY, todayStr);
    } catch {
      // ignore
    }
  }
}
