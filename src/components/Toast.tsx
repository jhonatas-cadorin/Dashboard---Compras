/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
  title?: string;
  duration?: number;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface ToastContextType {
  toasts: ToastMessage[];
  showToast: (message: string, type?: ToastType, title?: string, duration?: number) => void;
  success: (message: string, title?: string, duration?: number) => void;
  error: (message: string, title?: string, duration?: number) => void;
  warning: (message: string, title?: string, duration?: number) => void;
  info: (message: string, title?: string, duration?: number) => void;
  removeToast: (id: string) => void;
  confirm: (options: ConfirmDialogOptions) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, type: ToastType = 'info', title?: string, duration = 4000) => {
    const id = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const newToast: ToastMessage = { id, type, message, title, duration };

    setToasts((prev) => [...prev, newToast]);

    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, [removeToast]);

  const success = useCallback((message: string, title?: string, duration = 4000) => {
    showToast(message, 'success', title, duration);
  }, [showToast]);

  const error = useCallback((message: string, title?: string, duration = 5000) => {
    showToast(message, 'error', title, duration);
  }, [showToast]);

  const warning = useCallback((message: string, title?: string, duration = 4500) => {
    showToast(message, 'warning', title, duration);
  }, [showToast]);

  const info = useCallback((message: string, title?: string, duration = 4000) => {
    showToast(message, 'info', title, duration);
  }, [showToast]);

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    setConfirmDialog(options);
  }, []);

  const handleConfirmClose = (accepted: boolean) => {
    if (!confirmDialog) return;
    if (accepted) {
      confirmDialog.onConfirm();
    } else if (confirmDialog.onCancel) {
      confirmDialog.onCancel();
    }
    setConfirmDialog(null);
  };

  return (
    <ToastContext.Provider value={{ toasts, showToast, success, error, warning, info, removeToast, confirm }}>
      {children}

      {/* Container de Toasts Flutuantes */}
      <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none p-2">
        {toasts.map((toast) => {
          const typeStyles = {
            success: 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200 dark:bg-emerald-950/90 shadow-emerald-900/30',
            error: 'bg-rose-950/90 border-rose-500/40 text-rose-200 dark:bg-rose-950/90 shadow-rose-900/30',
            warning: 'bg-amber-950/90 border-amber-500/40 text-amber-200 dark:bg-amber-950/90 shadow-amber-900/30',
            info: 'bg-zinc-900/90 border-brand-blue/40 text-blue-200 dark:bg-zinc-900/90 shadow-brand-blue/30',
          }[toast.type];

          const IconComponent = {
            success: CheckCircle2,
            error: AlertCircle,
            warning: AlertTriangle,
            info: Info,
          }[toast.type];

          const iconColor = {
            success: 'text-emerald-400',
            error: 'text-rose-400',
            warning: 'text-amber-400',
            info: 'text-brand-blue',
          }[toast.type];

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto p-4 rounded-2xl border backdrop-blur-md shadow-2xl flex items-start gap-3 transition-all animate-slide-in-right ${typeStyles}`}
            >
              <IconComponent className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                {toast.title && (
                  <h4 className="text-xs font-black uppercase tracking-wider mb-0.5 text-white">
                    {toast.title}
                  </h4>
                )}
                <p className="text-xs font-medium leading-relaxed break-words">{toast.message}</p>
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                className="p-1 rounded-lg hover:bg-white/10 transition-colors text-white/60 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Modal de Confirmação Moderno (Substituto do window.confirm) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-brand-card dark:bg-zinc-900 border border-brand-border dark:border-white/10 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-2xl ${confirmDialog.isDestructive ? 'bg-rose-500/10 text-rose-500' : 'bg-brand-blue/10 text-brand-blue'}`}>
                {confirmDialog.isDestructive ? <AlertTriangle className="w-5 h-5" /> : <Info className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-brand-text-primary dark:text-white">
                  {confirmDialog.title}
                </h3>
              </div>
            </div>

            <p className="text-xs text-brand-text-secondary leading-relaxed font-medium">
              {confirmDialog.message}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-brand-border/40 dark:border-white/10">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-brand-text-secondary hover:text-brand-text-primary hover:bg-brand-hover cursor-pointer transition-colors"
              >
                {confirmDialog.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white shadow-lg cursor-pointer transition-all active:scale-95 ${
                  confirmDialog.isDestructive
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/30'
                    : 'bg-brand-blue hover:bg-brand-blue/90 shadow-brand-blue/30'
                }`}
              >
                {confirmDialog.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
