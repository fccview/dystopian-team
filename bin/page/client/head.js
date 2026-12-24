try {
  const theme = localStorage.getItem('bulletin-theme')
  if (theme) document.documentElement.dataset.theme = theme
} catch {}
