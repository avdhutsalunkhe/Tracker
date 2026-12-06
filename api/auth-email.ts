import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';

interface AuthEmailBody {
  type?: 'signup' | 'recovery';
  email?: string;
  password?: string;
  redirectTo?: string;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body: AuthEmailBody =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

    const type = body.type || 'recovery';
    const email = (body.email || '').trim();
    const password = body.password || '';
    const redirectTo = body.redirectTo || '';

    const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const host = (process.env.SMTP_HOST || '').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const user = (process.env.SMTP_USER || '').trim();
    const pass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
    const from = (process.env.SMTP_FROM || user).trim();

    if (!supabaseUrl || !serviceRoleKey || !host || !user || !pass) {
      res.status(200).json({ fallback: true });
      return;
    }

    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const linkRes =
      type === 'signup'
        ? await supabaseAdmin.auth.admin.generateLink({
            type: 'signup',
            email,
            password,
            options: redirectTo ? { redirectTo } : undefined,
          })
        : await supabaseAdmin.auth.admin.generateLink({
            type: 'recovery',
            email,
            options: redirectTo ? { redirectTo } : undefined,
          });

    if (linkRes.error) {
      res.status(400).json({ error: linkRes.error.message });
      return;
    }

    const actionLink = linkRes.data?.properties?.action_link;
    if (!actionLink) {
      res.status(500).json({ error: 'Could not generate auth link.' });
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user, pass },
    });

    const subject =
      type === 'signup'
        ? 'Verify your GATE Study Tracker account'
        : 'Reset your GATE Study Tracker password';

    const heading =
      type === 'signup' ? 'Confirm Your Email Address' : 'Reset Your Password';

    const buttonLabel =
      type === 'signup' ? 'Verify Email & Activate Account' : 'Reset Password';

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;color:#0f172a;">
        <h2 style="margin:0 0 8px;">${heading}</h2>
        <p style="font-size:14px;color:#475569;line-height:1.5;">
          Click the button below to continue with your GATE Study Tracker account (${email}):
        </p>
        <p style="margin:24px 0;">
          <a href="${actionLink}" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">
            ${buttonLabel}
          </a>
        </p>
        <p style="font-size:12px;color:#64748b;word-break:break-all;">
          If the button does not work, copy this link: ${actionLink}
        </p>
      </div>
    `;

    await transporter.sendMail({
      from: from ? `"GATE Study Tracker" <${from}>` : user,
      to: email,
      subject,
      text: `${heading}\n\nOpen this link: ${actionLink}`,
      html,
    });

    res.status(200).json({ ok: true, sentViaSmtp: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to send auth email.' });
  }
}
