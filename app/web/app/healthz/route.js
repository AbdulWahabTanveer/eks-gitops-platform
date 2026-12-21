// Liveness for the web pod. It does not call the API: a slow API must not restart the front end.
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json({ status: 'ok' });
}
