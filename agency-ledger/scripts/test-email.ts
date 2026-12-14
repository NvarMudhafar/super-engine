/**
 * Sends one test email with the server's settings (NOTIFY_EMAIL, SMTP_URL), so
 * `sudo folio email` can tell at once whether they work.
 */
import { createMailer, mailConfigFromEnv } from '../server/mail.ts';

const mailer = createMailer(mailConfigFromEnv(process.env), () => {});
if (!mailer) {
  console.error('Emails are off: NOTIFY_EMAIL and SMTP_URL are not both set.');
  process.exit(1);
}
try {
  await mailer.send('Folio can email you', 'This is a test from your Folio server. From now on it emails you here when a new agency signs up.');
  console.log(`Sent a test email to ${process.env.NOTIFY_EMAIL}.`);
} catch (err) {
  console.error(`The test email failed: ${(err as Error).message}`);
  process.exit(1);
}
