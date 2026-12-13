import { format } from 'date-fns';
import { GateTopic, MistakeLog, Flashcard, DailyTask, GateSubject, AllottedSlot } from '../types';
import { getRevisionStage } from './constants';
import { apiUrl } from './apiBase';
import { supabase, isSupabaseConfigured } from './supabase';
import { pushCloudState } from './cloudSync';

const EMAIL_PREFS_KEY = 'avdhut_smtp_email_prefs_v1';
const LAST_AUTO_EMAIL_KEY = 'avdhut_last_auto_email_date_v1';

// Module-level locks prevent concurrent/duplicate sends from React StrictMode,
// rapid state updates, or overlapping 30s intervals.
let isSendingDailyDigest = false;
let isCheckingTaskEmails = false;
const inFlightTaskKeys = new Set<string>();

/**
 * Acquires a cross-device atomic pre-send lock in Supabase `sent_email_logs`.
 * Returns `true` if this caller owns the lock and should send the email,
 * or `false` if another tab/device already claimed/sent any of `dedupKeys`.
 */
async function acquireSupabaseEmailLock(params: {
  userId?: string;
  dedupKeys: string[];
  emailType: 'task_reminder' | 'daily_digest';
  taskId?: string;
  sentDate: string;
}): Promise<boolean> {
  const { userId, dedupKeys, emailType, taskId, sentDate } = params;
  if (!userId || !isSupabaseConfigured || !supabase || dedupKeys.length === 0) {
    return true; // Fallback to localStorage lock when offline / no Supabase user
  }

  try {
    // 1. Fast check if any dedupKey already exists (covers ID vs signature match)
    const { data: existing, error: selectErr } = await supabase
      .from('sent_email_logs')
      .select('dedup_key')
      .eq('user_id', userId)
      .in('dedup_key', dedupKeys)
      .limit(1);

    if (selectErr) {
      // Table might not exist yet before migration runs — fall back to localStorage
      return true;
    }
    if (existing && existing.length > 0) {
      return false;
    }

    // 2. Atomic insert of primary dedupKey (UNIQUE(user_id, dedup_key) prevents races)
    const rows = dedupKeys.map((k) => ({
      user_id: userId,
      dedup_key: k,
      email_type: emailType,
      task_id: taskId || null,
      sent_date: sentDate,
    }));

    const { error: insertErr } = await supabase.from('sent_email_logs').insert(rows[0]);
    if (insertErr) {
      if (insertErr.code === '23505') {
        return false; // Another device/tab won the race
      }
      return true;
    }

    // Record secondary dedup keys (best-effort)
    if (rows.length > 1) {
      await supabase.from('sent_email_logs').upsert(rows.slice(1), {
        onConflict: 'user_id,dedup_key',
        ignoreDuplicates: true,
      });
    }
    return true;
  } catch {
    return true;
  }
}

async function releaseSupabaseEmailLock(userId: string | undefined, dedupKeys: string[]): Promise<void> {
  if (!userId || !isSupabaseConfigured || !supabase || dedupKeys.length === 0) return;
  try {
    await supabase
      .from('sent_email_logs')
      .delete()
      .eq('user_id', userId)
      .in('dedup_key', dedupKeys);
  } catch {
    // ignore
  }
}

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

