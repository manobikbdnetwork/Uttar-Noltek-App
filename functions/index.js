
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();

const db = getFirestore();

async function notifyAdmins(title, body) {
  const adminsSnapshot = await db
    .collection("users")
    .where("role", "==", "admin")
    .where("status", "==", "approved")
    .get();

  const tokens = [];

  for (const adminDoc of adminsSnapshot.docs) {
    const tokenDoc = await db
      .collection("notificationTokens")
      .doc(adminDoc.id)
      .get();

    if (tokenDoc.exists) {
      const data = tokenDoc.data();

      if (data.status === "active" && data.token) {
        tokens.push(data.token);
      }
    }
  }

  if (tokens.length === 0) {
    console.log("কোনো সক্রিয় অ্যাডমিন নোটিফিকেশন টোকেন পাওয়া যায়নি");
    return;
  }

  const message = {
    tokens,
    notification: {
      title,
      body,
    },
    webpush: {
      headers: {
        Urgency: "high",
      },
      notification: {
        icon: "https://uttar-noltek-app.vercel.app/logo.png",
        badge: "https://uttar-noltek-app.vercel.app/logo.png",
        requireInteraction: true,
      },
      fcmOptions: {
        link: "https://uttar-noltek-app.vercel.app/",
      },
    },
  };

  const result = await getMessaging().sendEachForMulticast(message);

  console.log(
    `নোটিফিকেশন পাঠানো হয়েছে: ${result.successCount}, ব্যর্থ: ${result.failureCount}`
  );
}

exports.newMemberApplication = onDocumentCreated(
  "users/{uid}",
  async (event) => {
    const user = event.data.data();

    if (!user) return;
    if (user.role === "admin") return;
    if (user.status !== "pending") return;

    const name = user.name || user.fullName || "নতুন সদস্য";

    await notifyAdmins(
      "নতুন সদস্য আবেদন",
      `${name} সংগঠনের সদস্য হওয়ার আবেদন করেছেন।`
    );
  }
);

exports.newPaymentApplication = onDocumentCreated(
  "paymentApplications/{applicationId}",
  async (event) => {
    const payment = event.data.data();

    if (!payment) return;
    if (payment.status !== "pending") return;

    const name = payment.memberName || "একজন সদস্য";
    const amount = payment.amount || 0;

    await notifyAdmins(
      "নতুন চাঁদা/পেমেন্ট আবেদন",
      `${name} ${amount} টাকা জমার আবেদন করেছেন।`
    );
  }
);

