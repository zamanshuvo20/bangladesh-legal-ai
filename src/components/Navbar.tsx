import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { AppPage } from '../types/legal';

interface NavbarProps {
  activePage: AppPage;
  isAdmin: boolean;
  canAccessLawyerDesk: boolean;
  onNavigate: (page: AppPage) => void;
}

export function Navbar({
  activePage,
  isAdmin,
  canAccessLawyerDesk,
  onNavigate,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks: Array<{
    id: AppPage;
    label: string;
    isFeatured?: boolean;
  }> = [
    { id: 'complaint-letter', label: 'Complaint Letter', isFeatured: true },
    { id: 'landing', label: 'Home' },
    { id: 'legal-journey', label: 'Legal Journey' },
    { id: 'assistant', label: 'AI Assistant' },
    { id: 'faq', label: 'FAQ Library' },
    { id: 'act', label: 'Labour Act' },
    ...(canAccessLawyerDesk
      ? [{ id: 'lawyer-desk' as AppPage, label: 'Lawyer Desk' }]
      : []),
    ...(isAdmin ? [{ id: 'admin' as AppPage, label: 'Admin' }] : []),
  ];

  const handleSelect = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-6 lg:px-8">
        <button
          type="button"
          onClick={() => handleSelect('landing')}
          className="text-left text-lg font-bold tracking-tight text-navy-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700"
        >
          Bangladesh Legal AI
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-4 lg:gap-5 text-sm font-medium text-slate-600"
        >
          {navLinks.map((link) => {
            const isActive = activePage === link.id;
            if (link.isFeatured) {
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleSelect(link.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    isActive
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-blue-200 bg-blue-50 text-navy-900 hover:border-blue-700 hover:bg-blue-100/70'
                  }`}
                >
                  <span>{link.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
                      isActive
                        ? 'bg-white text-blue-800'
                        : 'bg-blue-700 text-white'
                    }`}
                  >
                    NEW
                  </span>
                </button>
              );
            }

            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleSelect(link.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 ${
                  isActive
                    ? 'font-semibold text-navy-900 underline decoration-blue-700 decoration-2 underline-offset-8'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() =>
              handleSelect(activePage === 'assistant' ? 'act' : 'assistant')
            }
            className="hidden sm:inline-flex items-center justify-center rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {activePage === 'assistant' ? 'Browse Labour Act' : 'Ask AI Assistant'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {navLinks.map((link) => {
              const isActive = activePage === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleSelect(link.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center justify-between rounded-lg px-3 text-left text-sm font-medium ${
                    isActive
                      ? 'bg-navy-50 font-semibold text-navy-900'
                      : link.isFeatured
                      ? 'bg-blue-50/70 font-semibold text-navy-900 hover:bg-blue-50'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{link.label}</span>
                  {link.isFeatured && (
                    <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                      NEW
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleSelect('profile')}
              aria-current={activePage === 'profile' ? 'page' : undefined}
              className={`flex min-h-[44px] items-center rounded-lg px-3 text-left text-sm font-medium ${
                activePage === 'profile'
                  ? 'bg-navy-50 font-semibold text-navy-900'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              My Account &amp; Profile
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
