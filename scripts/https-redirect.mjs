// Only plaintext requests reach this Worker. HTTPS stays on Workers Static Assets.
export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.protocol !== 'http:' || !['formspud.com', 'www.formspud.com'].includes(url.host)) {
      return new Response(null, { status: 404 });
    }
    url.protocol = 'https:';
    return Response.redirect(url.href, 308);
  },
};
