import { HandCoins, PiggyBank, Plus, Receipt, Wallet } from 'lucide-react';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../context/AppContext';
import { ExpenseFormModal } from '../features/expenses/ExpenseFormModal';
import { IncomeEntryModal } from '../features/income/IncomeEntryModal';
import { SavingsEntryModal } from '../features/savings/SavingsEntryModal';
import { diffDaysISO, todayISODate } from '@shared/domain';
import { IncomeSource, SavingsGoalSummary, UpcomingDueItem } from '@shared/types';
import { IconTile } from './IconTile';
import { Modal } from './Modal';
import { QuickPaymentModal, PaymentDraftTarget } from './QuickPaymentModal';
import { StatusBadge } from './StatusBadge';

/** Things that can be added from anywhere (the Dashboard's "New" menu and search). */
export type QuickActionKind = 'payment' | 'income' | 'savings' | 'expense';

export const QUICK_ACTIONS: { kind: QuickActionKind; label: string; hint: string; icon: React.ElementType }[] = [
  { kind: 'payment', label: 'Log a payment', hint: 'Pay a due from Expenses', icon: Wallet },
  { kind: 'income', label: 'Add income entry', hint: 'A bonus, sale or cost on an income source', icon: HandCoins },
  { kind: 'savings', label: 'Add savings deposit', hint: 'Set money aside in a goal', icon: PiggyBank },
  { kind: 'expense', label: 'New expense', hint: 'Start tracking a big purchase', icon: Receipt },
];

interface QuickActionsValue {
  openQuickAction: (kind: QuickActionKind) => void;
}

const QuickActionsContext = createContext<QuickActionsValue | null>(null);

export function useQuickActions(): QuickActionsValue {
  const ctx = useContext(QuickActionsContext);
  if (!ctx) throw new Error('useQuickActions must be used inside QuickActionsProvider');
  return ctx;
}

type Picker =
  | { kind: 'payment'; loading: boolean; dues: UpcomingDueItem[] }
  | { kind: 'income'; loading: boolean; sources: IncomeSource[] }
  | { kind: 'savings'; loading: boolean; goals: SavingsGoalSummary[] };

const rowBtn =
  'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left border border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

/**
 * Hosts the quick-add flows: pick what it's for (a due, an income source, a savings goal), then
 * the usual form. Pages reload through AppContext's dataVersion once something is saved.
 */
