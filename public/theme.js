// Applique le thème avant l'affichage pour éviter un flash clair/sombre.
(function () {
  var t = localStorage.getItem('wardney-theme') || 'auto'
  var dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]').content = dark ? '#101113' : '#f5f5f3'
})()
