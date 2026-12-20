"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Download, FlipHorizontal2, Maximize2, Minimize2, RotateCcw } from "lucide-react";
import { Icons } from "@/components/icons";
import { creatureForm } from "./creature-catalog";
import { inheritedCreatureColor } from "./wilds-inherited-color";
import { companionTemperament } from "./companion-collection";
import { wasSaveCancelled } from "./card-download";
import { triggerCardHaptic } from "./card-save-feedback";
import { scheduleAfterPaint } from "./schedule-after-paint";
import type { CapsuleOrigin } from "./capture-motion";
import type { PortableCardAsset } from "./portable-card";
import type { AdventureCardCondition } from "./adventure/card-condition";
import { WildsCardScene } from "./WildsCardScene";
import styles from "./WildsCaptureReward.module.css";

// Fire from the four edges of the 5:7 card, including the narrow gaps on phones.
// The geometry is shared across captures. Only the reward mount starts the burst.
const captureBurst = (
  <div className={styles.burst} aria-hidden="true">
    {Array.from({length: 32}, (_, i) => {
      const side = i % 4;
      const along = (Math.floor(i / 4) + .25 + (i * 7 % 11) / 20) / 8 - .5;
      const x = side === 0 ? -.5 : side === 2 ? .5 : along;
      const y = side === 1 ? -.5 : side === 3 ? .5 : along;
      return <i key={i} style={{
        left: (50 + x * 100) + "%", top: (50 + y * 100) + "%",
        "--heading": Math.round(Math.atan2(y * 1.4, x) * 180 / Math.PI) + "deg",
        "--travel": (10 + i * 7 % 17) + "cqi",
        animationDelay: (75 + i * 47 % 155) + "ms"
      } as CSSProperties}/>;
    })}
  </div>
);

type Props = {
  asset: PortableCardAsset | null;
  origin?: CapsuleOrigin;
  condition?: AdventureCardCondition;
  onClose: () => void;
  onOpenVault: () => void;
  onSaveProof?: () => Promise<unknown>;
};

export function WildsCaptureReward(props: Props) {
  const { asset } = props;
  return asset ? <Capture key={asset.proof.digest} {...props} asset={asset} /> : null;
}

