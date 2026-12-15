import { BackupService } from './backup.service';
import { ServiceContext } from './context';
import { DataService } from './data.service';
import { ExpensesService } from './expenses.service';
import { IconsService } from './icons.service';
import { IncomeService } from './income.service';
import { ProjectionsService } from './projections.service';
import { SavingsService } from './savings.service';
import { SettingsService } from './settings.service';
import { UndoService } from './undo.service';

export type { ServiceContext } from './context';

export function createServices(ctx: ServiceContext) {
  const undo = new UndoService(ctx);
  const backups = new BackupService(ctx, undo);
  return {
    settings: new SettingsService(ctx),
    expenses: new ExpensesService(ctx),
    projections: new ProjectionsService(ctx),
    income: new IncomeService(ctx),
    savings: new SavingsService(ctx),
    icons: new IconsService(ctx),
    backups,
    undo,
    data: new DataService(ctx, backups, undo),
  };
}

export type Services = ReturnType<typeof createServices>;
