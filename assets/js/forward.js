// Old game links (game.html?day=20261226&game=401892994) open the same game in the new app.
const old = new URLSearchParams(location.search), id = old.get('game'), day = old.get('day');
location.replace(`index.html#/games${/^\d{6,12}$/.test(id || '') ? `/${id}` : /^\d{8}$/.test(day || '') ? `?when=${day.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')}` : ''}`);
