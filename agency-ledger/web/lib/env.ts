/**
 * True in the in-browser demo build (npm run build:demo), where the whole app,
 * server included, runs inside one page that cannot change its own URL,
 * print, or open new tabs.
 */
export const DEMO = import.meta.env.VITE_DEMO === '1';

/**
 * Which in-page build this is: the sample-agency demo, or the single-agency
 * "office" page (npm run build:office), which starts empty with one owner
 * login, runs on the Pro plan, and keeps its books in claude.ai's storage.
 */
export const OFFICE = DEMO && import.meta.env.VITE_EDITION === 'office';

/** The sample-agency demo, with its role switcher and reset button. */
export const SAMPLE = DEMO && !OFFICE;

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
