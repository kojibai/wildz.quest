# Message notifications

Wildz uses the same private Receiz chat and Web Push service as Bankeiz.
The bell in Messages requests permission only when the player taps Enable.
Existing permission is reused. An old Wildz subscription tied to a different
application server key is replaced on the same device.

The public key comes from the Receiz chat notification route. Registration
uses the existing signed device continuation for the current profile and key.
The worker keeps a recipient selector in its private preference cache. It
ignores supplied URLs and message bodies. On a click, Wildz resolves the
conversation through the signed session and checks direct membership.
A notification alone grants no access.

Ordinary signed-in direct messages use Receiz chat. Its host delivers the
notification once the message is accepted. Trade messages keep their existing
private Original and receipt checks. Guest conversations, local history and
in-game room projections remain separate. The inbox can still display local
history when remote reads fail. Studio edition storage is independent.

To qualify a release, enable notifications in the installed app, background it,
receive a direct message from another account and open its notification.
Repeat while the game is visible. Check another account cannot open the
conversation. A local worker test does not establish actual device delivery.

## Capture presentation

Capture retains the original local presentation stages: emergence (1,050 ms),
ball capture (1,250 ms), and sealed finish (700 ms). The reward opens afterward.
The ball uses continuous frame-based rotation with smoothly settling speed,
bob, and scale; presentation does not await network publication.
