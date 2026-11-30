import { useEffect, useState, type ReactNode } from 'react';
import { config } from 'virtual:feed-config';
import type { ConcertItem, SavedEvent } from '../../shared/types.ts';
import { getConcerts, getOwnerCalendar, hideSuggestion, newSubscribeLink, removeShow, saveSuggestion } from '../api.ts';
import { AddShowForm } from '../components/AddShowForm.tsx';
import { External } from '../components/External.tsx';
import { Link } from '../components/Link.tsx';
import { concertDate, monthHeading } from '../format.ts';
import { useOwner } from '../owner.ts';

type Show = { id: string; startsAt: string; allDay: boolean; title: string; artists: string[]; venue: string | null; city: string | null; url: string | null; origin: string | null; ticketed: boolean };

function fromSuggestion(item: ConcertItem): Show {
  return { id: item.id, startsAt: item.startsAt, allDay: item.allDay, title: item.title, artists: item.artists, venue: item.venue, city: item.city, url: item.url || null, origin: item.origin, ticketed: item.source === 'ticketmaster' };
}

function fromEvent(event: SavedEvent): Show {
  return { id: event.id, startsAt: event.startsAt, allDay: event.allDay, title: event.title, artists: event.artists, venue: event.venue, city: event.city, url: event.url, origin: null, ticketed: false };
}

function byMonth(shows: Show[]): [string, Show[]][] {
  const groups = new Map<string, Show[]>();
  for (const show of shows) {
    const heading = monthHeading(show.startsAt, show.allDay ? 'UTC' : config.timezone);
    groups.set(heading, [...groups.get(heading) ?? [], show]);
  }
  return [...groups.entries()];
}

