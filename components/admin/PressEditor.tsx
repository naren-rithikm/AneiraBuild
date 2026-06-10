'use client';

import { useState } from 'react';
import { savePressAction } from '@/actions/admin';
import MediaPicker from './MediaPicker';
import type {
  CmsPress,
  CmsPressOutlet,
  CmsPressFeature,
} from '@/lib/cms/types';

type PickerTarget = { kind: 'outlet'; index: number };

function defaultPress(): CmsPress {
  return { outlets: [], features: [] };
}

function blankOutlet(): CmsPressOutlet {
  return { name: '', logo: '', href: '' };
}

function blankFeature(): CmsPressFeature {
  return {
    id: 'pf' + Math.random().toString(36).slice(2, 8),
    outlet: '',
    date: '',
    title: '',
    href: '',
    quote: '',
  };
}

export default function PressEditor({ initial }: { initial: CmsPress | null }) {
  const [state, setState] = useState<CmsPress>(initial ?? defaultPress());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  // Outlets — array-length changes MUST clear picker (stale index)
  const updateOutlet = (i: number, p: Partial<CmsPressOutlet>) =>
    setState((s) => ({
      ...s,
      outlets: s.outlets.map((o, idx) => (idx === i ? { ...o, ...p } : o)),
    }));
  const addOutlet = () => {
    setPicker(null);
    setState((s) => ({ ...s, outlets: [...s.outlets, blankOutlet()] }));
  };
  const removeOutlet = (i: number) => {
    setPicker(null);
    setState((s) => ({
      ...s,
      outlets: s.outlets.filter((_, idx) => idx !== i),
    }));
  };

  // Features — no picker, but clear defensively on mutation
  const updateFeature = (i: number, p: Partial<CmsPressFeature>) =>
    setState((s) => ({
      ...s,
      features: s.features.map((f, idx) => (idx === i ? { ...f, ...p } : f)),
    }));
  const addFeature = () => {
    setPicker(null);
    setState((s) => ({ ...s, features: [...s.features, blankFeature()] }));
  };
  const removeFeature = (i: number) => {
    setPicker(null);
    setState((s) => ({
      ...s,
      features: s.features.filter((_, idx) => idx !== i),
    }));
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await savePressAction(state);
      setMsg('Saved.');
    } catch (err) {
      setMsg('Save failed: ' + (err instanceof Error ? err.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  };

  const handlePick = (url: string) => {
    if (!picker) return;
    updateOutlet(picker.index, { logo: url });
    setPicker(null);
  };

  return (
    <div className="adm-editor">
      <div className="adm-editor-head">
        <h1>Press</h1>
        <div className="adm-editor-actions">
          <button className="adm-btn" onClick={save} disabled={busy} type="button">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      {msg && <div className="adm-msg">{msg}</div>}
      <p className="adm-hint">
        Outlets that have featured Aneira (logo strip) and specific feature
        articles (pull-quote cards) on /press.
      </p>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Outlets</strong>
          <button className="adm-btn-ghost" type="button" onClick={addOutlet}>
            + Add outlet
          </button>
        </header>
        {state.outlets.length === 0 && (
          <p className="adm-hint">No outlets yet. Add the publications that cover Aneira.</p>
        )}
        {state.outlets.map((o, i) => (
          <div key={`outlet-${i}`} className="adm-card" style={{ marginTop: 12 }}>
            <div className="adm-row">
              <label>
                Name
                <input
                  type="text"
                  value={o.name}
                  onChange={(e) => updateOutlet(i, { name: e.target.value })}
                  placeholder="Vogue India"
                />
              </label>
              <label>
                Link
                <input
                  type="text"
                  value={o.href}
                  onChange={(e) => updateOutlet(i, { href: e.target.value })}
                  placeholder="https://vogue.in/…"
                />
              </label>
            </div>

            <div>
              <span className="adm-field-label">Logo</span>
              <div className="adm-image-row">
                {o.logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={o.logo} alt="" className="adm-image-thumb" />
                )}
                <button
                  type="button"
                  className="adm-btn-ghost"
                  onClick={() => setPicker({ kind: 'outlet', index: i })}
                >
                  {o.logo ? 'Change logo' : 'Choose from library'}
                </button>
                {o.logo && (
                  <button
                    type="button"
                    className="adm-btn-ghost"
                    onClick={() => updateOutlet(i, { logo: '' })}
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
                onClick={() => removeOutlet(i)}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </article>

      <article className="adm-card">
        <header className="adm-card-head">
          <strong>Features</strong>
          <button className="adm-btn-ghost" type="button" onClick={addFeature}>
            + Add feature
          </button>
        </header>
        {state.features.length === 0 && (
          <p className="adm-hint">No feature articles yet.</p>
        )}
        {state.features.map((f, i) => (
          <div key={f.id} className="adm-card" style={{ marginTop: 12 }}>
            <div className="adm-row">
              <label>
                Outlet
                <input
                  type="text"
                  value={f.outlet}
                  onChange={(e) => updateFeature(i, { outlet: e.target.value })}
                  placeholder="Vogue India"
                />
              </label>
              <label>
                Date
                <input
                  type="text"
                  value={f.date}
                  onChange={(e) => updateFeature(i, { date: e.target.value })}
                  placeholder="March 2026"
                />
              </label>
            </div>

            <div className="adm-row">
              <label>
                Title
                <input
                  type="text"
                  value={f.title}
                  onChange={(e) => updateFeature(i, { title: e.target.value })}
                  placeholder="A quiet revival of Chennai goldsmithing"
                />
              </label>
              <label>
                Link
                <input
                  type="text"
                  value={f.href}
                  onChange={(e) => updateFeature(i, { href: e.target.value })}
                  placeholder="https://vogue.in/article/…"
                />
              </label>
            </div>

            <label>
              Quote
              <textarea
                rows={3}
                value={f.quote}
                onChange={(e) => updateFeature(i, { quote: e.target.value })}
                placeholder="“Aneira is making heirlooms for the next generation, quietly.”"
              />
            </label>

            <label>
              ID (auto)
              <input type="text" value={f.id} readOnly disabled />
            </label>

            <div className="adm-card-foot">
              <button
                type="button"
                className="adm-btn-danger"
                onClick={() => removeFeature(i)}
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
          prefix="press-outlet"
        />
      )}
    </div>
  );
}
