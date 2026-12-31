const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A string safe inside a script tag, whatever the project is called. */
const inScript = (text: string) => JSON.stringify(text).replace(/</g, "\\u003c");

export const viewerUrl = (origin: string, slug: string) => `${origin}/p/${slug}`;

/** The HTML that shows a project inside another website. */
export const embedCode = (origin: string, slug: string, name: string) =>
  `<iframe src="${origin}/embed/${slug}" title="${escape(name)} in 3D" width="100%" height="640" style="border:0" loading="lazy" allow="fullscreen"></iframe>`;

/** The same as a script, for site builders that only accept scripts. The viewer appears where it is pasted. */
export const embedScript = (origin: string, slug: string, name: string) =>
  `<script>
(function () {
  var frame = document.createElement("iframe");
  frame.src = ${inScript(`${origin}/embed/${slug}`)};
  frame.title = ${inScript(`${name} in 3D`)};
  frame.allow = "fullscreen";
  frame.style.cssText = "width:100%;height:640px;border:0";
  document.currentScript.insertAdjacentElement("afterend", frame);
})();
</script>`;

/** Whether an address only opens on this computer or network. */
export const isLocal = (origin: string) => {
  const { hostname } = new URL(origin);
  return hostname === "localhost" || hostname === "[::1]" || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(hostname) || hostname.endsWith(".local");
};
