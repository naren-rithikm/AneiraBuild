'use client';

import { useState } from 'react';
import { saveAtelierAction } from '@/actions/admin';
import type { CmsAtelier, CmsAtelierHours } from '@/lib/cms/types';

function defaultAtelier(): CmsAtelier {
  return {
    flagshipAddress: '',
    flagshipMapEmbed: '',
    hours: [],
    phone: '',
    whatsapp: '',
    email: '',
    bookingNote: '',
    travelOptions: {
      inStore: true,
      videoCall: false,
      homeVisit: false,
      homeVisitNote: '',
    },
  };
}

export default function AtelierEditor({ initial }: { initial: CmsAtelier | null }) {
  const [state, setState] = useState<CmsAtelier>(initial ?? defaultAtelier());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const patch = (p: Partial<CmsAtelier>) => setState((s) => ({ ...s, ...p }));
  const patchTravel = (p: Partial<CmsAtelier['travelOptions']>) =>
    setState((s) => ({ ...s, travelOptions: { ...s.travelOptions, ...p } }));

  const updateHour = (i: number, p: Partial<CmsAtelierHours>) =>
    setState((s) => ({
      ...s,
      hours: s.hours.map((h, idx) => (idx === i ? { ...h, ...p } : h)),
    }));
  const removeHour = (i: number) =>
    setState((s) => ({ ...s, hours: s.hours.filter((_, idx) => idx !== i) }));
  const addHour = () =>
    setState((s) => ({ ...s, hours: [...s.hours, { day: '', hours: '' }] }));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveAtelierAction(state);
      setMsg('Saved.');
    } catch (err) {
      setMsg('Save failed: ' + (err instanceof Error ? err.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Atelier</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Contact + visit information for the Chennai flagship. The map embed must
        be a Google Maps or OpenStreetMap embed URL — other domains are rejected
        server-side for security.
      </p>

      <article className="adm-card">
        <label>
          Flagship address (multi-line)
          <textarea
            rows={3}
            value={state.flagshipAddress}
            onChange={(e) => patch({ flagshipAddress: e.target.value })}
            placeholder="No. 11, T Nagar, Chennai 600017"
          />
        </label>

        <label>
          Map embed URL (Google Maps or OpenStreetMap)
          <input
            type="url"
            value={state.flagshipMapEmbed}
            onChange={(e) => patch({ flagshipMapEmbed: e.target.value })}
            placeholder="https://www.google.com/maps/embed?pb=…"
          />
        </label>

        <div className="adm-row">
          <label>
            Phone
            <input
              type="tel"
              value={state.phone}
              onChange={(e) => patch({ phone: e.target.value })}
              placeholder="+91 90000 00000"
            />
          </label>
          <label>
            WhatsApp
            <input
              type="tel"
              value={state.whatsapp}
              onChange={(e) => patch({ whatsapp: e.target.value })}
              placeholder="+91 90000 00000"
            />
          </label>
        </div>

        <label>
          Email
          <input
            type="email"
            value={state.email}
            onChange={(e) => patch({ email: e.target.value })}
            placeholder="hello@aneira.co"
          />
        </label>

        <label>
          Booking note
          <textarea
            rows={3}
            value={state.bookingNote}
            onChange={(e) => patch({ bookingNote: e.target.value })}
            placeholder="Private viewings by appointment. Please call ahead for bridal consultations."
          />
        </label>
      </article>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Opening hours</strong>
          <button className="adm-btn-ghost" type="button" onClick={addHour}>
            + Add row
          </button>
        </header>
        {state.hours.length === 0 && (
          <p className="adm-hint">No hours set yet. Add a row per day or day group.</p>
        )}
        {state.hours.map((h, i) => (
          <div key={i} className="adm-row">
            <label>
              Day(s)
              <input
                type="text"
                value={h.day}
                onChange={(e) => updateHour(i, { day: e.target.value })}
                placeholder="Mon–Sat"
              />
            </label>
            <label>
              Hours
              <input
                type="text"
                value={h.hours}
                onChange={(e) => updateHour(i, { hours: e.target.value })}
                placeholder="10:00 – 19:00"
              />
            </label>
            <button
              type="button"
              className="adm-btn-danger adm-btn-tiny"
              onClick={() => removeHour(i)}
              aria-label="Remove row"
            >
              ×
            </button>
          </div>
        ))}
      </article>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Visit options</strong>
        </header>
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={state.travelOptions.inStore}
            onChange={(e) => patchTravel({ inStore: e.target.checked })}
          />
          In-store appointments
        </label>
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={state.travelOptions.videoCall}
            onChange={(e) => patchTravel({ videoCall: e.target.checked })}
          />
          Video-call viewings
        </label>
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <input
            type="checkbox"
            checked={state.travelOptions.homeVisit}
            onChange={(e) => patchTravel({ homeVisit: e.target.checked })}
          />
          Home visits (bridal only)
        </label>
        <label>
          Home-visit note
          <textarea
            rows={2}
            value={state.travelOptions.homeVisitNote}
            onChange={(e) => patchTravel({ homeVisitNote: e.target.value })}
            placeholder="Within 25 km of Chennai. Minimum order value ₹3,00,000."
          />
        </label>
      </article>
    </div>
  );
}
