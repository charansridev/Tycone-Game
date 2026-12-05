function selectAndCopyInput(inputEl: HTMLInputElement): boolean {
  try {
    inputEl.focus();
    inputEl.select();
    inputEl.setSelectionRange(0, inputEl.value.length);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Fallback for plain HTTP LAN URLs where Clipboard API is blocked.
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

export async function copyTextWithFallback(
  text: string,
  inputEl?: HTMLInputElement | null,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const clipboardApi = (navigator as { clipboard?: { writeText?: (v: string) => Promise<void> } })
    .clipboard;
  if (clipboardApi && typeof clipboardApi.writeText === 'function') {
    try {
      await clipboardApi.writeText(text);
      return true;
    } catch {
      // Clipboard API can throw on plain http:// LAN origins — fall back below.
    }
  }

  if (inputEl) {
    return selectAndCopyInput(inputEl);
  }

  const temp = document.createElement('input');
  temp.type = 'text';
  temp.readOnly = true;
  temp.value = text;
  temp.style.position = 'fixed';
  temp.style.opacity = '0';
  temp.style.pointerEvents = 'none';
  document.body.appendChild(temp);
  const ok = selectAndCopyInput(temp);
  document.body.removeChild(temp);
  return ok;
}
