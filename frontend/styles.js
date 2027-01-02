const STYLES = `
  :host {
    display: block;
    container-type: inline-size;
    --fra-noise: var(--fra-noise-color, #c24a34);
    --fra-quiet: var(--fra-quiet-color, #087c71);
    --fra-mixed: var(--fra-mixed-color, #97610b);
    --fra-track: var(--fra-track-color, var(--divider-color, #dbe0e6));
    --fra-ink: var(--primary-text-color, #18212a);
    --fra-paper: var(--card-background-color, white);
    --fra-muted: color-mix(in srgb, var(--fra-ink) 78%, var(--fra-paper));
    --fra-day: 6.5em;
    --fra-step: 4px;
  }
  ha-card {
    display: block;
    position: relative;
    padding: calc(4 * var(--fra-step));
    color: var(--fra-ink);
    font-size: 13px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  button {
    appearance: none;
    border: 0;
    background: none;
    color: inherit;
    padding: 0;
    text-align: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  .header, .state, .badge, .legend, .legend span, .row, .scale, .track {
    display: flex;
    align-items: center;
  }
  .header { gap: 8px; margin-bottom: 16px; }
  .header ha-icon { --mdc-icon-size: 20px; }
  .name { font-size: 16px; font-weight: 600; min-height: 28px; }
  button.name:hover, .hero:hover .state { text-decoration: underline; text-underline-offset: 4px; }
  .badge { margin-left: auto; gap: 6px; }
  .hero {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
    align-items: start;
    gap: 12px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--fra-track);
    margin-bottom: 14px;
  }
  .state, .value { font-size: 24px; font-weight: 600; letter-spacing: -.025em; line-height: 1.2; }
  .state { gap: 8px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .next { text-align: right; display: grid; }
  .sub { display: block; }
  .sub, .rel, .label, .legend, .footer, .empty, .tooltip .kind, .day, .scale {
    color: var(--fra-muted);
  }
  .sub, .rel { margin-top: 4px; }
  .scale, .day, .footer, .legend { font-size: 12px; }
  .scale { margin-bottom: 6px; }
  .scale span { min-width: 0; overflow: hidden; white-space: nowrap; }
  .day, .inset { flex: 0 0 var(--fra-day); }
  .today .day { font-weight: 700; color: var(--fra-ink); }
  .row + .row { margin-top: 6px; }
  .track {
    position: relative;
    flex: 1;
    min-width: 0;
    touch-action: pan-y pinch-zoom;
    height: 24px;
    border-radius: 6px;
    overflow: hidden;
  }
  .track.bar { height: 32px; }
  .track.bar .seg { display:grid;place-items:center; }
  .seg {
    height: 100%;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    color: white;
    font-size: 12px;
    font-weight: 600;
    text-align: center;
  }
  .seg:focus-visible, .seg.selected, .seg:hover { outline: 2px solid white; outline-offset: -3px; box-shadow: inset 0 0 0 1px var(--fra-ink); }
  .noise { background: repeating-linear-gradient(120deg, transparent 0 5px, #0002 5px 7px), var(--fra-noise); }
  .quiet { background: var(--fra-quiet); }
  .east, .west { color:var(--fra-paper); background:var(--fra-ink); }
  .seg:is(.east,.west):is(:focus-visible,.selected,:hover) { outline-color:var(--fra-paper); }
  .west { background:repeating-linear-gradient(90deg, var(--fra-ink) 0 6px,color-mix(in srgb, var(--fra-ink) 55%, var(--fra-paper)) 6px 8px); }
  .mixed { background: radial-gradient(#0005 1px, transparent 1.5px) 0 0 / 5px 5px, var(--fra-mixed); }
  .gap { border: 1px dashed var(--fra-muted); background: var(--fra-track); box-sizing: border-box; }
  .badge { background: none; }
  .past { filter: saturate(.6); }
  .seg { position:relative; }
  .confirmed-mark { pointer-events:none;position:absolute;bottom:2px;height:3px;background:currentColor; }
  .week { border-top:1px solid var(--fra-track); margin-top:12px; font-size:12px; }
  .week summary { cursor:pointer; padding:12px 0; font-size:13px; font-weight:600; }
  .track:focus-visible .seg.selected, .seg:focus-visible { box-shadow: inset 0 0 0 1px var(--fra-ink), inset 0 0 0 4px #18212a; outline-color:white; }
  .week summary:focus-visible { outline:2px solid currentColor; outline-offset:-2px; }
  .week-caption { color:var(--fra-muted); margin-bottom:8px; text-align:right; }
  .week-row { display:grid; grid-template-columns:var(--fra-day,6.5em) 1fr auto; gap:8px; align-items:center; padding:4px 0; }
  .week-row .track { height:10px;background:var(--fra-track); }
  .week-row .track span { display:block;height:100%; }
  .week-row b { min-width:6em;text-align:right;font-weight:500; }
  .quality { margin-top:12px; font-size:12px; color:var(--fra-muted); }
  .quality strong { color:var(--fra-ink); }
  .quality span { display:block; margin-top:4px; }
  .now {
    position: absolute;
    inset-block: 0;
    width: 2px;
    background: var(--fra-ink);
    box-shadow: 0 0 0 2px var(--fra-paper);
    pointer-events: none;
  }
  .legend { flex-wrap: wrap; gap: 6px 12px; margin-top: 14px; }
  .legend span { gap: 5px; }
  .legend i { width: 14px; height: 12px; border-radius: 3px; }
  .footer { margin-top: 12px; }
  .stale { font-weight: 600; color: var(--fra-ink); }
  .tooltip {
    position: absolute;
    z-index: 5;
    background: var(--fra-paper);
    border: 1px solid var(--fra-track);
    border-radius: 8px;
    padding: 8px 12px;
    box-shadow: 0 4px 12px #0002;
    width: max-content;
    max-width: calc(100% - 44px);
    transform: translate(-50%, -100%);
    visibility: hidden;
  }
  .tooltip.inline[data-hint]::after { display:block;content:attr(data-hint);font-size:12px;margin-top:4px;color:var(--fra-muted); }
  .tooltip.visible { visibility: visible; }
  .tooltip.inline { position:static;transform:none !important;margin:4px 0;max-width:100%;box-sizing:border-box;box-shadow:none; }
  @container (max-width: 325px) {
    .hero { grid-template-columns: 1fr; }
    .next { text-align: left; }
    .day, .inset { --fra-day: 5.75em; }
    .header { flex-wrap: wrap; }
  }
  .sky {
    --fra-sky: color-mix(in srgb, var(--fra-sky-color,#55b7dc) 24%, var(--fra-paper));
    margin: -16px -16px 6px;
    padding: 16px;
    background: linear-gradient(155deg,var(--fra-sky),var(--fra-paper) 83%);
    border-radius: inherit; border-bottom-left-radius:0; border-bottom-right-radius:0;
    position: relative;
    isolation: isolate;
    overflow: hidden;
  }
  .sky .header { margin: 0 0 8px; position: relative; z-index: 1; }
  .sky .name { font-weight: 550; font-size: 15px; }
  .sky .hero { display:block;position:relative;text-align:left;border:0;margin:0;padding:4px 0 0; }
  .sky .state { font-size:clamp(34px,10cqi,48px);font-weight:550;letter-spacing:-.035em;line-height:1.04; }
  .sky .mode { display:block;font-size:17px;font-weight:500;margin-top:3px; }
  .sky .sub { margin-top:7px; color:inherit; }
  .airfield { position:absolute; width:49%; max-width:225px; height:148px; right:-8px; bottom:-14px; color:var(--fra-ink); z-index:-1; }
  .outlook { margin-top:20px; }
  .prediction,.phases>div { display:flex;align-items:baseline;justify-content:space-between;gap:8px; }
  .prediction { font-size:15px;font-weight:550; }
  .prediction b { font-size:20px;line-height:1.15;letter-spacing:-.015em; }
  .prediction b,.phases b { text-align:right; }
  .remaining { color:var(--fra-muted); margin-top:2px; }
  .progress { height:5px;border-radius:4px;background:var(--fra-track);margin-top:11px; }
  .progress i { display:block;height:100%;border-radius:inherit;position:relative; }
  .progress i:after { content:""; position:absolute;right:-4px;top:-3px;border-radius:50%;background:var(--fra-ink);width:9px;height:9px;border:1px solid var(--fra-paper); }
  .phases { border-top:1px solid var(--fra-track);padding:11px 0 0;margin:16px 0 0;color:var(--fra-muted); }
  .phases>div+div { margin-top:5px; }
  .mismatch { margin-bottom:8px;font-weight:600; }
  .phases b { color:var(--fra-ink);font-weight:550; }
  .days { --amount:6.25em; }
  .days.slim { --amount:24px; }
  .clock-change {font-size:12px;font-weight:500;margin:8px 0 2px;line-height:1.5;}
  .row .day,.amount,.ticks button { font-size:12px;min-height:36px;font-weight:500; }
  .day,.inset { flex:0 0 var(--fra-day); }
  .day { text-align:left; }
  .amount { flex:0 0 var(--amount);display:flex;align-items:center;justify-content:flex-end;gap:2px; }
  .amount[aria-expanded=true] svg { transform:rotate(180deg); }
  .row.weekend { background:color-mix(in srgb,var(--fra-ink) 5%,transparent);border-radius:6px; }
  .scale { margin:0; }
  .scale .amount { min-height:20px;padding-right:14px;box-sizing:border-box; }
  .hours { flex:1;position:relative;height:1.4em; }
  .hours span { position:absolute;top:0; }
  .scale:not(:first-child) { margin-top:var(--fra-step,4px); }
  .guides { position:absolute;inset:0;pointer-events:none; }
  .guides i { position:absolute;height:100%;border-left:1px solid var(--fra-paper);opacity:.55; }
  .track .now { height:100%;top:0; }
  .reference { position:absolute;inset-block:0;border-left:2px dashed var(--fra-paper);opacity:.85;pointer-events:none; }
  .track[tabindex]:focus-visible { outline:2px solid var(--fra-ink);outline-offset:2px; }
  .day:hover,.amount:hover,.ticks button:hover { text-decoration:underline; }
  .amount:focus-visible,.day:focus-visible { outline-offset:-2px; }
  .compact-scroll { overflow-x:auto;padding:3px; margin:-3px; }
  .compact-scroll .track { touch-action:auto; }
  .ticks { display:flex; }
  .ticks button { min-width:0;text-align:center; }
  .periods { padding:12px 0;border-block:1px solid var(--fra-track);font-size:12px; }
  .periods ul { list-style:none;margin:8px 0;padding:0; }
  .periods li { display:grid;grid-template-columns: 1.15fr 1.3fr .8fr;align-items:center;gap:6px;padding:6px 0; }
  .periods li span:first-child { text-wrap:balance; }
  .periods li span:last-child { text-align:right; }
  .periods i { display:inline-block;width:12px;height:10px;border-radius:2px;margin-right:6px; }
  .periods strong { font-size:13px; }
  .footer { display:flex;flex-wrap:wrap;gap:var(--fra-step,4px) 12px;overflow-wrap:anywhere;padding-top:10px;border-top:1px solid var(--fra-track); }
  .footer span { max-width:100%; }
  .footer b { color:var(--fra-ink); }
  .sky button:focus-visible,.ticks button:focus-visible { outline-offset:-2px; }
  @container(max-width:380px) {
    .row .day,.scale .inset { --fra-day:4.7em; }
    .days { --amount:5.6em; }
    .sky .sub { max-width:51%; }
    .phases { font-size:12px; }
  }
  @container(max-width:290px) {
    .prediction,.phases>div { flex-wrap:wrap; }
    .amount { flex-basis:4.6em; }
    .periods li { grid-template-columns:1fr 1fr; }
    .periods li span:last-child { grid-column:2; text-align:left; }
  }
  @media(prefers-reduced-motion:no-preference) {
    .fly { animation:approach 650ms ease-out; }
    .updated .track { animation:refresh 400ms ease-out; }
    @keyframes approach { from { transform:translateX(-35px);opacity:0; } }
    @keyframes refresh { from { filter:saturate(.3); } }
  }
`;
