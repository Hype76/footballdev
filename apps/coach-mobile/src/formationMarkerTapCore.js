export function isFormationMarkerTap({ dx, dy }, { dragging, movedBeforeHold }) {
  return !dragging && !movedBeforeHold && Math.hypot(dx, dy) <= 8
}
