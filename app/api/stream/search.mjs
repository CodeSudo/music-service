// Keep the provider's fields and support both artist formats used by clients.
export function normalizeSong(song) {
  const artists = song.artists?.length ? song.artists : song.artist ? [song.artist] : [];
  return { ...song, artists };
}

export function makeSearch(client) {
  let initializing;
  return async function search(term) {
    // Multiple simultaneous first requests can share the same initialization.
    initializing ??= client.initialize().catch(error => {
      initializing = undefined;
      throw error;
    });
    await initializing;
    const songs = await client.searchSongs(term);
    if (!Array.isArray(songs)) throw new Error('Unexpected search response');
    return songs.map(normalizeSong);
  };
}

export function parseRequest(params) {
  if (params.getAll('query').length > 1 || params.getAll('videoId').length > 1) {
    return { error: 'Provide only one value.' };
  }
  const query = params.get('query')?.trim();
  const videoId = params.get('videoId')?.trim();
  if (params.has('query') === params.has('videoId') || (!query && !videoId)) return { error: 'Provide a query or a videoId.' };
  if (query && query.length > 200) return { error: 'Use 200 characters or fewer.' };
  if (videoId && !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return { error: 'Invalid video ID.' };
  return { query, videoId };
}

export async function searchResponse(search, query) {
  try {
    return Response.json(await search(query));
  } catch {
    return Response.json({ error: 'Search is temporarily unavailable.' }, { status: 502 });
  }
}
