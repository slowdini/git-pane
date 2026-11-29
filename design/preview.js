// Draws a preview in the theme that ?theme=<id> names, one of the color themes
// in tokens.json. Without it the preview uses the first theme. index.html sets
// it when you pick a theme there.
const theme = new URLSearchParams(location.search).get('theme')
if (theme) document.documentElement.dataset.theme = theme
