import { schoolReference, schoolReferenceImage } from '@/lib/studforge/concepts';

// Public, fixed school artwork only. No client URL, model call or credentials.
export const runtime = 'nodejs';
export async function GET() {
  const subject = 'Highlands Elementary Hawks SMSD';
  const reference = schoolReference(subject);
  const image = await schoolReferenceImage(subject);
  if (!reference || !image) return new Response(null, { status: 503 });
  return Response.json({
    identity: reference.identity, sources: reference.sources,
    referenceImage: 'data:image/png;base64,' + image.data,
  }, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' } });
}