export const QuickActionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { formatAmount, formatDate, notifyDataChanged, toast } = useApp();
  const navigate = useNavigate();
  const [picker, setPicker] = useState<Picker | null>(null);
  const [payTarget, setPayTarget] = useState<PaymentDraftTarget | null>(null);
  const [incomeSource, setIncomeSource] = useState<IncomeSource | null>(null);
  const [savingsGoal, setSavingsGoal] = useState<SavingsGoalSummary | null>(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  // Ignore a list that arrives after the picker was closed or switched
  const requestId = useRef(0);

  const openQuickAction = useCallback(
    (kind: QuickActionKind) => {
      const req = ++requestId.current;
      const fail = (err: unknown) => {
        if (req !== requestId.current) return;
        setPicker(null);
        toast(err instanceof Error ? err.message : "Couldn't load the list", 'error');
      };
      if (kind === 'expense') {
        setPicker(null);
        setExpenseOpen(true);
      } else if (kind === 'payment') {
        setPicker({ kind, loading: true, dues: [] });
        api
          .getDashboard()
          .then((d) => req === requestId.current && setPicker({ kind, loading: false, dues: [...d.overdueDues, ...d.upcomingDues30Days] }))
          .catch(fail);
      } else if (kind === 'income') {
        setPicker({ kind, loading: true, sources: [] });
        api
          .getIncomeSources()
          .then((list) =>
            req === requestId.current &&
            setPicker({ kind, loading: false, sources: list.filter((s) => !s.source.archived).map((s) => s.source) })
          )
          .catch(fail);
      } else {
        setPicker({ kind, loading: true, goals: [] });
        api
          .getSavingsGoals()
          .then((list) => req === requestId.current && setPicker({ kind, loading: false, goals: list.filter((g) => g.status !== 'completed') }))
          .catch(fail);
      }
    },
    [toast]
  );

  const closePicker = () => {
    requestId.current++;
    setPicker(null);
  };

  const today = todayISODate();
  const empty = (text: string, cta: string, to: string) => (
    <div className="py-6 text-center">
      <p className="text-sm text-slate-500 dark:text-slate-400">{text}</p>
      <button
        type="button"
        onClick={() => {
          closePicker();
          navigate(to);
        }}
        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700"
      >
        <Plus className="w-3.5 h-3.5" />
        {cta}
      </button>
    </div>
  );
  const loadingRows = (
    <div className="space-y-2 py-1" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
      ))}
    </div>
  );

  const pickerTitle =
    picker?.kind === 'payment' ? 'Log a payment' : picker?.kind === 'income' ? 'Add income entry' : 'Add savings deposit';
  const pickerSubtitle =
    picker?.kind === 'payment'
      ? 'Overdue dues and dues in the next 30 days. For anything else, open the expense.'
      : picker?.kind === 'income'
        ? 'Which income source is it for?'
        : 'Which goal are you saving into?';

  return (
    <QuickActionsContext.Provider value={{ openQuickAction }}>
      {children}

      <Modal open={picker !== null} onClose={closePicker} title={pickerTitle} subtitle={pickerSubtitle} maxWidthClass="max-w-md">
        {picker?.loading ? (
          loadingRows
        ) : picker?.kind === 'payment' ? (
          picker.dues.length === 0 ? (
            empty('Nothing is overdue or due in the next 30 days.', 'Go to Expenses', '/expenses')
          ) : (
            <div className="space-y-1 -mx-1">
              {picker.dues.map((due) => {
                const days = diffDaysISO(due.dueDate, today);
                return (
                  <button
                    key={due.id}
                    type="button"
                    className={rowBtn}
                    onClick={() => {
                      closePicker();
                      setPayTarget({
                        title: due.title,
                        subtitle: due.expenseName,
                        targetType: due.targetType,
                        targetId: due.targetId,
                        occurrenceDate: due.occurrenceDate,
                        suggestedAmount: due.remaining,
                      });
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <IconTile icon={due.expenseIcon} color={due.expenseColor} size="sm" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{due.title}</span>
                        <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          {days < 0 ? <StatusBadge status="overdue" /> : null}
                          <span className="truncate">
                            {formatDate(due.dueDate)} · {due.expenseName}
                          </span>
                        </span>
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-sm font-semibold font-mono-num tabular-nums ${
                        days < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatAmount(due.remaining)}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        ) : picker?.kind === 'income' ? (
          picker.sources.length === 0 ? (
            empty('You have no income sources yet.', 'Add an income source', '/income')
          ) : (
            <div className="space-y-1 -mx-1">
              {picker.sources.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  className={rowBtn}
                  onClick={() => {
                    closePicker();
                    setIncomeSource(src);
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <IconTile icon={src.icon} color={src.color} size="sm" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{src.name}</span>
                      {src.description && (
                        <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{src.description}</span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )
        ) : picker?.kind === 'savings' ? (
          picker.goals.length === 0 ? (
            empty('You have no savings goals yet.', 'Add a savings goal', '/savings')
          ) : (
            <div className="space-y-1 -mx-1">
              {picker.goals.map((g) => (
                <button
                  key={g.goal.id}
                  type="button"
                  className={rowBtn}
                  onClick={() => {
                    closePicker();
                    setSavingsGoal(g);
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <IconTile icon={g.goal.icon} color={g.goal.color} size="sm" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{g.goal.name}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                        {g.target !== null ? `${formatAmount(g.balance)} of ${formatAmount(g.target)}` : `${formatAmount(g.balance)} saved`}
                      </span>
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )
        ) : null}
      </Modal>

      <QuickPaymentModal target={payTarget} onClose={() => setPayTarget(null)} onSaved={notifyDataChanged} />
      {incomeSource && (
        <IncomeEntryModal
          open={true}
          source={incomeSource}
          initialType="income"
          onClose={() => setIncomeSource(null)}
          onSaved={notifyDataChanged}
        />
      )}
      {savingsGoal && (
        <SavingsEntryModal
          open={true}
          goalId={savingsGoal.goal.id}
          type="deposit"
          balance={savingsGoal.balance}
          onClose={() => setSavingsGoal(null)}
          onSaved={notifyDataChanged}
        />
      )}
      <ExpenseFormModal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        onSaved={(created) => {
          setExpenseOpen(false);
          notifyDataChanged();
          navigate(`/expenses/${created.id}`);
        }}
      />
    </QuickActionsContext.Provider>
  );
};

/** The Dashboard's "+ New" button with its menu of quick actions. */
export const QuickAddMenu: React.FC = () => {
  const { openQuickAction } = useQuickActions();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
      >
        <Plus className="w-3.5 h-3.5" />
        New
      </button>
      {open && (
        <div
          role="menu"
          className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-1.5"
        >
          {QUICK_ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.kind}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  openQuickAction(a.kind);
                }}
                className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Icon className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">{a.label}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{a.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
