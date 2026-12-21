import { useEffect, useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { calm } from '../lib/touch';
import { useFeedback } from './feedback-context';
import { PlusIcon } from './Icons';

interface SheetProps {
  /** What it is about, small: "Habits" */
  name: string;
  /** What it says, large: "2 of 4 done" */
  title: string;
  text?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}

/**
 * The details behind a tile: a sheet from the bottom that a finger pulls down again by its head; in a
 * wide window it stands in the middle. Escape, the cross and a tap beside it close it as well.
 */
export function Sheet({ name, title, text, onClose, children }: SheetProps) {
  const t = useT();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const drag = useRef<{ y: number; at: number; way: number } | null>(null);
  const leaving = useRef(false);
  const { setHost } = useFeedback();
  const closing = useRef(onClose);
  useEffect(() => {
    closing.current = onClose;
  });

  // Before the first paint, still within the tap: a phone only opens its keyboard for a field then
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    const field = element.querySelector<HTMLElement>('[data-first]');
    (field ?? heading.current)?.focus({ preventScroll: true });
    // Messages belong on top of the sheet: everything outside it is out of reach now
    setHost(element);
    return () => {
      setHost(null);
      element.close();
    };
  }, [setHost]);

  const close = () => {
    if (leaving.current) return;
    if (calm() || !panel.current) return closing.current();
    leaving.current = true;
    dialog.current?.classList.add('leaving');
    const from = panel.current.style.transform || 'none';
    panel.current
      .animate([{ transform: from }, { transform: 'translateY(105vh)' }], { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' })
      .finished.catch(() => undefined)
      .then(() => closing.current());
  };

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag.current = { y: event.clientY, at: event.timeStamp, way: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    panel.current?.classList.add('held');
  };
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !panel.current) return;
    const way = event.clientY - drag.current.y;
    drag.current.way = way;
    // Upwards there is nothing: it only gives a little
    panel.current.style.transform = `translateY(${way < 0 ? way * 0.15 : way}px)`;
  };
  const release = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || !panel.current) return;
    drag.current = null;
    const speed = held.way / Math.max(1, event.timeStamp - held.at);
    if (event.type === 'pointerup' && (held.way > 120 || (held.way > 24 && speed > 0.5))) return close();
    panel.current.classList.remove('held');
    panel.current.style.transform = '';
  };

  return createPortal(
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
    >
      <div className="panel" ref={panel}>
        <div className="grab" onPointerDown={grab} onPointerMove={pull} onPointerUp={release} onPointerCancel={release}>
          <div className="sheet-head">
            <h2 id={id} ref={heading} tabIndex={-1}>{name}</h2>
            <button type="button" className="icon-button close" aria-label={t.common.close} onClick={close}><PlusIcon /></button>
          </div>
          <p className="big">{title}</p>
          {text && <p className="text">{text}</p>}
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>,
    document.body,
  );
}
