/**
 * Set when the avatar page is left towards the account page (apply, cancel, Escape): the
 * account page then puts the focus on "Avatar ändern" (#174). Holds no account data.
 */
let pending = false;

export function markAvatarReturn(): void {
  pending = true;
}

export function takeAvatarReturn(): boolean {
  const was = pending;
  pending = false;
  return was;
}
