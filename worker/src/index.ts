// Cloudflare Worker entry point (stub — full implementation in Phase 2)

export default {
  async fetch(_request: Request): Promise<Response> {
    return new Response("OK", { status: 200 });
  },
};
