"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FileArchive, Loader2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/app/toast";

const STEPS = ["Uploading archive", "Validating archive safely", "Running NX Blueprint detectors", "Comparing with previous snapshot", "Updating risk register"];

export function UploadSnapshot({ appId, disabledReason, maxMb }: { appId: string; disabledReason?: string; maxMb: number }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  const choose = (f: File | null | undefined) => {
    setError(null);
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) return setError("Choose a .zip archive.");
    if (f.size > maxMb * 1024 * 1024) return setError(`The archive is larger than ${maxMb} MB. Remove node_modules, .next, build output and large assets, then zip again.`);
    setFile(f);
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 700);
    try {
      const fd = new FormData(e.currentTarget);
      fd.set("file", file);
      const res = await fetch(`/api/applications/${appId}/snapshots`, { method: "POST", body: fd });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Upload failed.");
      toast("success", `Snapshot #${body.sequence} analysed. ${body.changeCount} change(s) detected.`);
      setFile(null);
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      clearInterval(timer);
      setBusy(false);
    }
  };

  if (disabledReason) return <p className="rounded-md border border-border bg-surface-2 px-3 py-3 text-sm text-fg-2">{disabledReason}</p>;

  return (
    <form onSubmit={submit} className="space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files[0]); }}
        className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center transition-colors ${drag ? "border-accent bg-accent-soft" : "border-border"}`}
      >
        {file ? <FileArchive className="mb-2 size-7 text-accent" /> : <UploadCloud className="mb-2 size-7 text-fg-3" />}
        <p className="text-sm">{file ? <span className="font-mono">{file.name} ({(file.size / 1024).toFixed(0)} KB)</span> : "Drop a repository .zip here"}</p>
        <p className="mt-1 text-xs text-fg-3">Max {maxMb} MB. node_modules, .git, build output and real .env files are ignored. Code is never executed.</p>
        <label className="mt-3 cursor-pointer text-xs text-accent hover:underline">
          Browse files
          <input ref={input} type="file" accept=".zip,application/zip" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="label">Snapshot label (optional)</Label><Input id="label" name="label" maxLength={160} placeholder="e.g. Release 1.4" /></div>
        <div><Label htmlFor="commitRef">Commit (optional)</Label><Input id="commitRef" name="commitRef" maxLength={80} placeholder="e.g. 3f9c2ab" className="font-mono" /></div>
      </div>
      {error && <p role="alert" className="rounded-md border border-critical/40 bg-critical-soft px-3 py-2 text-sm text-critical">{error}</p>}
      {busy && (
        <ol className="space-y-1 text-xs" aria-live="polite">
          {STEPS.map((s, i) => <li key={s} className={i <= step ? "text-fg" : "text-fg-3"}>{i < step ? "✓" : i === step ? "…" : "○"} {s}</li>)}
        </ol>
      )}
      <Button type="submit" disabled={!file || busy}>{busy ? <Loader2 className="animate-spin" /> : <UploadCloud />}{busy ? "Analysing…" : "Import & analyse"}</Button>
    </form>
  );
}
