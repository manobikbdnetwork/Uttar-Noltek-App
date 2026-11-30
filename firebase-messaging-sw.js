
importScripts(
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js"
);

// এখানে main.js-এর firebaseConfig-এর একই তথ্য বসাবে
firebase.initializeApp({
  apiKey: "তোমার_API_KEY",
  authDomain: "তোমার_PROJECT_ID.firebaseapp.com",
  projectId: "তোমার_PROJECT_ID",
  storageBucket: "তোমার_STORAGE_BUCKET",
  messagingSenderId: "তোমার_MESSAGING_SENDER_ID",
  appId: "তোমার_APP_ID"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title =
    payload.notification?.title || "উত্তর নলটেক সমাজ কল্যাণ সংগঠন";

  const options = {
    body: payload.notification?.body || "অ্যাপে নতুন আপডেট আছে।",
    icon: "/app-icon-192-white.png",
    badge: "/app-icon-192-white.png",
    data: {
      url: payload.data?.url || "/"
    }
  };

  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = event.notification.data?.url || "/";

  event.waitUntil(
    clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }

      return clients.openWindow(url);
    })
  );
});
