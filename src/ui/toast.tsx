import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface ToastItem {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

interface ToastApi {
  show: (text: string, action?: { label: string; run: () => void }, ms?: number) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<number | null>(null);
  const seq = useRef(0);

  const show = useCallback((text: string, action?: ToastItem['action'], ms = 6000) => {
    if (timer.current) window.clearTimeout(timer.current);
    const id = ++seq.current;
    setItem({ id, text, action });
    timer.current = window.setTimeout(() => setItem((cur) => (cur?.id === id ? null : cur)), ms);
  }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div className="toast-zone" aria-live="polite">
        {item && (
          <div className="toast" key={item.id}>
            <span>{item.text}</span>
            {item.action && (
              <button
                onClick={() => {
                  item.action!.run();
                  setItem(null);
                }}
              >
                {item.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
