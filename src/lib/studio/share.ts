const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const viewerUrl = (origin: string, slug: string) => `${origin}/p/${slug}`;

/** The HTML that shows a project inside another website. */
export const embedCode = (origin: string, slug: string, name: string) =>
  `<iframe src="${origin}/embed/${slug}" title="${escape(name)} in 3D" width="100%" height="640" style="border:0" loading="lazy" allow="fullscreen"></iframe>`;

/** Whether an address only opens on this computer or network. */
export const isLocal = (origin: string) => {
  const { hostname } = new URL(origin);
  return hostname === "localhost" || hostname === "[::1]" || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(hostname) || hostname.endsWith(".local");
};
