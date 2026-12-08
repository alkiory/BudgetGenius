import { Modal } from "@presentation/components/modal/modal";
import { Button } from "@presentation/components/ui/button";

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  cancelLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
  isPending?: boolean;
}

/**
 * Destructive actions ask inside the app's own dialog instead of a toast:
 * the same surface, focus behavior and backdrop as the forms. Cancel keeps
 * the initial focus and the dialog cannot be dismissed while the action is
 * in flight, so a double click cannot delete twice.
 */
export function ConfirmModal({
  isOpen,
  onClose,
  title,
  description,
  cancelLabel,
  confirmLabel,
  onConfirm,
  isPending = false,
}: ConfirmModalProps) {
  const closeUnlessPending = () => {
    if (!isPending) onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={closeUnlessPending} title={title}>
      {description ? (
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {description}
        </p>
      ) : null}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          onClick={closeUnlessPending}
          disabled={isPending}
          autoFocus
          className="h-11 sm:h-10"
        >
          {cancelLabel}
        </Button>
        <Button
          variant="destructive"
          onClick={onConfirm}
          disabled={isPending}
          className="h-11 gap-2 sm:h-10"
        >
          {isPending ? (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
          ) : null}
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
