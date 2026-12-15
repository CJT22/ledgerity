/**
 * Controllers: translate HTTP <-> service calls. Validate input, call one service method,
 * shape the response. No business rules here.
 */
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Services } from '../services';
import {
  affordabilitySchema,
  calendarQuerySchema,
  chargeCreateSchema,
  checkpointCreateSchema,
  duplicateSchema,
  exclusionSchema,
  advanceCreateSchema,
  advancePatchSchema,
  expenseCreateSchema,
  expensePatchSchema,
  iconUploadSchema,
  incomeEntryCreateSchema,
  incomeEntryPatchSchema,
  incomeOverrideSchema,
  incomeScheduleCreateSchema,
  incomeSchedulePatchSchema,
  incomeSourceCreateSchema,
  incomeSourcePatchSchema,
  incomeValuationCreateSchema,
  incomeValuationPatchSchema,
  itemCreateSchema,
  itemPatchSchema,
  overrideSchema,
  partCreateSchema,
  partPatchSchema,
  paymentCreateSchema,
  paymentPatchSchema,
  planCreateSchema,
  planPatchSchema,
  projectionCreateSchema,
  projectionPatchSchema,
  reviewQuerySchema,
  savingsCloseSchema,
  savingsEntryCreateSchema,
  savingsEntryPatchSchema,
  savingsGoalCreateSchema,
  savingsGoalPatchSchema,
  savingsOverrideSchema,
  savingsPurchaseSchema,
  savingsScheduleCreateSchema,
  savingsSchedulePatchSchema,
  settingsPatchSchema,
  undoSchema,
} from '../validation/schemas';

type Handler = (req: Request, res: Response) => void;

const parse = <S extends z.ZodType>(schema: S, data: unknown): z.output<S> => schema.parse(data ?? {});
const param = (req: Request, name: string): string => String(req.params[name]);
const noContent = (res: Response) => res.status(204).end();

/** Header that carries the token for undoing a delete (see UndoService). */
export const UNDO_HEADER = 'X-Ledgerity-Undo';

function sendCsv(res: Response, fileName: string, csv: string) {
  res
    .type('text/csv; charset=utf-8')
    .attachment(fileName)
    // BOM so Excel detects UTF-8 (₱ and other symbols)
    .send(`﻿${csv}`);
}

