import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Super Kick Squad — Pick your team. Unleash Super Shots! | Tony Toubia',
  description:
    'A swipe-to-shoot soccer game for kids on phones and tablets. Pick a squad of three, then score in Goal Rush or bend it round the wall in Free Kicks — and charge up explosive Super Shots.',
};

export default function SuperKickSquadPage() {
  return (
    <main className="fixed inset-0 h-[100dvh] overflow-hidden bg-[#15803d]">
      <iframe
        src="/super-kick-squad/index.html"
        className="absolute inset-0 h-full w-full border-0"
        title="Super Kick Squad soccer game"
        allow="autoplay; fullscreen"
      />
    </main>
  );
}
