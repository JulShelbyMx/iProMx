const API_URL = (process.env.IPX_PUSH_API_URL || '').replace(/\/+$/, '');
const API_KEY = process.env.IPX_PUSH_API_KEY || '';

export default async (request) => {
  try {
    if (!API_URL) {
      return Response.json({ ok: false, error: 'Configuration manquante.' }, { status: 500 });
    }

    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) {
      return Response.json({ ok: false, error: 'Origin refusée.' }, { status: 403 });
    }

    const url = new URL(request.url);
    const route = url.searchParams.get('route');

    const methods = {
      vapid: 'GET',
      subscribe: 'POST',
      unsubscribe: 'POST'
    };

    if (!methods[route] || request.method !== methods[route]) {
      return Response.json({ ok: false, error: 'Requête invalide.' }, { status: 400 });
    }

    const headers = {};
    const requestOrigin = request.headers.get('origin');
    if (requestOrigin) headers.Origin = requestOrigin;
    if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;

    const options = { method: methods[route], headers };

    if (request.method === 'POST') {
      let data;
      try {
        data = await request.json();
      } catch {
        return Response.json({ ok: false, error: 'JSON invalide.' }, { status: 400 });
      }

      if (route === 'subscribe') {
        if (!data?.subscription?.endpoint || !data?.subscription?.keys) {
          return Response.json({ ok: false, error: 'Abonnement invalide.' }, { status: 400 });
        }
        data.topics = ['ipromx'];
      }

      if (route === 'unsubscribe' && typeof data?.endpoint !== 'string') {
        return Response.json({ ok: false, error: 'Endpoint invalide.' }, { status: 400 });
      }

      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }

    const upstream = await fetch(`${API_URL}/${route}`, options);
    const body = await upstream.text();

    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store'
      }
    });
  } catch {
    return Response.json({ ok: false, error: 'Serveur de notifications indisponible.' }, { status: 502 });
  }
};
