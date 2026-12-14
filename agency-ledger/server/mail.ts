/**
 * Emails to the person who runs Folio (not to agencies): "a new agency signed
 * up". Off until the server has both settings, which `sudo folio email` writes:
 *
 *   NOTIFY_EMAIL=you@gmail.com
 *   SMTP_URL=smtps://you%40gmail.com:APP-PASSWORD@smtp.gmail.com:465
 *
 * With Gmail, the password is an app password (Google Account → Security →
 * 2-Step Verification → App passwords), never the account's own password.
 *
 * A small SMTP client over TLS (port 465), so there is nothing to install.
 * Sending never holds up the request that caused it, and a failed email is
 * only logged: the books are the record, an email is a courtesy.
 */
import { connect as tlsConnect } from 'node:tls';
import { connect as tcpConnect, type Socket } from 'node:net';
import { randomUUID } from 'node:crypto';

export interface MailConfig {
  /** Where the notices go. */
  to: string;
  /** smtps://user:password@host:465 (smtp:// only for tests on this machine). */
  url: string;
}

export function mailConfigFromEnv(env: NodeJS.ProcessEnv): MailConfig | undefined {
  if (!env.NOTIFY_EMAIL || !env.SMTP_URL) return undefined;
  return { to: env.NOTIFY_EMAIL, url: env.SMTP_URL };
}

export interface Mailer {
  send(subject: string, text: string): Promise<void>;
}

/** Encoded-word for a subject with any non-ASCII (an agency's name in Kurdish). */
const header = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);

/** The message as SMTP sends it: CRLF lines, dot-stuffed, body in base64 so any script survives. */
export function message(from: string, to: string, subject: string, text: string, date = new Date()): string {
  const body = Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `From: Folio <${from}>`,
    `To: <${to}>`,
    `Subject: ${header(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomUUID()}@folioiraq.com>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

/** One SMTP conversation: each step waits for the server's reply and checks its code. */
async function converse(socket: Socket, steps: [string | null, number][]): Promise<void> {
  let buffer = '';
  let waiting: ((line: string) => void) | null = null;
  const lines: string[] = [];
  socket.setEncoding('utf8');
  // An error between replies must never take the server down; the next reply fails instead.
  let failure: Error | null = null;
  socket.on('error', (err) => (failure = err));
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf('\r\n')) >= 0) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      // "250-…" continues a reply; "250 …" ends it.
      if (/^\d{3}-/.test(line)) continue;
      if (waiting) {
        const w = waiting;
        waiting = null;
        w(line);
      } else lines.push(line);
    }
  });
  const reply = () =>
    new Promise<string>((resolve, reject) => {
      if (lines.length) return resolve(lines.shift()!);
      if (failure || socket.destroyed) return reject(failure ?? new Error('the mail server closed the connection'));
      waiting = resolve;
      socket.once('error', reject);
      socket.once('close', () => reject(new Error('the mail server closed the connection')));
    });
  for (const [command, expect] of steps) {
    if (command !== null) socket.write(command + '\r\n');
    const line = await reply();
    if (Number(line.slice(0, 3)) !== expect) throw new Error(`mail server: ${line.slice(0, 200)}`);
  }
}

export function createMailer(config: MailConfig | undefined, log: (msg: string) => void = console.error): Mailer | null {
  if (!config) return null;
  const url = new URL(config.url);
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const port = Number(url.port || (url.protocol === 'smtps:' ? 465 : 25));
  const from = user.includes('@') ? user : config.to;
  return {
    async send(subject, text) {
      const socket =
        url.protocol === 'smtps:'
          ? tlsConnect({ host: url.hostname, port, servername: url.hostname })
          : tcpConnect({ host: url.hostname, port });
      socket.setTimeout(20_000, () => socket.destroy(new Error('the mail server took too long')));
      try {
        const auth = Buffer.from(`\0${user}\0${password}`, 'utf8').toString('base64');
        const data = message(from, config.to, subject, text).replace(/^\./gm, '..');
        await converse(socket, [
          [null, 220],
          ['EHLO folioiraq.com', 250],
          ...(user ? ([[`AUTH PLAIN ${auth}`, 235]] as [string, number][]) : []),
          [`MAIL FROM:<${from}>`, 250],
          [`RCPT TO:<${config.to}>`, 250],
          ['DATA', 354],
          [`${data}\r\n.`, 250],
          ['QUIT', 221],
        ]);
      } catch (err) {
        log(`Email "${subject}" was not sent: ${(err as Error).message}`);
        throw err;
      } finally {
        socket.destroy();
      }
    },
  };
}
