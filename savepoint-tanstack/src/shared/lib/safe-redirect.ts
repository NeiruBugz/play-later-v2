const PLACEHOLDER_ORIGIN = "http://x";
const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;
const LOGIN_PATH = /^\/login\/?$/;

const hasBackslashOrControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const code = character.charCodeAt(0);
    return (
      character === "\\" || code <= LAST_C0_CONTROL_CODE || code === DELETE_CODE
    );
  });

const decodePathname = (pathname: string): string | undefined => {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
};

export function toSafeRedirect(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return undefined;
  }
  if (hasBackslashOrControlCharacter(raw)) {
    return undefined;
  }

  const url = new URL(raw, PLACEHOLDER_ORIGIN);
  if (url.origin !== PLACEHOLDER_ORIGIN) {
    return undefined;
  }

  const decodedPathname = decodePathname(url.pathname);
  if (
    decodedPathname === undefined ||
    decodedPathname.startsWith("//") ||
    hasBackslashOrControlCharacter(decodedPathname) ||
    LOGIN_PATH.test(decodedPathname)
  ) {
    return undefined;
  }

  return raw;
}
