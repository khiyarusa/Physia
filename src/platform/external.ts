import { EXTERNAL_LINK_HOSTS } from '../config/app';

export function isAllowedExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    return (EXTERNAL_LINK_HOSTS as readonly string[]).includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export async function openAllowedExternal(
  url: string,
  opener: (safeUrl: string) => Promise<void>,
): Promise<void> {
  if (!isAllowedExternalUrl(url)) {
    throw new Error('External link is not on the Physia allowlist.');
  }
  const parsed = new URL(url);
  await opener(parsed.toString());
}
