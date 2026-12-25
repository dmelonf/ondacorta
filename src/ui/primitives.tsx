import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ui } from '../i18n';
import { QUALITY_THRESHOLDS_DB, qualityBars, type QualityLevel, type ReceptionEstimate } from '../propagation/reception';

/**
 * Original logo: two ionospheric hops over the curve of the Earth.
 *
 * As a square icon by default. With `wordmark`, the view box is cropped to the drawing itself
 * (strokes included) and CSS sizes it to the capital letters of the name next to it.
 */
export function Logo({ size = 30, wordmark = false }: { size?: number; wordmark?: boolean }) {
  const box = wordmark ? { className: 'brand-logo', viewBox: '2.2 14 27.6 12.3' } : { width: size, height: size, viewBox: '0 0 32 32' };
  return (
    <svg {...box} aria-hidden="true">
      <path d="M3 25.5 Q16 20.5 29 25.5" fill="none" stroke="#80d5ca" strokeOpacity="0.45" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M6.2 23.6 Q11.3 7 16.4 22.3 Q21.5 7 26 23.6" fill="none" stroke="#e2e2e9" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="23.6" r="2" fill="#80d5ca" />
      <circle cx="6.2" cy="23.6" r="2.3" fill="#ffb951" />
    </svg>
  );
}

export function SignalBars({ quality }: { quality: QualityLevel | null }) {
  const n = quality ? qualityBars(quality) : 0;
  return (
    <span className={`signal${n <= 1 ? ' weak' : ''}`} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= n ? 'on' : ''} />
      ))}
    </span>
  );
}

/**
 * The probability of reception under a quality label: VOACAP's reliability, the share of days with
 * "fair" reception or better, as the technical details give it (their sentence is the title).
 * Nothing without an estimate.
 */
export function Probability({ estimate }: { estimate: ReceptionEstimate | null | undefined }) {
  const p = estimate?.reliabilityVoacap;
  if (p === undefined || !Number.isFinite(p)) return null;
  const percent = Math.round(p * 100);
  return (
    <span className="probability" title={ui.details.reliabilityValue(percent, ui.quality.fair, String(QUALITY_THRESHOLDS_DB.fair))}>
      {ui.probability(percent)}
    </span>
  );
}

/**
 * The estimated reception as the cards and the programme's frequencies show it: the signal bars,
 * and beside them two lines with a common left edge, the quality and, under it, the probability.
 */
export function QualityBlock({ estimate }: { estimate: ReceptionEstimate | null | undefined }) {
  const quality = estimate?.quality ?? null;
  return (
    <span className="quality-block" title={ui.estimatedReception}>
      <SignalBars quality={quality} />
      <span className="quality-lines">
        <span className="quality-label">
          <span className="visually-hidden">{ui.estimatedReception}: </span>
          {qualityText(quality)}
        </span>
        <Probability estimate={estimate} />
      </span>
    </span>
  );
}

/**
 * The reception of a card or a broadcast, at its right. On a card: the signal bars and the quality,
 * and under them the probability with its caption ("99 % probabilidad"). With `lines` (a broadcast
 * in the search), as the programme's frequencies give it: the bars, and beside them the quality
 * over "Probabilidad 30–62 %". `label` is the quality as text (a range over a broadcast, or "…"
 * while it is computed); `percent` the probability as text; `percentTitle` says what it is.
 */
export function ReceptionBlock({
  quality,
  label,
  percent,
  percentTitle,
  lines = false,
}: {
  quality: QualityLevel | null;
  label: string;
  percent: string | null;
  percentTitle?: string;
  lines?: boolean;
}) {
  const qualityLabel = (
    <span className="quality-label">
      <span className="visually-hidden">{ui.estimatedReception}: </span>
      {label}
    </span>
  );
  if (lines) {
    return (
      <div className="reception reception-lines" title={ui.estimatedReception}>
        <SignalBars quality={quality} />
        <span className="quality-lines">
          {qualityLabel}
          {percent !== null && (
            <span className="probability" title={percentTitle}>
              {ui.probabilityOf(percent)}
            </span>
          )}
        </span>
      </div>
    );
  }
  return (
    <div className="reception" title={ui.estimatedReception}>
      <span className="reception-quality">
        <SignalBars quality={quality} />
        {qualityLabel}
      </span>
      {percent !== null && (
        <span className="reception-probability" title={percentTitle}>
          <span className="reception-percent">{percent}</span>
          <span className="reception-caption">{ui.probabilityCaption}</span>
        </span>
      )}
    </div>
  );
}

export function qualityText(q: QualityLevel | null): string {
  if (!q) return ui.quality.unknown;
  return ui.quality[q];
}

