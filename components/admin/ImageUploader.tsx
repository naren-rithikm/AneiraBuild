'use client';

import { useRef, useState } from 'react';
import { uploadImageAction } from '@/actions/admin';

/**
 * Multi-image uploader. Holds an array of public URLs; the first entry is
 * treated as the cover by callers. Uploads go to /public/uploads via a server
 * action and return their URL.
 */
export default function ImageUploader({
  value,
  onChange,
  prefix,
  single = false
}: {
  value: string[];
  onChange: (next: string[]) => void;
  prefix: string;
  single?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    const urls: string[] = [];
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('prefix', prefix);
      const res = await uploadImageAction(fd);
      if (res.url) urls.push(res.url);
      else if (res.error) setError(res.error);
      if (single) break;
    }
    if (urls.length) onChange(single ? [urls[0]] : [...value, ...urls]);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeAt = (i: number) => onChange(value.filter((_, idx) => idx !== i));

  return (
    <div>
      <div className="adm-uploader">
        {value.map((url, i) => (
          <div className="adm-imgcell" key={url + i}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" />
            <button
              type="button"
              className="adm-imgcell-x"
              onClick={() => removeAt(i)}
              aria-label="Remove image"
            >
              ×
            </button>
          </div>
        ))}
        {(!single || value.length === 0) && (
          <label className="adm-upload-tile">
            {busy ? 'Uploading…' : single ? 'Upload' : '+ Add'}
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple={!single}
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
        )}
      </div>
      {error && <div className="adm-msg err" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  );
}
