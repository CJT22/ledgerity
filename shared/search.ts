/**
 * What the search bar (Ctrl+K) can find: one entry per expense, part, plan, income source,
 * schedule, savings goal, projection and projection item. Matching happens in the browser.
 */
import { AppState, SearchEntry } from './types';

const KIND_LABEL: Record<string, string> = {
  job: 'Job',
  business: 'Business',
  investment: 'Investment',
  other: 'Income source',
};

export function buildSearchIndex(state: AppState): SearchEntry[] {
  const out: SearchEntry[] = [];
  const expenseById = new Map(state.expenses.map((e) => [e.id, e]));
  const sourceById = new Map((state.incomeSources ?? []).map((s) => [s.id, s]));
  const goalById = new Map((state.savingsGoals ?? []).map((g) => [g.id, g]));
  const projById = new Map(state.projections.map((p) => [p.id, p]));

  for (const e of state.expenses) {
    out.push({
      key: `expense:${e.id}`,
      kind: 'expense',
      title: e.name,
      subtitle: e.description || 'Expense',
      to: `/expenses/${e.id}`,
      icon: e.icon,
      color: e.color,
      archived: e.archived,
    });
  }
  for (const p of state.parts) {
    const e = expenseById.get(p.expenseId);
    if (!e) continue;
    out.push({
      key: `part:${p.id}`,
      kind: 'part',
      title: p.name,
      subtitle: `Part of ${e.name}${p.isPlanned ? ' · planned' : p.kind === 'recurring' ? ' · recurring' : ''}`,
      to: `/expenses/${e.id}`,
      icon: e.icon,
      color: e.color,
      archived: e.archived,
    });
  }
  for (const pl of state.plans) {
    const e = expenseById.get(pl.expenseId);
    if (!e) continue;
    out.push({
      key: `plan:${pl.id}`,
      kind: 'plan',
      title: pl.name,
      subtitle: `Installment plan · ${e.name}`,
      to: `/expenses/${e.id}`,
      icon: e.icon,
      color: e.color,
      archived: e.archived,
    });
  }
  for (const s of state.incomeSources ?? []) {
    out.push({
      key: `income:${s.id}`,
      kind: 'income',
      title: s.name,
      subtitle: s.description || KIND_LABEL[s.kind] || 'Income source',
      to: `/income/${s.id}`,
      icon: s.icon,
      color: s.color,
      archived: s.archived,
    });
  }
  for (const sch of state.incomeSchedules ?? []) {
    const s = sourceById.get(sch.sourceId);
    if (!s) continue;
    out.push({
      key: `income_schedule:${sch.id}`,
      kind: 'income_schedule',
      title: sch.name,
      subtitle: `Scheduled · ${s.name}`,
      to: `/income/${s.id}`,
      icon: s.icon,
      color: s.color,
      archived: s.archived,
    });
  }
  for (const g of state.savingsGoals ?? []) {
    out.push({
      key: `goal:${g.id}`,
      kind: 'goal',
      title: g.name,
      subtitle: g.completedAt ? 'Savings goal · finished' : g.kind === 'open' ? 'Ongoing savings' : 'Savings goal',
      to: `/savings/${g.id}`,
      icon: g.icon,
      color: g.color,
      archived: Boolean(g.completedAt),
    });
  }
  for (const sch of state.savingsSchedules ?? []) {
    const g = goalById.get(sch.goalId);
    if (!g) continue;
    out.push({
      key: `savings_schedule:${sch.id}`,
      kind: 'savings_schedule',
      title: sch.name,
      subtitle: `Automatic deposit · ${g.name}`,
      to: `/savings/${g.id}`,
      icon: g.icon,
      color: g.color,
      archived: Boolean(g.completedAt),
    });
  }
  for (const p of state.projections) {
    out.push({
      key: `projection:${p.id}`,
      kind: 'projection',
      title: p.name,
      subtitle: p.parentProjectionId ? 'Scenario' : p.rolling ? 'Rolling projection' : 'Projection',
      to: `/projections/${p.id}`,
    });
  }
  for (const it of state.projectionItems) {
    const p = projById.get(it.projectionId);
    if (!p) continue;
    out.push({
      key: `projection_item:${it.id}`,
      kind: 'projection_item',
      title: it.name,
      subtitle: `${it.type === 'add' ? 'Money in' : 'Money out'} · ${p.name}`,
      to: `/projections/${p.id}`,
    });
  }
  return out;
}
