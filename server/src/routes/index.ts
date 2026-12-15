import { Router } from 'express';
import { createControllers } from '../controllers';
import { Services } from '../services';

/** URL -> controller wiring for /api/v1. */
export function createApiRouter(services: Services): Router {
  const c = createControllers(services);
  const r = Router();

  r.get('/dashboard', c.data.dashboard);
  r.get('/calendar', c.data.calendar);
  r.get('/review/:period', c.data.review);
  r.get('/search-index', c.data.searchIndex);
  r.post('/undo', c.data.undo);

  r.get('/settings', c.settings.get);
  r.patch('/settings', c.settings.update);


  r.get('/expenses', c.expenses.list);
  r.post('/expenses', c.expenses.create);
  r.get('/expenses/:id', c.expenses.get);
  r.patch('/expenses/:id', c.expenses.update);
  r.delete('/expenses/:id', c.expenses.delete);

  r.post('/parts', c.expenses.createPart);
  r.patch('/parts/:id', c.expenses.updatePart);
  r.delete('/parts/:id', c.expenses.deletePart);

  r.post('/plans', c.expenses.createPlan);
  r.patch('/plans/:id', c.expenses.updatePlan);
  r.delete('/plans/:id', c.expenses.deletePlan);
  r.post('/plans/:id/charges', c.expenses.addCharge);
  r.delete('/plans/:id/charges/:chargeId', c.expenses.deleteCharge);

  r.post('/payments', c.expenses.logPayment);
  r.patch('/payments/:id', c.expenses.updatePayment);
  r.delete('/payments/:id', c.expenses.deletePayment);

  r.get('/income', c.income.list);
  r.post('/income/sources', c.income.createSource);
  r.get('/income/sources/:id', c.income.get);
  r.patch('/income/sources/:id', c.income.updateSource);
  r.delete('/income/sources/:id', c.income.deleteSource);
  r.post('/income/schedules', c.income.createSchedule);
  r.patch('/income/schedules/:id', c.income.updateSchedule);
  r.delete('/income/schedules/:id', c.income.deleteSchedule);
  r.put('/income/overrides', c.income.upsertOverride);
  r.delete('/income/overrides/:scheduleId/:originalDate', c.income.deleteOverride);
  r.post('/income/entries', c.income.createEntry);
  r.patch('/income/entries/:id', c.income.updateEntry);
  r.delete('/income/entries/:id', c.income.deleteEntry);
  r.post('/income/valuations', c.income.createValuation);
  r.patch('/income/valuations/:id', c.income.updateValuation);
  r.delete('/income/valuations/:id', c.income.deleteValuation);

  r.get('/savings', c.savings.list);
  r.post('/savings/goals', c.savings.createGoal);
  r.get('/savings/goals/:id', c.savings.get);
  r.patch('/savings/goals/:id', c.savings.updateGoal);
  r.delete('/savings/goals/:id', c.savings.deleteGoal);
  r.post('/savings/goals/:id/close', c.savings.closeGoal);
  r.post('/savings/goals/:id/reopen', c.savings.reopenGoal);
  r.post('/savings/goals/:id/purchase', c.savings.purchase);
  r.post('/savings/schedules', c.savings.createSchedule);
  r.patch('/savings/schedules/:id', c.savings.updateSchedule);
  r.delete('/savings/schedules/:id', c.savings.deleteSchedule);
  r.put('/savings/overrides', c.savings.upsertOverride);
  r.delete('/savings/overrides/:scheduleId/:originalDate', c.savings.deleteOverride);
  r.post('/savings/entries', c.savings.createEntry);
  r.patch('/savings/entries/:id', c.savings.updateEntry);
  r.delete('/savings/entries/:id', c.savings.deleteEntry);

  r.get('/projections', c.projections.list);
  r.post('/projections', c.projections.create);
  r.get('/projections/compare', c.projections.compare); // before /:id
  r.get('/projections/:id', c.projections.get);
  r.get('/projections/:id/run', c.projections.run);
  r.patch('/projections/:id', c.projections.update);
  r.delete('/projections/:id', c.projections.delete);
  r.post('/projections/:id/duplicate', c.projections.duplicate);
  r.post('/affordability', c.projections.affordability);

  r.post('/projection-items', c.projections.createItem);
  r.patch('/projection-items/:id', c.projections.updateItem);
  r.delete('/projection-items/:id', c.projections.deleteItem);

  r.put('/overrides', c.projections.upsertOverride);
  r.delete('/overrides/:itemId/:originalDate', c.projections.deleteOverride);
  r.post('/exclusions/toggle', c.projections.toggleExclusion);
  r.post('/advances', c.projections.createAdvance);
  r.patch('/advances/:id', c.projections.updateAdvance);
  r.delete('/advances/:id', c.projections.deleteAdvance);
  r.post('/checkpoints', c.projections.createCheckpoint);
  r.delete('/checkpoints/:id', c.projections.deleteCheckpoint);

  r.post('/icons', c.icons.upload);
  r.get('/icons/:id', c.icons.get);

  r.get('/export/backup.json', c.data.exportJson);
  r.post('/import/backup.json', c.data.importJson);
  r.get('/export/expenses.csv', c.data.expensesCsv);
  r.get('/export/projections/:id/csv', c.data.projectionCsv);

  r.get('/backups', c.backups.list);
  r.post('/backups', c.backups.create);
  r.post('/backups/:fileName/restore', c.backups.restore);
  r.get('/backups/:fileName/download', c.backups.download);

  r.get('/system/info', c.data.systemInfo);
  r.post('/system/reset-demo', c.data.resetDemo);
  r.post('/system/clear', c.data.clearAll);

  return r;
}
