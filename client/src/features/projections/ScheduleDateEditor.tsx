import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useApp } from '../../context/AppContext';
import { expandIncomeSchedule, todayISODate } from '@shared/domain';
import { IncomeFlow, ProjectionRow, SavingsFlow } from '@shared/types';
import { IncomeDateModal } from '../income/IncomeDateModal';
import { SavingsDateModal } from '../savings/SavingsDateModal';

/** Projection rows from an Income or Savings schedule can have that one date changed. */
export const isEditableScheduleRow = (row: ProjectionRow): boolean =>
  (row.source === 'linked_income' && row.linkedSourceType === 'income_schedule' && Boolean(row.linkedIncomeSourceId)) ||
  (row.source === 'linked_savings' && row.linkedSourceType === 'savings_schedule' && Boolean(row.linkedSavingsGoalId));

interface ScheduleDateEditorProps {
  row: ProjectionRow | null;
  onClose: () => void;
  onSaved: () => void;
}

type Loaded = { kind: 'income'; flow: IncomeFlow } | { kind: 'savings'; flow: SavingsFlow };

/**
 * Opens the Income or Savings page's own "Edit This Date" for a projection row. The change is
 * made on that page's schedule, so every projection, the page itself and the Dashboard agree.
 * The date is worked out from the schedule with the shared engine (the page's own list only
 * reaches about a year ahead).
 */
export const ScheduleDateEditor: React.FC<ScheduleDateEditorProps> = ({ row, onClose, onSaved }) => {
  const { toast } = useApp();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    setLoaded(null);
    if (!row || !isEditableScheduleRow(row) || !row.linkedSourceId) return;
    let cancelled = false;
    const scheduleId = row.linkedSourceId;
    const fail = () => {
      if (cancelled) return;
      toast('This date could not be found. It may have changed; try again.', 'error');
      onClose();
    };
    const occurrence = (
      sched: Parameters<typeof expandIncomeSchedule>[0],
      overrides: Parameters<typeof expandIncomeSchedule>[1]
    ) =>
      expandIncomeSchedule(sched, overrides, row.effectiveDate, row.effectiveDate).find(
        (o) => o.originalDate === row.originalDate
      );
    const base = {
      key: row.rowKey,
      origin: 'schedule' as const,
      upcoming: row.effectiveDate > todayISODate(),
      scheduleId,
    };

    if (row.source === 'linked_income') {
      api
        .getIncomeSource(row.linkedIncomeSourceId!)
        .then((d) => {
          const sched = d.schedules.find((s) => s.id === scheduleId);
          const occ = sched && occurrence(sched, d.overrides);
          if (!sched || !occ) return fail();
          if (cancelled) return;
          setLoaded({
            kind: 'income',
            flow: {
              ...base,
              type: sched.type,
              name: sched.name,
              date: occ.date,
              amount: occ.amount,
              plannedAmount: occ.plannedAmount,
              skipped: occ.skipped,
              edited: occ.edited,
              originalDate: occ.originalDate,
              scheduledDate: occ.scheduledDate,
              dateNote: occ.note,
              note: occ.note ?? sched.note,
            },
          });
        })
        .catch(fail);
    } else {
      api
        .getSavingsGoal(row.linkedSavingsGoalId!)
        .then((d) => {
          const sched = d.schedules.find((s) => s.id === scheduleId);
          const occ = sched && occurrence(sched, d.overrides);
          if (!sched || !occ) return fail();
          if (cancelled) return;
          setLoaded({
            kind: 'savings',
            flow: {
              ...base,
              type: 'deposit',
              name: sched.name,
              date: occ.date,
              amount: occ.amount,
              plannedAmount: occ.plannedAmount,
              skipped: occ.skipped,
              edited: occ.edited,
              originalDate: occ.originalDate,
              scheduledDate: occ.scheduledDate,
              dateNote: occ.note,
              note: occ.note ?? sched.note,
              balanceAfter: 0,
            },
          });
        })
        .catch(fail);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row]);

  if (!row || !loaded) return null;
  return loaded.kind === 'income' ? (
    <IncomeDateModal
      flow={loaded.flow}
      onClose={onClose}
      onSaved={onSaved}
      notice={`This changes the date on the Income page (${row.linkedIncomeSourceName ?? 'this source'}), so every projection that includes income follows it.`}
    />
  ) : (
    <SavingsDateModal
      flow={loaded.flow}
      onClose={onClose}
      onSaved={onSaved}
      notice={`This changes the date on the Savings page (${row.linkedSavingsGoalName ?? 'this goal'}), so every projection that includes savings follows it.`}
    />
  );
};
