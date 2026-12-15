import { NextRequest, NextResponse } from "next/server";
import { worldSnapshot } from "@/lib/receiz/wilds-world-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const snapshot = { ok: true, ...await worldSnapshot(request) };
    // Only the optional, read-only village check asks for newer revisions.
    // Bootstrap, recovery and publication still receive the complete source.
    const after = request.headers.get("x-wildz-after-revision");
    const unchanged = after !== null && /^\d+$/.test(after) && snapshot.projection.revision <= Number(after);
    return NextResponse.json(unchanged ? {ok:true, unchanged:true} : snapshot,
      {headers:{"cache-control":"private, no-store"}});
  } catch (error) {
    const message = error instanceof Error ? error.message : "wilds_world_snapshot_failed";
    const connectRequired = message === "wilds_world_connect_required"
      || message === "wilds_world_connect_identity_mismatch";
    return NextResponse.json({
      ok: false,
      error: message
    }, {
      status: connectRequired ? 401 : 503,
      headers: { "cache-control": "private, no-store" }
    });
  }
}
