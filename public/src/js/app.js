var deferredPrompt;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(function (error) {
    console.error('No se pudo registrar el service worker:', error);
  });
}

// Se guarda el aviso de instalación para mostrarlo en un momento útil (al crear una publicación).
window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  deferredPrompt = event;
  return false;
});

// Aviso visual de conexión en todas las pantallas.
function updateConnectionBanner() {
  var banner = document.querySelector('#connection-banner');
  if (banner) {
    banner.hidden = navigator.onLine;
  }
}
window.addEventListener('online', updateConnectionBanner);
window.addEventListener('offline', updateConnectionBanner);
updateConnectionBanner();

document.querySelectorAll('.enable-notifications').forEach(function (button) {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    button.style.display = 'none';
    return;
  }
  button.addEventListener('click', function () {
    Notification.requestPermission().then(function (permission) {
      if (permission === 'granted') {
        return navigator.serviceWorker.ready.then(function (registration) {
          return registration.showNotification('UTEQGram', {
            body: 'Las notificaciones locales están habilitadas.',
            icon: '/src/images/icons/app-icon-192x192.png'
          });
        });
      }
      alert('Las notificaciones no están habilitadas. Puedes cambiar el permiso en el navegador.');
    }).catch(function (error) { console.error(error); });
  });
});
