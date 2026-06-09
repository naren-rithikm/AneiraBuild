'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ImageUploader from './ImageUploader';
import {
  deleteProductAction,
  saveProductAction,
  type ProductInput
} from '@/actions/admin';
import { COLLECTION_OPTIONS, type CmsProduct, type CmsSpec } from '@/lib/cms/types';

const TEMPLATE_SPECS: CmsSpec[] = [
  { label: 'Diamond', value: '' },
  { label: 'Shape', value: '' },
  { label: 'Colour', value: '' },
  { label: 'Clarity', value: '' },
  { label: 'Cut', value: '' },
  { label: 'Diamond Total Weight', value: '' },
  { label: 'Metal', value: '' },
  { label: 'Gold weight', value: '' },
  { label: 'Dimensions', value: '' }
];

export default function ProductEditor({ initial }: { initial?: CmsProduct }) {
  const router = useRouter();
  const isEdit = Boolean(initial);

  const [name, setName] = useState(initial?.name ?? '');
  const [collectionKey, setCollectionKey] = useState(
    initial?.collectionKey ?? COLLECTION_OPTIONS[0].key
  );
  const [price, setPrice] = useState(initial?.price?.toString() ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [cover, setCover] = useState<string[]>(
    initial?.coverImage ? [initial.coverImage] : []
  );
  const [gallery, setGallery] = useState<string[]>(initial?.images ?? []);
  const [specs, setSpecs] = useState<CmsSpec[]>(
    initial?.specs?.length ? initial.specs : [{ label: '', value: '' }]
  );
  const [sizes, setSizes] = useState(initial?.sizes?.join(', ') ?? '');
  const [signature, setSignature] = useState(initial?.signature ?? false);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const setSpec = (i: number, patch: Partial<CmsSpec>) =>
    setSpecs((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  const addSpec = () => setSpecs((prev) => [...prev, { label: '', value: '' }]);
  const removeSpec = (i: number) =>
    setSpecs((prev) => prev.filter((_, idx) => idx !== i));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const collectionLabel =
      COLLECTION_OPTIONS.find((c) => c.key === collectionKey)?.label ?? '';
    const input: ProductInput = {
      id: initial?.id ?? '',
      name,
      collection: collectionLabel,
      collectionKey,
      price: Number(price) || 0,
      description,
      coverImage: cover[0] ?? gallery[0] ?? '',
      images: gallery,
      specs,
      sizes: sizes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      signature,
      related: initial?.related ?? []
    };
    const res = await saveProductAction(input);
    setBusy(false);
    if (res.ok) {
      router.push('/admin/products');
      router.refresh();
    } else {
      setMsg({ kind: 'err', text: res.error ?? 'Could not save.' });
    }
  };

  const remove = async () => {
    if (!initial) return;
    if (!confirm(`Delete "${initial.name}"? This cannot be undone.`)) return;
    setBusy(true);
    await deleteProductAction(initial.id);
    router.push('/admin/products');
    router.refresh();
  };

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>{isEdit ? 'Edit Product' : 'New Product'}</h1>
          <p>{isEdit ? initial!.id : 'Fill in the details, then save.'}</p>
        </div>
      </div>

      <div className="adm-panel">
        <div className="adm-row">
          <div className="adm-field" style={{ flex: 2 }}>
            <label>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Shimmery Classic Lab Grown Diamond Band" />
          </div>
          <div className="adm-field">
            <label>Price (₹)</label>
            <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="16863" />
          </div>
        </div>
        <div className="adm-row">
          <div className="adm-field">
            <label>Collection</label>
            <select value={collectionKey} onChange={(e) => setCollectionKey(e.target.value as typeof collectionKey)}>
              {COLLECTION_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="adm-field">
            <label>Sizes (comma separated, optional)</label>
            <input value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="6, 7, 8" />
          </div>
        </div>
        <div className="adm-field">
          <label>Description</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="A short description of the piece…" />
        </div>
        <div className="adm-field adm-checkbox">
          <input id="sig" type="checkbox" checked={signature} onChange={(e) => setSignature(e.target.checked)} />
          <label htmlFor="sig">Feature in homepage “Signature Pieces”</label>
        </div>
      </div>

      <div className="adm-panel">
        <div className="adm-field">
          <label>Cover image</label>
          <ImageUploader value={cover} onChange={setCover} prefix={`${name || 'product'}-cover`} single />
          <div className="adm-cover-hint">Shown on cards and as the first gallery image.</div>
        </div>
        <div className="adm-field">
          <label>Gallery photos</label>
          <ImageUploader value={gallery} onChange={setGallery} prefix={`${name || 'product'}-gallery`} />
        </div>
      </div>

      <div className="adm-panel">
        <div className="adm-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <label style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Specifications
          </label>
          <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={() => setSpecs(TEMPLATE_SPECS)}>
            Load jewellery template
          </button>
        </div>
        {specs.map((s, i) => (
          <div className="adm-specrow" key={i}>
            <input placeholder="Label (e.g. Clarity)" value={s.label} onChange={(e) => setSpec(i, { label: e.target.value })} />
            <input placeholder="Value (e.g. VVS-VS)" value={s.value} onChange={(e) => setSpec(i, { value: e.target.value })} />
            <button type="button" className="adm-icon-btn" onClick={() => removeSpec(i)} aria-label="Remove spec">×</button>
          </div>
        ))}
        <button type="button" className="adm-btn adm-btn--ghost adm-btn--sm" onClick={addSpec} style={{ marginTop: 6 }}>
          + Add spec
        </button>
      </div>

      <div className="adm-bar">
        <button className="adm-btn" onClick={save} disabled={busy || !name.trim()}>
          {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'}
        </button>
        <button className="adm-btn adm-btn--ghost" onClick={() => router.push('/admin/products')} disabled={busy}>
          Cancel
        </button>
        {isEdit && (
          <button className="adm-btn adm-btn--danger" onClick={remove} disabled={busy} style={{ marginLeft: 'auto' }}>
            Delete
          </button>
        )}
        {msg && <span className={'adm-msg ' + msg.kind}>{msg.text}</span>}
      </div>
    </>
  );
}
