import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { accentHex, accentName, accentTint, Modal } from '../../components';
import { useApp } from '../../context/AppContext';
import { IncomeSource, IncomeSourceKind } from '@shared/types';
import {
  INCOME_COLORS,
  INCOME_EMOJIS,
  inputClass,
  KIND_HINTS,
  KIND_LABELS,
  labelClass,
  primaryBtn,
  secondaryBtn,
} from './incomeLabels';

interface IncomeSourceFormModalProps {
  open: boolean;
  source?: IncomeSource | null;
  onClose: () => void;
  onSaved: (source: IncomeSource) => void;
}

const DEFAULT_ICON: Record<IncomeSourceKind, string> = { job: '💼', business: '🏢', investment: '📈', other: '🪙' };

export const IncomeSourceFormModal: React.FC<IncomeSourceFormModalProps> = ({ open, source, onClose, onSaved }) => {
  const { toast } = useApp();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<IncomeSourceKind>('job');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('💼');
  const [color, setColor] = useState(INCOME_COLORS[0]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(source?.name ?? '');
      setKind(source?.kind ?? 'job');
      setDescription(source?.description ?? '');
      setIcon(source?.icon ?? '💼');
      setColor(source?.color ?? INCOME_COLORS[0]);
      setNotes(source?.notes ?? '');
      setError('');
    }
  }, [open, source]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setSaving(true);
    try {
      const fields = {
        name: name.trim(),
        kind,
        description: description.trim() || undefined,
        icon,
        color,
        notes: notes.trim() || undefined,
      };
      const saved = source
        ? await api.updateIncomeSource(source.id, fields)
        : await api.createIncomeSource({ ...fields, archived: false });
      toast(source ? 'Income source updated' : 'Income source created');
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={source ? 'Edit Income Source' : 'New Income Source'}
      subtitle="A job, business, investment or anything else that earns you money."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass}>
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="e.g., Day job, Online shop, Index fund"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Kind</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(Object.keys(KIND_LABELS) as IncomeSourceKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  // Follow the kind with a fitting icon unless one was picked on purpose
                  if (icon === DEFAULT_ICON[kind]) setIcon(DEFAULT_ICON[k]);
                  setKind(k);
                }}
                className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  kind === k
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{KIND_HINTS[kind]}</p>
          {source && source.kind === 'investment' && kind !== 'investment' && (
            <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
              Money put in and value updates stay saved, but only investments show them.
            </p>
          )}
        </div>

        <div>
          <label className={labelClass}>Icon</label>
          <div className="flex flex-wrap gap-1.5">
            {INCOME_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setIcon(em)}
                aria-pressed={icon === em}
                style={icon === em ? { borderColor: accentHex(color), backgroundColor: accentTint(color) } : undefined}
                className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center transition-colors ${
                  icon === em ? '' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelClass}>Accent Color</label>
          <div className="flex items-center gap-2">
            {INCOME_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={accentName(c)}
                aria-pressed={color === c}
                title={accentName(c)}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-full transition-transform ${
                  color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : ''
                }`}
              />
            ))}
          </div>
        </div>

        <div>
          <label className={labelClass}>Description (optional)</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g., Full-time, paid every 10th and 25th"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass}>Notes (optional)</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : source ? 'Save Changes' : 'Create Source'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
