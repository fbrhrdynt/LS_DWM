import nodemailer from 'nodemailer';
import path from 'node:path';
import { renderTransactionalEmail } from './email-template.service.js';

function bool(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').toLowerCase());
}

export function mailConfiguration() {
  return {
    configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM),
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: bool(process.env.SMTP_SECURE),
    from: process.env.SMTP_FROM || '',
    userConfigured: Boolean(process.env.SMTP_USER)
  };
}

function transporter() {
  const config = mailConfiguration();
  if (!config.configured) return null;

  const auth = process.env.SMTP_USER
    ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS || ''
      }
    : undefined;

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
}

export async function sendPasswordResetEmail({ to, name, resetUrl, ttlMinutes }) {
  return sendTransactionalEmail({ to, title: 'Reset your password', name,
    description: 'A password reset was requested for your MudAxis account.',
    actionUrl: resetUrl, actionLabel: 'Reset password', ttlMinutes,
    securityNotice: 'If you did not request this reset, ignore this email. Your password has not changed. Never share this link.' });
}

export async function sendTransactionalEmail({ to, ...message }) {
  const tx = transporter();
  if (!tx) return { sent: false, reason: 'smtp-not-configured' };
  const result = await tx.sendMail({
    from: process.env.SMTP_FROM,
    to,
    ...renderTransactionalEmail(message),
    attachments: [{ filename: 'mudaxis.png', path: path.resolve('public/brand/email-logo.png'), cid: 'mudaxis-logo' }]
  });
  if (!result.accepted?.length || result.rejected?.length) throw new Error('The mail server did not accept this message.');
  return { sent: true };
}

export async function sendAdminOperationalEmail({ to, verificationCode = null }) {
  const tx = transporter();
  if (!tx) throw new Error('Email service is not configured. Ask the server administrator to configure SMTP.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to || ''))) throw new Error('Your account needs a valid email address before email testing.');
  await sendTransactionalEmail({
    to, title: verificationCode ? 'Verify your email' : 'SMTP test',
    description: verificationCode ? 'Verify your administrator email by entering this code in Admin Operations.' : 'This test message was requested from your MudAxis administrator account.',
    otp: verificationCode, ttlMinutes: 15
  });
  return { accepted: true };
}
