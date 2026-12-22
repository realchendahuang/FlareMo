/**
 * The default `/api/v1` representation is the current Memos protobuf-JSON
 * shape. The previous FlareMo snake_case surface remains available by sending
 * `X-FlareMo-Wire: legacy` (or the matching vendor Accept value); the route
 * then falls through to the original handler mounted after this app.
 */
export function isLegacyWireRequest(c: {
  req: { header(name: string): string | undefined };
}) {
  return (
    c.req.header("x-flaremo-wire")?.toLowerCase() === "legacy" ||
    c.req
      .header("accept")
      ?.toLowerCase()
      .includes("application/vnd.flaremo.legacy+json") === true
  );
}
