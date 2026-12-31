const HTML_ACCEPT = 'text/html';

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const url = new URL(request.url);
    const acceptsHtml = (request.headers.get('accept') ?? '').includes(HTML_ACCEPT);

    // SPA fallback: any unknown page path returns index.html, so the app opens
    // from a direct link. Missing assets (with a file extension) stay 404.
    if (response.status === 404 && request.method === 'GET' && acceptsHtml && !/\.[a-z0-9]+$/i.test(url.pathname)) {
      const fallbackUrl = new URL('/', url);
      return env.ASSETS.fetch(new Request(fallbackUrl.toString(), request));
    }

    return response;
  },
};
