import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { Currency, Permission } from '../../shared/domain.ts';
import type { Me } from './types.ts';

interface Session {
  me: Me;
  reload: () => Promise<void>;
  can: (p: Permission) => boolean;
  base: Currency;
  currencies: Currency[];
  /** The company is on the Pro plan. */
  pro: boolean;
  /** Show the accountant's tools: Pro plan and a role that may see the books. */
  tools: boolean;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ me, reload, children }: { me: Me; reload: () => Promise<void>; children: ReactNode }) {
  const can = useCallback((p: Permission) => me.permissions.includes(p), [me]);
  return (
    <Ctx.Provider
      value={{
        me,
        reload,
        can,
        base: me.company.baseCurrency,
        currencies: me.company.currencies,
        pro: me.company.plan === 'pro',
        tools: me.company.plan === 'pro' && me.permissions.includes('finance.view'),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

/* ----------------------------------------------------------------- toasts */

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'bad';
}

const ToastCtx = createContext<(text: string, tone?: 'ok' | 'bad') => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'bad' ? 'bad' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
