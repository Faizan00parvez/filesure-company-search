import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { motion } from 'motion/react';

interface DialogProps {
  label: string;
  className: string;
  /** Edge the panel slides in from. */
  from?: 'bottom' | 'right';
  onClose: () => void;
  children: ReactNode;
}

/**
 * Native <dialog> wrapper. showModal() provides the focus trap, Escape handling,
 * inert page background, and focus restoration when closed before unmount.
 */
export function Dialog({ label, className, from = 'bottom', onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <motion.dialog
      ref={ref}
      initial={from === 'right' ? { x: 24, opacity: 0 } : { y: 24, opacity: 0 }}
      animate={{ x: 0, y: 0, opacity: 1 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      aria-modal="true"
      aria-label={label}
      // StrictMode re-runs effects in development; ignore stale close events while open.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={className}
    >
      {children}
    </motion.dialog>
  );
}
