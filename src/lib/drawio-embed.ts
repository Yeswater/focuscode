export const DRAWIO_EMBED_CSS = `
html, body { overflow: hidden !important; background: #ffffff; }
.geMenubarContainer, .geSimpleMainMenu, .geToolbarContainer, .geSidebarContainer,
.geFormatContainer, .geSidebarFooter, .geTabContainer { display: none !important; }
.geDiagramContainer { background-color: #ffffff !important; top: 0 !important; bottom: 0 !important; }
.geBackgroundPage { background: #ffffff !important; border: 0 !important; box-shadow: none !important; }
`;

export const DRAWIO_EDITOR_CSS = `
html, body { overflow: clip !important; }
body:not(.geDarkMode) .geDiagramContainer { background: #f4f5f7; }
a[href*="github.com/jgraph/drawio"] { display: none !important; }
`;

export function drawioEmbedUrl() {
  const params = new URLSearchParams({
    embed: "1",
    proto: "json",
    spin: "0",
    libraries: "0",
    noSaveBtn: "1",
    noExitBtn: "1",
    saveAndExit: "0",
    ui: "simple",
    lang: "zh",
    offline: "1",
    dark: "0",
  });
  return `/drawio/index.html?${params.toString()}`;
}
