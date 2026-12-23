import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label: string;
}

export function CopyButton({ text, label }: CopyButtonProps) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 1800);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  }

  const Icon = result === 'copied' ? Check : result === 'failed' ? X : Copy;
  const currentLabel =
    result === 'copied' ? 'Copied' : result === 'failed' ? 'Copy failed' : label;
  const liveMessage =
    result === 'copied'
      ? `${label}: copied to clipboard`
      : result === 'failed'
        ? 'Copy failed'
        : '';

  const colorClass =
    result === 'copied'
      ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#047857]'
      : result === 'failed'
        ? 'border-[#fecdd3] bg-[#fff1f2] text-[#be123c]'
        : 'border-line-strong bg-canvas text-ink hover:border-slate-400 hover:bg-subtle';

  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors duration-150 ease-out ${colorClass}`}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{currentLabel}</span>
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {liveMessage}
      </span>
    </>
  );
}
