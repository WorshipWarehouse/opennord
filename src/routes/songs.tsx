// src/routes/songs.tsx
import { createRoute, useParams } from '@tanstack/react-router';
import { rootRoute } from '@/routes/root';
import { SongsSplit } from '@/components/song/SongsSplit';

/**
 * The songs list, with one song open beside it when the path names one.
 * One route (an optional id), so moving between the list and a song keeps
 * the same page mounted — its scroll and state survive.
 */
export const SongsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/library/songs/{-$songId}',
  component: SongsScreen,
});

function SongsScreen() {
  const { songId } = useParams({ from: SongsRoute.id });
  return <SongsSplit selectedId={songId} />;
}
