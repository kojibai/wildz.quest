// A public display flag only. Both server endpoints enforce their own opt-in.
export const passkeyButtonEnabled = process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON === "1";
export async function recoverAppIdentity():Promise<File> {
  if (!passkeyButtonEnabled) throw Error("RECOVERY_DISABLED");
  const url = new URL("/receiz-recovery.mjs", location.origin).href;
  const reader = await import(/* webpackIgnore: true */ url);
  return reader.recoverAppIdentity();
}
