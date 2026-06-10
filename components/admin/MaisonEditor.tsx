'use client';

import { useState } from 'react';
import { saveMaisonAction } from '@/actions/admin';
import MediaPicker from './MediaPicker';
import type {
  CmsMaison,
  CmsMaisonCraftsman,
  CmsMaisonTimelineEntry,
} from '@/lib/cms/types';

type PickerTarget =
  | { kind: 'founder' }
  | { kind: 'craftsman'; index: number };

function defaultMaison(): CmsMaison {
  return {
    intro: '',
    founderName: '',
    founderQuote: '',
    founderImage: '',
    timeline: [],
    craftsmen: [],
  };
}

function blankTimelineEntry(): CmsMaisonTimelineEntry {
  return { year: '', title: '', body: '' };
}

function blankCraftsman(): CmsMaisonCraftsman {
  return { name: '', role: '', image: '', tenure: '' };
}

export default function MaisonEditor({ initial }: { initial: CmsMaison | null }) {
  const [state, setState] = useState<CmsMaison>(initial ?? defaultMaison());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  const patch = (p: Partial<CmsMaison>) => setState((s) => ({ ...s, ...p }));

  // Timeline mutations
  const updateTimeline = (i: number, p: Partial<CmsMaisonTimelineEntry>) =>
    setState((s) => ({
      ...s,
      timeline: s.timeline.map((t, idx) => (idx === i ? { ...t, ...p } : t)),
    }));
  const addTimeline = () =>
    setState((s) => ({ ...s, timeline: [...s.timeline, blankTimelineEntry()] }));
  const removeTimeline = (i: number) =>
    setState((s) => ({
      ...s,
      timeline: s.timeline.filter((_, idx) => idx !== i),
    }));

  // Craftsmen mutations — array-length changes MUST clear picker (stale index)
  const updateCraftsman = (i: number, p: Partial<CmsMaisonCraftsman>) =>
    setState((s) => ({
      ...s,
      craftsmen: s.craftsmen.map((c, idx) => (idx === i ? { ...c, ...p } : c)),
    }));
  const addCraftsman = () => {
    setPicker(null);
    setState((s) => ({ ...s, craftsmen: [...s.craftsmen, blankCraftsman()] }));
  };
  const removeCraftsman = (i: number) => {
    setPicker(null);
    setState((s) => ({
      ...s,
      craftsmen: s.craftsmen.filter((_, idx) => idx !== i),
    }));
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await saveMaisonAction(state);
      setMsg('Saved.');
    } catch (err) {
      setMsg('Save failed: ' + (err instanceof Error ? err.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  };

  const handlePick = (url: string) => {
    if (!picker) return;
    if (picker.kind === 'founder') {
      patch({ founderImage: url });
    } else {
      updateCraftsman(picker.index, { image: url });
    }
    setPicker(null);
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Maison</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        The house story — founder voice, timeline, and the craftspeople behind
        every piece.
      </p>

      <article className="adm-card">
        <label>
          Intro
          <textarea
            rows={4}
            value={state.intro}
            onChange={(e) => patch({ intro: e.target.value })}
            placeholder="Since 1986, Aneira has been a quiet name in Chennai goldsmithing…"
          />
        </label>

        <div className="adm-row">
          <label>
            Founder name
            <input
              type="text"
              value={state.founderName}
              onChange={(e) => patch({ founderName: e.target.value })}
              placeholder="Lakshmi Ananthakrishnan"
            />
          </label>
        </div>

        <label>
          Founder quote
          <textarea
            rows={3}
            value={state.founderQuote}
            onChange={(e) => patch({ founderQuote: e.target.value })}
            placeholder="“We don't chase the season. We make pieces a daughter can wear.”"
          />
        </label>

        <div>
          <span className="adm-field-label">Founder image</span>
          <div className="adm-image-row">
            {state.founderImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={state.founderImage} alt="" className="adm-image-thumb" />
            )}
            <button
              type="button"
              className="adm-btn-ghost"
              onClick={() => setPicker({ kind: 'founder' })}
            >
              {state.founderImage ? 'Change image' : 'Choose from library'}
            </button>
            {state.founderImage && (
              <button
                type="button"
                className="adm-btn-ghost"
                onClick={() => patch({ founderImage: '' })}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </article>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Timeline</strong>
          <button className="adm-btn-ghost" type="button" onClick={addTimeline}>
            + Add entry
          </button>
        </header>
        {state.timeline.length === 0 && (
          <p className="adm-hint">No timeline entries yet. Add one per milestone.</p>
        )}
        {state.timeline.map((entry, i) => (
          <div key={`timeline-${i}`} className="adm-card" style={{ marginTop: 12 }}>
            <div className="adm-row">
              <label>
                Year
                <input
                  type="text"
                  value={entry.year}
                  onChange={(e) => updateTimeline(i, { year: e.target.value })}
                  placeholder="1986"
                />
              </label>
              <label>
                Title
                <input
                  type="text"
                  value={entry.title}
                  onChange={(e) => updateTimeline(i, { title: e.target.value })}
                  placeholder="The first storefront"
                />
              </label>
            </div>
            <label>
              Body
              <textarea
                rows={3}
                value={entry.body}
                onChange={(e) => updateTimeline(i, { body: e.target.value })}
                placeholder="A single counter in T Nagar — and the patience to fill it slowly."
              />
            </label>
            <div className="adm-card-foot">
              <button
                type="button"
                className="adm-btn-danger"
                onClick={() => removeTimeline(i)}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </article>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Craftspeople</strong>
          <button className="adm-btn-ghost" type="button" onClick={addCraftsman}>
            + Add craftsperson
          </button>
        </header>
        {state.craftsmen.length === 0 && (
          <p className="adm-hint">No craftspeople listed yet.</p>
        )}
        {state.craftsmen.map((c, i) => (
          <div key={`craftsman-${i}`} className="adm-card" style={{ marginTop: 12 }}>
            <div className="adm-row">
              <label>
                Name
                <input
                  type="text"
                  value={c.name}
                  onChange={(e) => updateCraftsman(i, { name: e.target.value })}
                  placeholder="Raghav K."
                />
              </label>
              <label>
                Role
                <input
                  type="text"
                  value={c.role}
                  onChange={(e) => updateCraftsman(i, { role: e.target.value })}
                  placeholder="Master goldsmith"
                />
              </label>
            </div>

            <label>
              Tenure
              <input
                type="text"
                value={c.tenure}
                onChange={(e) => updateCraftsman(i, { tenure: e.target.value })}
                placeholder="With Aneira since 2004"
              />
            </label>

            <div>
              <span className="adm-field-label">Portrait</span>
              <div className="adm-image-row">
                {c.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" className="adm-image-thumb" />
                )}
                <button
                  type="button"
                  className="adm-btn-ghost"
                  onClick={() => setPicker({ kind: 'craftsman', index: i })}
                >
                  {c.image ? 'Change image' : 'Choose from library'}
                </button>
                {c.image && (
                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() => updateCraftsman(i, { image: '' })}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="adm-card-foot">
              <button
                type="button"
                className="adm-btn-danger"
                onClick={() => removeCraftsman(i)}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </article>

      {picker !== null && (
        <MediaPicker
          onPick={handlePick}
          onClose={() => setPicker(null)}
          prefix={picker.kind === 'founder' ? 'maison-founder' : 'maison-craftsman'}
        />
      )}
    </div>
  );
}
