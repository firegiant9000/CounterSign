export type PopupMode = 'mail' | 'page';

/**
 * Decide which mode the popup opens in. Resolves 'mail' when the active tab
 * is a mail page. Otherwise (including when the check rejects) starts the
 * normal page mode once and resolves 'page'.
 */
export async function startPopup(deps: {
  isMail(): Promise<boolean>;
  startPage(): void;
}): Promise<PopupMode> {
  let mail = false;
  try {
    mail = await deps.isMail();
  } catch {
    mail = false;
  }
  if (mail) return 'mail';
  deps.startPage();
  return 'page';
}
