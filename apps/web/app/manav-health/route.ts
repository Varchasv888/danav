export function GET() {
  return Response.json({ service: "Manav" }, { headers: { "x-manav-service": "1", "cache-control": "no-store" } });
}
