export function updateBrowserFavicon(logoUrl: string): void {
  if (typeof document === 'undefined' || !logoUrl) return;

  const iconLinks = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')
  );

  if (iconLinks.length === 0) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = logoUrl;
    document.head.appendChild(link);
  } else {
    iconLinks.forEach((link) => {
      link.href = logoUrl;
    });
  }
}
