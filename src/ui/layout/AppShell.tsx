import React from 'react';
import { BarChart3, Brain, Calculator, Spade, Wallet } from 'lucide-react';
import { type NavTab, useApp } from '../../state/AppContext';

const TABS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'table', label: 'Table', icon: Spade },
  { id: 'strategy', label: 'Strategy', icon: Brain },
  { id: 'counting', label: 'Counting', icon: Calculator },
  { id: 'bankroll', label: 'Bankroll', icon: Wallet },
  { id: 'stats', label: 'Stats & Rules', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { activeTab, setActiveTab } = useApp();

  return (
    <div className="min-h-dvh flex flex-col bg-[#071913] text-slate-100">
      {/* Top Header (brand + desktop nav) */}
      <header className="sticky top-0 z-30 bg-[#06140f]/95 backdrop-blur border-b border-emerald-900/70">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-900 border border-amber-400/60 flex items-center justify-center font-extrabold text-amber-300 text-sm shadow">
              21
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white leading-none">
                Vegas Blackjack Trainer
              </h1>
              <p className="text-[10px] text-emerald-300/70 hidden sm:block">
                Table Sim · Basic Strategy · Hi-Lo Counting
              </p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold transition cursor-pointer ${
                    active
                      ? 'bg-emerald-800/70 text-amber-300 border border-amber-400/40'
                      : 'text-slate-300 hover:bg-slate-900/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-3 sm:px-4 pt-3 pb-24 md:pb-8">{children}</main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#06140f]/95 backdrop-blur border-t border-emerald-900/80 pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-16">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const shortLabel = tab.id === 'stats' ? 'Stats' : tab.label;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition cursor-pointer ${
                  active ? 'text-amber-300' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
