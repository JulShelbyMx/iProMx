const fetch = require('node-fetch');

let cache = {
  token: null, tokenExpiry: 0, userId: null,
  liveStatus: null, liveStatusAt: 0,
  lastLive: null, lastLiveAt: 0,
};

async function getToken(clientId, clientSecret) {
  const now = Date.now();
  if (cache.token && now < cache.tokenExpiry - 300000) return cache.token;

  const url = new URL('https://id.twitch.tv/oauth2/token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('grant_type', 'client_credentials');

  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) throw new Error('Twitch token error');

  const data = await res.json();
  cache.token = data.access_token;
  cache.tokenExpiry = now + (data.expires_in || 3600) * 1000;
  return cache.token;
}

module.exports = async (req, res) => {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return require('../lib/http.cjs').json(res, 500, {
      error: 'Missing Twitch credentials',
    });
  }

  const { json } = require('../lib/http.cjs');

  try {
    const now = Date.now();
    const lastLive = req.headers['x-last-live'] === 'true';
    const token = await getToken(clientId, clientSecret);
    const headers = {
      'Client-ID': clientId,
      Authorization: `Bearer ${token}`,
    };

    if (!cache.userId) {
      const user = await fetch('https://api.twitch.tv/helix/users?login=ipromx', { headers });
      if (!user.ok) throw new Error('Twitch user error');
      const data = await user.json();
      if (!data.data?.length) return json(res, 404, { error: 'User not found' });
      cache.userId = data.data[0].id;
    }

    if (lastLive && cache.lastLive && now - cache.lastLiveAt < 600000) {
      return json(res, 200, cache.lastLive, { 'X-Cache': 'HIT' });
    }

    if (!lastLive && cache.liveStatus && now - cache.liveStatusAt < 120000) {
      return json(res, 200, cache.liveStatus, { 'X-Cache': 'HIT' });
    }

    const streamRes = await fetch(
      `https://api.twitch.tv/helix/streams?user_id=${cache.userId}`,
      { headers }
    );
    if (!streamRes.ok) throw new Error('Twitch stream error');
    const streamData = await streamRes.json();
    const stream = streamData.data?.[0];

    if (lastLive && !stream) {
      const [videosRes, channelRes] = await Promise.all([
        fetch(`https://api.twitch.tv/helix/videos?user_id=${cache.userId}&type=archive&first=1`, { headers }),
        fetch(`https://api.twitch.tv/helix/channels?broadcaster_id=${cache.userId}`, { headers }),
      ]);

      const videos = videosRes.ok ? await videosRes.json() : null;
      const channel = channelRes.ok ? await channelRes.json() : null;
      const video = videos?.data?.[0];

      const result = {
        lastLive: video ? new Date(video.created_at).toLocaleDateString('fr-FR', {
          year: 'numeric', month: 'long', day: 'numeric',
        }) : null,
        title: channel?.data?.[0]?.title || '',
        game: channel?.data?.[0]?.game_name || '',
        lastVodTitle: video?.title || null,
      };

      cache.lastLive = result;
      cache.lastLiveAt = now;
      return json(res, 200, result, { 'X-Cache': 'MISS' });
    }

    const result = stream ? {
      status: 'online',
      streamTitle: stream.title,
      game: stream.game_name,
      viewers: stream.viewer_count,
      startedAt: stream.started_at,
    } : { status: 'offline' };

    cache.liveStatus = result;
    cache.liveStatusAt = now;
    return json(res, 200, result, { 'X-Cache': 'MISS' });
  } catch (error) {
    console.error('[Twitch]', error.message);
    cache.token = null;
    return json(res, 500, { error: 'Failed to fetch Twitch status' });
  }
};
