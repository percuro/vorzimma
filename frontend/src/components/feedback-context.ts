import { createContext, useContext } from 'react';

export interface ConfirmOptions {
  confirmLabel?: string;
  danger?: boolean;
}

/** A button in a toast: "Undo" after ticking off. */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Feedback {
  /**
   * Short confirmation after an action, announced to screen readers. With actions it stays
   * longer (6 s), so there is time to reach them.
   */
  toast: (message: string, actions?: ToastAction[]) => void;
  /** Accessible replacement for window.confirm. */
  confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>;
}

export const FeedbackContext = createContext<Feedback>({
  toast: () => undefined,
  confirm: async () => false,
});

export const useFeedback = () => useContext(FeedbackContext);
