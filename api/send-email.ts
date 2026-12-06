import nodemailer from 'nodemailer';

interface SmtpOverride {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
}

interface EmailRequestBody {
  to?: string;
  subject?: string;
  html?: string;
  text?: string;
  smtp?: SmtpOverride;
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body: EmailRequestBody =
      typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

    const to = (body.to || '').trim();
    const subject = (body.subject || 'GATE Study Tracker Notification').trim();
    const html = body.html || '';
    const text = body.text || '';

    if (!to) {
      res.status(400).json({ error: 'Recipient email ("to") is required.' });
      return;
    }

    const host = (body.smtp?.host || process.env.SMTP_HOST || '').trim();
    const port = Number(body.smtp?.port || process.env.SMTP_PORT || 465);
    const user = (body.smtp?.user || process.env.SMTP_USER || '').trim();
    const pass = (body.smtp?.pass || process.env.SMTP_PASS || '').replace(/\s+/g, '');
    const from = (body.smtp?.from || process.env.SMTP_FROM || user).trim();

    if (!host || !user || !pass) {
      res.status(400).json({
        error:
          'SMTP is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in Vercel Environment Variables OR click "Configure Custom SMTP" in Settings.',
      });
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user, pass },
    });

    const info = await transporter.sendMail({
      from: from ? `"GATE Study Tracker" <${from}>` : user,
      to,
      subject,
      text,
      html: html || `<pre style="font-family:sans-serif">${text}</pre>`,
    });

    res.status(200).json({ ok: true, messageId: info.messageId });
  } catch (err: any) {
    res.status(500).json({
      error: err?.message || 'Failed to send SMTP email.',
    });
  }
}
