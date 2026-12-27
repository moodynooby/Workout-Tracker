import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ComponentChildren;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const action = dialog.returnValue;
    dialog.returnValue = '';
    if (action === 'confirm') {
      onConfirm();
    } else {
      onCancel();
    }
  };

  // Fallback light-dismiss for browsers without `closedby="any"`
  const handleDialogClick = (e: MouseEvent) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const clickedInDialog =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!clickedInDialog) {
      dialog.close('cancel');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      class="confirm-dialog"
      aria-labelledby={titleId}
      onClose={handleClose}
      onClick={handleDialogClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h2 id={titleId} class="dialog-title">{title}</h2>
      {message && <p class="dialog-message">{message}</p>}
      {children}
      <form method="dialog" class="dialog-actions">
        <button type="submit" value="cancel" class="btn btn-secondary" autoFocus>
          {cancelLabel}
        </button>
        <button
          type="submit"
          value="confirm"
          class={destructive ? 'btn btn-danger' : 'btn btn-primary'}
        >
          {confirmLabel}
        </button>
      </form>
    </dialog>
  );
}

interface ModalDialogProps {
  open: boolean;
  title: string;
  preventDismiss?: boolean;
  onClose: () => void;
  children: ComponentChildren;
}

export function ModalDialog({ open, title, preventDismiss = false, onClose, children }: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleCancel = (e: Event) => {
    if (preventDismiss) {
      e.preventDefault();
    }
  };

  const handleDialogClick = (e: MouseEvent) => {
    if (preventDismiss) return;
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const clickedInDialog =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!clickedInDialog) {
      dialog.close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      class="confirm-dialog modal-dialog"
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={onClose}
      onClick={handleDialogClick}
      {...({ closedby: preventDismiss ? 'none' : 'any' } as Record<string, string>)}
    >
      <div class="dialog-header">
        <h2 id={titleId} class="dialog-title">{title}</h2>
        {!preventDismiss && (
          <button
            type="button"
            class="btn btn-sm btn-ghost dialog-close-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
          >
            ✕
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