function Capture({ asset, origin: entry, condition, onClose, onOpenVault, onSaveProof }: Props & { asset: PortableCardAsset }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [launch] = useState(entry);
  useLayoutEffect(() => {
    // One measurement on entry accommodates inset screens and two-column
    // layouts. The card itself stays mounted for inspection, flip and save.
    const layer = stage.current;
    if (!launch || !layer) return;
    const measure = () => {
      const bounds = layer.getBoundingClientRect();
      const width = Math.min(.94 * bounds.width, .67 * bounds.height, 400);
      layer.style.setProperty("--launch-x", (launch.x - bounds.left - bounds.width / 2) + "px");
      layer.style.setProperty("--launch-y", (launch.y - bounds.top - bounds.height / 2) + "px");
      layer.style.setProperty("--launch-scale", String(launch.diameter * .53 / Math.max(1, width)));
    };
    // Read after browser layout, before first paint. No synchronous layout
    // flush while React is still mounting the front of the card.
    if (typeof ResizeObserver === "undefined") { measure(); return; }
    const once = new ResizeObserver(() => { once.disconnect(); measure(); });
    once.observe(layer);
    return () => once.disconnect();
  }, [launch]);
  const [back, setBack] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [saveState, setSaveState] = useState<"idle"|"saving"|"success"|"error">("idle");
  const saving = useRef(false);
  const { name, formId, variant } = asset.manifest;
  const form = creatureForm(formId);
  const palette = variant.traits.palette;
  const origin = typeof window === "undefined" ? "https://receiz.app" : window.location.origin;
  const flip = (next: boolean) => {
    setBack(next);
    triggerCardHaptic("press");
  };
  const replay = () => {
    if (back) setBack(false);
    // Restart the entry lighting only. Keep the mounted card and its back intact.
    for (const layer of stage.current?.children ?? []) {
      for (const animation of layer.getAnimations?.({subtree: layer.classList.contains(styles.burst)}) ?? []) {
        animation.currentTime = 0;
        animation.play();
      }
    }
  };
  useEffect(() => {
    const previous = document.activeElement;
    titleRef.current?.focus({preventScroll:true});
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true}); };
  }, []);
  const save = async () => {
    if (!onSaveProof || saving.current) return;
    saving.current = true;
    setSaveState("saving");
    triggerCardHaptic("press");
    try {
      await new Promise<void>(resolve => { scheduleAfterPaint(resolve); });
      await onSaveProof();
      setSaveState("success");
      triggerCardHaptic("success");
    } catch (error) {
      setSaveState(wasSaveCancelled(error) ? "idle" : "error");
    } finally { saving.current = false; }
  };
  return (
    <div className={`wilds-capture-backdrop ${styles.backdrop}`} data-from-capsule={!!launch || undefined} role="presentation"
      style={{"--aura":inheritedCreatureColor(palette.glow),"--ink":inheritedCreatureColor(palette.primary),
        "--enamel":inheritedCreatureColor(palette.accent)} as CSSProperties}>
      <section aria-describedby="wilds-capture-status" aria-labelledby="wilds-capture-title" aria-modal="true"
        className={`wilds-capture-dialog ${styles.dialog}`} role="dialog" data-inspect={inspect}
        onKeyDown={event => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (inspect) setInspect(false); else onClose();
          }
          if (event.key !== "Tab") return;
          const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],summary,[tabindex='0']")]
            .filter(node=>!node.closest("[inert]") && node.getClientRects().length);
          if (event.shiftKey && (event.target===items[0] || event.target===titleRef.current)) {
            event.preventDefault(); items.at(-1)?.focus();
          } else if (!event.shiftKey && event.target===items.at(-1)) {
            event.preventDefault(); items[0]?.focus();
          }
        }}>
        <button aria-label="Return to game" className="wilds-capture-close" onClick={onClose} type="button"><Icons.close aria-hidden="true" size={19}/></button>
        <div className={styles.stage} ref={stage}>
          <div className={styles.halo} aria-hidden="true">
            <div className={styles.dial}/>
            <div className={styles.inner}/>
            {Array.from({length:18},(_,i)=><i key={i} style={{"--n":i} as CSSProperties}/>)}
          </div>
          {captureBurst}
          <div className={styles.presentation}>
            <WildsCardScene asset={asset} condition={condition} origin={origin} qr="" deferBack tapToFlip
              flipped={back} onFlippedChange={flip} onSaveProof={onSaveProof ? save : undefined}/>
          </div>
        </div>
        <div className="wilds-capture-showcase">
          <div className={styles.copy} aria-live="assertive">
            <div className={styles.eyebrow}><span className="wilds-capture-capsule" aria-hidden="true"><span/></span>New companion</div>
            <h2 id="wilds-capture-title" ref={titleRef} tabIndex={-1}>{name}</h2>
            <p id="wilds-capture-status">{companionTemperament(asset)} <span>·</span> {form?.habitat}</p>
          </div>
          <div aria-label={`${name} sealed stats`} className="wilds-capture-seal-facts">
            <span><small>Health</small><strong>{asset.manifest.stats.health}</strong></span>
            <span><small>Power</small><strong>{asset.manifest.stats.power}</strong></span>
            <span><small>Guard</small><strong>{asset.manifest.stats.guard}</strong></span>
            <span><small>Speed</small><strong>{asset.manifest.stats.speed}</strong></span>
            <span><small>Bond</small><strong>{asset.manifest.stats.bond}</strong></span>
          </div>
        </div>
        <div className={styles.actions}>
          <div className={styles.seal} role="status"><Icons.seal size={14} aria-hidden="true"/>
            {saveState==="error" ? "Save failed. Your card is still in the Vault." : saveState==="success" ? "Card export ready" :
              saveState==="saving" ? "Preparing your card…" : <>Proof sealed <span>·</span> Swipe to flip</>}
          </div>
          <div className={styles.tools}>
            <button className={styles.replay} aria-label="Replay card reveal" onClick={replay} type="button"><RotateCcw size={17}/></button>
            <button onClick={()=>flip(!back)} type="button"><FlipHorizontal2 size={18}/>{back?"Show front":"Flip card"}</button>
            <button type="button" onClick={()=>setInspect(!inspect)} aria-label={inspect?"Exit close-up":"Inspect card"} aria-pressed={inspect}>{inspect?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
            {onSaveProof && <button onClick={()=>void save()} disabled={saveState==="saving"} type="button" data-wildz-press aria-busy={saveState==="saving"} aria-label="Save verified card">
              {saveState==="success"?<Icons.check size={18}/>:<Download size={18}/>}</button>}
          </div>
          <button className="wilds-capture-action" onClick={onOpenVault} type="button"><Icons.collections aria-hidden="true" size={18}/><span>Open Card Vault</span><Icons.chevronRight size={16}/></button>
        </div>
      </section>
    </div>
  );
}
