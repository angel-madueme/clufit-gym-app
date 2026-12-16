interface DialogKeyEvent {
  key: string;
  shiftKey: boolean;
  preventDefault(): void;
}

/** Resolve live controls on each keypress so disabled and conditional controls are excluded. */
export function trapDialogFocus(event: DialogKeyEvent, dialog: HTMLElement): void {
  if (event.key !== "Tab") return;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, [tabindex]',
  )).filter(element => element.tabIndex >= 0 && !element.matches(":disabled") &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    getComputedStyle(element).display !== "none" && getComputedStyle(element).visibility !== "hidden");
  const active = dialog.ownerDocument.activeElement;
  if (!controls.length) {
    event.preventDefault(); dialog.focus(); return;
  }
  const first = controls[0]!;
  const last = controls[controls.length - 1]!;
  const outside = !controls.some(element => element === active);
  if (event.shiftKey ? outside || active === first : outside || active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
