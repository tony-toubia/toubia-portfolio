'use client';

export default function SuperKickSquadWindow() {
  return (
    <div className="flex h-full flex-col bg-[var(--window-bg)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--button-shadow)] bg-[var(--button-face)] px-2 py-1">
        <span className="text-xs font-bold text-[var(--window-text)]">⚽ Super Kick Squad</span>
        <a
          href="/super-kick-squad"
          target="_blank"
          rel="noopener noreferrer"
          className="retro-button px-2 py-0.5 text-xs"
        >
          ↗ Play full screen
        </a>
      </div>
      <iframe
        src="/super-kick-squad/index.html"
        className="min-h-0 w-full flex-1 border-0"
        title="Super Kick Squad"
        allow="autoplay; fullscreen"
      />
    </div>
  );
}
