import { CircleCheck } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Icon } from '../Icon';

/** Tempo que o aviso fica na tela. Ele só confirma algo que já aparece na página (WCAG 2.2.1). */
export const toastDurationMs = 5000;

interface ToastItem {
  id: number;
  message: ReactNode;
}

interface ToastApi {
  show: (message: ReactNode) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/**
 * Avisos temporários (ex.: "Formato analógico aplicado"), anunciados por leitores de tela numa região
 * role="status" que existe desde o início (senão o anúncio se perde).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  const show = useCallback((message: ReactNode) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { id, message }]);
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setToasts((list) => list.filter((toast) => toast.id !== id));
      }, toastDurationMs),
    );
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ui-toast-region" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className="ui-toast" data-testid="toast">
            <Icon icon={CircleCheck} size={18} />
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Mostra um aviso temporário. Precisa de um ToastProvider acima. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast precisa de um ToastProvider acima no componente');
  }
  return api;
}
