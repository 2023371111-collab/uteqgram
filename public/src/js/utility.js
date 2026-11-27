// Datos remotos: Firebase Realtime Database (API REST)
var FIREBASE_DB = 'https://proyecto-curso-web-default-rtdb.firebaseio.com';
var POSTS_URL = FIREBASE_DB + '/post.json';

// Datos locales: IndexedDB
//  - posts:      copia local del feed que vino de Firebase (lectura offline)
//  - sync-posts: publicaciones creadas sin conexión, pendientes de enviar
var dbPromise = idb.open('posts-store', 2, function (db) {
    if (!db.objectStoreNames.contains('posts')) {
        db.createObjectStore('posts', { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('sync-posts')) {
        db.createObjectStore('sync-posts', { keyPath: 'id' });
    }
});

function writeData(st, data) {
    return dbPromise
        .then(function (db) {
            var tx = db.transaction(st, 'readwrite');
            var store = tx.objectStore(st);
            store.put(data);
            return tx.complete;
        });
}

function readAllData(st) {
    return dbPromise
        .then(function (db) {
            var tx = db.transaction(st, 'readonly');
            var store = tx.objectStore(st);
            return store.getAll();
        });
}

function clearAllData(st) {
    return dbPromise
        .then(function (db) {
            var tx = db.transaction(st, 'readwrite');
            var store = tx.objectStore(st);
            store.clear();
            return tx.complete;
        });
}

function deleteItemFromData(st, id) {
    return dbPromise
        .then(function (db) {
            var tx = db.transaction(st, 'readwrite');
            var store = tx.objectStore(st);
            store.delete(id);
            return tx.complete;
        });
}

// Firebase no acepta . # $ [ ] / en las llaves.
function toFirebaseKey(id) {
    return String(id).replace(/[.#$\[\]\/]/g, '-');
}

// Convierte el objeto {llave: post} que devuelve Firebase en un arreglo
// ordenado del más reciente al más antiguo.
function postsToArray(data) {
    var list = [];
    for (var key in data) {
        if (data[key] && typeof data[key] === 'object') {
            list.push(data[key]);
        }
    }
    return list.sort(function (a, b) {
        return String(b.id).localeCompare(String(a.id));
    });
}

// Envía un post guardado a Firebase.
// Se usa PUT con el id como llave para que, si el post se manda dos veces
// (desde la página y desde el Service Worker), no se duplique en Firebase.
function sendPostToServer(dt) {
    var key = toFirebaseKey(dt.id);
    return fetch(FIREBASE_DB + '/post/' + key + '.json', {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        },
        body: JSON.stringify({
            id: key,
            title: dt.title,
            location: dt.location,
            image: '/src/images/sf-boat.jpg'
        })
    });
}

if (typeof module !== 'undefined') {
    module.exports = { toFirebaseKey: toFirebaseKey, postsToArray: postsToArray, POSTS_URL: POSTS_URL };
}
