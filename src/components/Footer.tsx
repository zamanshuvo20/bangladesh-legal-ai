import type { AppPage } from '../types/legal';

interface FooterProps {
  onNavigate: (page: AppPage) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <p className="text-base font-bold tracking-tight text-navy-900">
              Bangladesh Legal AI
            </p>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-600">
              Legal information access and research workspace structured around the
              Bangladesh Labour Act, 2006.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-900">
              Public Resources
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('landing')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Overview
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('faq')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  FAQ Library (EN / বাংলা)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('act')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Labour Act 2006 Browser
                </button>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-900">
              Authorized Workspaces
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('assistant')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  AI Legal Research Assistant
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('lawyer')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Lawyer Validation Dashboard
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-navy-900 hover:underline underline-offset-4"
                >
                  Administration Console
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Bangladesh Legal AI · Demonstration Build · Not a substitute for formal legal counsel.
          </p>
          <p>
            Prepared for Firebase Authentication &amp; Cloud Firestore integration
          </p>
        </div>
      </div>
    </footer>
  );
}
