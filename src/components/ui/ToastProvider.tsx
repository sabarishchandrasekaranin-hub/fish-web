"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  kind: ToastKind;
}

interface ToastContextValue {
  pushToast: (title: string, description?: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({ pushToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((title: string, description?: string, kind: ToastKind = "info") => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, description, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        style={{
          position: "fixed",
          right: 18,
          bottom: 18,
          zIndex: 1100,
          display: "grid",
          gap: 10,
          width: "min(calc(100vw - 36px), 360px)",
          pointerEvents: "none",
        }}
      >
        {toasts.map((toast) => {
          const Icon = toast.kind === "success" ? CheckCircle2 : toast.kind === "error" ? XCircle : Info;
          const accent = toast.kind === "success" ? "#2dd4bf" : toast.kind === "error" ? "#f8858d" : "#3ab3f8";
          return (
            <div
              key={toast.id}
              style={{
                pointerEvents: "auto",
                display: "grid",
                gridTemplateColumns: "auto 1fr auto",
                gap: 12,
                alignItems: "start",
                padding: "13px 15px",
                borderRadius: 16,
                background: "#111c40",
                border: `1px solid ${accent}44`,
                boxShadow: "0 16px 40px rgb(0 4 18 / 58%)",
                color: "#eaf1ff",
              }}
            >
              <Icon size={18} color={accent} style={{ marginTop: 2 }} aria-hidden="true" />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 650 }}>{toast.title}</div>
                {toast.description && <div style={{ marginTop: 3, fontSize: 12.5, color: "#9fb0d0", lineHeight: 1.45 }}>{toast.description}</div>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                style={{
                  background: "transparent",
                  border: 0,
                  color: "#9fb0d0",
                  cursor: "pointer",
                  padding: 2,
                }}
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
