import { useState, useEffect, useRef, useCallback } from 'react';
import { ImagePlus, X, Upload, Clipboard } from 'lucide-react';
import { useToast } from './Toast';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ACCEPTED_EXT = '.jpg, .jpeg, .png, .webp, .gif';

/**
 * ImageDropzone — drag-and-drop / paste / browse image uploader.
 *
 * Props:
 *  mode           'single' | 'multi'
 *  value          string | string[]   — already-uploaded URLs
 *  pendingFiles   File[]              — newly picked files not yet uploaded
 *  onFilesChange  (files: File[]) => void
 *  onRemoveExisting (indexOrUrl) => void
 *  maxFiles       number (multi only, default 6)
 *  maxSizeMB      number (default 5)
 */
export default function ImageDropzone({
  mode = 'multi',
  value = [],
  pendingFiles = [],
  onFilesChange,
  onRemoveExisting,
  maxFiles = 6,
  maxSizeMB = 5,
}) {
  const toast = useToast();
  const [isDragging, setIsDragging] = useState(false);
  const [previews, setPreviews] = useState([]); // blob URLs for pending files
  const dropRef = useRef(null);
  const dragCounter = useRef(0);

  const isSingle = mode === 'single';
  const existingUrls = isSingle
    ? (typeof value === 'string' && value ? [value] : [])
    : (Array.isArray(value) ? value : []);

  // ── Preview lifecycle ──────────────────────────────────────
  useEffect(() => {
    const urls = (pendingFiles || []).map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [pendingFiles]);

  // ── Validation ─────────────────────────────────────────────
  const validate = useCallback(
    (file) => {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        return `${file.name}: not an accepted image type (jpeg/png/webp/gif)`;
      }
      if (file.size > maxSizeMB * 1024 * 1024) {
        return `${file.name}: exceeds ${maxSizeMB}MB limit`;
      }
      return null;
    },
    [maxSizeMB],
  );

  const ingest = useCallback(
    (incoming) => {
      const valid = [];
      for (const file of incoming) {
        const err = validate(file);
        if (err) {
          toast.error(err);
        } else {
          valid.push(file);
        }
      }
      if (valid.length === 0) return;

      if (isSingle) {
        // Single mode: replace pending with first valid file
        onFilesChange([valid[0]]);
      } else {
        const totalSlots = maxFiles - existingUrls.length;
        const currentPending = pendingFiles || [];
        const available = totalSlots - currentPending.length;
        if (available <= 0) {
          toast.error(`Maximum ${maxFiles} images allowed`);
          return;
        }
        const toAdd = valid.slice(0, available);
        if (valid.length > toAdd.length) {
          toast.error(`Only ${toAdd.length} of ${valid.length} files added (limit ${maxFiles})`);
        }
        onFilesChange([...currentPending, ...toAdd]);
      }
    },
    [isSingle, maxFiles, existingUrls.length, pendingFiles, onFilesChange, validate, toast],
  );

  // ── Drag handlers ──────────────────────────────────────────
  const onDragEnter = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    if (e.dataTransfer.types.includes('Files')) setIsDragging(true);
  }, []);

  const onDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const onDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current === 0) setIsDragging(false);
  }, []);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      dragCounter.current = 0;
      const files = Array.from(e.dataTransfer.files);
      if (files.length > 0) ingest(files);
    },
    [ingest],
  );

  // ── Paste listener (document-level while mounted) ──────────
  useEffect(() => {
    function handlePaste(e) {
      const items = Array.from(e.clipboardData?.items || []);
      const imageFiles = items
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter(Boolean);
      if (imageFiles.length > 0) {
        e.preventDefault();
        ingest(imageFiles);
      }
      // Non-image clipboard content: silently ignored
    }
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [ingest]);

  // ── Browse handler ─────────────────────────────────────────
  function onBrowse(e) {
    const files = Array.from(e.target.files);
    if (files.length > 0) ingest(files);
    e.target.value = ''; // allow re-selecting the same file
  }

  // ── Remove pending file ────────────────────────────────────
  function removePending(idx) {
    const next = [...(pendingFiles || [])];
    next.splice(idx, 1);
    onFilesChange(next);
  }

  // ── Render ─────────────────────────────────────────────────
  const hasContent = existingUrls.length > 0 || (pendingFiles || []).length > 0;

  return (
    <div>
      {/* Thumbnails row (existing + pending) */}
      {hasContent && (
        <div className="flex flex-wrap gap-3 mb-3">
          {/* Already-uploaded images */}
          {existingUrls.map((url, i) => (
            <div key={`existing-${i}`} className="relative w-20 h-20 rounded-lg overflow-hidden group ring-1 ring-slate-200">
              <img src={url} alt="" className="w-full h-full object-cover" />
              {onRemoveExisting && (
                <button
                  type="button"
                  onClick={() => onRemoveExisting(isSingle ? url : i)}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X size={10} className="text-white" />
                </button>
              )}
              <span className="absolute bottom-0 inset-x-0 text-[9px] text-center bg-black/40 text-white py-px">Uploaded</span>
            </div>
          ))}
          {/* Pending (not yet uploaded) images */}
          {(pendingFiles || []).map((file, i) => (
            <div key={`pending-${i}`} className="relative w-20 h-20 rounded-lg overflow-hidden group ring-1 ring-brand-300">
              <img src={previews[i]} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => removePending(i)}
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X size={10} className="text-white" />
              </button>
              <span className="absolute bottom-0 inset-x-0 text-[9px] text-center bg-brand-500/80 text-white py-px truncate px-1">
                {file.name}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Drop zone */}
      <div
        ref={dropRef}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`
          relative rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer
          ${isDragging
            ? 'border-brand-500 bg-brand-50 scale-[1.01] shadow-lg shadow-brand-100'
            : 'border-slate-200 hover:border-brand-400 hover:bg-slate-50'
          }
        `}
      >
        <label className="flex flex-col items-center justify-center gap-2 py-6 px-4 cursor-pointer">
          {isDragging ? (
            <>
              <Upload size={28} className="text-brand-500 animate-bounce" />
              <span className="text-sm font-medium text-brand-600">Drop image{isSingle ? '' : 's'} here</span>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
                  <ImagePlus size={20} className="text-slate-500" />
                </div>
                <div className="text-left">
                  <p className="text-sm font-medium text-slate-700">
                    {isSingle ? 'Drag, paste, or browse' : 'Drag, paste, or browse images'}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {ACCEPTED_EXT} · max {maxSizeMB}MB{!isSingle ? ` · up to ${maxFiles} total` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                  <Clipboard size={10} /> Ctrl+V to paste
                </span>
              </div>
            </>
          )}
          <input
            type="file"
            accept={ACCEPTED_EXT}
            multiple={!isSingle}
            className="hidden"
            onChange={onBrowse}
          />
        </label>
      </div>

      {/* Pending file count summary */}
      {(pendingFiles || []).length > 0 && (
        <p className="text-xs text-brand-600 mt-2 font-medium">
          {pendingFiles.length} file{pendingFiles.length > 1 ? 's' : ''} ready to upload on save
        </p>
      )}
    </div>
  );
}