function ShowList({ shows, actions }: { shows: Show[]; actions?: (show: Show) => ReactNode }) {
  return (
    <>
      {byMonth(shows).map(([heading, group]) => (
        <div key={heading} className="month">
          <h3 className="month-heading">{heading}</h3>
          <ul>
            {group.map(show => {
              const when = concertDate(show, config.timezone);
              const name = show.artists.length ? show.artists.join(', ') : show.title;
              return (
                <li key={show.id} className="concert">
                  <p className="concert-date"><span className="concert-day">{when.day}</span><span className="concert-weekday">{when.weekday}</span></p>
                  <div className="concert-body">
                    <p className="concert-name">{name}</p>
                    {(show.venue || show.city) && <p className="muted">{[show.venue, show.city].filter(Boolean).join(' · ')}</p>}
                    {show.origin && <p className="concert-origin">{show.origin}</p>}
                    {actions && <div className="concert-actions">{actions(show)}</div>}
                  </div>
                  <div className="concert-side">
                    {when.time && <p className="concert-time">{when.time}</p>}
                    {show.url && <External href={show.url} className="concert-link">{show.ticketed ? 'Tickets ↗' : 'Details ↗'}</External>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

function Subscribe({ url, onRotate }: { url: string; onRotate(): Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!open) return <button type="button" className="action" onClick={() => setOpen(true)}>Subscribe</button>;
  return (
    <div className="subscribe">
      <label className="field wide"><span>Subscribe link</span><input readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>
      <p className="note">Add this link to your calendar app to follow your saved shows. Anyone with the link can see them.</p>
      <div className="form-actions">
        <button type="button" className="secondary" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {}); }}>{copied ? 'Copied' : 'Copy'}</button>
        {!confirming && <button type="button" className="action" onClick={() => setConfirming(true)}>New link</button>}
      </div>
      {confirming && (
        <div className="confirm-strip">
          <p>The old link stops working.</p>
          <div className="form-actions">
            <button type="button" className="primary" onClick={async () => { await onRotate(); setConfirming(false); setCopied(false); }}>Make a new link</button>
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ConcertsPage({ navigate }: { navigate(path: string): void }) {
  const owner = useOwner();
  const [suggestions, setSuggestions] = useState<ConcertItem[] | null>(null);
  const [publicCalendar, setPublicCalendar] = useState<SavedEvent[] | null>(null);
  const [mine, setMine] = useState<{ events: SavedEvent[]; subscribeUrl: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadSuggestions = () => getConcerts().then(result => { setSuggestions(result.suggestions); setPublicCalendar(result.calendar); }, () => setFailed(true));
  useEffect(() => { document.title = `Concerts · ${config.site.title}`; void loadSuggestions(); }, []);
  useEffect(() => { if (owner) getOwnerCalendar().then(setMine, () => setFailed(true)); }, [owner]);

  const save = async (show: Show) => {
    const { event } = await saveSuggestion(show.id);
    setMine(current => current && { ...current, events: [...current.events, event].sort((a, b) => a.startsAt.localeCompare(b.startsAt)) });
    setSuggestions(current => current?.filter(item => item.id !== show.id) ?? null);
  };
  const hide = async (show: Show) => {
    await hideSuggestion(show.id);
    setSuggestions(current => current?.filter(item => item.id !== show.id) ?? null);
  };
  const remove = async (show: Show) => {
    await removeShow(show.id);
    setMine(current => current && { ...current, events: current.events.filter(event => event.id !== show.id) });
    void loadSuggestions();
  };

  const calendar = owner ? mine?.events ?? null : publicCalendar;
  const noSources = config.concerts.calendars.length === 0 && config.concerts.ticketmaster.artists.length === 0 && !config.lastfm.user;

  return (
    <div className="concerts">
      {/* The nav already names the page; the two section headings lead, as on a back cover. */}
      <h1 className="sr-only">Concerts</h1>
      {failed && <div className="failure" role="alert">Couldn't load concerts.</div>}

      {(owner || calendar) && (
        <section className="concert-section" aria-labelledby="my-calendar">
          <h2 id="my-calendar" className="section-heading">My calendar</h2>
          {owner && mine && (
            <div className="calendar-tools">
              {!adding && <button type="button" className="secondary" onClick={() => setAdding(true)}>Add a show</button>}
              <a className="action" href="/api/owner/calendar.ics" download>Download .ics</a>
              <Subscribe url={mine.subscribeUrl} onRotate={async () => { const { subscribeUrl } = await newSubscribeLink(); setMine(current => current && { ...current, subscribeUrl }); }} />
            </div>
          )}
          {adding && <AddShowForm onCancel={() => setAdding(false)} onSaved={event => { setAdding(false); setMine(current => current && { ...current, events: [...current.events, event].sort((a, b) => a.startsAt.localeCompare(b.startsAt)) }); }} />}
          {calendar === null && <p className="loading" role="status">Loading…</p>}
          {calendar && calendar.length === 0 && <p className="empty compact">No shows saved yet. Save one from the suggestions below, or add your own.</p>}
          {calendar && calendar.length > 0 && <ShowList shows={calendar.map(fromEvent)} actions={owner ? show => <button type="button" className="action" onClick={() => void remove(show)}>Remove</button> : undefined} />}
        </section>
      )}

      <section className="concert-section" aria-labelledby="suggested">
        <h2 id="suggested" className="section-heading">Suggested</h2>
        {suggestions === null && !failed && <p className="loading" role="status">Loading…</p>}
        {suggestions && suggestions.length === 0 && (
          <div className="empty compact">
            <p>No suggestions yet.</p>
            {noSources && <p><Link to="/make-your-own" navigate={navigate}>Add a calendar link or Ticketmaster to get some.</Link></p>}
          </div>
        )}
        {suggestions && suggestions.length > 0 && (
          <ShowList shows={suggestions.map(fromSuggestion)} actions={owner ? show => (
            <>
              <button type="button" className="primary small" onClick={() => void save(show)}>Save</button>
              <button type="button" className="action" onClick={() => void hide(show)}>Hide</button>
            </>
          ) : undefined} />
        )}
      </section>
    </div>
  );
}
