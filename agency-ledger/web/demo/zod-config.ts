/**
 * Imported first by the demo entry, before any schema is built: validate
 * without zod's eval-based fast path, which the host's Content-Security-Policy
 * blocks (zod would fall back on its own, but with a console error).
 */
import { z } from 'zod';

z.config({ jitless: true });
