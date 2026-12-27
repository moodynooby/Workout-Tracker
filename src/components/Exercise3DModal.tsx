import { useEffect, useId, useRef } from 'preact/hooks';
import type { CatalogExercise } from '../data/catalog3d';
import type { Sex } from '../player';
import { Exercise3DViewer } from './Exercise3DViewer';

interface Exercise3DModalProps {
  exercise: CatalogExercise | null;
  sex: Sex;
  onChangeSex: (sex: Sex) => void;
  onClose: () => void;
  onCached?: () => void;
}

export function Exercise3DModal({
  exercise,
  sex,
  onChangeSex,
  onClose,
  onCached,
}: Exercise3DModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (exercise && !dialog.open) {
      dialog.showModal();
    } else if (!exercise && dialog.open) {
      dialog.close();
    }
  }, [exercise]);

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      class="modal-3d"
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      {exercise && (
        <div class="modal-3d-inner">
          <div class="modal-3d-header">
            <h1 id={titleId} class="modal-3d-title">
              {exercise.name}
            </h1>
            <button
              type="button"
              class="btn btn-sm btn-secondary"
              autofocus
              onClick={() => dialogRef.current?.close()}
            >
              Close
            </button>
          </div>
          <Exercise3DViewer
            exercise={exercise}
            sex={sex}
            onChangeSex={onChangeSex}
            onCached={onCached}
          />
        </div>
      )}
    </dialog>
  );
}
