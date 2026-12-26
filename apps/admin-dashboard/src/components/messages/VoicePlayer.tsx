import { useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';
import { clock } from '@/lib/voice';

/** A voice message: play or pause, a bar to move in it, and its time. Starting one pauses any other. */
export function VoicePlayer({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const [failed, setFailed] = useState(false);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    document.querySelectorAll<HTMLAudioElement>('audio[data-voice]').forEach((other) => other !== a && other.pause());
    void a.play().catch(() => setFailed(true));
  };

  if (failed)
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 underline">
        <Mic className="w-4 h-4" />
        فتح الرسالة الصوتية
      </a>
    );
  return (
    <div dir="ltr" className="flex items-center gap-2 w-56 max-w-full">
      <audio
        ref={audio}
        data-voice
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onError={() => setFailed(true)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل الرسالة الصوتية'}
        className="motion-micro motion-press w-9 h-9 shrink-0 rounded-icon bg-[var(--c-brand)] text-[var(--c-on-brand)] flex items-center justify-center cursor-pointer"
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
      </button>
      <input
        type="range"
        min={0}
        max={length || 1}
        step={0.1}
        value={Math.min(at, length || 1)}
        onChange={(e) => {
          if (audio.current && length) audio.current.currentTime = Number(e.target.value);
        }}
        aria-label="موضع التشغيل"
        className="flex-1 min-w-0 h-1 accent-[var(--c-brand)] cursor-pointer"
      />
      <span className="text-[11px] text-[var(--c-muted)] shrink-0 tabular-nums">{clock(playing || at > 0 ? at : length)}</span>
    </div>
  );
}
