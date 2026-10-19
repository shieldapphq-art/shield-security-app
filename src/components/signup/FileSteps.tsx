"use client";

/**
 * Photo + photo-ID upload steps for the signup wizards — the web equivalent of
 * the mobile OnboardingPhotoStep / OnboardingIdStep. Files are staged locally
 * and only uploaded once the account is created on the final step.
 */

import { useEffect, useRef, useState } from "react";
import type { IdDocKind } from "@/lib/signup/uploads";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // matches the documents bucket limit

function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

function DropZone({
  file,
  onFile,
  accept,
  cta,
  hint,
  round,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  accept: string;
  cta: string;
  hint: string;
  round?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [sizeError, setSizeError] = useState(false);
  const preview = useObjectUrl(file);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setSizeError(true);
      return;
    }
    setSizeError(false);
    onFile(f);
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0]);
        }}
        className={`flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-10 transition ${
          dragging
            ? "border-shield-500 bg-shield-500/10"
            : file
              ? "border-shield-500/50 bg-shield-500/[0.06]"
              : "border-white/15 bg-white/[0.03] hover:border-white/30"
        }`}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="Preview"
            className={`h-32 w-32 object-cover ${round ? "rounded-full" : "rounded-xl"}`}
          />
        ) : file ? (
          <div className="flex items-center gap-2 text-shield-300">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <span className="text-sm">{file.name}</span>
          </div>
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/[0.05] text-white/40">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
          </div>
        )}
        <span className="text-sm font-medium text-white/85">
          {file ? "Change file" : cta}
        </span>
        <span className="text-xs text-white/40">{hint}</span>
      </button>
      {sizeError && (
        <p className="mt-2 text-xs text-red-400">That file is over 10MB — please choose a smaller one.</p>
      )}
      {file && (
        <button
          type="button"
          onClick={() => onFile(null)}
          className="mt-2 text-xs text-white/40 underline-offset-2 transition hover:text-white/70 hover:underline"
        >
          Remove
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function PhotoStep({
  file,
  onFile,
  variant,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  variant: "venue" | "guard";
}) {
  const copy =
    variant === "venue"
      ? {
          cta: "Add venue photo",
          hint: "JPG or PNG, up to 10MB. Help guards recognise your venue at a glance.",
        }
      : {
          cta: "Add your photo",
          hint: "JPG or PNG, up to 10MB. A clear headshot — venues see this on your profile.",
        };
  return (
    <div>
      <DropZone
        file={file}
        onFile={onFile}
        accept="image/*"
        cta={copy.cta}
        hint={copy.hint}
        round={variant === "guard"}
      />
      {!file && <p className="mt-3 text-xs text-white/40">A photo is required to continue.</p>}
    </div>
  );
}

export function IdDocStep({
  kind,
  onKind,
  file,
  onFile,
}: {
  kind: IdDocKind;
  onKind: (k: IdDocKind) => void;
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const kinds: Array<{ id: IdDocKind; label: string }> = [
    { id: "passport", label: "Passport" },
    { id: "driving_license", label: "Driving licence" },
  ];
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3">
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => onKind(k.id)}
            className={`rounded-xl border px-4 py-3 text-sm font-medium transition ${
              kind === k.id
                ? "border-shield-500 bg-shield-500/15 text-shield-300"
                : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>
      <DropZone
        file={file}
        onFile={onFile}
        accept="image/*,application/pdf"
        cta={`Upload ${kind === "passport" ? "passport" : "driving licence"}`}
        hint="Photo or PDF, up to 10MB. Reviewed by our team before your account is activated."
      />
      {!file && <p className="mt-3 text-xs text-white/40">Photo ID is required to continue.</p>}
    </div>
  );
}
