// Static, bundled UI primitives. Never interpolate workflow or prompt data into markup.
const themeCss = `
:root {
  --a8n-accent:#00A877;
  --a8n-muted:var(--vscode-descriptionForeground,#a7a7a7);
  --a8n-border:var(--vscode-widget-border,var(--vscode-panel-border,#454a53));
  --a8n-surface:var(--vscode-editor-background);
  --a8n-raised:var(--vscode-sideBar-background,var(--vscode-editor-background));
  --a8n-hover:var(--vscode-list-hoverBackground);
  --a8n-focus:var(--vscode-focusBorder);
  --a8n-radius:4px;
  --a8n-unit:4px;
  --a8n-control:32px;
  --a8n-icon:16px;
  --a8n-font:var(--vscode-font-family,system-ui,sans-serif);
  --a8n-type:var(--vscode-font-size,13px);
  --a8n-line:20px;
  --a8n-primary:#00A877;
  --a8n-secondary:#006047;
  --a8n-primary-hover:var(--a8n-secondary);
  --a8n-primary-hover-text:#FFFFFF;
  --a8n-primary-text:#071f18;
}
body.vscode-light { --a8n-accent:#007A56; }
body.vscode-high-contrast,body.vscode-high-contrast-light {
  --a8n-accent:var(--vscode-foreground);
  --a8n-border:var(--vscode-contrastBorder,var(--vscode-foreground));
  --a8n-primary:var(--vscode-button-background);
  --a8n-primary-hover:var(--vscode-button-hoverBackground);
  --a8n-primary-hover-text:var(--vscode-button-foreground);
  --a8n-primary-text:var(--vscode-button-foreground);
}
* { box-sizing:border-box; }
[hidden] { display:none!important; }
button,select,textarea,input { font:inherit;line-height:var(--a8n-line); }
.ui-icon { display:block;width:var(--a8n-icon);height:var(--a8n-icon);flex:0 0 var(--a8n-icon); }
.brand-mark { display:block;flex:none; }
body.vscode-high-contrast .brand-mark path,body.vscode-high-contrast-light .brand-mark path{stroke:currentColor;}
body.vscode-high-contrast .brand-mark .ribbon-shadow,body.vscode-high-contrast-light .brand-mark .ribbon-shadow{stroke:var(--vscode-editor-background);}
button:focus-visible,select:focus-visible,textarea:focus-visible,input:focus-visible,summary:focus-visible,[tabindex]:focus-visible {
  outline:2px solid var(--vscode-focusBorder);outline-offset:2px;
}
button:disabled,select:disabled,textarea:disabled,input:disabled { opacity:.55;cursor:default; }
@media(prefers-reduced-motion:reduce) { *,*::before,*::after { transition:none!important;animation:none!important; } }
`;
const mark = '<svg class="brand-mark" aria-hidden="true" viewBox="0 0 96 54" fill="none" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="a8n-ribbon" gradientUnits="userSpaceOnUse" x1="12" y1="8" x2="87" y2="44"><stop stop-color="#00A877"/><stop offset=".48" stop-color="#00865f"/><stop offset=".58" stop-color="#003f32"/><stop offset=".77" stop-color="#00A877"/><stop offset="1" stop-color="#006047"/></linearGradient><linearGradient id="a8n-front" gradientUnits="userSpaceOnUse" x1="10" y1="9" x2="84" y2="44"><stop stop-color="#00dfad"/><stop offset=".45" stop-color="#00A877"/><stop offset=".7" stop-color="#00d19b"/><stop offset="1" stop-color="#006047"/></linearGradient></defs><path class="ribbon-back" d="M8 43 L27 15 Q34 4 44 13 L76 41 Q88 51 88 39 L88 18 Q88 8 78 9" stroke="url(#a8n-ribbon)"/><path d="M2 26H92" stroke="#eafffa" stroke-width=".65"/><path d="M8 43L27 15" stroke="#061d19" stroke-width="7.4"/><path d="M8 43L27 15" stroke="url(#a8n-front)" stroke-width="6.2"/><path class="ribbon-shadow" d="M29 20 V32 Q29 45 39 41 Q43 40 48 35 L73 12 Q81 5 87 14" stroke="#062923" stroke-width="8.3"/><path class="ribbon-front" d="M29 20 V32 Q29 45 39 41 Q43 40 48 35 L73 12 Q81 5 87 14" stroke="url(#a8n-front)"/><path class="ribbon-weave" d="M25 26H33M84 26H92" stroke="#f0fffc" stroke-width=".65"/></svg>';
const paths = Object.freeze({
  graph:'<rect x="2" y="8" width="5" height="5" rx="1"/><rect x="16" y="3" width="5" height="5" rx="1"/><rect x="16" y="15" width="5" height="5" rx="1"/><path d="M7 10.5h3a2 2 0 0 0 2-2V7a1.5 1.5 0 0 1 1.5-1.5H16M7 10.5h3a2 2 0 0 1 2 2V16a1.5 1.5 0 0 0 1.5 1.5H16"/>',
  file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 16h4"/>',
  arrow:'<path d="M12 19V5m-6 6 6-6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  spark:'<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  link:'<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  history:'<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  fit:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"/>',
  undo:'<path d="M9 5 3 11l6 6m-6-6h12a5 5 0 0 1 0 10"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5M5 7a8 8 0 0 1 14-2l1 7M4 12l1 7a8 8 0 0 0 14-2"/>',
  external:'<path d="M13 5h6v6m0-6-9 9M10 5H5v14h14v-5"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  warning:'<path d="M12 3 2 20h20L12 3zm0 6v5m0 3v1"/>'
});
function icon(name) {
  if (!Object.hasOwn(paths,name)) throw new Error('Unknown studio icon');
  return '<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
}
module.exports={themeCss,mark,icon};
