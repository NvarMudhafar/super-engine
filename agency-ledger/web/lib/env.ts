/**
 * True in the in-browser demo build (npm run build:demo), where the whole app,
 * server included, runs inside one page that cannot change its own URL,
 * print, or open new tabs.
 */
export const DEMO = import.meta.env.VITE_DEMO === '1';

/** Ask the app to re-read who is signed in (after a demo role switch). */
export const SESSION_EVENT = 'app:session';

export const DEMO_PASSWORD = 'demo-password';
export const DEMO_ACCOUNTS = [
  { role: 'Owner', email: 'demo@agencyledger.test' },
  { role: 'Accountant', email: 'accountant@agencyledger.test' },
  { role: 'Sales agent', email: 'agent@agencyledger.test' },
] as const;

/** Filled in by the demo entry point; absent in the real app. */
export const demoHooks: { reset?: () => void } = {};

/** The demo can show printable documents but not print them. */
export const PRINT_VERB = DEMO ? 'View' : 'Print';