export function saveEmailPrefs(prefs: EmailNotificationPrefs, userId?: string): void {
  try {
    localStorage.setItem(EMAIL_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
  if (userId) {
    // Sync safe prefs (without password) to Supabase cloud_state so server cron sends emails even when UI is closed
    pushCloudState(
      userId,
      'smtp_email_prefs',
      {
        enabled: prefs.enabled,
        recipientEmail: prefs.recipientEmail,
        includeRevisions: prefs.includeRevisions,
        includeTasks: prefs.includeTasks,
        includeMistakesAndFormulas: prefs.includeMistakesAndFormulas,
      },
      300
    );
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

    const resp = await fetch(apiUrl('/api/send-email'), {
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
  userId?: string;
}): Promise<void> {
  if (isSendingDailyDigest) return;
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

  const digestKey = `digest:${todayStr}`;
  isSendingDailyDigest = true;
  try {
    const acquired = await acquireSupabaseEmailLock({
      userId: params.userId,
      dedupKeys: [digestKey],
      emailType: 'daily_digest',
      sentDate: todayStr,
    });
    if (!acquired) {
      try {
        localStorage.setItem(LAST_AUTO_EMAIL_KEY, todayStr);
      } catch {
        // ignore
      }
      return;
    }

    // Mark before sending so overlapping tabs/effects cannot send a duplicate
    try {
      localStorage.setItem(LAST_AUTO_EMAIL_KEY, todayStr);
    } catch {
      // ignore
    }

    const res = await sendSmtpEmail({
      to: prefs.recipientEmail.trim(),
      subject: digest.subject,
      html: digest.html,
      text: digest.text,
      prefs,
    });

    if (!res.ok) {
      await releaseSupabaseEmailLock(params.userId, [digestKey]);
      try {
        localStorage.removeItem(LAST_AUTO_EMAIL_KEY);
      } catch {
        // ignore
      }
    }
  } finally {
    isSendingDailyDigest = false;
  }
}

export async function sendAutoPlannerEmail(params: {
  slotDate: string;
  slots: AllottedSlot[];
  defaultEmail?: string;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const prefs = loadEmailPrefs(params.defaultEmail || '');
  if (!prefs.enabled || !prefs.recipientEmail.trim()) {
    return { ok: false, skipped: true };
  }
  const daySlots = params.slots
    .filter((s) => s.slot_date === params.slotDate)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  if (daySlots.length === 0) return { ok: false, skipped: true };

  const rowsHtml = daySlots
    .map(
      (s) =>
        `<li><strong>${s.start_time} – ${s.end_time}</strong>: ${s.title} <em>(${s.slot_type})</em></li>`
    )
    .join('');
  const textLines = daySlots.map(
    (s) => `- ${s.start_time} - ${s.end_time}: ${s.title} (${s.slot_type})`
  );

  return sendSmtpEmail({
    to: prefs.recipientEmail.trim(),
    subject: `Auto-Planned Schedule for ${params.slotDate} (${daySlots.length} study slots)`,
    html: `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;">
      <h2>Auto-Planner Schedule (${params.slotDate})</h2>
      <p>Your free study windows have been auto-planned:</p>
      <ul>${rowsHtml}</ul>
    </div>`,
    text: `Auto-Planner Schedule (${params.slotDate}):\n\n${textLines.join('\n')}`,
    prefs,
  });
}

const SENT_TASK_REMINDERS_KEY = 'avdhut_sent_task_emails_v1';

/**
 * Checks today's uncompleted tasks with a `[HH:mm]` time prefix and sends
 * a SINGLE automatic SMTP email per task when that time arrives.
 */
export async function checkAndSendTimedTaskEmails(params: {
  tasks: DailyTask[];
  defaultEmail?: string;
  userId?: string;
}): Promise<string[]> {
  if (isCheckingTaskEmails) return [];

  const prefs = loadEmailPrefs(params.defaultEmail || '');
  if (!prefs.enabled || !prefs.recipientEmail.trim()) return [];

  isCheckingTaskEmails = true;
  try {
    const now = new Date();
    const todayStr = format(now, 'yyyy-MM-dd');
    const nowHHMM = format(now, 'HH:mm');

    const loadSentMap = (): Record<string, string> => {
      try {
        const raw = localStorage.getItem(SENT_TASK_REMINDERS_KEY);
        return raw ? JSON.parse(raw) : {};
      } catch {
        return {};
      }
    };

    const saveSentMap = (map: Record<string, string>) => {
      try {
        localStorage.setItem(SENT_TASK_REMINDERS_KEY, JSON.stringify(map));
      } catch {
        // ignore
      }
    };

    const sentMap = loadSentMap();
    const triggered: string[] = [];
    const todayPending = params.tasks.filter((t) => t.task_date === todayStr && !t.completed);

    for (const task of todayPending) {
      const m = task.title.match(/^\[(\d{2}:\d{2})\]\s*(.+)$/);
      if (!m) continue;
      const taskTime = m[1];
      const cleanTitle = m[2].trim();

      // Deduplicate by BOTH task.id and normalized (date + time + title) signature
      // so optimistic local ID -> Supabase UUID swap never sends a second email.
      const idKey = `${todayStr}:${task.id}`;
      const sigKey = `${todayStr}:${taskTime}:${cleanTitle.toLowerCase()}`;

      if (
        sentMap[idKey] ||
        sentMap[sigKey] ||
        inFlightTaskKeys.has(idKey) ||
        inFlightTaskKeys.has(sigKey)
      ) {
        continue;
      }

      if (nowHHMM >= taskTime) {
        // Lock locally & in Supabase BEFORE awaiting network request so no device/tab sends twice
        inFlightTaskKeys.add(idKey);
        inFlightTaskKeys.add(sigKey);
        sentMap[idKey] = `pending:${Date.now()}`;
        sentMap[sigKey] = `pending:${Date.now()}`;
        saveSentMap(sentMap);

        try {
          const acquired = await acquireSupabaseEmailLock({
            userId: params.userId,
            dedupKeys: [sigKey, idKey],
            emailType: 'task_reminder',
            taskId: task.id,
            sentDate: todayStr,
          });

          if (!acquired) {
            const stamp = new Date().toISOString();
            const latestMap = loadSentMap();
            latestMap[idKey] = stamp;
            latestMap[sigKey] = stamp;
            sentMap[idKey] = stamp;
            sentMap[sigKey] = stamp;
            saveSentMap(latestMap);
            continue;
          }

          const res = await sendSmtpEmail({
            to: prefs.recipientEmail.trim(),
            subject: `Task Reminder (${taskTime}): ${cleanTitle}`,
            html: `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;">
              <h3>Task Reminder — ${taskTime}</h3>
              <p><strong>${cleanTitle}</strong> (${task.priority} priority)</p>
            </div>`,
            text: `Task Reminder (${taskTime}): ${cleanTitle} (${task.priority} priority)`,
            prefs,
          });

          const latestMap = loadSentMap();
          if (res.ok) {
            const stamp = new Date().toISOString();
            latestMap[idKey] = stamp;
            latestMap[sigKey] = stamp;
            sentMap[idKey] = stamp;
            sentMap[sigKey] = stamp;
            saveSentMap(latestMap);
            triggered.push(cleanTitle);
          } else {
            // Rollback pending marker only if SMTP send actually failed
            await releaseSupabaseEmailLock(params.userId, [sigKey, idKey]);
            delete latestMap[idKey];
            delete latestMap[sigKey];
            delete sentMap[idKey];
            delete sentMap[sigKey];
            saveSentMap(latestMap);
          }
        } finally {
          inFlightTaskKeys.delete(idKey);
          inFlightTaskKeys.delete(sigKey);
        }
      }
    }

    return triggered;
  } finally {
    isCheckingTaskEmails = false;
  }
}
