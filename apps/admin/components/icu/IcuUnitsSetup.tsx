'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { IcuUnit, IcuUnitChange } from '@/lib/icu-units';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import IcuSetupWizard from './IcuSetupWizard';

const FIELD_LABELS: Record<string, string> = {
  unit_name_ar: 'Arabic name', unit_name_en: 'English name', floor_ar: 'Floor (Arabic)', floor_en: 'Floor (English)',
  phone_direct: 'Direct phone', accepts_transfers: 'Accepts transfers', total_beds: 'Total beds',
};
const show = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : v == null || v === '' ? 'empty' : String(v));
const nameOf = (u: IcuUnit) => u.unit_name_en || u.unit_name_ar;

/** The hospital's ICU units: the wizard the first time, then a list to edit. */
export default function IcuUnitsSetup() {
  const [units, setUnits] = useState<IcuUnit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<IcuUnit | null>(null);
  const [archiving, setArchiving] = useState<IcuUnit | null>(null);
  const [history, setHistory] = useState<{ unit: IcuUnit; changes: IcuUnitChange[] | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch('/api/admin/icu/units');
      if (!res.ok) throw new Error();
      setUnits((await res.json()).units);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(unit: IcuUnit, method: 'PUT' | 'DELETE', body: object | undefined, done: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/icu/units/${unit.id}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      showToast(done, 'success');
      setEditing(null);
      setArchiving(null);
      await load();
    } catch (err) {
      showToast((err instanceof Error && err.message) || 'The change was not saved.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(unit: IcuUnit) {
    setHistory({ unit, changes: null });
    const res = await fetch(`/api/admin/icu/units/${unit.id}/changes`).catch(() => null);
    if (!res?.ok) {
      setHistory(null);
      showToast('The history could not be loaded.', 'error');
      return;
    }
    setHistory({ unit, changes: (await res.json()).changes });
  }

  if (failed) {
    return (
      <div className="text-center py-16">
        <p className="text-gray-500 mb-4">Your ICU units could not be loaded.</p>
        <button onClick={load} className="btn-primary">Try again</button>
      </div>
    );
  }
  if (!units) return <p className="py-16 text-center text-gray-500">Loading ICU units...</p>;
  if (units.length === 0) return <IcuSetupWizard />;
  if (adding) {
    return (
      <>
        <button onClick={() => { setAdding(false); load(); }} className="btn-secondary mb-6">Back to units</button>
        <IcuSetupWizard />
      </>
    );
  }

  const active = units.filter((u) => u.is_active);
  const archived = units.filter((u) => !u.is_active);
  const row = (unit: IcuUnit) => (
    <li key={unit.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="font-medium text-gray-900">{nameOf(unit)}</p>
        <p className="text-sm text-gray-500">
          {unit.total_beds} beds · {unit.floor_en || unit.floor_ar || 'No floor'}
          {unit.phone_direct ? ` · ${unit.phone_direct}` : ''}
          {unit.accepts_transfers ? '' : ' · No transfers'}
        </p>
      </div>
      <div className="flex gap-2">
        <button onClick={() => openHistory(unit)} className="btn-secondary">History</button>
        {unit.is_active ? (
          <>
            <button onClick={() => setEditing(unit)} className="btn-secondary">Edit</button>
            <button onClick={() => setArchiving(unit)} className="btn-danger">Archive</button>
          </>
        ) : (
          <button
            onClick={() => save(unit, 'PUT', { is_active: true }, 'Unit restored.')}
            disabled={saving}
            className="btn-secondary"
          >
            Restore
          </button>
        )}
      </div>
    </li>
  );

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-gray-900">Your units</h2>
          <button onClick={() => setAdding(true)} className="btn-primary">Add units</button>
        </div>
        {active.length > 0
          ? <ul className="bg-white rounded-2xl divide-y divide-gray-100 shadow-card">{active.map(row)}</ul>
          : <p className="text-sm text-gray-500">No active units.</p>}
      </section>

      {archived.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Archived</h2>
          <p className="text-sm text-gray-500 mb-3">Hidden from doctors and from bed management. Nothing is deleted.</p>
          <ul className="bg-white rounded-2xl divide-y divide-gray-100 shadow-card">{archived.map(row)}</ul>
        </section>
      )}

      {editing && (
        <EditUnit unit={editing} saving={saving} onClose={() => setEditing(null)}
          onSave={(values) => save(editing, 'PUT', values, 'Unit saved.')} />
      )}

      <ConfirmDialog
        open={!!archiving}
        onClose={() => setArchiving(null)}
        onConfirm={() => archiving && save(archiving, 'DELETE', undefined, 'Unit archived.')}
        title="Archive this unit?"
        message={archiving ? `Doctors will no longer see "${nameOf(archiving)}" or its free beds. You can restore it later.` : ''}
        confirmLabel="Archive"
        danger
        loading={saving}
      />

      <Modal open={!!history} onClose={() => setHistory(null)} title={history ? `History: ${nameOf(history.unit)}` : ''}>
        {!history?.changes && <p className="text-sm text-gray-500">Loading...</p>}
        {history?.changes?.length === 0 && (
          <p className="text-sm text-gray-500">No changes recorded yet. Changes are recorded from now on.</p>
        )}
        <ul className="space-y-4">
          {history?.changes?.map((c) => (
            <li key={c.id} className="text-sm">
              <p className="text-gray-900">
                <strong>{c.changed_by_name}</strong> {c.action} this unit
                <span className="text-gray-500"> · {new Date(c.created_at).toLocaleString('en-GB')}</span>
              </p>
              {c.action === 'edited' && Object.keys(c.after ?? {}).map((f) => (
                <p key={f} className="text-gray-600">
                  {FIELD_LABELS[f] ?? f}: {show(c.before?.[f])} → {show(c.after?.[f])}
                </p>
              ))}
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function EditUnit({ unit, saving, onClose, onSave }: {
  unit: IcuUnit;
  saving: boolean;
  onClose: () => void;
  onSave: (values: object) => void;
}) {
  const [form, setForm] = useState({
    unit_name_en: unit.unit_name_en ?? '', unit_name_ar: unit.unit_name_ar, total_beds: String(unit.total_beds),
    phone_direct: unit.phone_direct ?? '', floor_en: unit.floor_en ?? '', floor_ar: unit.floor_ar ?? '',
    accepts_transfers: unit.accepts_transfers,
  });
  const text = (key: 'unit_name_en' | 'unit_name_ar' | 'floor_en' | 'floor_ar' | 'phone_direct', rtl = false) => (
    <div>
      <label className="label" htmlFor={`unit-${key}`}>{FIELD_LABELS[key]}</label>
      <input id={`unit-${key}`} dir={rtl ? 'rtl' : 'ltr'} className="input-field" value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    const orNull = (v: string) => v.trim() || null;
    onSave({
      unit_name_ar: form.unit_name_ar.trim(), unit_name_en: orNull(form.unit_name_en),
      floor_ar: orNull(form.floor_ar), floor_en: orNull(form.floor_en), phone_direct: orNull(form.phone_direct),
      total_beds: Number(form.total_beds), accepts_transfers: form.accepts_transfers,
    });
  }

  return (
    <Modal open onClose={onClose} title="Edit unit">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {text('unit_name_en')}
          {text('unit_name_ar', true)}
          {text('floor_en')}
          {text('floor_ar', true)}
          {text('phone_direct')}
          <div>
            <label className="label" htmlFor="unit-beds">Total beds</label>
            <input id="unit-beds" type="number" min={1} max={200} className="input-field" value={form.total_beds}
              onChange={(e) => setForm({ ...form, total_beds: e.target.value })} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={form.accepts_transfers}
            onChange={(e) => setForm({ ...form, accepts_transfers: e.target.checked })} />
          Accepts external transfers
        </label>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={saving}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
