/**
 * Public legacy address (FR-9): no account lookup or activation credentials remain.
 * The empty fragment prevents browsers from inheriting an incoming URL hash.
 */
export function GET(): Response {
  return new Response(null, {
    status: 308,
    headers: {
      Location: "/auth#",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export const HEAD = GET;
