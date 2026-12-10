import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface HelpTooltipProps {
  text: string;
  title?: string;
  align?: 'left' | 'center' | 'right';
  className?: string;
}

/**
 * Ícone interativo "?" para orientações rápidas ao lado de campos técnicos de RH
 * (vínculo, lotação, vigência, base legal, averbação, integração Docs PMRC).
 */
export function HelpTooltip({
  text,
  title,
  align = 'center',
  className = '',
}: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent | TouchEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const alignClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={title ? `Ajuda sobre ${title}` : 'Ver explicação do campo'}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-blue-800 hover:text-blue-950 hover:bg-blue-100 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`absolute bottom-full mb-2 z-[70] w-64 max-w-[82vw] ${alignClass} bg-slate-900 text-white text-xs rounded-lg shadow-xl border border-slate-700 p-2.5 leading-relaxed pointer-events-auto`}
        >
          {title && (
            <span className="block font-semibold text-amber-300 mb-0.5 text-[11px]">
              {title}
            </span>
          )}
          <span className="block text-slate-100 font-normal">{text}</span>
        </span>
      )}
    </span>
  );
}