type IconName =
  | 'info'
  | 'close'
  | 'search'
  | 'clock'
  | 'pin'
  | 'copy'
  | 'chevron'
  | 'locate'
  | 'plus'
  | 'minus'
  | 'back'
  | 'check'
  | 'tune'
  | 'language'
  | 'map'
  | 'download'
  | 'play'
  | 'pause';

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const p = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'info':
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 7.5h.01" /></svg>);
    case 'language': // a globe: the language switch
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z" /></svg>);
    case 'close':
      return (<svg {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>);
    case 'search':
      return (<svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>);
    case 'clock':
      return (<svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>);
    case 'pin':
      return (<svg {...p}><path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" /><circle cx="12" cy="9.8" r="2.3" /></svg>);
    case 'copy':
      return (<svg {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" /><path d="M15.5 8.5V6.7A2.2 2.2 0 0 0 13.3 4.5H6.7A2.2 2.2 0 0 0 4.5 6.7v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" /></svg>);
    case 'chevron':
      return (<svg {...p}><path d="M9 6l6 6-6 6" /></svg>);
    case 'locate':
      return (<svg {...p}><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="7.5" /></svg>);
    case 'plus':
      return (<svg {...p}><path d="M12 5v14M5 12h14" /></svg>);
    case 'minus':
      return (<svg {...p}><path d="M5 12h14" /></svg>);
    case 'back':
      return (<svg {...p}><path d="M15 6l-6 6 6 6" /></svg>);
    case 'check':
      return (<svg {...p}><path d="M5 12.5l4.2 4.2L19 7" /></svg>);
    case 'map': // a folded map: the coverage map
      return (<svg {...p}><path d="M9 5L3.5 7v12L9 17l6 2 5.5-2V5L15 7 9 5z" /><path d="M9 5v12M15 7v12" /></svg>);
    case 'download':
      return (<svg {...p}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></svg>);
    case 'play':
      return (<svg {...p}><path d="M8 5.5v13l10-6.5-10-6.5z" /></svg>);
    case 'pause':
      return (<svg {...p}><path d="M9 6v12M15 6v12" /></svg>);
    case 'tune':
      // Three sliders: "Opciones avanzadas".
      return (<svg {...p}><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="17" r="2" /></svg>);
  }
}

/** Lets the page scroll again, unless another sheet than `self` is still open (one opened from another). */
function releaseScroll(self: HTMLDialogElement): void {
  const others = Array.from(document.querySelectorAll('dialog.sheet[open]')).some((x) => x !== self);
  if (!others) document.body.style.overflow = '';
}

/** Modal sheet built on <dialog>: focus handling, Escape and backdrop click close it. */
export function Sheet({
  open,
  title,
  onClose,
  children,
  labelledBy,
  className,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  labelledBy?: string;
  /** Extra class of the dialog (e.g. a wider sheet). */
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.body.style.overflow = 'hidden';
    } else if (!open && d.open) {
      d.close();
    }
    if (!open) releaseScroll(d);
    return () => releaseScroll(d);
  }, [open]);
  const id = labelledBy ?? 'sheet-title';
  return (
    <dialog
      ref={ref}
      className={className ? `sheet ${className}` : 'sheet'}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet-inner">
          <div className="sheet-handle" aria-hidden="true" />
          <div className="sheet-header">
            <h2 id={id}>{title}</h2>
            <button type="button" className="icon-button" onClick={onClose} aria-label={ui.location.close}>
              <Icon name="close" />
            </button>
          </div>
          <div className="sheet-body">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="toast" role="status" aria-live="polite" key={message + Date.now()}>
      {message}
    </div>
  );
}

/**
 * A small "i" button that explains a status in a sentence or two. The explanation is a popover
 * (a tap elsewhere or Escape closes it), placed under the button, or above it in the lower part
 * of the window, and kept inside the window. It closes on scrolling, since it does not follow
 * the button.
 */
export function InfoTip({ label, text }: { label: string; text: string }) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = tip.current;
    const b = btn.current;
    if (!el || !b) return;
    const close = () => el.hidePopover();
    const onBeforeToggle = (ev: Event) => {
      if ((ev as ToggleEvent).newState !== 'open') {
        window.removeEventListener('scroll', close, true);
        window.removeEventListener('resize', close);
        return;
      }
      const r = b.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const w = Math.min(280, window.innerWidth - 16); // as .info-tip's width in styles.css
      el.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8)}px`;
      if (r.bottom < window.innerHeight * 0.6) {
        el.style.top = `${r.bottom + 8}px`;
        el.style.bottom = 'auto';
      } else {
        el.style.top = 'auto';
        el.style.bottom = `${window.innerHeight - r.top + 8}px`;
      }
      window.addEventListener('scroll', close, true);
      window.addEventListener('resize', close);
    };
    el.addEventListener('beforetoggle', onBeforeToggle);
    return () => {
      el.removeEventListener('beforetoggle', onBeforeToggle);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);
  return (
    <>
      <button ref={btn} type="button" className="info-btn" popoverTarget={id} aria-label={label}>
        <Icon name="info" size={18} />
      </button>
      <span ref={tip} id={id} popover="auto" className="info-tip">
        {text}
      </span>
    </>
  );
}
