// Runs before first paint so a chosen theme does not flash.
try { document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('icewire-settings-v2'))?.theme || 'auto'; } catch { /* storage blocked or empty: match the device */ }
