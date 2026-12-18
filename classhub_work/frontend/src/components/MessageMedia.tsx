import { useRef, useState } from 'react';
import { ImageOff, Pause, Play, RotateCcw } from 'lucide-react';

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

export function MessageAudio({ src, durationMs, mine }: {
  src: string;
  durationMs?: number | null;
  mine: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState((durationMs || 0) / 1000);
  const progress = duration > 0 ? Math.min(100, current / duration * 100) : 0;

  function updateDuration() {
    const seconds = audio.current?.duration ?? 0;
    if (Number.isFinite(seconds) && seconds > 0) setDuration(seconds);
  }

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (failed) {
      setFailed(false);
      player.load();
    }
    if (!player.paused) {
      player.pause();
      return;
    }
    try {
      await player.play();
    } catch {
      if (player.error) setFailed(true);
    }
  }

  return (
    <div className="flex w-72 max-w-full min-w-0 items-center gap-3 py-1">
      <audio ref={audio} src={src} preload="metadata" onLoadedMetadata={() => { updateDuration(); setFailed(false); }}
        onDurationChange={updateDuration} onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onError={(event) => {
          if (event.currentTarget.error?.code !== 1) setFailed(true);
          setPlaying(false);
        }} />
      <button type="button" onClick={() => void toggle()}
        aria-label={failed ? 'Tentar carregar áudio novamente' : playing ? 'Pausar áudio' : 'Reproduzir áudio'}
        className={'grid size-11 shrink-0 place-items-center rounded-full transition active:scale-95 focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 ' +
          (mine ? 'bg-white text-violet-700 hover:bg-violet-100 focus-visible:ring-white' : 'bg-violet-100 text-violet-700 hover:bg-violet-200 focus-visible:ring-violet-500 dark:bg-violet-900/70 dark:text-violet-200 dark:hover:bg-violet-800')}>
        {failed ? <RotateCcw size={18} /> : playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </button>
      <div className="min-w-0 flex-1">
        {failed ? (
          <p className="text-xs font-medium opacity-80">Áudio indisponível</p>
        ) : (
          <>
            <input type="range" aria-label="Posição do áudio" min={0} max={duration || 1} step={0.1}
              value={Math.min(current, duration || 1)} disabled={!duration}
              onChange={(event) => {
                if (!audio.current) return;
                audio.current.currentTime = Number(event.target.value);
                setCurrent(audio.current.currentTime);
              }}
              style={{ background: 'linear-gradient(to right, currentColor ' + progress + '%, ' + (mine ? 'rgba(255,255,255,.28)' : 'rgba(139,92,246,.22)') + ' ' + progress + '%)' }}
              className={'block h-1.5 w-full min-w-0 cursor-pointer appearance-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-default [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-current [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-current ' +
                (mine ? 'text-white' : 'text-violet-600 dark:text-violet-400')} />
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] tabular-nums opacity-80">
              <span>{formatTime(current)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function MessageImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <button type="button" onClick={() => setFailed(false)} aria-label="Tentar carregar imagem novamente"
      className="flex min-h-24 max-w-full items-center justify-center gap-2 rounded-xl bg-black/5 px-4 py-3 text-sm opacity-80 hover:opacity-100 dark:bg-white/5">
      <ImageOff size={22} className="shrink-0" aria-hidden="true" />
      <span>Imagem indisponível</span>
      <RotateCcw size={14} className="shrink-0" aria-hidden="true" />
    </button>
  ) : (
    <a href={src} target="_blank" rel="noreferrer" className="block max-w-full rounded-xl bg-black/5 dark:bg-black/20">
      <img src={src} alt="Imagem enviada" loading="lazy" onError={() => setFailed(true)}
        className="block h-auto max-h-80 max-w-full rounded-xl object-contain" />
    </a>
  );
}
