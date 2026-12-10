'use client';
import { Check, LoaderCircle, RotateCw } from 'lucide-react';
import type { RefObject } from 'react';
import { WildzDpad } from '../WildzDpad';
import type { WildsInput } from '../game-state';
import type { CreationPose } from './types';
import styles from './creation.module.css';
export function CreationPlacementControls({ pose, headingRef, onPlace, onMove, canBuild, onMovementInput, status, reason }: {
  pose: CreationPose;
  headingRef: RefObject<number>;
  onPlace: () => void;
  onMove: (pose: CreationPose, continuous?: boolean) => void;
  canBuild: boolean;
  onMovementInput?: (input: WildsInput, immediate?: boolean) => void;
  status: 'checking' | 'saving' | 'ready';
  reason?: string | null;
}) {
  const saving = status === 'saving';
  const message = reason || (saving ? 'Saving here…' : status === 'checking' ? 'Checking placement…' : canBuild
    ? onMovementInput ? 'Tap the ground to move the preview.' : null
    : 'Preview only · building unavailable');
  return <div className={styles.placementControls} role="group" aria-label="Creation placement controls" data-saving={saving || undefined}>
    <WildzDpad cameraHeadingRef={headingRef} movementMode="walk" label={onMovementInput
      ? 'Movement trackpad. Walk around your creation.' : 'Move creation preview. Hold and drag, or use arrow keys.'}
      onInput={(input, immediate) => {
        if (onMovementInput) onMovementInput(input, immediate);
        else if (input.type === 'move-vector' && !saving) onMove({ ...pose, position: { ...pose.position, x: pose.position.x + input.x * .25, z: pose.position.z + input.z * .25 } }, true);
      }} />
    <div className={styles.placementTools}>
      {message && <p role="status">{message}</p>}
      <div className={styles.placementButtons}>
        <button type="button" aria-label="Rotate creation preview" title="Rotate creation" disabled={saving}
          onClick={() => onMove({ ...pose, yaw: pose.yaw + Math.PI / 2 })}><RotateCw size={19} aria-hidden="true" /></button>
        <button type="button" className={styles.placeButton} aria-label="Build creation here" title="Build here"
          disabled={!canBuild || saving} onClick={onPlace}>{saving ? <LoaderCircle size={18} className={styles.savingSpinner} aria-hidden="true" /> : <Check size={22} aria-hidden="true" />}</button>
      </div>
    </div>
  </div>;
}
