import ComandamentProjector from './ComandamentProjector';

export const dynamic = 'force-dynamic';

export default async function ControlPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ComandamentProjector tournamentId={id} />;
}
