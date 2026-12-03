import React, { useEffect, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ConceptImageStyle,
  ConceptImageTheme,
  ConceptInfographicSpec,
} from '@logic/types';

interface ConceptInfographicCardProps {
  spec: ConceptInfographicSpec;
  theme: ConceptImageTheme;
  visualStyle?: ConceptImageStyle;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

const ACCENT_MAP: Record<
  'sky' | 'emerald' | 'amber' | 'violet' | 'rose',
  { light: string; dark: string; bar: string }
> = {
  sky: {
    light: 'bg-sky-50 border-sky-200 text-sky-900',
    dark: 'bg-sky-950/50 border-sky-700/60 text-sky-100',
    bar: 'bg-sky-500',
  },
  emerald: {
    light: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    dark: 'bg-emerald-950/50 border-emerald-700/60 text-emerald-100',
    bar: 'bg-emerald-500',
  },
  amber: {
    light: 'bg-amber-50 border-amber-200 text-amber-900',
    dark: 'bg-amber-950/50 border-amber-700/60 text-amber-100',
    bar: 'bg-amber-400',
  },
  violet: {
    light: 'bg-violet-50 border-violet-200 text-violet-900',
    dark: 'bg-violet-950/50 border-violet-700/60 text-violet-100',
    bar: 'bg-violet-500',
  },
  rose: {
    light: 'bg-rose-50 border-rose-200 text-rose-900',
    dark: 'bg-rose-950/50 border-rose-700/60 text-rose-100',
    bar: 'bg-rose-500',
  },
};

export const ConceptInfographicCard: React.FC<ConceptInfographicCardProps> = ({
  spec,
  theme,
  visualStyle = 'publication',
  cardRef,
}) => {
  const formulaRef = useRef<HTMLDivElement | null>(null);
  const isDark = theme === 'slate-dark' || theme === 'blueprint-navy';

  useEffect(() => {
    const el = formulaRef.current;
    if (!el || !spec.formula) return;
    try {
      katex.render(spec.formula, el, {
        displayMode: true,
        throwOnError: false,
        strict: false,
      });
    } catch {
      el.textContent = spec.formula;
    }
  }, [spec.formula]);

  const wrapperClass =
    theme === 'slate-dark'
      ? 'bg-slate-900 text-slate-100 border-slate-700'
      : theme === 'blueprint-navy'
      ? 'bg-primary text-white border-sky-700'
      : 'bg-white text-slate-800 border-slate-200';

  const subtitleClass = isDark ? 'text-slate-300' : 'text-slate-600';
  const headlineClass = isDark ? 'text-white' : 'text-primary';
  const dividerClass = isDark ? 'border-white/15' : 'border-slate-200';

  const borderStyleClass = visualStyle === 'sketch' ? 'border-2 border-dashed' : 'border';

  return (
    <div
      ref={cardRef}
      className={`w-full rounded-2xl ${borderStyleClass} p-6 sm:p-8 space-y-6 font-sans ${wrapperClass}`}
    >
      {/* Header */}
      <div className={`pb-4 border-b space-y-2 ${dividerClass}`}>
        {spec.badge && (
          <span
            className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider ${
              isDark
                ? 'bg-secondary text-primary'
                : 'bg-sky-50 text-primary border border-sky-200'
            }`}
          >
            {spec.badge}
          </span>
        )}
        <h2 className={`text-xl sm:text-2xl font-bold leading-snug ${headlineClass}`}>
          {spec.headline}
        </h2>
        {spec.subtitle && (
          <p className={`text-sm leading-relaxed ${subtitleClass}`}>{spec.subtitle}</p>
        )}
      </div>

      {/* Equation Block */}
      {spec.formula && (
        <div
          className={`rounded-xl border p-5 space-y-4 ${
            isDark ? 'bg-slate-950/60 border-white/15' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div
            ref={formulaRef}
            className={`overflow-x-auto text-center py-2 ${
              isDark ? 'text-secondary' : 'text-primary'
            }`}
          />
          {spec.formulaParts && spec.formulaParts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {spec.formulaParts.map((part, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-lg border text-xs leading-relaxed ${
                    isDark
                      ? 'bg-white/5 border-white/10 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <span
                    className={`font-mono font-bold mr-2 ${
                      isDark ? 'text-secondary' : 'text-primary'
                    }`}
                  >
                    {part.symbol}
                  </span>
                  <span>{part.meaning}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Comparison Split Layout */}
      {spec.layout === 'comparison' &&
        (spec.leftPoints?.length || spec.rightPoints?.length) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className={`rounded-xl border p-5 space-y-3 ${
                isDark
                  ? 'bg-sky-950/40 border-sky-700/60'
                  : 'bg-sky-50/70 border-sky-200'
              }`}
            >
              <h3
                className={`text-sm font-bold ${
                  isDark ? 'text-sky-200' : 'text-primary'
                }`}
              >
                {spec.leftTitle || 'Perspective A'}
              </h3>
              <ul className="space-y-2 text-xs leading-relaxed">
                {(spec.leftPoints || []).map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-bold text-sky-500 shrink-0">{idx + 1}.</span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              className={`rounded-xl border p-5 space-y-3 ${
                isDark
                  ? 'bg-emerald-950/40 border-emerald-700/60'
                  : 'bg-emerald-50/70 border-emerald-200'
              }`}
            >
              <h3
                className={`text-sm font-bold ${
                  isDark ? 'text-emerald-200' : 'text-emerald-900'
                }`}
              >
                {spec.rightTitle || 'Perspective B'}
              </h3>
              <ul className="space-y-2 text-xs leading-relaxed">
                {(spec.rightPoints || []).map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-bold text-emerald-500 shrink-0">{idx + 1}.</span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

      {/* Structured Comparison / Matrix Table Layout */}
      {spec.layout === 'table' &&
        spec.tableHeaders &&
        spec.tableHeaders.length > 0 &&
        spec.tableRows &&
        spec.tableRows.length > 0 && (
          <div className={`rounded-xl border overflow-hidden ${dividerClass}`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={isDark ? 'bg-white/10 text-white' : 'bg-sky-50 text-primary'}>
                  {spec.tableHeaders.map((hdr, idx) => (
                    <th key={idx} className={`px-4 py-3 font-bold border-b ${dividerClass}`}>
                      {hdr}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {spec.tableRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx % 2 === 1
                        ? isDark
                          ? 'bg-white/5'
                          : 'bg-slate-50/70'
                        : 'bg-transparent'
                    }
                  >
                    {spec.tableHeaders!.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-4 py-2.5 border-b leading-relaxed ${dividerClass} ${
                          cIdx === 0 ? 'font-semibold' : ''
                        }`}
                      >
                        {row[cIdx] || '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      {/* Pillars / Steps Grid */}
      {spec.items && spec.items.length > 0 && (
        <div
          className={`grid gap-4 ${
            spec.layout === 'steps'
              ? 'grid-cols-1 sm:grid-cols-2'
              : spec.items.length >= 3
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {spec.items.map((item, idx) => {
            const accent = ACCENT_MAP[item.accent || 'sky'];
            return (
              <div
                key={idx}
                className={`rounded-xl border p-4 space-y-2 ${
                  isDark ? accent.dark : accent.light
                }`}
              >
                <div className={`h-1 w-10 rounded-full ${accent.bar}`} />
                <div className="flex items-baseline gap-2">
                  {spec.layout === 'steps' && (
                    <span className="text-xs font-extrabold opacity-75 tabular-nums">
                      0{idx + 1}.
                    </span>
                  )}
                  <h4 className="text-sm font-bold leading-snug">{item.label}</h4>
                </div>
                {item.detail && (
                  <p className="text-xs leading-relaxed opacity-90">{item.detail}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Note */}
      {spec.footerNote && (
        <div
          className={`pt-3 border-t text-xs ${dividerClass} ${subtitleClass}`}
        >
          {spec.footerNote}
        </div>
      )}
    </div>
  );
};

export default ConceptInfographicCard;
