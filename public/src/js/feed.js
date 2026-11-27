var shareImageButton = document.querySelector('#share-image-button');
var createPostArea = document.querySelector('#create-post');
var closeCreatePostModalButton = document.querySelector('#close-create-post-modal-btn');
var sharedMomentsArea = document.querySelector('#shared-moments');
var feedStatus = document.querySelector('#feed-status');
var form = document.querySelector('#create-post form');
var titleInput = document.querySelector('#title');
var locationInput = document.querySelector('#location');

// ---------- Pantalla "Crear publicación" ----------

function openCreatePostModal() {
  createPostArea.style.display = 'block';
  setTimeout(function () {
    createPostArea.style.transform = 'translateY(0)';
  }, 1);
  titleInput.focus();
  // Si el navegador ofreció instalar la app, se muestra el diálogo aquí.
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function (choiceResult) {
      console.log('[App] Instalación:', choiceResult.outcome);
    });
    deferredPrompt = null;
  }
}

function closeCreatePostModal() {
  createPostArea.style.transform = 'translateY(100vh)';
  setTimeout(function () {
    createPostArea.style.display = 'none';
  }, 300);
}

shareImageButton.addEventListener('click', openCreatePostModal);
closeCreatePostModalButton.addEventListener('click', closeCreatePostModal);

function showToast(message) {
  var snackbarContainer = document.querySelector('#confirmation-toast');
  if (snackbarContainer && snackbarContainer.MaterialSnackbar) {
    snackbarContainer.MaterialSnackbar.showSnackbar({ message: message });
  } else {
    console.log('[App]', message);
  }
}

// ---------- Vista del Feed (renderizada en el cliente) ----------

function createCard(data, pending) {
  var cardWrapper = document.createElement('div');
  cardWrapper.className = 'shared-moment-card mdl-card mdl-shadow--2dp' + (pending ? ' is-pending' : '');
  var cardTitle = document.createElement('div');
  cardTitle.className = 'mdl-card__title';
  // Solo se aceptan rutas propias (/src/...) o URLs https; si no, imagen por defecto.
  var image = /^(\/src\/|https:\/\/)[^"'()\s]+$/.test(data.image || '') ? data.image : '/src/images/sf-boat.jpg';
  cardTitle.style.backgroundImage = 'url("' + image + '")';
  cardWrapper.appendChild(cardTitle);
  var cardTitleTextElement = document.createElement('h2');
  cardTitleTextElement.className = 'mdl-card__title-text';
  cardTitleTextElement.textContent = data.title;
  cardTitle.appendChild(cardTitleTextElement);
  var cardSupportingText = document.createElement('div');
  cardSupportingText.className = 'mdl-card__supporting-text';
  cardSupportingText.textContent = data.location;
  cardWrapper.appendChild(cardSupportingText);
  if (pending) {
    var badge = document.createElement('div');
    badge.className = 'pending-badge';
    badge.textContent = 'Pendiente de enviar';
    cardWrapper.appendChild(badge);
  }
  if (window.componentHandler) {
    componentHandler.upgradeElement(cardWrapper);
  }
  return cardWrapper;
}

var lastPosts = [];
var lastSource = 'local';

// source: 'red' | 'local'
function updateUI(posts, source) {
  lastPosts = posts;
  lastSource = source;
  return readAllData('sync-posts')
    .catch(function () { return []; })
    .then(function (pending) {
      var fragment = document.createDocumentFragment();
      pending.forEach(function (p) { fragment.appendChild(createCard(p, true)); });
      posts.forEach(function (p) { fragment.appendChild(createCard(p, false)); });
      sharedMomentsArea.innerHTML = '';
      sharedMomentsArea.appendChild(fragment);

      if (posts.length === 0 && pending.length === 0) {
        sharedMomentsArea.innerHTML = '<p class="text-center empty-state">Aún no hay publicaciones. Pulsa + para crear la primera.</p>';
      }
      var text = posts.length + ' publicaciones';
      text += source === 'red' ? ' · actualizado desde Firebase' : ' · copia local (sin conexión)';
      if (pending.length) {
        text += ' · ' + pending.length + ' pendiente(s) de enviar';
      }
      feedStatus.textContent = text;
    });
}

var networkDataReceived = false;

function loadFromNetwork() {
  return fetch(POSTS_URL)
    .then(function (res) {
      var fromCache = res.headers.get('X-From-Cache') === 'indexeddb';
      return res.json().then(function (data) {
        if (!fromCache) {
          networkDataReceived = true;
        }
        return updateUI(postsToArray(data), fromCache ? 'local' : 'red');
      });
    });
}

function loadFromLocal() {
  if (!('indexedDB' in window)) {
    return Promise.resolve();
  }
  return readAllData('posts').then(function (data) {
    if (!networkDataReceived) {
      return updateUI(postsToArray(data), 'local');
    }
  });
}

// Estrategia "cache then network": se pinta primero lo local y luego lo remoto.
loadFromLocal();
loadFromNetwork().catch(function (err) {
  console.log('[App] Sin red, se muestra la copia local.', err);
});

// ---------- Sincronización de publicaciones pendientes ----------

function syncPendingPosts() {
  return readAllData('sync-posts')
    .then(function (data) {
      if (data.length === 0) {
        return;
      }
      return Promise.all(data.map(function (dt) {
        return sendPostToServer(dt).then(function (res) {
          if (!res.ok) {
            throw new Error('Firebase respondió ' + res.status);
          }
          return deleteItemFromData('sync-posts', dt.id);
        });
      })).then(function () {
        showToast('Publicaciones pendientes enviadas');
        return loadFromNetwork();
      });
    })
    .catch(function (err) {
      console.log('[App] Error al enviar pendientes:', err);
    });
}

window.addEventListener('online', function () {
  // Chrome lo hace también con Background Sync; PUT con la misma llave evita duplicados.
  syncPendingPosts();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', function (event) {
    if (event.data && event.data.type === 'posts-synced') {
      showToast('Publicaciones pendientes enviadas');
      loadFromNetwork().catch(function () {});
    }
  });
}

// Safari/Firefox no tienen Background Sync: se intenta al abrir la app con internet.
if (!('SyncManager' in window) && navigator.onLine) {
  syncPendingPosts();
}

form.addEventListener('submit', function (event) {
  event.preventDefault();

  var title = titleInput.value.trim();
  var location = locationInput.value.trim();
  if (title === '' || location === '') {
    showToast('Escribe un título y una ubicación');
    return;
  }

  var post = {
    id: new Date().toISOString(),
    title: title,
    location: location,
    image: '/src/images/sf-boat.jpg'
  };

  closeCreatePostModal();
  form.reset();

  // 1) Siempre se guarda primero en IndexedDB: nunca se pierde lo escrito.
  writeData('sync-posts', post)
    .then(function () {
      if (!navigator.onLine) {
        showToast('Sin conexión: se enviará al volver el internet');
        return updateUI(lastPosts, lastSource);
      }
      updateUI(lastPosts, lastSource);
      // 2a) Chrome/Edge/Android: Background Sync lo envía desde el Service Worker.
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        return navigator.serviceWorker.ready.then(function (sw) {
          return sw.sync.register('sync-new-posts');
        }).then(function () {
          showToast('Publicación guardada, sincronizando…');
        });
      }
      // 2b) Otros navegadores: se envía directamente.
      return syncPendingPosts();
    })
    .catch(function (err) {
      console.log('[App] Error al guardar la publicación:', err);
      showToast('No se pudo guardar la publicación');
    });
});
