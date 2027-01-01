/** The 3D app is a static document. Every Next route that needs it mounts this one frame. */
export default function AppFrame({ query, title }: { query: URLSearchParams; title: string }) {
  const params = new URLSearchParams(query);
  params.set('standalone', '1');
  return (
    <main className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#faf7f0]">
      <iframe
        src={`/studforge/index.html?${params}`}
        className="absolute inset-0 h-full w-full border-0"
        title={title}
        allow="accelerometer; gyroscope; clipboard-write; camera 'self'"
      />
    </main>
  );
}
