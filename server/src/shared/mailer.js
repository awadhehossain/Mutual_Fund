const fs = require('fs/promises');
const path = require('path');
const nodemailer = require('nodemailer');
const env = require('../config/env');

// With SMTP settings in .env, mail goes out through that server. Without them (development),
// each email is saved as a text file in server/dev-outbox/ and its first link is printed in
// the server console, so password reset can be tried without an email account.

let transport = null;
function getTransport() {
  if (!env.mail.smtpHost) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.mail.smtpHost,
      port: env.mail.smtpPort,
      secure: env.mail.smtpPort === 465,
      auth: env.mail.smtpUser ? { user: env.mail.smtpUser, pass: env.mail.smtpPassword } : undefined,
    });
  }
  return transport;
}

async function sendMail({ to, subject, text }) {
  const smtp = getTransport();
  if (smtp) {
    await smtp.sendMail({ from: env.mail.from, to, subject, text });
    return { delivered: 'smtp' };
  }
  if (env.nodeEnv === 'production') throw new Error('SMTP is not configured.');
  await fs.mkdir(env.mail.outboxDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(env.mail.outboxDir, `${stamp}-${to.replace(/[^a-z0-9@._-]/gi, '_')}.txt`);
  await fs.writeFile(file, `From: ${env.mail.from}\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`, 'utf8');
  const link = text.match(/https?:\/\/\S+/);
  // eslint-disable-next-line no-console
  console.log(`[mail] (dev outbox) to ${to}: ${subject}${link ? `\n[mail] link: ${link[0]}` : ''}`);
  return { delivered: 'outbox', file };
}

module.exports = { sendMail };
