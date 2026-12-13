// Pointer movement is transient. Updating the sheet transform directly keeps
// the mounted game, card previews and form controls out of the drag loop.
export function presentSheetDrag(sheet: HTMLElement | null, distance: number) {
  if (!sheet) return;
  if (distance > 0) {
    sheet.style.setProperty("--wilds-sheet-drag", distance + "px");
    sheet.classList.add("is-dragging");
  } else {
    sheet.classList.remove("is-dragging");
    sheet.style.removeProperty("--wilds-sheet-drag");
  }
}
