import { messagePushPeers } from "@/lib/receiz/wilds-message-push";
import { NextRequest, NextResponse } from "next/server";
import { wildsConversationSummary } from "@/features/play/wilds-messenger-core";
import { hydrateWildsConversation, hydrateWildsMessengerInbox } from "@/lib/receiz/wilds-messenger-server";
import { hydrateWildzPrivateTrades, readWildzPrivateGiftPage } from "@/lib/receiz/wilds-private-trade-messenger";
import { getWildsConversationsForActor } from "@/features/play/wilds-messenger-ledger";
import { resolveWildsMultiplayerActor } from "@/lib/receiz/wilds-multiplayer-server";

function parsePeers(value: string | null) {
  if (!value) return [];
  return value.split("|").slice(0, 80).flatMap((entry) => {
    try {
      const peer = JSON.parse(decodeURIComponent(entry)) as { id?: unknown; handle?: unknown };
      return typeof peer.id === "string" && typeof peer.handle === "string" ? [{ id: peer.id, handle: peer.handle }] : [];
    } catch {
      return [];
    }
  });
}

export async function GET(request: NextRequest) {
  try {
    if (request.headers.get("x-wildz-gift-history") === "1") {
      const result = await readWildzPrivateGiftPage(request);
      return NextResponse.json(result, {headers:{"cache-control":"private, no-store"}});
    }
    const actor = await resolveWildsMultiplayerActor(request, request.nextUrl.searchParams.get("guestId"));
    const peers = parsePeers(request.nextUrl.searchParams.get("peers"));
    const seen = new Set([actor.playerId]);
    const hydratePeers = (entries: typeof peers) => Promise.all(entries.flatMap((peer) => {
      if (seen.has(peer.id)) return [];
      seen.add(peer.id);
      return [hydrateWildsConversation(request, actor, peer)];
    }));
    // A push directory lookup need not delay known threads or private trades.
    const [published, explicit, pushed] = await Promise.all([
      hydrateWildsMessengerInbox(actor),
      hydratePeers(peers),
      messagePushPeers(actor.playerId).catch(() => []).then(hydratePeers),
      hydrateWildzPrivateTrades(request).catch(() => undefined),
    ]);
    const current = getWildsConversationsForActor(actor.playerId);
    const byId = new Map([...published, ...explicit, ...pushed, ...current].map((conversation) => [conversation.id, conversation]));
    const summaries = [...byId.values()]
      .filter((conversation) => conversation.messages.length > 0)
      .map((conversation) => wildsConversationSummary(conversation, actor.playerId))
      .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
    return NextResponse.json({ ok: true, summaries, conversations: [...byId.values()] }, { headers: { "cache-control": "private, no-store" } });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "wilds_message_inbox_failed";
    const status = error === "wilds_guest_identity_required" ? 401 : 503;
    return NextResponse.json({ ok: false, error }, { status, headers: { "cache-control": "private, no-store" } });
  }
}
