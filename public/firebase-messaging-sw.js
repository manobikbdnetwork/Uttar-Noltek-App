
importScripts(
  "https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js"
);

importScripts(
  "https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js"
);

// উত্তর নলটেক সমাজ কল্যাণ সংগঠন
// Firebase project configuration
firebase.initializeApp({
  apiKey: "AIzaSyDNArRlUHA3aYrPDqcBHKh2LDiiqGME4c0",
  authDomain: "uttar-noltek-social-welfare.firebaseapp.com",
  projectId: "uttar-noltek-social-welfare",
  storageBucket: "uttar-noltek-social-welfare.firebasestorage.app",
  messagingSenderId: "585478086860",
  appId: "1:585478086860:web:e2f957ce60d2f5e59b6269",
  measurementId: "G-ZDW79LHH89"
});

const messaging = firebase.messaging();

// অ্যাপ বন্ধ বা ব্যাকগ্রাউন্ডে থাকলে Push Notification
messaging.onBackgroundMessage((payload) => {
  const title =
    payload.notification?.title ||
    "উত্তর নলটেক সমাজ কল্যাণ সংগঠন";

  const options = {
    body:
      payload.notification?.body ||
      "অ্যাপে নতুন আপডেট আছে।",

    icon: "/app-icon-192-white.png",
    badge: "/app-icon-192-white.png",

    data: {
      url: payload.data?.url || "/"
    }
  };

  return self.registration.showNotification(
    title,
    options
  );
});

// নোটিফিকেশনে চাপ দিলে অ্যাপ খুলবে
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
