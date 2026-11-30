import { useState, type FormEvent } from 'react';
import { config } from 'virtual:feed-config';
import type { SavedEvent } from '../../shared/types.ts';
import { zonedToUtc } from '../../shared/time.ts';
import { addShow } from '../api.ts';

/** A show the owner enters by hand. A date without a time is an all-day event. */
export function AddShowForm({ onSaved, onCancel }: { onSaved(event: SavedEvent): void; onCancel(): void }) {
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    const date = value('date');
    const time = value('time');
    if (!value('title') || !date) { setProblems(['Add the artists or a title, and a date.']); return; }
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time ? time.split(':').map(Number) : [0, 0];
    const startsAt = time ? zonedToUtc({ year, month, day, hour, minute, second: 0 }, config.timezone).toISOString() : `${date}T00:00:00.000Z`;
    setBusy(true);
    try {
      const result = await addShow({ title: value('title'), startsAt, allDay: !time, venue: value('venue'), city: value('city'), url: value('url'), note: value('note') });
      if ('problems' in result) setProblems(result.problems); else onSaved(result.event);
    } catch {
      setProblems(["Couldn't save the show. Try again."]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="add-show" onSubmit={submit} noValidate>
      <label className="field wide"><span>Artists or title</span><input name="title" required maxLength={200} autoFocus /></label>
      <label className="field"><span>Date</span><input name="date" type="date" required /></label>
      <label className="field"><span>Time <em>optional</em></span><input name="time" type="time" /></label>
      <label className="field"><span>Venue</span><input name="venue" maxLength={200} /></label>
      <label className="field"><span>City</span><input name="city" maxLength={200} /></label>
      <label className="field wide"><span>Link</span><input name="url" type="url" maxLength={500} placeholder="https://" /></label>
      <label className="field wide"><span>Note</span><input name="note" maxLength={500} /></label>
      {problems.length > 0 && <div className="failure wide" role="alert">{problems.join(' ')}</div>}
      <div className="form-actions wide">
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save show'}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
