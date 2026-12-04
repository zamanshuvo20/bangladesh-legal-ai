import { AlertCircle } from 'lucide-react';
import { LEGAL_DISCLAIMER_BN, LEGAL_DISCLAIMER_EN } from '../data/demoData';
import type { Language } from '../types/legal';

interface LegalDisclaimerProps {
  language?: Language;
  compact?: boolean;
  className?: string;
}

export function LegalDisclaimer({
  language = 'en',
  compact = false,
  className = '',
}: LegalDisclaimerProps) {
  const text = language === 'bn' ? LEGAL_DISCLAIMER_BN : LEGAL_DISCLAIMER_EN;

  return (
    <aside
      aria-label={language === 'bn' ? 'আইনি সতর্কতা' : 'Legal disclaimer'}
      className={`rounded-xl border border-slate-200 bg-slate-50/80 text-slate-700 ${
        compact ? 'px-4 py-3 text-xs leading-relaxed' : 'p-5 text-sm leading-relaxed'
      } ${className}`}
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-navy-800"
          aria-hidden="true"
        />
        <p>{text}</p>
      </div>
    </aside>
  );
}
