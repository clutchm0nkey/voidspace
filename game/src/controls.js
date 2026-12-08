'use strict';
// Every key the player can press. The controls screen and help line are built from it.
const { S } = require('./util');

// Every key the player can press. The controls screen and the help line are both
// built from this table, so they cannot disagree.
//   ids  = key names handleKey reacts to (checked by the self-test for in-game groups)
//   help = short form for the help line; in = help-line contexts it appears in
const CONTROLS = [
  { group: 'Bridge', keys: 'Up / Down', ids: ['up', 'down'], action: 'Select a module slot', help: 'Up/Dn', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'Enter', ids: ['return', 'enter'], action: 'Refit the selected slot from cargo', help: 'Enter:fit', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'P', ids: ['p'], action: 'Power the selected module on or off', help: 'P:pwr', in: ['bridge', 'docked'] },
  { group: 'Docked', keys: 'U', ids: ['u'], action: 'Upgrade the selected module', help: 'U:upg', in: ['docked'] },
  { group: 'Docked', keys: 'S', ids: ['s'], action: 'Market and services (Shift Fuel, refinery, charts)', help: 'S:mkt', in: ['docked'] },
  { group: 'Docked', keys: 'F', ids: ['f'], action: 'Refuel (2cr a unit)', help: 'F:fuel', in: ['docked'] },
  { group: 'Docked', keys: 'R', ids: ['r'], action: 'Repair the hull (3cr a point)', help: 'R:rep', in: ['docked'] },
  { group: 'Docked', keys: 'D', ids: ['d'], action: 'Undock', help: 'D:undock', in: ['docked'] },
  { group: 'Bridge', keys: 'M / 2 / Tab', ids: ['m', '2', 'tab'], action: 'Open the system map', help: 'M:map', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: '3 / 4 / 5', ids: ['3', '4', '5'], action: 'System listing / sector map / galaxy map', help: '3-5:views', in: ['bridge', 'docked'] },
  { group: 'Bridge', keys: 'X', ids: ['x'], action: 'All stop', help: 'X:stop', in: ['bridge'] },
  { group: 'Bridge', keys: 'D', ids: ['d'], action: 'Dock at the station you are holding at', help: 'D:dock', in: ['bridge'] },
  { group: 'Bridge', keys: 'B', ids: ['b'], action: 'Emergency tow beacon (adrift with empty tanks, or no station in the system)', help: 'B:beacon', in: ['bridge'] },
  { group: 'Bridge', keys: 'I', ids: ['i'], action: 'Investigate the anomaly under the ship', help: 'I:inv', in: ['bridge'] },
  { group: 'Bridge', keys: 'Esc', ids: ['escape'], action: 'Open the options menu' },
  { group: 'Encounter', keys: '1 / 2 / 3 / 4', ids: ['1', '2', '3', '4'], action: 'Choose an option (the game is frozen while it is open)', help: '1-4:choose', in: ['encounter'] },
  { group: 'Encounter', keys: 'Any key', ids: [], action: 'Close the window once the encounter is over', help: 'any key:close', in: ['encounterdone'] },
  { group: 'System map', keys: 'Arrows / WASD', ids: ['up', 'down', 'left', 'right', 'w', 'a', 's', 'd'], action: 'Move the cursor (Shift: 5 cells)', help: 'Arrows', in: ['map'] },
  { group: 'System map', keys: 'Enter', ids: ['return', 'enter'], action: 'Add a waypoint at the cursor', help: 'Enter:wpt', in: ['map'] },
  { group: 'System map', keys: 'Backspace', ids: ['backspace'], action: 'Remove the last waypoint', help: 'Bksp:undo', in: ['map'] },
  { group: 'System map', keys: 'C', ids: ['c'], action: 'Clear the plan' },
  { group: 'System map', keys: 'Tab / Shift+Tab', ids: ['tab'], action: 'Cursor to the next / previous known place', help: 'Tab:POI', in: ['map'] },
  { group: 'System map', keys: '. / Home', ids: ['.', 'home'], action: 'Centre the cursor on the ship' },
  { group: 'System map', keys: 'E / Space', ids: ['e', 'space'], action: 'Engage: fly the plotted course', help: 'E:engage', in: ['map'] },
  { group: 'System map', keys: 'X', ids: ['x'], action: 'All stop', help: 'X:stop', in: ['map'] },
  { group: 'System map', keys: 'B', ids: ['b'], action: 'Emergency tow beacon' },
  { group: 'System map', keys: 'Esc / M / 1', ids: ['escape', 'm', '1'], action: 'Back to the bridge', help: '1:bridge', in: ['map'] },
  { group: 'System map', keys: '3 / 4 / 5', ids: ['3', '4', '5'], action: 'System listing / sector map / galaxy map', help: '3-5:views', in: ['map'] },
  { group: 'System listing', keys: 'Up / Down', ids: ['up', 'down'], action: 'Select a star, body or station', help: 'Up/Dn:select', in: ['system'] },
  { group: 'System listing', keys: 'Enter', ids: ['return', 'enter'], action: 'Show the selection on the system map', help: 'Enter:show on map', in: ['system'] },
  { group: 'System listing', keys: 'M / 2', ids: ['m', '2'], action: 'Open the system map', help: 'M:map', in: ['system'] },
  { group: 'System listing', keys: 'Esc / 1', ids: ['escape', '1'], action: 'Back to the bridge', help: 'Esc:bridge', in: ['system'] },
  { group: 'System listing', keys: '4 / 5', ids: ['4', '5'], action: 'Sector map / galaxy map', help: '4-5:maps', in: ['system'] },
  { group: 'Sector map', keys: 'Arrows', ids: ['up', 'down', 'left', 'right'], action: 'Move the cursor over system positions', help: 'Arrows:move', in: ['sector'] },
  { group: 'Sector map', keys: 'Enter', ids: ['return', 'enter'], action: 'Shift jump to the system (asks to confirm)', help: 'Enter:jump', in: ['sector'] },
  { group: 'Sector map', keys: '5', ids: ['5'], action: 'Galaxy map', help: '5:galaxy', in: ['sector'] },
  { group: 'Sector map', keys: 'M / 2 / 3', ids: ['m', '2', '3'], action: 'System map / system listing', help: '2:map 3:list', in: ['sector'] },
  { group: 'Sector map', keys: 'Esc / 1', ids: ['escape', '1'], action: 'Back to the bridge', help: 'Esc:bridge', in: ['sector'] },
  { group: 'Galaxy map', keys: 'Arrows', ids: ['up', 'down', 'left', 'right'], action: 'Move the cursor over sectors', help: 'Arrows:move', in: ['galaxy'] },
  { group: 'Galaxy map', keys: 'Enter', ids: ['return', 'enter'], action: 'Open the sector map of a charted sector', help: 'Enter:open sector', in: ['galaxy'] },
  { group: 'Galaxy map', keys: '4', ids: ['4'], action: 'Sector map of your own sector', help: '4:sector', in: ['galaxy'] },
  { group: 'Galaxy map', keys: 'M / 2 / 3', ids: ['m', '2', '3'], action: 'System map / system listing', help: '2:map 3:list', in: ['galaxy'] },
  { group: 'Galaxy map', keys: 'Esc / 1', ids: ['escape', '1'], action: 'Back to the bridge', help: 'Esc:bridge', in: ['galaxy'] },
  { group: 'Market and refit lists', keys: 'Up / Down', ids: ['up', 'down'], action: 'Choose', help: 'Up/Dn:choose', in: ['list'] },
  { group: 'Market and refit lists', keys: 'Enter', ids: ['return', 'enter'], action: 'Install, buy, sell, refine', help: 'Enter:select', in: ['list'] },
  { group: 'Market and refit lists', keys: 'Esc', ids: ['escape'], action: 'Back to the bridge', help: 'Esc:back', in: ['list'] },
  { group: 'Any game view', keys: 'Q', ids: ['q'], action: 'Open the options menu (pauses the game)', help: 'Q:menu', in: ['bridge', 'docked', 'map', 'list', 'system', 'sector', 'galaxy'] },
  { group: 'Any game view', keys: 'Ctrl+C', ids: [], action: 'Emergency exit (does not save)' },
  { group: 'Options menu', keys: 'Up / Down', action: 'Choose', help: 'Up/Dn:choose', in: ['options'] },
  { group: 'Options menu', keys: 'Enter', action: 'Select', help: 'Enter:select', in: ['options'] },
  { group: 'Options menu', keys: 'Left / Right', action: 'Toggle a setting', help: 'Left/Right:toggle', in: ['options'] },
  { group: 'Options menu', keys: 'Esc', action: 'Resume the game', help: 'Esc:resume', in: ['options'] },
  { group: 'Ship destroyed', keys: 'Enter', action: 'New captain in this universe', help: 'Enter:new captain', in: ['over'] },
  { group: 'Ship destroyed', keys: 'M', action: 'Main menu', help: 'M:main menu', in: ['over'] },
  { group: 'Ship destroyed', keys: 'Q', action: 'Quit to desktop', help: 'Q:quit', in: ['over'] },
  { group: 'Main menu and universe list', keys: 'Up / Down (W / S)', action: 'Choose', help: 'Up/Dn:choose', in: ['menu', 'universes'] },
  { group: 'Main menu and universe list', keys: 'Enter', action: 'Select / play', help: 'Enter:select', in: ['menu', 'universes'] },
  { group: 'Main menu and universe list', keys: 'D', action: 'Delete the selected universe', help: 'D:delete', in: ['universes'] },
  { group: 'Main menu and universe list', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['universes'] },
  { group: 'Main menu and universe list', keys: 'Esc / Q', action: 'Quit (from the main menu)', help: 'Esc:quit', in: ['menu'] },
  { group: 'Main menu and universe list', keys: 'Y / N', action: 'Answer a yes / no question' },
  { group: 'Name entry', keys: 'Letters, digits, space', action: `Type a name (up to 20 characters)`, help: 'Type a name', in: ['entry'] },
  { group: 'Name entry', keys: 'Backspace', action: 'Delete a character', help: 'Bksp:delete', in: ['entry'] },
  { group: 'Name entry', keys: 'Left / Right', action: 'Choose the galaxy size', help: 'Left/Right:size', in: ['entry'] },
  { group: 'Name entry', keys: 'Enter', action: 'Accept', help: 'Enter:accept', in: ['entry'] },
  { group: 'Name entry', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['entry'] },
  { group: 'Controls screen', keys: 'Up / Down', action: 'Scroll', help: 'Up/Dn:scroll', in: ['controls'] },
  { group: 'Controls screen', keys: 'Esc', action: 'Back', help: 'Esc:back', in: ['controls'] },
];

const helpLine = (ctx) => CONTROLS.filter((c) => c.in && c.in.includes(ctx)).map((c) => c.help).join(' ');

function controlsLines() {
  const lines = [], groups = [...new Set(CONTROLS.map((c) => c.group))];
  for (const gname of groups) {
    if (lines.length) lines.push({ text: '', style: '' });
    lines.push({ text: gname.toUpperCase(), style: S.bold + S.bcyan });
    for (const c of CONTROLS.filter((x) => x.group === gname)) lines.push({ text: `  ${c.keys.padEnd(24)}${c.action}`, style: S.white });
  }
  return lines;
}

module.exports = { CONTROLS, helpLine, controlsLines };
