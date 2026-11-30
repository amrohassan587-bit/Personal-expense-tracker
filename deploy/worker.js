export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404) return response;

    const wantsHTML =
      request.mode === "navigate" ||
      (request.headers.get("accept") || "").includes("text/html");
    if (!wantsHTML) return response;

    return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
  },
};