export function createControllers(s: Services) {
  /** Runs a delete that can be undone: answers 204, or the result as JSON, with the undo token. */
  const undoable = <T>(res: Response, fn: () => T, sendResult = false) => {
    const { result, undo } = s.undo.record(fn);
    if (undo) res.setHeader(UNDO_HEADER, undo.token);
    if (sendResult) res.json(result);
    else noContent(res);
  };

  const settings = {
    get: ((_req, res) => res.json(s.settings.get())) as Handler,
    update: ((req, res) => res.json(s.settings.update(parse(settingsPatchSchema, req.body)))) as Handler,
  };

  const expenses = {
    list: ((_req, res) => res.json(s.expenses.list())) as Handler,
    get: ((req, res) => res.json(s.expenses.get(param(req, 'id')))) as Handler,
    create: ((req, res) =>
      res.status(201).json(s.expenses.create(parse(expenseCreateSchema, req.body)))) as Handler,
    update: ((req, res) =>
      res.json(s.expenses.update(param(req, 'id'), parse(expensePatchSchema, req.body)))) as Handler,
    delete: ((req, res) => undoable(res, () => s.expenses.delete(param(req, 'id')))) as Handler,

    createPart: ((req, res) =>
      res.status(201).json(s.expenses.createPart(parse(partCreateSchema, req.body)))) as Handler,
    updatePart: ((req, res) =>
      res.json(s.expenses.updatePart(param(req, 'id'), parse(partPatchSchema, req.body)))) as Handler,
    deletePart: ((req, res) => undoable(res, () => s.expenses.deletePart(param(req, 'id')))) as Handler,

    createPlan: ((req, res) =>
      res.status(201).json(s.expenses.createPlan(parse(planCreateSchema, req.body)))) as Handler,
    updatePlan: ((req, res) =>
      res.json(s.expenses.updatePlan(param(req, 'id'), parse(planPatchSchema, req.body)))) as Handler,
    deletePlan: ((req, res) => undoable(res, () => s.expenses.deletePlan(param(req, 'id')))) as Handler,
    addCharge: ((req, res) =>
      res.status(201).json(s.expenses.addCharge(param(req, 'id'), parse(chargeCreateSchema, req.body)))) as Handler,
    deleteCharge: ((req, res) =>
      undoable(res, () => s.expenses.deleteCharge(param(req, 'id'), param(req, 'chargeId')), true)) as Handler,

    logPayment: ((req, res) =>
      res.status(201).json(s.expenses.logPayment(parse(paymentCreateSchema, req.body)))) as Handler,
    updatePayment: ((req, res) =>
      res.json(s.expenses.updatePayment(param(req, 'id'), parse(paymentPatchSchema, req.body)))) as Handler,
    deletePayment: ((req, res) => undoable(res, () => s.expenses.deletePayment(param(req, 'id')))) as Handler,
  };

  const projections = {
    list: ((_req, res) => res.json(s.projections.list())) as Handler,
    get: ((req, res) => res.json(s.projections.get(param(req, 'id')))) as Handler,
    run: ((req, res) => res.json(s.projections.run(param(req, 'id')))) as Handler,
    compare: ((req, res) => {
      const ids = String(req.query.ids ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 10);
      res.json(s.projections.compare(ids));
    }) as Handler,
    create: ((req, res) =>
      res.status(201).json(s.projections.create(parse(projectionCreateSchema, req.body)))) as Handler,
    update: ((req, res) =>
      res.json(s.projections.update(param(req, 'id'), parse(projectionPatchSchema, req.body)))) as Handler,
    delete: ((req, res) => undoable(res, () => s.projections.delete(param(req, 'id')))) as Handler,
    duplicate: ((req, res) =>
      res
        .status(201)
        .json(s.projections.duplicate(param(req, 'id'), parse(duplicateSchema, req.body).name))) as Handler,
    affordability: ((req, res) =>
      res.json(s.projections.affordability(parse(affordabilitySchema, req.body)))) as Handler,

    createItem: ((req, res) =>
      res.status(201).json(s.projections.createItem(parse(itemCreateSchema, req.body)))) as Handler,
    updateItem: ((req, res) =>
      res.json(s.projections.updateItem(param(req, 'id'), parse(itemPatchSchema, req.body)))) as Handler,
    deleteItem: ((req, res) => undoable(res, () => s.projections.deleteItem(param(req, 'id')))) as Handler,

    upsertOverride: ((req, res) =>
      res.json(s.projections.upsertOverride(parse(overrideSchema, req.body)))) as Handler,
    deleteOverride: ((req, res) => {
      s.projections.deleteOverride(param(req, 'itemId'), param(req, 'originalDate'));
      noContent(res);
    }) as Handler,
    toggleExclusion: ((req, res) =>
      res.json({ excluded: s.projections.toggleExclusion(parse(exclusionSchema, req.body)) })) as Handler,
    createAdvance: ((req, res) =>
      res.status(201).json(s.projections.createAdvance(parse(advanceCreateSchema, req.body)))) as Handler,
    updateAdvance: ((req, res) =>
      res.json(s.projections.updateAdvance(param(req, 'id'), parse(advancePatchSchema, req.body)))) as Handler,
    deleteAdvance: ((req, res) => undoable(res, () => s.projections.deleteAdvance(param(req, 'id')))) as Handler,
    createCheckpoint: ((req, res) =>
      res.status(201).json(s.projections.createCheckpoint(parse(checkpointCreateSchema, req.body)))) as Handler,
    deleteCheckpoint: ((req, res) => undoable(res, () => s.projections.deleteCheckpoint(param(req, 'id')))) as Handler,
  };

  const income = {
    list: ((_req, res) => res.json(s.income.list())) as Handler,
    get: ((req, res) => res.json(s.income.get(param(req, 'id')))) as Handler,
    createSource: ((req, res) =>
      res.status(201).json(s.income.createSource(parse(incomeSourceCreateSchema, req.body)))) as Handler,
    updateSource: ((req, res) =>
      res.json(s.income.updateSource(param(req, 'id'), parse(incomeSourcePatchSchema, req.body)))) as Handler,
    deleteSource: ((req, res) => undoable(res, () => s.income.deleteSource(param(req, 'id')))) as Handler,

    createSchedule: ((req, res) =>
      res.status(201).json(s.income.createSchedule(parse(incomeScheduleCreateSchema, req.body)))) as Handler,
    updateSchedule: ((req, res) =>
      res.json(s.income.updateSchedule(param(req, 'id'), parse(incomeSchedulePatchSchema, req.body)))) as Handler,
    deleteSchedule: ((req, res) => undoable(res, () => s.income.deleteSchedule(param(req, 'id')))) as Handler,
    upsertOverride: ((req, res) =>
      res.json(s.income.upsertOverride(parse(incomeOverrideSchema, req.body)))) as Handler,
    deleteOverride: ((req, res) => {
      s.income.deleteOverride(param(req, 'scheduleId'), param(req, 'originalDate'));
      noContent(res);
    }) as Handler,

    createEntry: ((req, res) =>
      res.status(201).json(s.income.createEntry(parse(incomeEntryCreateSchema, req.body)))) as Handler,
    updateEntry: ((req, res) =>
      res.json(s.income.updateEntry(param(req, 'id'), parse(incomeEntryPatchSchema, req.body)))) as Handler,
    deleteEntry: ((req, res) => undoable(res, () => s.income.deleteEntry(param(req, 'id')))) as Handler,

    createValuation: ((req, res) =>
      res.status(201).json(s.income.createValuation(parse(incomeValuationCreateSchema, req.body)))) as Handler,
    updateValuation: ((req, res) =>
      res.json(s.income.updateValuation(param(req, 'id'), parse(incomeValuationPatchSchema, req.body)))) as Handler,
    deleteValuation: ((req, res) => undoable(res, () => s.income.deleteValuation(param(req, 'id')))) as Handler,
  };

  const savings = {
    list: ((_req, res) => res.json(s.savings.list())) as Handler,
    get: ((req, res) => res.json(s.savings.get(param(req, 'id')))) as Handler,
    createGoal: ((req, res) =>
      res.status(201).json(s.savings.createGoal(parse(savingsGoalCreateSchema, req.body)))) as Handler,
    updateGoal: ((req, res) =>
      res.json(s.savings.updateGoal(param(req, 'id'), parse(savingsGoalPatchSchema, req.body)))) as Handler,
    deleteGoal: ((req, res) => undoable(res, () => s.savings.deleteGoal(param(req, 'id')))) as Handler,
    closeGoal: ((req, res) =>
      res.json(s.savings.closeGoal(param(req, 'id'), parse(savingsCloseSchema, req.body)))) as Handler,
    reopenGoal: ((req, res) => res.json(s.savings.reopenGoal(param(req, 'id')))) as Handler,
    purchase: ((req, res) =>
      res.json(s.savings.purchase(param(req, 'id'), parse(savingsPurchaseSchema, req.body)))) as Handler,

    createSchedule: ((req, res) =>
      res.status(201).json(s.savings.createSchedule(parse(savingsScheduleCreateSchema, req.body)))) as Handler,
    updateSchedule: ((req, res) =>
      res.json(s.savings.updateSchedule(param(req, 'id'), parse(savingsSchedulePatchSchema, req.body)))) as Handler,
    deleteSchedule: ((req, res) => undoable(res, () => s.savings.deleteSchedule(param(req, 'id')))) as Handler,
    upsertOverride: ((req, res) =>
      res.json(s.savings.upsertOverride(parse(savingsOverrideSchema, req.body)))) as Handler,
    deleteOverride: ((req, res) => {
      s.savings.deleteOverride(param(req, 'scheduleId'), param(req, 'originalDate'));
      noContent(res);
    }) as Handler,

    createEntry: ((req, res) =>
      res.status(201).json(s.savings.createEntry(parse(savingsEntryCreateSchema, req.body)))) as Handler,
    updateEntry: ((req, res) =>
      res.json(s.savings.updateEntry(param(req, 'id'), parse(savingsEntryPatchSchema, req.body)))) as Handler,
    deleteEntry: ((req, res) => undoable(res, () => s.savings.deleteEntry(param(req, 'id')))) as Handler,
  };

  const data = {
    dashboard: ((_req, res) => res.json(s.data.dashboard())) as Handler,
    exportJson: ((_req, res) => res.type('application/json').send(s.data.exportJson())) as Handler,
    importJson: ((req, res) => res.json(s.data.importJson(req.body))) as Handler,
    expensesCsv: ((_req, res) => sendCsv(res, 'ledgerity-expenses.csv', s.data.expensesCsv())) as Handler,
    projectionCsv: ((req, res) =>
      sendCsv(res, 'ledgerity-projection.csv', s.data.projectionCsv(param(req, 'id')))) as Handler,
    resetDemo: ((_req, res) => res.json(s.data.resetDemo())) as Handler,
    clearAll: ((_req, res) => res.json(s.data.clearAll())) as Handler,
    systemInfo: ((_req, res) => res.json(s.data.systemInfo())) as Handler,
    calendar: ((req, res) => {
      const q = parse(calendarQuerySchema, req.query);
      res.json(s.data.calendar(q.from, q.to));
    }) as Handler,
    review: ((req, res) => res.json(s.data.review(parse(reviewQuerySchema, req.params).period))) as Handler,
    searchIndex: ((_req, res) => res.json(s.data.searchIndex())) as Handler,
    undo: ((req, res) => {
      s.undo.undo(parse(undoSchema, req.body).token);
      noContent(res);
    }) as Handler,
  };

  const backups = {
    list: ((_req, res) => res.json(s.backups.list())) as Handler,
    create: ((_req, res) => {
      const info = s.backups.create('manual');
      if (!info) {
        res.status(400).json({ error: 'Backups are not available for in-memory databases' });
        return;
      }
      res.status(201).json(info);
    }) as Handler,
    restore: ((req, res) => {
      s.backups.restore(param(req, 'fileName'));
      noContent(res);
    }) as Handler,
    download: ((req, res) => res.download(s.backups.resolve(param(req, 'fileName')))) as Handler,
  };

  const icons = {
    upload: ((req, res) => res.status(201).json(s.icons.upload(parse(iconUploadSchema, req.body).dataUrl))) as Handler,
    get: ((req, res) => {
      const { mime, bytes } = s.icons.get(param(req, 'id'));
      // The id is a hash of the content, so a picture never changes: cache it for good
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.type(mime).send(bytes);
    }) as Handler,
  };

  return { settings, expenses, projections, income, savings, data, backups, icons };
}
