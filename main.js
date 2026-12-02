import './style.css';
import { auth, db, storage } from './firebase.js';
import { getApp } from 'firebase/app';

import {
  getMessaging,
  getToken,
  onMessage,
  isSupported
} from 'firebase/messaging';

import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut
} from 'firebase/auth';

import {
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  collection,
  where,
  getDocs,
  runTransaction,
  orderBy,
  limit,
  addDoc,
  serverTimestamp,
  updateDoc,
  deleteDoc,
  query
} from 'firebase/firestore';

import {
  ref,
  uploadBytesResumable,
  getDownloadURL
} from 'firebase/storage';
const messaging = getMessaging();
let foregroundPushBound = false;
 'BArdeKI1sH3UdAmDELbQtfmZDCxReA3FTbwhBAvp8mKI1zmVycViP-GtS6svkiNJ8MP3wSaW33NTvVI8hRX_exo';
const $ = s => document.querySelector(s);

let confirmation = null;
let recaptcha = null;
let otpSending = false;
let currentUser = null;
let profile = null;
let editingTermId = null;
let editingConstitutionId = null;
let constitutionStatus = 'draft';

const app = $('#app');
const LOGO_URL = '/logo.png';

const contact = {
  phone: '+8801602267423',
  email: 'uttarnoltek.sks.official2026@gmail.com',
  facebook: 'https://www.facebook.com/share/151EhhMPwC7/'
};


const FCM_VAPID_KEY =
  'BArdeKI1sH3UdAmDELbQtfmZDCxReA3FTbwhBAvp8mKI1zmVycViP-GtS6svkiNJ8MP3wSaW33NTvVI8hRX_exo';

let pushMessageListenerReady = false;

async function enablePushNotifications(user) {
  if (!user) return;

  try {
    if (!('Notification' in window)) {
      console.warn('Notification এই browser-এ সমর্থিত নয়।');
      return;
    }

    if (!('serviceWorker' in navigator)) {
      console.warn('Service Worker সমর্থিত নয়।');
      return;
    }

    const supported = await isSupported();

    if (!supported) {
      console.warn('Firebase Messaging সমর্থিত নয়।');
      return;
    }

    if (Notification.permission === 'denied') {
      console.warn('Notification permission বন্ধ করা আছে।');
      return;
    }

    let permission = Notification.permission;

    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }

    if (permission !== 'granted') return;

    const registration =
      await navigator.serviceWorker.register(
        '/firebase-messaging-sw.js'
      );

    await navigator.serviceWorker.ready;

    const messaging = getMessaging(getApp());

    const token = await getToken(messaging, {
      vapidKey: FCM_VAPID_KEY,
      serviceWorkerRegistration: registration
    });

    if (!token) {
      console.warn('FCM token পাওয়া যায়নি।');
      return;
    }

    await setDoc(
      doc(db, 'notificationTokens', user.uid),
      {
        uid: user.uid,
        token: token,
        status: 'active',
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    if (!pushMessageListenerReady) {
      pushMessageListenerReady = true;

      onMessage(messaging, async payload => {
        const title =
          payload.notification?.title ||
          'উত্তর নলটেক সমাজ কল্যাণ সংগঠন';

        const body =
          payload.notification?.body ||
          'অ্যাপে নতুন আপডেট আছে।';

        const sw = await navigator.serviceWorker.ready;

        await sw.showNotification(title, {
          body,
          icon: '/app-icon-192-white.png',
          badge: '/app-icon-192-white.png',
          data: {
            url: payload.data?.url || '/'
          }
        });
      });
    }

    console.log('FCM token saved successfully.');

  } catch (error) {
    console.error('PUSH NOTIFICATION ERROR:', error);
  }
}


/* COMMON HELPERS */

function escapeHTML(value = '') {
  return String(value)
    .replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[c]);
}

function esc(value = '') {
  return escapeHTML(value);
}

function dateText(value) {
  if (!value) return 'তথ্য নেই';

  let date;

  try {
    date = value.toDate
      ? value.toDate()
      : new Date(value);
  } catch (error) {
    return 'তথ্য নেই';
  }

  if (!(date instanceof Date) || isNaN(date.getTime())) {
    return 'তথ্য নেই';
  }

  return date.toLocaleDateString('bn-BD');
}
function formatMemberNumber(value, fallback = '') {
  const raw = String(value ?? '').trim();

  if (!raw) return fallback;

  if (/^\d+$/.test(raw)) {
    return String(Number(raw)).padStart(3, '0');
  }

  return raw;
}

function logoHTML() {
  return `<img class="brandmark" src="${LOGO_URL}" alt="সংগঠনের লোগো">`;
}

function formatPhone(value) {
  let p = value.replace(/[\s-]/g, '');

  if (/^01\d{9}$/.test(p)) return '+88' + p;
  if (/^05\d{8}$/.test(p)) return '+966' + p.slice(1);
  if (/^5\d{8}$/.test(p)) return '+966' + p;

  if (/^\+8801\d{9}$/.test(p) || /^\+9665\d{8}$/.test(p)) {
    return p;
  }

  throw new Error('সঠিক বাংলাদেশি অথবা সৌদি মোবাইল নম্বর দিন।');
}
function footer() {
  return `
    <footer class="organization-footer">
      <div>মানবতার সেবায়</div>
      <div>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</div>
    </footer>
  `;
}

function money(amount) {
  return '৳ ' + Number(amount || 0).toLocaleString('bn-BD');
}

function sortByOrder(items) {
  return [...items].sort((a, b) =>
    Number(a.sortOrder ?? 9999) - Number(b.sortOrder ?? 9999)
  );
}

async function getList(name, filters = []) {
  let q = collection(db, name);

  if (filters.length) {
    q = query(q, ...filters);
  }

  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/* HEADER AND MENU */

function baseHeader() {
  return `
    <header class="app-header">
      <button class="menu-toggle" id="menuToggle"
        type="button" aria-label="মেনু খুলুন"
        aria-expanded="false">☰</button>
      ${logoHTML()}
      <div class="brand-title">
        <b>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</b>
        <small>একতাই শক্তি · Unity is Strength</small>
      </div>
      <button class="ghost" id="logout" type="button">লগআউট</button>
    </header>`;
}

function menuDrawer(items) {
  return `
    <div class="drawer-backdrop" id="drawerBackdrop"></div>
    <aside class="side-drawer" id="sideDrawer">
      <div class="drawer-heading">
        <span>☰ মেনু</span>
        <button id="closeDrawer" type="button" aria-label="বন্ধ করুন">✕</button>
      </div>

      <div class="drawer-brand">
        ${logoHTML()}
        <b>উত্তর নলটেক</b>
        <strong>সমাজ কল্যাণ সংগঠন</strong>
        <small>একতাই শক্তি · Unity is Strength</small>
        <span class="drawer-decoration">✦ মানবতার সেবায় ✦</span>
      </div>

      <div class="drawer-links">
        ${items.map(item => `
          <button class="drawer-link" type="button"
            data-page-link="${escapeHTML(item.id)}">
            <span class="drawer-icon">${item.icon}</span>
            <span>${escapeHTML(item.label)}</span>
            <span class="drawer-arrow">›</span>
          </button>
        `).join('')}
      </div>

      <div class="drawer-footer">মানবতার সেবায় · উত্তর নলটেক</div>
    </aside>`;
}

function bindLogout() {
  const button = $('#logout');
  if (!button) return;

  button.onclick = async () => {
    try {
      button.disabled = true;

      await signOut(auth);

      loginView();
    } catch (error) {
      console.error('LOGOUT ERROR:', error);
      alert('লগআউট করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      button.disabled = false;
    }
  };
}


function contactHTML() {
  return `
    <section class="panel un-contact">
      <style>
        .un-contact{padding:0!important;overflow:hidden;background:#f7fbf9!important;border:0!important;box-shadow:none!important;color:#173b32}
        .un-contact *{box-sizing:border-box}
        .uc-hero{padding:22px 18px 24px;background:linear-gradient(135deg,#064b36,#087653 68%,#0a8a67);color:#fff;border:1px solid #d4af37;border-radius:0 0 22px 22px;box-shadow:0 7px 18px rgba(6,75,54,.18)}
        .uc-brand{display:flex;align-items:center;gap:12px;margin-bottom:18px}
        .uc-brand img{width:56px;height:56px;object-fit:contain;padding:4px;background:#fff;border:2px solid #d4af37;border-radius:50%;flex-shrink:0}
        .uc-brand strong{display:block;font-size:16px;line-height:1.45;color:#fff}
        .uc-brand small{display:block;margin-top:4px;color:#ffe7a5;font-size:12px}
        .uc-tag{display:inline-block;padding:6px 11px;margin-bottom:10px;border-radius:24px;background:#b87912;color:#fff7db;font-size:12px;font-weight:750}
        .uc-hero h2{margin:0 0 8px;color:#fff;font-size:23px;line-height:1.5;font-weight:800}
        .uc-hero p{margin:0;color:#e8fff4;font-size:13px;line-height:1.85}
        .uc-content{padding:16px 14px 20px}
        .uc-section{padding:17px;margin:15px 0;background:#fff;border:1px solid #e5eee8;border-radius:20px;box-shadow:0 6px 18px rgba(20,65,45,.06)}
        .uc-title{display:flex;align-items:center;gap:9px;margin:0 0 15px;color:#075b43;font-size:18px;font-weight:800}
        .uc-title:before{content:"";width:5px;height:25px;flex:0 0 5px;border-radius:8px;background:#d4af37}
        .uc-contact-card{display:flex;align-items:flex-start;gap:12px;padding:15px;margin:11px 0;border:1px solid #e7eee9;border-radius:17px;background:#fff;color:#173b32;text-decoration:none!important;box-shadow:0 4px 12px rgba(20,65,45,.045)}
        .uc-icon{width:46px;height:46px;display:flex;align-items:center;justify-content:center;flex:0 0 46px;border-radius:14px;background:#e2f7ed;color:#087653;font-size:23px}
        .uc-info{min-width:0;flex:1}
        .uc-info strong{display:block;margin:1px 0 5px;color:#174d3c;font-size:15px;font-weight:800;line-height:1.5}
        .uc-info p{margin:0;color:#718078;font-size:13px;line-height:1.8;overflow-wrap:anywhere}
        .uc-buttons{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
        .uc-btn{display:inline-flex;align-items:center;justify-content:center;min-height:34px;padding:7px 12px;border:0;border-radius:10px;background:#087653;color:#fff!important;font-size:12px;font-weight:750;text-decoration:none!important;cursor:pointer}
        .uc-btn.light{background:#eef3f0;color:#344b42!important}
        .uc-facebook{background:linear-gradient(135deg,#075b43,#087653);border:1px solid #d4af37;color:#fff}
        .uc-facebook .uc-icon{background:#fff;color:#087653;font-size:26px;font-weight:900}
        .uc-facebook .uc-info strong,.uc-facebook .uc-info p{color:#fff}
        .uc-facebook .uc-btn{background:#fff;color:#075b43!important}
        .uc-form label{display:block;margin:12px 0 6px;color:#36564a;font-size:13px;font-weight:700}
        .uc-form input,.uc-form textarea{display:block;width:100%;min-height:48px;padding:12px;border:1px solid #dbe5df;border-radius:13px;background:#fff;color:#173b32;font:inherit;font-size:14px;outline-color:#087653}
        .uc-form textarea{min-height:110px;resize:vertical}
        .uc-form .uc-submit{width:100%;min-height:47px;margin-top:14px;border:0;border-radius:13px;background:linear-gradient(135deg,#075b43,#087653);color:#fff;font:inherit;font-size:15px;font-weight:800;cursor:pointer}
        .uc-bottom{padding:18px 14px;text-align:center;color:#fff;background:linear-gradient(135deg,#064b36,#087653);border-top:2px solid #d4af37}
        .uc-bottom img{width:35px;height:35px;object-fit:contain;padding:3px;vertical-align:middle;margin-right:7px;background:#fff;border-radius:50%}
        .uc-bottom strong{font-size:13px}
        .uc-bottom p{margin:8px 0 0;color:#e2f4eb;font-size:12px;line-height:1.8}
      </style>

      <header class="uc-hero">
        <div class="uc-brand">
          <img src="/logo.png" alt="সংগঠনের লোগো">
          <div>
            <strong>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</strong>
            <small>🟡 একতাই শক্তি · প্রতিষ্ঠিত: ২০২৬</small>
          </div>
        </div>
        <span class="uc-tag">♟ যোগাযোগ ও অফিসিয়াল ঠিকানা</span>
        <h2>যোগাযোগ করুন</h2>
        <p>যেকোনো পরামর্শ, রক্তের প্রয়োজনে বা তথ্যের জন্য আমাদের সঙ্গে যোগাযোগ করুন। মানবতার সেবায় আমরা আপনার পাশে।</p>
      </header>

      <div class="uc-content">
        <section class="uc-section">
          <h3 class="uc-title">যোগাযোগের তথ্য</h3>

          <div class="uc-contact-card">
            <span class="uc-icon">📍</span>
            <div class="uc-info">
              <strong>প্রধান কার্যালয়ের ঠিকানা</strong>
              <p>উত্তর নলটেক, ইউনিয়ন: বাঘড়া,<br>থানা: শ্রীনগর, জেলা: মুন্সীগঞ্জ।</p>
              <div class="uc-buttons">
                <a class="uc-btn" href="https://maps.app.goo.gl/rHguDCtNHuVFd7p29?g_st=ac" target="_blank" rel="noopener noreferrer">📍 ম্যাপে দেখুন</a>
                <button class="uc-btn light" type="button" data-copy-contact="উত্তর নলটেক, বাঘড়া, শ্রীনগর, মুন্সীগঞ্জ">▣ কপি</button>
              </div>
            </div>
          </div>

          <div class="uc-contact-card">
            <span class="uc-icon">📞</span>
            <div class="uc-info">
              <strong>হটলাইন ও মোবাইল নম্বর</strong>
              <p>+8801602267423</p>
              <div class="uc-buttons">
                <a class="uc-btn" href="tel:+8801602267423">☎ সরাসরি কল</a>
                <button class="uc-btn light" type="button" data-copy-contact="+8801602267423">▣ কপি</button>
              </div>
            </div>
          </div>

          <div class="uc-contact-card">
            <span class="uc-icon">✉️</span>
            <div class="uc-info">
              <strong>অফিসিয়াল ইমেইল</strong>
              <p>uttarnoltek.sks.official2026@gmail.com</p>
              <div class="uc-buttons">
                <a class="uc-btn" href="mailto:uttarnoltek.sks.official2026@gmail.com">➤ ইমেইল পাঠান</a>
                <button class="uc-btn light" type="button" data-copy-contact="uttarnoltek.sks.official2026@gmail.com">▣ কপি</button>
              </div>
            </div>
          </div>

          <a class="uc-contact-card uc-facebook" href="https://www.facebook.com/share/151EhhMPwC7/" target="_blank" rel="noopener noreferrer">
            <span class="uc-icon">f</span>
            <div class="uc-info">
              <strong>অফিসিয়াল ফেসবুক পেজ</strong>
              <p>আমাদের সকল কার্যক্রমের লাইভ আপডেট ও ছবি দেখতে যুক্ত থাকুন।</p>
              <div class="uc-buttons"><span class="uc-btn">ফেসবুক পেজ ভিজিট করুন ↗</span></div>
            </div>
          </a>
        </section>

        <section class="uc-section">
          <h3 class="uc-title">সরাসরি বার্তা বা পরামর্শ পাঠান</h3>
          <form class="uc-form" id="organizationContactForm">
            <label for="ucContactName">আপনার নাম</label>
            <input id="ucContactName" name="name" type="text" placeholder="আপনার নাম" required>

            <label for="ucContactPhone">মোবাইল নম্বর</label>
            <input id="ucContactPhone" name="phone" type="tel" placeholder="মোবাইল নম্বর" required>

            <label for="ucContactMessage">আপনার মতামত, পরামর্শ বা জরুরি প্রয়োজনের কথা লিখুন</label>
            <textarea id="ucContactMessage" name="message" placeholder="আপনার বার্তা লিখুন..." required></textarea>

            <button class="uc-submit" type="submit">✉ বার্তা ইমেইলে পাঠান</button>
            <p style="margin:9px 0 0;color:#78877f;font-size:12px;line-height:1.7">বার্তা পাঠালে আপনার ইমেইল অ্যাপ খুলবে। সেখানে পাঠানো নিশ্চিত করুন।</p>
          </form>
        </section>
      </div>

      <footer class="uc-bottom">
        <img src="/logo.png" alt="সংগঠনের লোগো">
        <strong>উত্তর নলটেক সমাজ কল্যাণ সংগঠন · একতাই শক্তি</strong>
        <p>উত্তর নলটেক, বাঘড়া, থানা: শ্রীনগর, মুন্সীগঞ্জ<br>ফোন: +8801602267423</p>
      </footer>
    </section>
  `;
}

function bindContactPage() {
  document.querySelectorAll('[data-copy-contact]').forEach(button => {
    if (button.dataset.copyBound === '1') return;
    button.dataset.copyBound = '1';

    button.addEventListener('click', async () => {
      const value = button.dataset.copyContact || '';
      if (!value) return;

      try {
        await navigator.clipboard.writeText(value);
        const oldText = button.textContent;
        button.textContent = '✓ কপি হয়েছে';
        setTimeout(() => {
          button.textContent = oldText;
        }, 1800);
      } catch (error) {
        window.prompt('কপি করার জন্য নির্বাচন করুন:', value);
      }
    });
  });

  const form = document.getElementById('organizationContactForm');

  if (form && form.dataset.bound !== '1') {
    form.dataset.bound = '1';

    form.addEventListener('submit', event => {
      event.preventDefault();

      const name = document.getElementById('ucContactName').value.trim();
      const phone = document.getElementById('ucContactPhone').value.trim();
      const message = document.getElementById('ucContactMessage').value.trim();

      if (!name || !phone || !message) {
        alert('সব তথ্য পূরণ করুন।');
        return;
      }

      const subject = encodeURIComponent('সংগঠনের যোগাযোগ ফর্ম - ' + name);
      const body = encodeURIComponent(
        'নাম: ' + name + '\nমোবাইল: ' + phone + '\n\nবার্তা:\n' + message
      );

      window.location.href =
        'mailto:uttarnoltek.sks.official2026@gmail.com?subject=' +
        subject + '&body=' + body;
    });
  }
}


/* LOGIN */

   
function loginView() {
  app.innerHTML = `
    <style>
      .welcome-screen {
        min-height: 100vh;
        min-height: 100svh;
        box-sizing: border-box;
        position: relative;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 55px 22px 28px;
        color: white;
        text-align: center;
        font-family: system-ui, sans-serif;
        background: linear-gradient(135deg, #079b58, #0786bd);
      }

      .welcome-screen * {
        box-sizing: border-box;
      }

      .welcome-screen [hidden] {
        display: none !important;
      }

      .village-backdrop {
        position: absolute;
        inset: 0;
        background:
          linear-gradient(
            to bottom,
            rgba(0, 145, 125, .18),
            rgba(0, 80, 75, .25)
          ),
          url('/village.jpg') center center / cover no-repeat;
        opacity: .65;
        filter: blur(1px);
        transform: scale(1.02);
        pointer-events: none;
      }

      .welcome-screen::before {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(
          to bottom,
          rgba(0, 100, 70, .08),
          transparent 45%,
          rgba(0, 60, 55, .16)
        );
        pointer-events: none;
      }

      .welcome-logo,
      .welcome-content,
      .welcome-buttons,
      .welcome-form,
      .welcome-back {
        position: relative;
        z-index: 1;
      }

      .welcome-logo {
        width: 112px;
        height: 112px;
        border-radius: 26px;
        background: white;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 8px;
        margin: 0 auto 38px;
        box-shadow: 0 8px 24px rgba(0, 45, 35, .18);
      }

      .welcome-logo img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      .welcome-content {
        width: 100%;
        max-width: 520px;
      }

      .welcome-eyebrow {
        font-size: 15px;
        font-weight: 700;
        letter-spacing: 8px;
        margin-bottom: 22px;
        color: #e7fff6;
      }

      .welcome-content h1 {
        font-size: clamp(48px, 13vw, 76px);
        line-height: 1.25;
        margin: 0;
        font-weight: 800;
        color: #fff;
        text-shadow: 0 2px 8px rgba(0, 50, 40, .12);
      }

      .welcome-underline {
        width: 58%;
        max-width: 300px;
        height: 5px;
        border-radius: 50%;
        margin: 4px auto 26px;
        background: #a8ed45;
        transform: rotate(-2deg);
      }

      .welcome-content p {
        font-size: 17px;
        line-height: 1.8;
        margin: 0 auto;
        color: #fff;
        text-shadow: 0 1px 5px rgba(0, 45, 40, .25);
      }

      .welcome-buttons {
        width: 100%;
        max-width: 520px;
        margin-top: auto;
        padding-top: 36px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .welcome-buttons button {
        width: 100%;
        min-height: 70px;
        border: 0;
        border-radius: 50px;
        font-size: 23px;
        font-weight: 750;
        cursor: pointer;
        box-shadow: 0 5px 16px rgba(0, 45, 40, .18);
      }

      .welcome-login {
        background: #fff;
        color: #07875a;
      }

      .welcome-register {
        background: #20b6f2;
        color: #fff;
      }

      .welcome-form {
        width: 100%;
        max-width: 520px;
        margin-top: 24px;
        padding: 22px;
        border-radius: 24px;
        background: rgba(255, 255, 255, .96);
        color: #163d35;
        text-align: left;
        box-shadow: 0 8px 25px rgba(0, 40, 35, .18);
      }

      .welcome-form h2 {
        margin: 0 0 16px;
        text-align: center;
        font-size: 21px;
      }

      .welcome-form label {
        display: block;
        margin: 12px 0 6px;
        font-size: 14px;
        font-weight: 650;
      }

      .welcome-form input,
      .welcome-form select,
      .welcome-form textarea {
        width: 100%;
        min-height: 48px;
        border: 1px solid #d5e5df;
        border-radius: 12px;
        padding: 12px;
        font-size: 16px;
        background: #fff;
        color: #173c35;
        outline-color: #079b75;
      }

      .welcome-form textarea {
        min-height: 72px;
        resize: vertical;
      }

      .welcome-form button {
        width: 100%;
        min-height: 50px;
        border: 0;
        border-radius: 14px;
        margin-top: 14px;
        font-size: 16px;
        font-weight: 700;
        cursor: pointer;
      }

      .welcome-form .primary {
        background: #07875a;
        color: white;
      }

      .welcome-form .secondary {
        background: #eaf6f1;
        color: #087a56;
      }

      .welcome-message {
        color: #b42318;
        text-align: center;
        font-size: 14px;
        margin: 12px 0 0;
      }

      .welcome-back {
        border: 0;
        background: transparent;
        color: white;
        font-size: 16px;
        font-weight: 650;
        margin-top: 18px;
        padding: 10px 18px;
        cursor: pointer;
      }

      @media (max-height: 760px) {
        .welcome-screen {
          padding-top: 28px;
        }

        .welcome-logo {
          width: 86px;
          height: 86px;
          margin-bottom: 24px;
        }

        .welcome-buttons button {
          min-height: 58px;
        }
      }
    </style>

    <main class="welcome-screen">
      <div class="village-backdrop"></div>

      <div class="welcome-logo">
        ${logoHTML()}
      </div>

      <section class="welcome-content" id="welcomeContent">
        <div class="welcome-eyebrow">WELCOME</div>
        <h1>স্বাগতম</h1>
        <div class="welcome-underline"></div>
        <p>
          আমাদের উত্তর নলটেক সমাজ কল্যাণ সংগঠনের সদস্য
          প্ল্যাটফর্মে আপনাকে স্বাগতম।
        </p>
      </section>

      <div class="welcome-buttons" id="welcomeChoices">
        <button class="welcome-login" id="showLogin">Log In</button>
        <button class="welcome-register" id="showRegister">Register</button>
      </div>

      <section class="welcome-form" id="welcomeForm" hidden>
        <div id="authCredentials" hidden>
          <label for="email">Gmail / ইমেইল</label>
          <input id="email" type="email" placeholder="আপনার ইমেইল" autocomplete="email">

          <label for="password">পাসওয়ার্ড</label>
          <input id="password" type="password" placeholder="পাসওয়ার্ড" autocomplete="current-password">
        </div>

        <div id="loginActions" hidden>
          <button class="primary" id="sendOtp">লগইন করুন</button>
          <button class="secondary" id="verifyOtp">পাসওয়ার্ড ভুলে গেছেন?</button>
        </div>

        <div id="registrationFields" hidden>
          <h2>নতুন সদস্য নিবন্ধন</h2>

          <label for="fullName">সম্পূর্ণ নাম</label>
          <input id="fullName" type="text" placeholder="আপনার নাম" autocomplete="name">

          <label for="memberPhone">মোবাইল নম্বর</label>
          <input id="memberPhone" type="tel" placeholder="মোবাইল নম্বর" autocomplete="tel">

          <label for="memberAddress">ঠিকানা</label>
          <textarea id="memberAddress" placeholder="গ্রাম, ইউনিয়ন, উপজেলা"></textarea>

          <label for="bloodGroup">রক্তের গ্রুপ</label>
          <select id="bloodGroup">
            <option value="">রক্তের গ্রুপ নির্বাচন করুন</option>
            <option>A+</option><option>A-</option>
            <option>B+</option><option>B-</option>
            <option>AB+</option><option>AB-</option>
            <option>O+</option><option>O-</option>
          </select>

          <label for="memberOccupation">পেশা (ঐচ্ছিক)</label>
          <input id="memberOccupation" type="text" placeholder="আপনার পেশা">

          <button class="primary" id="registerMember">
            নতুন সদস্য অ্যাকাউন্ট খুলুন
          </button>
        </div>

        <p id="message" class="welcome-message"></p>
      </section>

      <button class="welcome-back" id="backToChoices" hidden>
        ← ফিরে যান
      </button>
    </main>
  `;

  const choices = $('#welcomeChoices');
  const form = $('#welcomeForm');
  const credentials = $('#authCredentials');
  const loginActions = $('#loginActions');
  const registrationFields = $('#registrationFields');
  const backButton = $('#backToChoices');
  const message = $('#message');

  function openForm(type) {
    choices.hidden = true;
    form.hidden = false;
    backButton.hidden = false;
    credentials.hidden = false;
    message.textContent = '';

    if (type === 'login') {
      loginActions.hidden = false;
      registrationFields.hidden = true;
    } else {
      loginActions.hidden = true;
      registrationFields.hidden = false;
    }
  }

  $('#showLogin').onclick = () => openForm('login');
  $('#showRegister').onclick = () => openForm('register');

  backButton.onclick = () => {
    choices.hidden = false;
    form.hidden = true;
    backButton.hidden = true;
    message.textContent = '';
  };

  $('#sendOtp').onclick = login;
  $('#verifyOtp').onclick = verifyOtp;
  $('#registerMember').onclick = registerMember;
}
  
async function verifyOtp() {
  const message = $('#message');
  const button = $('#verifyOtp');

  const email = $('#email').value.trim();

  if (!email) {
    message.textContent = 'পাসওয়ার্ড রিসেট করতে ইমেইল লিখুন।';
    return;
  }

  button.disabled = true;
  message.textContent = 'পাসওয়ার্ড রিসেটের ইমেইল পাঠানো হচ্ছে...';

  try {
    await sendPasswordResetEmail(auth, email);
    message.textContent =
      'পাসওয়ার্ড রিসেটের লিংক আপনার ইমেইলে পাঠানো হয়েছে।';
  } catch (error) {
    console.error('PASSWORD RESET ERROR:', error);

    const errors = {
      'auth/invalid-email': 'সঠিক ইমেইল লিখুন।',
      'auth/user-not-found': 'এই ইমেইলে কোনো অ্যাকাউন্ট নেই।',
      'auth/network-request-failed': 'ইন্টারনেট সংযোগ পরীক্ষা করুন।'
    };

    message.textContent =
      errors[error.code] ||
      error.message ||
      'রিসেট ইমেইল পাঠানো যায়নি।';
  } finally {
    button.disabled = false;
  }
}

/* AUTH */


async function loadUser(user) {
  currentUser = user;

  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDocFromServer(userRef);

    if (!snap.exists()) {
      await setDoc(userRef, {
        email: user.email || '',
        phone: user.phoneNumber || '',
        status: 'pending',
        role: 'member',
        createdAt: serverTimestamp()
      });

      profile = {
        email: user.email || '',
        status: 'pending',
        role: 'member'
      };
    } else {
  profile = snap.data();

  if (!profile.createdAt) {
    try {
      const publicMemberSnap = await getDoc(
        doc(db, 'publicMembers', user.uid)
      );

      const publicMemberData = publicMemberSnap.exists()
        ? publicMemberSnap.data()
        : {};

      profile.createdAt =
        profile.joinDate ||
        profile.joiningDate ||
        publicMemberData.createdAt ||
        publicMemberData.joinDate ||
        publicMemberData.joiningDate ||
        null;

    } catch (dateError) {
      console.warn('JOIN DATE LOAD ERROR:', dateError);

      profile.createdAt =
        profile.joinDate ||
        profile.joiningDate ||
        null;
    }
  }
    }

    if (profile.status === 'pending') return pendingView();
    if (profile.status === 'rejected') return rejectedView();
    if (profile.status !== 'approved') return pendingView();
    
    enablePushNotifications(user).catch(error => {
  console.error('Notification permission error:', error);
});
    
    // Firestore থেকে সদস্যের প্রোফাইল ছবি লোড
    const photoSnap = await getDoc(
      doc(db, 'memberPhotos', user.uid)
    );

    if (photoSnap.exists()) {
      const photoData = photoSnap.data().photoData;

      if (photoData) {
        profile.photoURL = photoData;
      }
    }

    if (profile.role === 'admin') return adminView();

    return memberView();

  } catch (error) {
    console.error('LOAD USER ERROR:', error);

    app.innerHTML = `
      <main class="app-main">
        <h2>তথ্য লোড করা যায়নি</h2>
        <p>${escapeHTML(error.message)}</p>
        <button onclick="location.reload()">আবার চেষ্টা করুন</button>
      </main>
    `;
  }
}

function pendingView() {
  app.innerHTML = baseHeader() + `
    <main>
      <section class="panel center">
        <h2 class="heading-orange">আবেদন জমা হয়েছে</h2>
        <p>আপনার সদস্য আবেদন অ্যাডমিনের অনুমোদনের অপেক্ষায় রয়েছে।</p>
        <span class="status">অনুমোদনের অপেক্ষায়</span>
      </section>
    </main>
    ${footer()}`;

  bindLogout();
}

function rejectedView() {
  app.innerHTML = baseHeader() + `
    <main>
      <section class="panel center">
        <h2 class="heading-red">আবেদন অনুমোদিত হয়নি</h2>
        <p>বিস্তারিত জানতে সংগঠনের অ্যাডমিনের সঙ্গে যোগাযোগ করুন।</p>
      </section>
    </main>
    ${footer()}`;

  bindLogout();
}

/* NAVIGATION */

function setupNavigation() {
  const navButtons = document.querySelectorAll('[data-page-link]');

  function closeMenu() {
    $('#sideDrawer')?.classList.remove('open');
    $('#drawerBackdrop')?.classList.remove('show');
    $('#menuToggle')?.setAttribute('aria-expanded', 'false');
  }

  function openPage(page) {
    document.querySelectorAll('[data-page]').forEach(section => {
      section.hidden = section.dataset.page !== page;
    });

    navButtons.forEach(button => {
      button.classList.toggle('active', button.dataset.pageLink === page);
    });

    closeMenu();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navButtons.forEach(button => {
    button.onclick = () => openPage(button.dataset.pageLink);
  });

  const toggle = $('#menuToggle');
  const drawer = $('#sideDrawer');
  const backdrop = $('#drawerBackdrop');
  const close = $('#closeDrawer');

  if (toggle) {
    toggle.onclick = () => {
      const isOpen = drawer?.classList.toggle('open');
      backdrop?.classList.toggle('show', Boolean(isOpen));
      toggle.setAttribute('aria-expanded', String(Boolean(isOpen)));
    };
  }

  if (close) close.onclick = closeMenu;
  if (backdrop) backdrop.onclick = closeMenu;

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu();
  });

  const first = document.querySelector('.bottom-nav [data-page-link]');
  if (first) openPage(first.dataset.pageLink);
}

function bottomNavigation(items) {
  return `<nav class="bottom-nav">
    ${items.map((item, index) => `
      <button class="nav-item ${index === 0 ? 'active' : ''}"
        data-page-link="${escapeHTML(item.id)}" type="button">
        <span class="nav-icon">${item.icon}</span>
        <span>${escapeHTML(item.label)}</span>
      </button>`).join('')}
  </nav>`;
}

/* DEFAULT RULES */

function defaultRules() {
  return [
    {
      title: '১. সদস্যপদ',
      body: 'সংগঠনের উদ্দেশ্য ও আদর্শের প্রতি শ্রদ্ধাশীল হতে হবে। সঠিক তথ্য দিয়ে সদস্যপদের আবেদন করতে হবে। অ্যাডমিনের অনুমোদনের পর সদস্যপদ কার্যকর হবে।'
    },
    {
      title: '২. মাসিক চাঁদা',
      body: 'প্রত্যেক সদস্যকে সাধারণ সভায় নির্ধারিত মাসিক চাঁদা প্রদান করতে হবে। জমা দেওয়ার পর ডিজিটাল রশিদ সংগ্রহ করতে হবে।'
    },
    {
      title: '৩. আর্থিক স্বচ্ছতা',
      body: 'সংগঠনের সব আয় ও ব্যয়ের হিসাব সংরক্ষণ করতে হবে। সংগঠনের অর্থ ব্যক্তিগত কাজে ব্যবহার করা যাবে না।'
    },
    {
      title: '৪. সদস্যদের দায়িত্ব',
      body: 'সংগঠনের সভা ও সামাজিক কার্যক্রমে অংশগ্রহণ করতে হবে। অন্য সদস্যদের সঙ্গে সম্মানজনক আচরণ করতে হবে।'
    },
    {
      title: '৫. সভা ও সিদ্ধান্ত',
      body: 'সংগঠনের সভায় গৃহীত সিদ্ধান্ত মেনে চলতে হবে। গুরুত্বপূর্ণ সিদ্ধান্ত অনুমোদিত কর্তৃপক্ষের মাধ্যমে গ্রহণ করতে হবে।'
    },
    {
      title: '৬. শৃঙ্খলা',
      body: 'প্রতারণা, অসদাচরণ ও আর্থিক অনিয়ম গ্রহণযোগ্য হবে না। অভিযোগের ক্ষেত্রে আত্মপক্ষ সমর্থনের সুযোগ দিতে হবে।'
    },
    {
      title: '৭. সদস্যপদ স্থগিত বা বাতিল',
      body: 'গুরুতর নিয়মভঙ্গের ক্ষেত্রে তদন্ত ও আত্মপক্ষ সমর্থনের সুযোগ দেওয়ার পর কর্তৃপক্ষ ব্যবস্থা নিতে পারবে।'
    },
    {
      title: '৮. চূড়ান্ত বিধান',
      body: 'সংগঠনের কল্যাণে প্রয়োজন হলে সাধারণ সভার অনুমোদনে নিয়মাবলি সংশোধন করা যাবে।'
    }
  ];
}

function renderRules(rules) {
  if (!rules.length) rules = defaultRules();

  return rules.map(r => `
    <article class="noticeitem rule-card">
      <h3 class="rule-title">${escapeHTML(r.title)}</h3>
      <p>${escapeHTML(r.body)}</p>
    </article>`).join('');
}

async function loadMemberRules() {
  const box = $('#memberRules');
  if (!box) return;

  try {
    box.innerHTML = renderRules(await getList('rules'));
  } catch (error) {
    console.error(error);
    box.innerHTML = renderRules(defaultRules());
  }
}

/* DEFAULT CONSTITUTION */

function defaultConstitution() {
  return [
    {
      title: 'প্রথম অধ্যায় — নাম, পরিচয় ও কার্যালয়',
      body: `ধারা ১: সংগঠনের নাম হবে “উত্তর নলটেক সমাজ কল্যাণ সংগঠন”।
ধারা ২: সংগঠনটি অরাজনৈতিক, অলাভজনক, স্বেচ্ছাসেবী ও সমাজকল্যাণমূলক প্রতিষ্ঠান হিসেবে পরিচালিত হবে।
ধারা ৩: সংগঠনের প্রধান কার্যক্ষেত্র উত্তর নলটেক, বাঘড়া, শ্রীনগর, মুন্সীগঞ্জ।
ধারা ৪: সংগঠনের কার্যালয়ের ঠিকানা সাধারণ সভার সিদ্ধান্ত অনুযায়ী নির্ধারিত ও পরিবর্তিত হতে পারবে।
ধারা ৫: প্রযোজ্য হলে নিবন্ধন নম্বর ও নিবন্ধনের তারিখ: [প্রযোজ্য ক্ষেত্রে পূরণ করতে হবে]।`
    },
    {
      title: 'দ্বিতীয় অধ্যায় — লক্ষ্য ও উদ্দেশ্য',
      body: `ধারা ১: এলাকার দরিদ্র, অসহায়, অসুস্থ ও বিপদগ্রস্ত মানুষের পাশে দাঁড়ানো।
ধারা ২: দরিদ্র ও মেধাবী শিক্ষার্থীদের শিক্ষা সহায়তা প্রদান।
ধারা ৩: অসুস্থ ও অসচ্ছল মানুষের চিকিৎসা সহায়তায় উদ্যোগ গ্রহণ।
ধারা ৪: বন্যা, অগ্নিকাণ্ড, প্রাকৃতিক দুর্যোগ ও জরুরি পরিস্থিতিতে ত্রাণ সহায়তা প্রদান।
ধারা ৫: সামাজিক সম্প্রীতি, ঐক্য, মানবিকতা ও ভ্রাতৃত্ববোধ প্রতিষ্ঠা।
ধারা ৬: পরিবেশ সংরক্ষণ, পরিচ্ছন্নতা ও জনসচেতনতামূলক কার্যক্রম পরিচালনা।
ধারা ৭: এলাকার সামগ্রিক উন্নয়নে বৈধ ও জনকল্যাণমূলক উদ্যোগ গ্রহণ।`
    },
    {
      title: 'তৃতীয় অধ্যায় — সদস্যপদ',
      body: `ধারা ১: সংগঠনের লক্ষ্য ও উদ্দেশ্যের প্রতি শ্রদ্ধাশীল ব্যক্তি সদস্য হওয়ার আবেদন করতে পারবেন।
ধারা ২: আবেদনকারীকে নির্ধারিত আবেদনপত্রে সঠিক তথ্য প্রদান করতে হবে।
ধারা ৩: নির্ধারিত যাচাই ও অনুমোদনের পর সদস্যপদ কার্যকর হবে।
ধারা ৪: সদস্যের ধরন, যোগ্যতা, চাঁদা ও অন্যান্য শর্ত সাধারণ সভায় নির্ধারিত হবে।
ধারা ৫: সদস্যপদ স্বেচ্ছায় লিখিত আবেদনের মাধ্যমে ত্যাগ করা যাবে।
ধারা ৬: সদস্যপদের তথ্য সংগঠনের নথিতে সংরক্ষণ করতে হবে।`
    },
    {
      title: 'চতুর্থ অধ্যায় — সদস্যদের অধিকার',
      body: `ধারা ১: প্রত্যেক অনুমোদিত সদস্য সংগঠনের কার্যক্রমে অংশগ্রহণ করতে পারবেন।
ধারা ২: সভায় মতামত, প্রস্তাব ও গঠনমূলক সমালোচনা উপস্থাপন করতে পারবেন।
ধারা ৩: অনুমোদিত পদ্ধতিতে সংগঠনের হিসাব ও কার্যক্রম সম্পর্কে তথ্য জানতে পারবেন।
ধারা ৪: গঠনতন্ত্র ও নিয়ম অনুযায়ী নির্বাচনে অংশগ্রহণ ও ভোটাধিকার প্রয়োগ করতে পারবেন।
ধারা ৫: অভিযোগ বা আপিল উপস্থাপনের ন্যায্য সুযোগ পাবেন।`
    },
    {
      title: 'পঞ্চম অধ্যায় — সদস্যদের দায়িত্ব ও আচরণ',
      body: `ধারা ১: সংগঠনের গঠনতন্ত্র, নিয়ম ও বৈধ সিদ্ধান্ত মেনে চলতে হবে।
ধারা ২: সংগঠনের সুনাম, সম্পদ ও গোপনীয়তা রক্ষা করতে হবে।
ধারা ৩: অন্য সদস্য ও উপকারভোগীদের সঙ্গে সম্মানজনক আচরণ করতে হবে।
ধারা ৪: সামর্থ্য ও নির্ধারিত নিয়ম অনুযায়ী চাঁদা প্রদান করতে হবে।
ধারা ৫: সংগঠনের নামে ব্যক্তিগত সুবিধা গ্রহণ, প্রতারণা বা বিভ্রান্তিকর প্রচার করা যাবে না।
ধারা ৬: ধর্ম, বর্ণ, লিঙ্গ, আর্থিক অবস্থা বা ব্যক্তিগত পরিচয়ের ভিত্তিতে বৈষম্য করা যাবে না।`
    },
    {
      title: 'ষষ্ঠ অধ্যায় — সাধারণ পরিষদ',
      body: `ধারা ১: সংগঠনের অনুমোদিত সকল সদস্য নিয়ে সাধারণ পরিষদ গঠিত হবে।
ধারা ২: সাধারণ পরিষদ সংগঠনের সর্বোচ্চ নীতিনির্ধারণী সভা হিসেবে কাজ করবে।
ধারা ৩: গঠনতন্ত্র অনুমোদন, সংশোধন, কমিটি নির্বাচন, বার্ষিক প্রতিবেদন ও গুরুত্বপূর্ণ নীতিগত সিদ্ধান্ত সাধারণ পরিষদ গ্রহণ করবে।
ধারা ৪: সাধারণ সভার সময়, নোটিশ, উপস্থিতি ও কোরামের নিয়ম সভায় অনুমোদিত হবে।
ধারা ৫: সভার সিদ্ধান্ত ও কার্যবিবরণী লিখিতভাবে সংরক্ষণ করতে হবে।`
    },
    {
      title: 'সপ্তম অধ্যায় — কার্যনির্বাহী কমিটি',
      body: `ধারা ১: সংগঠনের দৈনন্দিন কার্যক্রম পরিচালনার জন্য কার্যনির্বাহী কমিটি থাকবে।
ধারা ২: কমিটিতে সভাপতি, সহ-সভাপতি, সাধারণ সম্পাদক, যুগ্ম সম্পাদক, সাংগঠনিক সম্পাদক, অর্থ সম্পাদক এবং প্রয়োজনীয় অন্যান্য পদ থাকতে পারবে।
ধারা ৩: কমিটির সুনির্দিষ্ট পদসংখ্যা, সদস্যসংখ্যা ও দায়িত্ব সাধারণ সভায় অনুমোদিত হবে।
ধারা ৪: কমিটির মেয়াদ সাধারণ সভায় নির্ধারিত হবে এবং অনুমোদিত কার্যবিবরণীতে লিপিবদ্ধ থাকবে।
ধারা ৫: কমিটি সাধারণ পরিষদের কাছে জবাবদিহি করবে।`
    },
    {
      title: 'অষ্টম অধ্যায় — পদাধিকারীদের দায়িত্ব',
      body: `ধারা ১: সভাপতি সংগঠনের সার্বিক নেতৃত্ব দেবেন এবং সভায় সভাপতিত্ব করবেন।
ধারা ২: সহ-সভাপতি সভাপতিকে সহযোগিতা করবেন এবং অনুপস্থিতিতে অনুমোদিতভাবে দায়িত্ব পালন করবেন।
ধারা ৩: সাধারণ সম্পাদক প্রশাসনিক কাজ, সভা আহ্বান ও সিদ্ধান্ত বাস্তবায়ন সমন্বয় করবেন।
ধারা ৪: যুগ্ম সম্পাদক সাধারণ সম্পাদককে সহযোগিতা করবেন।
ধারা ৫: সাংগঠনিক সম্পাদক সদস্য ও সাংগঠনিক কার্যক্রম সমন্বয় করবেন।
ধারা ৬: অর্থ সম্পাদক আয়-ব্যয়ের হিসাব, রসিদ ও আর্থিক নথি সংরক্ষণ করবেন।
ধারা ৭: অন্যান্য পদাধিকারী কমিটির সিদ্ধান্ত অনুযায়ী দায়িত্ব পালন করবেন।`
    },
    {
      title: 'নবম অধ্যায় — সভা, কোরাম ও সিদ্ধান্ত',
      body: `ধারা ১: প্রয়োজন অনুযায়ী কার্যনির্বাহী কমিটির সভা অনুষ্ঠিত হবে।
ধারা ২: বছরে অন্তত একবার সাধারণ সভা আয়োজনের উদ্যোগ নিতে হবে।
ধারা ৩: সভার তারিখ, সময়, স্থান ও আলোচ্যসূচি সদস্যদের যথাসময়ে জানাতে হবে।
ধারা ৪: সভার কোরাম সাধারণ সভায় অনুমোদিত নিয়ম অনুযায়ী নির্ধারিত হবে।
ধারা ৫: সিদ্ধান্ত গ্রহণে প্রথমে ঐকমত্যের চেষ্টা করতে হবে; প্রয়োজনে উপস্থিত ভোটাধিকারপ্রাপ্ত সদস্যদের সংখ্যাগরিষ্ঠ মত গ্রহণ করা হবে।
ধারা ৬: গুরুত্বপূর্ণ সিদ্ধান্ত কার্যবিবরণীতে লিখে রাখতে হবে।`
    },
    {
      title: 'দশম অধ্যায় — অর্থ, তহবিল ও অনুদান',
      body: `ধারা ১: সদস্য চাঁদা, স্বেচ্ছা অনুদান, বৈধ অনুদান ও আইনসম্মত অন্যান্য উৎস থেকে তহবিল গঠিত হবে।
ধারা ২: সকল অর্থ সংগঠনের অনুমোদিত জনকল্যাণমূলক কাজে ব্যয় করতে হবে।
ধারা ৩: কোনো সদস্য বা কর্মকর্তা সংগঠনের অর্থ ব্যক্তিগতভাবে আত্মসাৎ বা ব্যক্তিগত কাজে ব্যবহার করতে পারবেন না।
ধারা ৪: প্রতিটি আয় ও ব্যয়ের রসিদ, ভাউচার বা উপযুক্ত প্রমাণ সংরক্ষণ করতে হবে।
ধারা ৫: অর্থ ব্যয়ের ক্ষেত্রে অনুমোদিত সিদ্ধান্ত ও আর্থিক নিয়ন্ত্রণ অনুসরণ করতে হবে।
ধারা ৬: দাতার নির্দিষ্ট উদ্দেশ্যে দেওয়া অনুদান সেই উদ্দেশ্যেই ব্যবহার করতে হবে।`
    },
    {
      title: 'একাদশ অধ্যায় — হিসাব, নিরীক্ষা ও স্বচ্ছতা',
      body: `ধারা ১: সংগঠনের সকল আর্থিক লেনদেন নির্ভুলভাবে লিখিত বা ডিজিটাল খাতায় সংরক্ষণ করতে হবে।
ধারা ২: অর্থ সম্পাদক নিয়মিত আয়-ব্যয়ের বিবরণ প্রস্তুত করবেন।
ধারা ৩: সাধারণ সভায় নির্ধারিত সময়ে আর্থিক প্রতিবেদন উপস্থাপন করতে হবে।
ধারা ৪: প্রয়োজনে নিরপেক্ষ ব্যক্তি বা নিরীক্ষকের মাধ্যমে হিসাব পরীক্ষা করানো যাবে।
ধারা ৫: আর্থিক অনিয়মের অভিযোগ পাওয়া গেলে যথাযথ তদন্ত করতে হবে।
ধারা ৬: সদস্যদের কাছে আর্থিক কার্যক্রমের স্বচ্ছতা বজায় রাখতে হবে।`
    },
    {
      title: 'দ্বাদশ অধ্যায় — নির্বাচন ও শূন্য পদ পূরণ',
      body: `ধারা ১: কার্যনির্বাহী কমিটি গঠনের পদ্ধতি সাধারণ পরিষদ নির্ধারণ করবে।
ধারা ২: নির্বাচন স্বচ্ছ, নিরপেক্ষ ও গ্রহণযোগ্য পদ্ধতিতে সম্পন্ন করতে হবে।
ধারা ৩: নির্বাচনের সময়সূচি, ভোটাধিকার ও প্রার্থী হওয়ার যোগ্যতা সাধারণ সভায় অনুমোদিত হবে।
ধারা ৪: কোনো পদ শূন্য হলে কমিটির প্রস্তাব ও অনুমোদিত নিয়ম অনুযায়ী সাময়িক দায়িত্ব দেওয়া যাবে।
ধারা ৫: নতুন কমিটির কাছে পূর্ববর্তী কমিটির হিসাব, নথি, সম্পদ ও দায়িত্ব বুঝিয়ে দিতে হবে।`
    },
    {
      title: 'ত্রয়োদশ অধ্যায় — শৃঙ্খলা, অভিযোগ ও আপিল',
      body: `ধারা ১: সংগঠনের অর্থ আত্মসাৎ, প্রতারণা, গুরুতর অসদাচরণ বা সংগঠনের ক্ষতিসাধন শৃঙ্খলাভঙ্গ হিসেবে বিবেচিত হবে।
ধারা ২: অভিযোগ লিখিতভাবে কর্তৃপক্ষের কাছে জমা দিতে হবে।
ধারা ৩: অভিযোগ নিরপেক্ষভাবে তদন্ত করতে হবে।
ধারা ৪: অভিযুক্ত সদস্যকে অভিযোগ জানানো ও আত্মপক্ষ সমর্থনের যথাযথ সুযোগ দিতে হবে।
ধারা ৫: অভিযোগ প্রমাণিত হলে সতর্কতা, সাময়িক স্থগিতাদেশ বা সদস্যপদ বাতিলের মতো ব্যবস্থা নেওয়া যাবে।
ধারা ৬: সিদ্ধান্তের বিরুদ্ধে সাধারণ পরিষদে আপিলের সুযোগ থাকবে।`
    },
    {
      title: 'চতুর্দশ অধ্যায় — গঠনতন্ত্র সংশোধন',
      body: `ধারা ১: সংগঠনের প্রয়োজনে গঠনতন্ত্র সংশোধনের প্রস্তাব করা যাবে।
ধারা ২: সংশোধনী প্রস্তাবের কারণ ও প্রস্তাবিত পরিবর্তন সদস্যদের জানাতে হবে।
ধারা ৩: সাধারণ সভায় অনুমোদিত পদ্ধতি ও প্রয়োজনীয় সংখ্যাগরিষ্ঠতার ভিত্তিতে সংশোধনী গৃহীত হবে।
ধারা ৪: অনুমোদিত সংশোধনীর তারিখ ও বিবরণ সংরক্ষণ করতে হবে।
ধারা ৫: প্রচলিত আইন বা প্রযোজ্য নিবন্ধন শর্তের সঙ্গে সামঞ্জস্য বজায় রাখতে হবে।`
    },
    {
      title: 'পঞ্চদশ অধ্যায় — সংগঠন বিলুপ্তি ও সম্পদ',
      body: `ধারা ১: সংগঠন বিলুপ্তির প্রস্তাব সাধারণ পরিষদের বিশেষ সভায় উত্থাপন করতে হবে।
ধারা ২: বিলুপ্তির সিদ্ধান্ত অনুমোদিত পদ্ধতি ও প্রযোজ্য আইন অনুসারে গ্রহণ করতে হবে।
ধারা ৩: বিলুপ্তির আগে সকল দায়-দেনা ও বৈধ পাওনা নিষ্পত্তি করতে হবে।
ধারা ৪: অবশিষ্ট সম্পদ কোনো সদস্যের মধ্যে ব্যক্তিগতভাবে বণ্টন করা যাবে না।
ধারা ৫: অবশিষ্ট সম্পদ আইনসম্মতভাবে অনুরূপ অলাভজনক জনকল্যাণমূলক কাজে হস্তান্তরের সিদ্ধান্ত নিতে হবে।`
    },
    {
      title: 'ষোড়শ অধ্যায় — অন্তর্বর্তী ও চূড়ান্ত বিধান',
      body: `ধারা ১: এই গঠনতন্ত্রের ব্যাখ্যা নিয়ে মতভেদ হলে সাধারণ পরিষদে আলোচনা করে সিদ্ধান্ত নিতে হবে।
ধারা ২: গঠনতন্ত্রের কোনো ধারা দেশের প্রচলিত আইনের সঙ্গে সাংঘর্ষিক হলে প্রচলিত আইন প্রাধান্য পাবে।
ধারা ৩: এই গঠনতন্ত্রের কার্যকারিতা সাধারণ সভায় অনুমোদনের তারিখ থেকে শুরু হবে।
ধারা ৪: অনুমোদনের তারিখ: [সাধারণ সভায় পূরণ করতে হবে]।
ধারা ৫: এই নথিটি বর্তমানে একটি খসড়া; সাধারণ পরিষদের আলোচনা ও অনুমোদনের আগে একে চূড়ান্ত বা আইনগতভাবে নিবন্ধিত গঠনতন্ত্র হিসেবে গণ্য করা যাবে না।`
    }
  ];
}

/* CONSTITUTION STATUS */

async function loadConstitutionStatus() {
  const snap = await getDoc(doc(db, 'constitution', '_settings'));

  constitutionStatus = snap.exists() &&
    snap.data().status === 'approved'
      ? 'approved'
      : 'draft';

  return constitutionStatus;
}

async function saveConstitutionStatus() {
  try {
    const status = $('#constitutionStatus').value;

    await setDoc(doc(db, 'constitution', '_settings'), {
      status: status === 'approved' ? 'approved' : 'draft',
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    }, { merge: true });

    constitutionStatus = status === 'approved' ? 'approved' : 'draft';

    alert('গঠনতন্ত্রের অনুমোদনের অবস্থা সংরক্ষণ হয়েছে।');
    await refreshAdmin();

  } catch (error) {
    console.error(error);
    alert('অবস্থা সংরক্ষণ করা যায়নি: ' + error.message);
  }
}

function renderConstitution(items) {
  const list = sortByOrder(
    items.length ? items : defaultConstitution()
  );

  const approved = constitutionStatus === 'approved';

  return `
    <div class="constitution-cover">
      <div class="constitution-symbol">📖</div>
      <h2>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</h2>
      <h3>গঠনতন্ত্র</h3>
      <p>একতাই শক্তি</p>
      <span class="constitution-status ${approved ? 'approved' : 'draft'}">
        ${approved ? 'সাধারণ সভায় অনুমোদিত' : 'অনুমোদনের অপেক্ষায়'}
      </span>
    </div>

    <div class="noticeitem">
      <b>গুরুত্বপূর্ণ ঘোষণা</b>
      <p>${approved
        ? 'এই গঠনতন্ত্র সংগঠনের সাধারণ সভায় অনুমোদিত হিসেবে চিহ্নিত। এটি সরকারি নিবন্ধনের প্রমাণ নয়।'
        : 'এটি সংগঠনের গঠনতন্ত্রের খসড়া। সাধারণ সভার আলোচনা ও অনুমোদনের আগে চূড়ান্ত নয়।'
      }</p>
    </div>

    ${list.map(item => `
      <article class="noticeitem rule-card">
        <h3 class="rule-title">${escapeHTML(item.title)}</h3>
        <p>${escapeHTML(item.body)}</p>
      </article>
    `).join('')}`;
}

async function loadMemberConstitution() {
  const box = $('#memberConstitution');
  if (!box) return;

  try {
    const [allItems] = await Promise.all([
      getList('constitution'),
      loadConstitutionStatus()
    ]);

    const items = allItems.filter(x => x.id !== '_settings');
    box.innerHTML = renderConstitution(items);

  } catch (error) {
    console.error(error);
    box.innerHTML = renderConstitution(defaultConstitution());
  }
}

/* RECEIPTS */

function receiptNumber(payment) {
  return payment.receiptNo ||
    ('UNSKS-' + payment.id.slice(-10).toUpperCase());
}

function receiptDate(payment) {
  if (payment.createdAt?.toDate) {
    return payment.createdAt.toDate().toLocaleDateString('bn-BD');
  }

  return 'তারিখ সংরক্ষিত নেই';
}


function openReceipt(payment) {
  const number = receiptNumber(payment);

  const memberName = payment.memberName ||
    payment.memberPhone ||
    'নাম সংরক্ষিত নেই';

  const memberId = payment.memberId ||
    (payment.memberUid
      ? payment.memberUid.slice(0, 10).toUpperCase()
      : 'সংরক্ষিত নেই');

  const receiptWindow = window.open('', '_blank');

  if (!receiptWindow) {
    alert('রশিদ খুলতে সমস্যা হয়েছে। ব্রাউজারে পপ-আপ অনুমতি দিন।');
    return;
  }

  const html = `
    <!doctype html>
    <html lang="bn">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>ডিজিটাল রশিদ ${escapeHTML(number)}</title>

      <style>
        body {
          font-family: Arial, sans-serif;
          background: #f1f6fc;
          padding: 20px;
          color: #17324f;
        }

        .receipt {
          position: relative;
          isolation: isolate;
          overflow: hidden;
          max-width: 520px;
          margin: 20px auto;
          padding: 28px;
          background: white;
          border: 2px solid #07549a;
          border-radius: 16px;
        }

        .receipt::after {
          content: "";
          position: absolute;
          z-index: 0;
          left: 50%;
          bottom: 45px;
          transform: translateX(-50%);
          width: 270px;
          height: 270px;
          background: url('/logo.png') center / contain no-repeat;
          opacity: .09;
          filter: blur(1px);
          pointer-events: none;
        }

        .receipt > * {
          position: relative;
          z-index: 1;
        }

        .logo {
          width: 90px;
          height: 90px;
          object-fit: contain;
          display: block;
          margin: auto;
        }

        h1 {
          text-align: center;
          color: #07549a;
          font-size: 22px;
        }

        h2 {
          text-align: center;
          color: #07549a;
        }

        .email {
          text-align: center;
          font-size: 13px;
        }

        .line {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 11px 0;
          border-bottom: 1px solid #d8e4f0;
        }

        .amount {
          font-size: 25px;
          font-weight: bold;
          color: #07549a;
          text-align: center;
          padding: 20px;
        }

        .paid {
          text-align: center;
          color: #07549a;
          font-weight: bold;
          border: 1px solid #07549a;
          padding: 9px;
          border-radius: 8px;
        }

        button {
          display: block;
          margin: 20px auto 0;
          padding: 12px 24px;
          background: #07549a;
          color: white;
          border: 0;
          border-radius: 8px;
          font-size: 16px;
        }

        @media print {
          body {
            background: white;
            padding: 0;
          }

          .receipt {
            border: 1px solid #07549a;
            margin: 0 auto;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          button {
            display: none;
          }
        }
      </style>
    </head>

    <body>
      <div class="receipt">
        <img class="logo" src="${LOGO_URL}" alt="সংগঠনের লোগো">

        <h1>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</h1>

        <div class="email">${contact.email}</div>

        <h2>টাকা জমার রশিদ</h2>

        <div class="line">
          <span>রশিদ নম্বর</span>
          <b>${escapeHTML(number)}</b>
        </div>

        <div class="line">
          <span>সদস্যের নাম</span>
          <b>${escapeHTML(memberName)}</b>
        </div>

        <div class="line">
          <span>সদস্য আইডি</span>
          <b>${escapeHTML(memberId)}</b>
        </div>

        <div class="line">
          <span>চাঁদার মাস</span>
          <b>${escapeHTML(payment.month || '')}</b>
        </div>

        <div class="line">
          <span>জমার তারিখ</span>
          <b>${escapeHTML(receiptDate(payment))}</b>
        </div>

        <div class="line">
          <span>জমার মাধ্যম</span>
          <b>${escapeHTML(payment.method || 'নগদ')}</b>
        </div>

        <div class="amount">${money(payment.amount)}</div>

        <div class="paid">পরিশোধ সম্পন্ন</div>

        <p style="text-align:center;font-size:12px">
          এটি সংগঠনের সংরক্ষিত ডিজিটাল রশিদ।
        </p>

        <button onclick="window.print()">
          রশিদ প্রিন্ট / PDF
        </button>
      </div>
    </body>
    </html>
  `;

  receiptWindow.document.open();
  receiptWindow.document.write(html);
  receiptWindow.document.close();
}

function renderPayments(payments) {
  if (!payments.length) return 'এখনো কোনো জমার তথ্য নেই।';

  return payments.map(p => `
    <div class="noticeitem">
      <b>${escapeHTML(p.month || '')}</b>
      <p>জমা: ${money(p.amount)}</p>
      <p>মাধ্যম: ${escapeHTML(p.method || 'নগদ')}</p>
      <p>রশিদ: ${escapeHTML(receiptNumber(p))}</p>
      <button class="primary" type="button"
        data-receipt="${escapeHTML(p.id)}">রশিদ দেখুন</button>
    </div>`).join('');
}


/* MEMBER DASHBOARD */


async function setupMemberIdCard(profile = {}) {
  const container = document.getElementById('memberIdCard');
  if (!container) return;

  const user = auth.currentUser;
  if (!user) {
    container.textContent = 'সদস্যের তথ্য পাওয়া যায়নি।';
    return;
  }

  const p = profile || {};

const joiningValue =
  p.createdAt ||
  p.joinDate ||
  p.joiningDate;

const dateValue = joiningValue?.toDate
  ? joiningValue.toDate()
  : joiningValue
    ? new Date(joiningValue)
    : null;

  const joined = dateValue && !isNaN(dateValue.getTime())
    ? dateValue.toLocaleDateString('bn-BD')
    : 'তথ্য নেই';

  const member = {
    name: p.fullName || 'নাম পাওয়া যায়নি',
    photo: p.photoURL || '/logo.png',
    id: p.memberNumber || 'নম্বর বরাদ্দ হয়নি',
    phone: p.phone || user.phoneNumber || 'তথ্য নেই',
    blood: p.bloodGroup || 'তথ্য নেই',
    occupation: p.occupation || 'তথ্য নেই',
    address: p.address || 'তথ্য নেই',
    joined,
    status: p.status || 'pending'
  };

  const verifyUrl =
    'https://uttar-noltek-app.vercel.app/?verify=' +
    encodeURIComponent(user.uid);

  const qrUrl =
    'https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=' +
    encodeURIComponent(verifyUrl);

  const safe = value => escapeHTML(value);

  container.innerHTML = `
    <style>
      .un-card-wrap {
        width: 100%;
        max-width: 430px;
        margin: 20px auto;
        font-family: system-ui, sans-serif;
      }

      .un-card {
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
        width: 100%;
        min-height: 590px;
        padding: 9px;
        border-radius: 23px;
        background: linear-gradient(
          135deg,#98701d,#ffe58b,#b98a28,#f8e7a5
        );
        box-shadow: 0 12px 30px #0004;
      }

      .un-card-inner {
        position: relative;
        min-height: 570px;
        box-sizing: border-box;
        overflow: hidden;
        border: 2px solid #f3d36c;
        border-radius: 17px;
        padding: 17px;
        color: white;
        background:
          radial-gradient(ellipse at 50% 50%,
            #174a78 0%,#071d42 72%);
      }

      .un-card-inner:before {
        content: "";
        position: absolute;
        inset: 7px;
        border: 1px solid #d9b44c;
        border-radius: 12px;
        pointer-events: none;
      }

      .un-card-inner:after {
        content: "";
        position: absolute;
        width: 240px;
        height: 240px;
        left: 50%;
        top: 45%;
        transform: translate(-50%,-50%);
        background: url('/logo.png') center/contain no-repeat;
        opacity: .055;
        pointer-events: none;
      }

      .un-card-content {
        position: relative;
        z-index: 1;
      }

      .un-top {
        display: flex;
        align-items: center;
        gap: 12px;
        padding-bottom: 13px;
        border-bottom: 3px solid #d9b44c;
      }

      .un-logo {
        width: 88px;
        height: 88px;
        flex-shrink: 0;
        border-radius: 50%;
        object-fit: contain;
        padding: 4px;
        box-sizing: border-box;
        background: white;
        border: 4px solid #e7c35c;
      }

      .un-org {
        flex: 1;
        text-align: center;
        font-size: 21px;
        line-height: 1.45;
        font-weight: 900;
        color: #fff;
      }

      .un-motto {
        color: #ffdc64;
        font-size: 12px;
        text-align: center;
        margin-top: 5px;
      }

      .un-ribbon {
        text-align: center;
        margin: 16px auto;
        width: 85%;
        padding: 10px 5px;
        color: #152747;
        font-weight: 900;
        font-size: 18px;
        background: linear-gradient(
          90deg,#c08a21,#ffe78a,#bd8a20
        );
        border: 2px solid #fff0a5;
        clip-path: polygon(
          5% 0,95% 0,100% 50%,95% 100%,
          5% 100%,0 50%
        );
      }

      .un-front-main {
        display: flex;
        gap: 15px;
        align-items: center;
        margin: 12px 0 17px;
      }

      .un-photo-frame {
        width: 42%;
        flex-shrink: 0;
        padding: 5px;
        border-radius: 16px;
        background: linear-gradient(
          135deg,#ffe99a,#a97819,#f8d76d
        );
      }

      .un-photo {
        display: block;
        width: 100%;
        height: 165px;
        object-fit: cover;
        border-radius: 11px;
        background: #078acb;
      }

      .un-number {
        flex: 1;
        text-align: center;
        overflow-wrap: anywhere;
      }

      .un-number small {
        display: block;
        color: #ffdc64;
        font-weight: bold;
        margin-bottom: 8px;
      }

      .un-number strong {
        display: block;
        border: 2px solid #f5cf4d;
        border-radius: 12px;
        padding: 9px 5px;
        font-size: 15px;
      }

      .un-member-name {
        color: #ffe28a;
        font-size: 20px;
        font-weight: 900;
        text-align: center;
        margin: 8px 0 12px;
        overflow-wrap: anywhere;
      }

      .un-info {
        display: grid;
        grid-template-columns: 112px 10px 1fr;
        gap: 5px;
        font-size: 12px;
        line-height: 1.9;
        overflow-wrap: anywhere;
      }

      .un-info .colon {
        color: #ffdf68;
        font-weight: bold;
      }

      .un-info .value {
        font-weight: 650;
      }

      .un-approved {
        display: block;
        width: 80%;
        margin: 15px auto 5px;
        padding: 9px;
        border-radius: 30px;
        text-align: center;
        font-size: 15px;
        font-weight: 900;
        background: linear-gradient(
          90deg,#006b29,#10a94b,#006b29
        );
        border: 2px solid #8bff9c;
      }

      .un-bottom-design {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 48px;
        background: linear-gradient(
          165deg,transparent 0 35%,
          #07572e 36%,#00944c 75%,#032b40 76%
        );
        border-top: 4px solid #e5c35d;
        opacity: .95;
      }

      .un-back-title {
        text-align: center;
        color: #ffe28a;
        font-size: 21px;
        font-weight: 900;
        margin: 18px 0;
      }

      .un-back-qr {
        width: 195px;
        height: 195px;
        display: block;
        margin: 15px auto 8px;
        padding: 7px;
        background: white;
        border: 5px solid #e5c35d;
        border-radius: 12px;
        box-sizing: border-box;
      }

      .un-qr-text {
        width: 85%;
        margin: 10px auto 25px;
        padding: 11px;
        text-align: center;
        font-size: 15px;
        font-weight: 900;
        color: #132344;
        background: linear-gradient(
          90deg,#c08a21,#ffe78a,#bd8a20
        );
        border-radius: 12px;
      }

      .un-address {
        margin-top: 18px;
        padding: 15px 12px;
        text-align: center;
        border: 2px solid #e5c35d;
        border-radius: 13px;
        font-size: 14px;
        line-height: 1.9;
        overflow-wrap: anywhere;
      }

      .un-address-title {
        display: block;
        color: #ffe28a;
        font-size: 17px;
        font-weight: 900;
        margin-bottom: 8px;
      }

      .un-back-status {
        text-align: center;
        margin: 17px auto;
        padding: 12px 5px;
        border: 2px solid #3be47d;
        border-radius: 25px;
        background: #006b36;
        font-weight: 900;
        font-size: 15px;
      }

      .un-back-footer {
        text-align: center;
        font-size: 13px;
        line-height: 1.8;
        color: #ffe28a;
        margin-top: 18px;
      }

      .un-card-actions {
        display: flex;
        gap: 10px;
        margin: 15px 0 25px;
      }

      .un-card-actions button {
        flex: 1;
        padding: 12px 5px;
        border: 0;
        border-radius: 10px;
        color: white;
        background: #087653;
        font-weight: bold;
        font-size: 14px;
      }

      @media print {
        @page {
          size: A4;
          margin: 10mm;
        }

        body * {
          visibility: hidden !important;
        }

        #memberIdCard,
        #memberIdCard * {
          visibility: visible !important;
        }

        #memberIdCard {
          position: absolute;
          left: 0;
          top: 0;
          width: 100%;
        }

        .un-card-wrap {
          max-width: 390px;
          margin: auto;
        }

        .un-card {
          break-inside: avoid;
          page-break-inside: avoid;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .un-card-actions {
          display: none !important;
        }
      }
    </style>

    <div class="un-card-wrap">

      <!-- সামনের পাশ -->
      <div class="un-card">
        <div class="un-card-inner">
          <div class="un-card-content">

            <div class="un-top">
              <img class="un-logo" src="/logo.png">
              <div>
                <div class="un-org">
                  উত্তর নলটেক<br>সমাজ কল্যাণ সংগঠন
                </div>
                <div class="un-motto">
                  একতাই শক্তি 
                </div>
              </div>
            </div>

            <div class="un-ribbon">
              সদস্য পরিচয়পত্র
            </div>

            <div class="un-front-main">
              <div class="un-photo-frame">
                <img class="un-photo"
                  src="${safe(member.photo)}"
                  onerror="this.src='/logo.png'"
                  alt="সদস্যের ছবি">
              </div>

              <div class="un-number">
                <small>সদস্য নং</small>
                <strong>${safe(member.id)}</strong>
              </div>
            </div>

            <div class="un-member-name">
              ${safe(member.name)}
            </div>

            <div class="un-info">
  <span>রক্তের গ্রুপ</span>
  <span class="colon">:</span>
  
    <span class="value">${safe(({
  'O+': 'ও পজিটিভ',
  'O-': 'ও নেগেটিভ',
  'A+': 'এ পজিটিভ',
  'A-': 'এ নেগেটিভ',
  'B+': 'বি পজিটিভ',
  'B-': 'বি নেগেটিভ',
  'AB+': 'এবি পজিটিভ',
  'AB-': 'এবি নেগেটিভ'
})[member.blood] || member.blood || 'উল্লেখ নেই')}</span><span>পেশা</span>
              <span class="colon">:</span>
              <span class="value">${safe(member.occupation)}</span>

              <span>ঠিকানা</span>
              <span class="colon">:</span>
              <span class="value">${safe(member.address)}</span>

              <span>মোবাইল</span>
              <span class="colon">:</span>
              <span class="value">${safe(member.phone)}</span>

              <span>যোগদানের তারিখ</span>
              <span class="colon">:</span>
              <span class="value">${safe(member.joined)}</span>
            </div>

            <div class="un-approved">
              ${member.status === 'approved'
                ? '✓ অনুমোদিত সদস্য'
                : 'অনুমোদন অপেক্ষমাণ'}
            </div>

          </div>
          <div class="un-bottom-design"></div>
        </div>
      </div>

      <!-- পেছনের পাশ -->
      <div class="un-card" style="margin-top:18px">
        <div class="un-card-inner">
          <div class="un-card-content">

            <div class="un-top">
              <img class="un-logo" src="/logo.png">
              <div>
                <div class="un-org">
                  উত্তর নলটেক<br>সমাজ কল্যাণ সংগঠন
                </div>
                <div class="un-motto">
                  একতা, মানবতা ও কল্যাণের জন্য
                </div>
              </div>
            </div>

            <div class="un-back-title">
              সদস্য পরিচয় যাচাই
            </div>

            <img class="un-back-qr"
              src="${qrUrl}"
              alt="সদস্য যাচাইকরণ QR কোড">

            <div class="un-qr-text">
              QR কোড স্ক্যান করে<br>
              সদস্যের তথ্য যাচাই করুন
            </div>

            <div class="un-address">
              <span class="un-address-title">
                সদস্যের ঠিকানা
              </span>
              📍 ${safe(member.address)}
            </div>

            <div class="un-back-status">
              ✓ সদস্যের অবস্থা :
              ${member.status === 'approved' ? 'সক্রিয়' : 'অপেক্ষমাণ'}
            </div>

            <div class="un-back-footer">
  “মানবতাই আমাদের অঙ্গীকার<br>
  উত্তর নলটেক সমাজ কল্যাণ সংগঠন”
</div>

</div>
</div>

<div class="un-card-actions">
  <button type="button" onclick="window.print()">
    🖨️ কার্ড প্রিন্ট করুন
  </button>
</div>

</div>
`;
}

async function memberView() {
  const menuItems = [
    { id: 'home', icon: '⌂', label: 'হোম' },
    { id: 'profile', icon: '👤', label: 'আমার প্রোফাইল' },
    { id: 'members', icon: '👥', label: 'সকল সদস্য' },
    { id: 'finance', icon: '🤲', label: 'আয়-ব্যয়' },
    { id: 'dues', icon: '৳', label: 'আমার চাঁদা ও রশিদ' },
    { id: 'idcards', icon: '🪪', label: 'আমার আইডি কার্ড' },
    { id: 'notices', icon: '▤', label: 'নোটিশ' },
    { id: 'activities', icon: '☆', label: 'কার্যক্রম' },
    { id: 'rules', icon: '📜', label: 'নিয়ম-কানুন' },
    { id: 'constitution', icon: '📖', label: 'গঠনতন্ত্র' },
    { id: 'prayer', icon: '🕌', label: 'নামাজের সময়' },
    { id: 'contact', icon: '☎', label: 'যোগাযোগ' }
  ];

  app.innerHTML = baseHeader() + menuDrawer(menuItems) + `
    <main class="app-main">

            <div data-page="home">

            
        <section class="hero">
          <div class="eyebrow">MEMBER DASHBOARD</div>
          <h1>স্বাগতম, ${esc(profile.fullName || currentUser.displayName || 'সদস্য')}</h1>
          <p>${esc(profile.phone || currentUser.phoneNumber || '')}</p>
          <span class="badge">অনুমোদিত সদস্য</span>
        </section>

                    
<div class="noltek-mission-banner">
  <div class="mission-content">
    <h2>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</h2>

    <div class="mission-slogan">
      <span>একতাই শক্তি · Unity is Strength</span>
    </div>

    <p class="mission-title">
      মানবতার সেবায় ও সমাজ উন্নয়নে আমরা
      অঙ্গীকারবদ্ধ
    </p>

    <p class="mission-description">
      উত্তর নলটেক গ্রামের যুবসমাজ ও সর্বস্তরের মানুষের
      ঐক্যবদ্ধ প্রচেষ্টায় একটি শিক্ষিত, মাদকমুক্ত ও
      মানবিক আদর্শ সমাজ গড়ার প্রত্যয়।
    </p>
  </div>
</div>

        <section class="panel">
          <h2 class="heading-green">আমার পরিচয়</h2>
          <div style="display:flex;align-items:center;gap:15px">
            <img src="${esc(profile.photoURL || '/logo.png')}"
              alt="প্রোফাইল"
              style="width:75px;height:75px;object-fit:cover;border-radius:50%;border:3px solid #d4af37">
            <div>
              <h3>${esc(profile.fullName || 'নাম দেওয়া হয়নি')}</h3>
              <p>সদস্য আইডি: ${esc(currentUser.uid.slice(0,10).toUpperCase())}</p>
              <p>অবস্থা: অনুমোদিত</p>
            </div>
          </div>
          <button class="btn" data-goto="profile">প্রোফাইল সম্পাদনা করুন</button>
        </section>

        <section class="panel">
          <h2 class="heading-blue">সংগঠনের আর্থিক সারাংশ</h2>
          <div class="tiles">
            <article><b id="memberDashboardCount">০</b><span>মোট সদস্য</span></article>
            <article><b id="memberPaymentTotal">৳ ০</b><span>মোট জমা</span></article>
            <article><b id="memberDonationTotal">৳ ০</b><span>মোট অনুদান</span></article>
            <article><b id="memberExpenseTotal">৳ ০</b><span>মোট খরচ</span></article>
            <article><b id="memberBalanceTotal">৳ ০</b><span>অবশিষ্ট অর্থ</span></article>
          </div>
        </section>
      </div>

      <div data-page="profile" hidden>
        <section class="panel">
          <h2 class="heading-green">আমার প্রোফাইল সম্পাদনা</h2>
          <div style="text-align:center;margin-bottom:15px">
            <img id="profilePhoto" src="${esc(profile.photoURL || '/logo.png')}"
              alt="প্রোফাইল ছবি"
              style="width:105px;height:105px;object-fit:cover;border-radius:50%;border:3px solid #d4af37">
          </div>

          <label>নতুন প্রোফাইল ছবি</label>
          <input type="file" id="profilePhotoInput" accept="image/*">
          <button type="button" id="uploadProfilePhoto" class="btn">ছবি আপলোড করুন</button>
          <p id="photoMessage"></p>

          <label>পূর্ণ নাম</label>
          <input id="editFullName" value="${esc(profile.fullName || '')}">

          <label>মোবাইল নম্বর</label>
          <input id="editPhone" value="${esc(profile.phone || '')}">

          <label>ঠিকানা</label>
          <textarea id="editAddress">${esc(profile.address || '')}</textarea>

          <label>রক্তের গ্রুপ</label>
          <select id="editBloodGroup">
            <option value="">নির্বাচন করুন</option>
            ${['A+','A-','B+','B-','AB+','AB-','O+','O-'].map(g =>
              `<option value="${g}" ${profile.bloodGroup === g ? 'selected' : ''}>${g}</option>`
            ).join('')}
          </select>

          <label>পেশা</label>
          <input id="editOccupation" value="${esc(profile.occupation || '')}">

          <label>ইমেইল</label>
          <input value="${esc(profile.email || currentUser.email || '')}" disabled>

          <p style="font-size:12px;color:var(--muted,#888)">
            সদস্য আইডি, ইমেইল ও অনুমোদনের অবস্থা পরিবর্তন করা যাবে না।
          </p>
          <button type="button" class="primary" id="saveMemberProfile">প্রোফাইল সংরক্ষণ করুন</button>
          <p id="profileSaveMessage"></p>
        </section>
      </div>

      <div data-page="members" hidden>
        <section class="panel">
          <h2 class="heading-blue">সংগঠনের সকল সদস্য</h2>
          <input id="memberDirectorySearch" type="search"
            placeholder="নাম, পেশা বা সদস্য আইডি দিয়ে খুঁজুন"
            style="width:100%;margin-bottom:12px">
          <div id="memberDirectory">সদস্য তালিকা লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="finance" hidden>
        <section class="panel">
          <h2 class="heading-green">সংগঠনের আর্থিক সারাংশ</h2>
          <div class="tiles">
          <article><b id="financePaymentTotal">৳ ০</b><span>মোট জমা</span></article>
            <article><b id="financeDonation">৳ ০</b><span>মোট অনুদান</span></article>
            <article><b id="financeExpense">৳ ০</b><span>মোট খরচ</span></article>
            <article><b id="financeBalance">৳ ০</b><span>অবশিষ্ট অর্থ</span></article>
          </div>
          <p id="financeMessage">আর্থিক হিসাব লোড হচ্ছে...</p>
        </section>
        <section class="panel">
          <h2 class="heading-blue">হিসাবের স্বচ্ছতা</h2>
          <p>সদস্যরা এখানে শুধু আর্থিক সারাংশ দেখতে পারবেন। হিসাব পরিবর্তনের অনুমতি অ্যাডমিনের থাকবে।</p>
        </section>
      </div>

      
<div data-page="dues" hidden>
  <style>
    .un-dues-page {
      color: #173b5e;
      padding-bottom: 15px;
    }
    .un-dues-page * {
      box-sizing: border-box;
    }
    .un-dues-header {
      background: linear-gradient(135deg,#063b70,#087ac1);
      color: white;
      padding: 20px 16px;
      border-radius: 0 0 22px 22px;
      text-align: center;
      box-shadow: 0 5px 18px #07549a30;
    }
    .un-dues-header h2 {
      color: white;
      margin: 0;
      font-size: 23px;
    }
    .un-dues-card {
      background: white;
      border: 1px solid #d8e7f5;
      border-radius: 18px;
      padding: 18px;
      margin: 15px 0;
      box-shadow: 0 5px 18px rgba(7,84,154,.08);
    }
    .un-dues-brand {
      text-align: center;
      padding: 12px 5px 18px;
    }
    .un-dues-brand img {
      width: 82px;
      height: 82px;
      object-fit: contain;
      padding: 5px;
      background: white;
      border-radius: 18px;
      border: 1px solid #d8e7f5;
    }
    .un-dues-brand h3 {
      color: #07549a;
      margin: 10px 0 3px;
      font-size: 19px;
    }
    .un-dues-brand strong {
      color: #1685d4;
    }
    .un-dues-heading {
      color: #07549a;
      font-size: 18px;
      font-weight: 800;
      border-bottom: 2px solid #e1effb;
      padding-bottom: 10px;
      margin: 0 0 14px;
    }
    .un-bkash-card {
      background: linear-gradient(135deg,#07549a,#1685d4);
      color: white;
      text-align: center;
      border-radius: 18px;
      padding: 22px 16px;
      margin: 15px 0;
      box-shadow: 0 7px 18px #07549a30;
    }
    .un-bkash-card h3 {
      color: white;
      margin: 0 0 12px;
      font-size: 17px;
    }
    .un-bkash-number {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: .5px;
      margin: 10px 0 17px;
    }
    .un-copy-btn {
      width: 100%;
      min-height: 48px;
      border: 0;
      border-radius: 12px;
      background: white;
      color: #07549a;
      font-weight: 800;
      font-size: 15px;
    }
    .un-instruction {
      background: #edf6ff;
      border: 1px solid #c9e3fa;
      border-left: 5px solid #1685d4;
      padding: 15px;
      border-radius: 13px;
      line-height: 1.8;
      margin: 12px 0;
    }
    .un-pay-choice {
      display: block;
      width: 100%;
      min-height: 58px;
      margin: 12px 0;
      padding: 14px;
      border-radius: 14px;
      font-size: 16px;
      font-weight: 800;
      cursor: pointer;
    }
    .un-pay-choice.trx {
      background: linear-gradient(135deg,#07549a,#1685d4);
      color: white;
      border: 0;
      box-shadow: 0 5px 13px #07549a30;
    }
    .un-pay-choice.no-trx {
      background: #edf6ff;
      color: #07549a;
      border: 2px solid #1685d4;
    }
    .un-application-form {
      background: #f5faff;
      border: 1px solid #c9e3fa;
      padding: 15px;
      border-radius: 14px;
      margin-top: 16px;
    }
    .un-application-form label {
      color: #07549a;
    }
    .un-submit-btn {
      width: 100%;
      min-height: 50px;
      margin-top: 16px;
      color: white;
      background: linear-gradient(135deg,#07549a,#1685d4);
      border: 0;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 800;
    }
    .un-dues-page [hidden] {
      display: none !important;
    }
  </style>

  <div class="un-dues-page">

    <div class="un-dues-header">
      <h2>চাঁদা</h2>
      <small>সদস্য চাঁদা ও পেমেন্ট ব্যবস্থাপনা</small>
    </div>

    <section class="un-dues-card">
      <div class="un-dues-brand">
        <img src="/logo.png" alt="সংগঠনের লোগো">
        <h3>উত্তর নলটেক সমাজ কল্যাণ সংগঠন</h3>
        <strong>একতাই শক্তি</strong>
      </div>

      <h3 class="un-dues-heading">আমার চাঁদার হিসাব</h3>
      <div id="myDues">লোড হচ্ছে...</div>
    </section>

    <section class="un-bkash-card">
      <h3>বিকাশ পার্সোনাল নম্বর</h3>
      <div class="un-bkash-number" id="memberBkashNumber">
        +880 1315-042519
      </div>
      <button class="un-copy-btn" type="button" id="copyBkashNumber">
        নম্বর কপি করুন
      </button>
    </section>

    <section class="un-dues-card">
      <h3 class="un-dues-heading">পেমেন্ট সংক্রান্ত নির্দেশনা</h3>
      <div class="un-instruction">
        ১। প্রথমে উপরের নম্বরে চাঁদার টাকা পাঠান।<br>
        ২। টাকা পাঠানোর পর নিচের যেকোনো একটি পদ্ধতিতে আবেদন করুন।<br>
        ৩। অ্যাডমিন যাচাই করে অনুমোদন করলে টাকা চাঁদার হিসাবে যোগ হবে।<br>
        ৪। অনুমোদনের আগে টাকা জমা হিসেবে গণ্য হবে না।
      </div>
    </section>

    <section class="un-dues-card">
      <h3 class="un-dues-heading">পেমেন্ট আবেদন</h3>
      <p>আপনার টাকা পাঠানোর তথ্য অনুযায়ী আবেদন পদ্ধতি নির্বাচন করুন।</p>

      <button class="un-pay-choice trx"
        type="button" id="showTrxForm">
        ✓ TrxID দিয়ে আবেদন
      </button>

      <button class="un-pay-choice no-trx"
        type="button" id="showNoTrxForm">
        ✦ TrxID ছাড়া আবেদন
      </button>

      <div id="paymentApplicationForm" hidden
        class="un-application-form">

        <label>টাকার পরিমাণ</label>
        <input id="applicationAmount" type="number"
          min="1" placeholder="কত টাকা পাঠিয়েছেন">

        <label>টাকা পাঠানোর তারিখ</label>
        <input id="applicationDate" type="date">

        <label>পেমেন্ট মাধ্যম</label>
        <select id="applicationMethod">
          <option value="বিকাশ">বিকাশ</option>
          <option value="নগদ">নগদ</option>
          <option value="রকেট">রকেট</option>
        </select>

        <div id="trxField">
          <label>TrxID</label>
          <input id="applicationTrxId"
            type="text" placeholder="TrxID লিখুন">
        </div>

        <div id="lastFourField" hidden>
          <label>যে নম্বর থেকে টাকা পাঠিয়েছেন তার শেষ ৪ সংখ্যা</label>
          <input id="applicationLastFour"
            type="text" inputmode="numeric"
            maxlength="4" placeholder="শেষ ৪ সংখ্যা">
        </div>

        <button class="un-submit-btn"
          type="button" id="submitPaymentApplication">
          আবেদন জমা দিন
        </button>

        <p id="applicationMessage"></p>
      </div>
    </section>

    <section class="un-dues-card">
      <h3 class="un-dues-heading">
        আমার জমার ইতিহাস ও ডিজিটাল রশিদ
      </h3>
      <div id="myPayments">লোড হচ্ছে...</div>
    </section>

    <section class="un-dues-card">
      <h3 class="un-dues-heading">
        আমার পেমেন্ট আবেদনের অবস্থা
      </h3>
      <div id="myPaymentApplications">লোড হচ্ছে...</div>
    </section>

  </div>
</div>

      <div data-page="idcards" hidden>
        <section class="panel">
          <h2 class="heading-blue">আমার ডিজিটাল সদস্য আইডি কার্ড</h2>
          <div id="memberIdCard">
            <div class="panel">
              <h3>ডিজিটাল সদস্য পরিচয়পত্র</h3>
              <p>আপনার সদস্য পরিচয়পত্র প্রস্তুত হচ্ছে...</p>
            </div>
          </div>
        </section>
      </div>

      <div data-page="notices" hidden>
        <section class="panel">
          <h2 class="heading-red">নোটিশ ও ঘোষণা</h2>
          <div id="memberNotices">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="activities" hidden>
        <section class="panel">
          <h2 class="heading-purple">সংগঠনের কার্যক্রম</h2>
          <div id="memberActivities">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="rules" hidden>
        <section class="panel">
          <h2 class="heading-orange">সংগঠনের নিয়ম-কানুন</h2>
          <div id="memberRules">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="constitution" hidden>
        <section class="panel">
          <h2 class="heading-purple">সংগঠনের গঠনতন্ত্র</h2>
          <div id="memberConstitution">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="prayer" hidden>
        <section class="panel" style="text-align:center;background:linear-gradient(135deg,#075b4b,#063b35);color:white;border-radius:16px;padding:22px">
          <div style="color:#d4af37;font-size:12px;letter-spacing:2px">
            بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
          </div>
          <h2 style="color:white">🕌 নামাজের সময়সূচী</h2>
          <p id="prayerLocation">আপনার লোকেশন শনাক্ত হচ্ছে...</p>
          <div id="prayerTimes">সময়সূচী লোড হচ্ছে...</div>
          <p id="iftarTime"></p>
          <button type="button" id="detectLocation" class="btn">
            📍 আমার লোকেশন শনাক্ত করুন
          </button>
        </section>
        <section class="panel">
          <p>আল্লাহর কাছে সর্বাধিক প্রিয় আমল হলো সময়মতো সালাত আদায় করা।</p>
          <small>— সহিহ বুখারি: ৫২৭</small>
        </section>
      </div>

      <div data-page="contact" hidden>${contactHTML()}</div>
    </main>

        ${bottomNavigation([
      { id: 'home', icon: '⌂', label: 'হোম' },
      { id: 'dues', icon: '🤲', label: 'চাঁদা' },
      { id: 'members', icon: '♙', label: 'সদস্য' },
      { id: 'contact', icon: '☎', label: 'যোগাযোগ' }
    ])}
  `;

  setupNavigation();
  bindContactPage();
  setupMemberPaymentApplications();

  document.querySelectorAll('[data-goto]').forEach(button => {
    button.onclick = () => {
      const page = button.dataset.goto;
      document.querySelectorAll('[data-page]').forEach(item => {
        item.hidden = item.dataset.page !== page;
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });

  $('#saveMemberProfile').onclick = async () => {
    const message = $('#profileSaveMessage');
    const button = $('#saveMemberProfile');

    const fullName = $('#editFullName').value.trim();
    const phone = $('#editPhone').value.trim();
    const address = $('#editAddress').value.trim();
    const bloodGroup = $('#editBloodGroup').value;
    const occupation = $('#editOccupation').value.trim();

    if (!fullName) {
      message.textContent = 'আপনার পূর্ণ নাম লিখুন।';
      return;
    }

    button.disabled = true;
    message.textContent = 'প্রোফাইল সংরক্ষণ হচ্ছে...';

    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        fullName,
        phone,
        address,
        bloodGroup,
        occupation,
        updatedAt: serverTimestamp()
      });

      Object.assign(profile, {
        fullName,
        phone,
        address,
        bloodGroup,
        occupation
      });

      message.textContent = 'প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে।';
    } catch (error) {
      console.error('PROFILE UPDATE ERROR:', error);
      message.textContent = 'প্রোফাইল সংরক্ষণ করা যায়নি।';
    } finally {
      button.disabled = false;
    }
  };


  $('#uploadProfilePhoto').onclick = async () => {
    const photoInput = $('#profilePhotoInput');
    const button = $('#uploadProfilePhoto');
    const message = $('#photoMessage');
    const file = photoInput.files[0];

    if (!file) {
      message.textContent = 'আগে একটি ছবি নির্বাচন করুন।';
      return;
    }

    if (!file.type.startsWith('image/')) {
      message.textContent = 'শুধু ছবি নির্বাচন করুন।';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      message.textContent = 'ছবির সাইজ ১০ MB-এর কম হতে হবে।';
      return;
    }

    button.disabled = true;
    message.textContent = 'ছবি প্রস্তুত হচ্ছে...';

    let bitmap = null;

    try {
      bitmap = await createImageBitmap(file);

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('ছবি প্রস্তুত করা যাচ্ছে না।');
      }

      const maxDimension = 1000;
      const scale = Math.min(
        1,
        maxDimension / Math.max(bitmap.width, bitmap.height)
      );

      let width = Math.round(bitmap.width * scale);
      let height = Math.round(bitmap.height * scale);
      let blob = null;

      for (let i = 0; i < 10; i++) {
        canvas.width = width;
        canvas.height = height;

        context.clearRect(0, 0, width, height);
        context.drawImage(bitmap, 0, 0, width, height);

        const quality = Math.max(0.4, 0.82 - i * 0.06);

        blob = await new Promise(resolve => {
          canvas.toBlob(resolve, 'image/jpeg', quality);
        });

        if (!blob) {
          throw new Error('ছবি কমপ্রেস করা যায়নি।');
        }

        if (blob.size <= 300 * 1024) {
          break;
        }

        width = Math.round(width * 0.85);
        height = Math.round(height * 0.85);
      }

      if (!blob || blob.size > 300 * 1024) {
        throw new Error('ছবির সাইজ কমানো যায়নি। অন্য ছবি চেষ্টা করুন।');
      }

      const photoData = await new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(
          new Error('ছবি পড়া যায়নি।')
        );

        reader.readAsDataURL(blob);
      });

      message.textContent = 'ছবি সংরক্ষণ হচ্ছে...';

      const photoRef = doc(db, 'memberPhotos', currentUser.uid);

      await runTransaction(db, async transaction => {
        transaction.set(photoRef, {
          photoData,
          updatedAt: serverTimestamp()
        });
      });

      profile.photoURL = photoData;
      $('#profilePhoto').src = photoData;

      message.textContent = 'প্রোফাইল ছবি পরিবর্তন হয়েছে।';
      photoInput.value = '';

    } catch (error) {
      console.error('PHOTO UPLOAD ERROR:', error);
      message.textContent =
        'ছবি সংরক্ষণ করা যায়নি: ' + error.message;

    } finally {
      if (bitmap) bitmap.close();
      button.disabled = false;
    }
  };


  let directoryMembers = [];

  const renderDirectory = () => {
    const search = ($('#memberDirectorySearch').value || '').toLowerCase();

    const filtered = directoryMembers.filter(member => {
  const name = String(member.fullName || '').toLowerCase();
  const job = String(member.occupation || '').toLowerCase();
  const id = String(member.uid || member.id || '').toLowerCase();
  const number = String(member.memberNumber || '').toLowerCase();

  return name.includes(search) ||
    job.includes(search) ||
    id.includes(search) ||
    number.includes(search);
});

    $('#memberDirectory').innerHTML = filtered.length
  ? filtered.map(member => `
      <div class="noticeitem" style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
        <img src="${esc(member.photoURL || '/logo.png')}"
          style="width:48px;height:48px;object-fit:cover;border-radius:50%"
          alt="সদস্য">
        <div>
          <b>${esc(member.fullName || 'নাম নেই')}</b>
          <p>সদস্য নম্বর: ${esc(formatMemberNumber(member.memberNumber, 'নম্বর নেই'))}</p>
          <p>আইডি: ${esc(String(member.uid || member.id || '').slice(0,10).toUpperCase())}</p>
          <p>পেশা: ${esc(member.occupation || 'উল্লেখ নেই')}</p>
          <p style="font-family:'Noto Sans Bengali','Noto Sans',sans-serif;font-size:16px;font-weight:500;letter-spacing:0.3px;line-height:1.8;white-space:nowrap;overflow:visible;">
  যোগদানের তারিখ: ${dateText(member.createdAt || member.joinDate)}
</p>
        </div>
      </div>
    `).join('')
  : '<p>কোনো সদস্য পাওয়া যায়নি।</p>';
  };

  $('#memberDirectorySearch').addEventListener('input', renderDirectory);

  try {
     const users = await getList('publicMembers');

directoryMembers = await Promise.all(
  users
    .filter(member =>
      member.status === 'approved' &&
      member.role !== 'admin'
    )
    .map(async member => {
      const uid = member.uid || member.id;

      let photoURL = member.photoURL || '/logo.png';

      try {
        const photoSnap = await getDoc(
          doc(db, 'memberPhotos', uid)
        );

        if (photoSnap.exists()) {
          const photoData = photoSnap.data().photoData;

          if (photoData) {
            photoURL = photoData;
          }
        }
      } catch (error) {
        console.error('MEMBER PHOTO LOAD ERROR:', uid, error);
      }

      return {
        ...member,
        uid,
        photoURL
      };
    })
).then(members =>
  members.sort((a, b) =>
    Number(a.memberNumber || 0) -
    Number(b.memberNumber || 0)
  )
);

const memberCountSnap = await getDoc(
  doc(db, 'publicFinance', 'summary')
);

const memberCountData = memberCountSnap.exists()
  ? memberCountSnap.data()
  : {};

$('#memberDashboardCount').textContent =
  Number(memberCountData.approvedMemberCount || 0)
    .toLocaleString('bn-BD');

renderDirectory();
  } catch (error) {
    console.error('MEMBER DIRECTORY ERROR:', error);
    $('#memberDashboardCount').textContent = 'লোড হয়নি';
    $('#memberDirectory').textContent =
      'সদস্য তালিকা দেখার অনুমতি নেই অথবা তথ্য লোড করা যায়নি।';
  }
  
try {
  const financeSnap = await getDoc(
    doc(db, 'publicFinance', 'summary')
  );

  if (!financeSnap.exists()) {
    throw new Error('পাবলিক আর্থিক সারাংশ এখনো তৈরি হয়নি।');
  }

  const finance = financeSnap.data();
  
  const paymentTotal = Number(finance.paymentTotal) || 0;
  const donationTotal = Number(finance.donationTotal) || 0;
  const expenseTotal = Number(finance.expenseTotal) || 0;
  const balance = Number(finance.balance) || 0;

  const fmt = value => money(value);
  
  $('#memberPaymentTotal').textContent = fmt(paymentTotal);
  $('#financePaymentTotal').textContent = fmt(paymentTotal);
  $('#memberDonationTotal').textContent = fmt(donationTotal);
  $('#memberExpenseTotal').textContent = fmt(expenseTotal);
  $('#memberBalanceTotal').textContent = fmt(balance);

  $('#financeDonation').textContent = fmt(donationTotal);
  $('#financeExpense').textContent = fmt(expenseTotal);
  $('#financeBalance').textContent = fmt(balance);

  $('#financeMessage').textContent =
    'হিসাবের সারাংশ সফলভাবে লোড হয়েছে।';

} catch (error) {
  console.error('MEMBER FINANCE ERROR:', error);

  $('#financeMessage').textContent =
    'আর্থিক হিসাব লোড করা যায়নি। অ্যাডমিনের সঙ্গে যোগাযোগ করুন।';
}

  try {
    const [dues, payments, notices, activities] = await Promise.all([
      getList('dues', [where('memberUid', '==', currentUser.uid)]),
      getList('payments', [where('memberUid', '==', currentUser.uid)]),
      getList('notices', [orderBy('createdAt', 'desc'), limit(30)]),
      getList('activities', [orderBy('createdAt', 'desc'), limit(30)])
    ]);

    $('#myDues').innerHTML = dues.length
      ? dues.map(d => `
        <div class="noticeitem">
          ${esc(d.month || '')} — ${money(d.amount)}
        </div>
      `).join('')
      : 'এখনো কোনো চাঁদা নির্ধারণ করা হয়নি।';

    $('#myPayments').innerHTML = renderPayments(payments);

    document.querySelectorAll('[data-receipt]').forEach(button => {
      button.onclick = () => {
        const payment = payments.find(
          p => p.id === button.dataset.receipt
        );
        if (payment) openReceipt(payment);
      };
    });

    $('#memberNotices').innerHTML = notices.length
      ? notices.map(n => `
        <div class="noticeitem">
          <h3>${esc(n.title)}</h3>
          <p>${esc(n.body)}</p>
        </div>
      `).join('')
      : 'এখনো কোনো নোটিশ প্রকাশিত হয়নি।';

    $('#memberActivities').innerHTML = activities.length
      ? activities.map(a => `
        <div class="noticeitem">
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.body || '')}</p>
        </div>
      `).join('')
      : 'এখনো কোনো কার্যক্রম প্রকাশিত হয়নি।';

    await Promise.all([
      loadMemberRules(),
      loadMemberConstitution()
    ]);
  } catch (error) {
    console.error('MEMBER DATA ERROR:', error);
    alert('কিছু তথ্য লোড করতে সমস্যা হয়েছে।');
  }

  async function loadPrayerTimes(lat, lon) {
    const prayerLocation = $('#prayerLocation');
    const prayerTimes = $('#prayerTimes');
    const iftarTime = $('#iftarTime');

    prayerLocation.textContent = 'আপনার লোকেশন শনাক্ত হয়েছে';
    prayerTimes.textContent = 'সময়সূচী লোড হচ্ছে...';

    try {
      const today = new Date();
      const date =
        String(today.getDate()).padStart(2, '0') + '-' +
        String(today.getMonth() + 1).padStart(2, '0') + '-' +
        today.getFullYear();

      const url =
        `https://api.aladhan.com/v1/timings/${date}` +
        `?latitude=${lat}&longitude=${lon}&method=3`;

      const response = await fetch(url);
      const result = await response.json();

      if (result.code !== 200) {
        throw new Error('সময়সূচী পাওয়া যায়নি');
      }

      const times = result.data.timings;

      const format12Hour = time => {
        const [h, m] = time.split(':').map(Number);
        const period = h >= 12 ? 'PM' : 'AM';
        const hour = h % 12 || 12;

        return `${String(hour).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
      };

      prayerTimes.innerHTML = `
  <div class="tiles">
    <article><span>🌙 সেহরি শেষ</span><b>${format12Hour(times.Fajr)}</b></article>
    <article><span>🌅 ফজর</span><b>${format12Hour(times.Fajr)}</b></article>
    <article><span>☀️ সূর্যোদয়</span><b>${format12Hour(times.Sunrise)}</b></article>
    <article><span>🕛 যোহর</span><b>${format12Hour(times.Dhuhr)}</b></article>
    <article><span>🌤️ আসর</span><b>${format12Hour(times.Asr)}</b></article>
    <article><span>🌇 মাগরিব</span><b>${format12Hour(times.Maghrib)}</b></article>
    <article><span>🌙 এশা</span><b>${format12Hour(times.Isha)}</b></article>
  </div>
`;

iftarTime.textContent =
  '🌙 আজকের ইফতারের সময়: ' + format12Hour(times.Maghrib);
          } catch (error) {
      console.error('PRAYER TIME ERROR:', error);
      prayerTimes.textContent =
        'নামাজের সময় লোড হয়নি। আবার চেষ্টা করুন।';
    }
  }

  
function detectPrayerLocation() {
  const prayerLocation = $('#prayerLocation');

  // আগে সংরক্ষিত লোকেশন আছে কি না দেখুন
  try {
    const savedLocation = localStorage.getItem('prayerLocationCoords');

    if (savedLocation) {
      const coords = JSON.parse(savedLocation);

      if (
        typeof coords.latitude === 'number' &&
        typeof coords.longitude === 'number'
      ) {
        prayerLocation.textContent = 'সংরক্ষিত লোকেশন ব্যবহার হচ্ছে...';

        loadPrayerTimes(
          coords.latitude,
          coords.longitude
        );

        return;
      }
    }
  } catch (error) {
    console.error('SAVED LOCATION ERROR:', error);
  }

  prayerLocation.textContent = 'প্রথমবার লোকেশন শনাক্ত হচ্ছে...';

  if (!navigator.geolocation) {
    prayerLocation.textContent =
      'আপনার ব্রাউজারে লোকেশন সুবিধা নেই।';
    return;
  }

  navigator.geolocation.getCurrentPosition(
    position => {
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;

      // লোকেশন ব্রাউজারে সংরক্ষণ করুন
      try {
        localStorage.setItem(
          'prayerLocationCoords',
          JSON.stringify({
            latitude: latitude,
            longitude: longitude
          })
        );
      } catch (error) {
        console.error('LOCATION SAVE ERROR:', error);
      }

      prayerLocation.textContent = 'লোকেশন সংরক্ষিত হয়েছে।';

      loadPrayerTimes(latitude, longitude);
    },
    () => {
      prayerLocation.textContent =
        'লোকেশন অনুমতি দিন অথবা HTTPS সাইটে খুলুন।';
    },
    {
      enableHighAccuracy: true,
      timeout: 15000
    }
  );
}


  $('#detectLocation').onclick = detectPrayerLocation;
  
  detectPrayerLocation();

  console.log('ID CARD FUNCTION STARTED');
try {
  await setupMemberIdCard(profile);
} catch (error) {
  console.error('MEMBER ID CARD ERROR:', error);
  $('#memberIdCard').innerHTML =
    '<p>আইডি কার্ড লোড করা যায়নি।</p>';
}

bindLogout();
}

/* ADMIN DASHBOARD */

async function adminView() {
  const menuItems = [
    { id: 'dashboard', icon: '⌂', label: 'ড্যাশবোর্ড' },
    { id: 'members', icon: '♙', label: 'সদস্য ও আবেদন' },
    { id: 'idcards', icon: '🪪', label: 'সদস্য আইডি কার্ড' },
    { id: 'finance', icon: '🤲', label: 'চাঁদা ও আর্থিক হিসাব' },
    { id: 'content', icon: '▤', label: 'নোটিশ ও কার্যক্রম' },
    { id: 'rulesAdmin', icon: '📜', label: 'নিয়ম-কানুন পরিচালনা' },
    { id: 'constitutionAdmin', icon: '📖', label: 'গঠনতন্ত্র পরিচালনা' },
    { id: 'contact', icon: '☎', label: 'যোগাযোগ' }
  ];

  app.innerHTML = baseHeader() + menuDrawer(menuItems) + `
    <main class="app-main">
      <div data-page="dashboard">
        <section class="hero">
          <div class="eyebrow">ADMIN DASHBOARD</div>
          <h1>অ্যাডমিন প্যানেল</h1>
          <p>সংগঠনের সকল কার্যক্রম পরিচালনা করুন।</p>
        </section>

<section class="panel" style="
  text-align:center;
  background:linear-gradient(135deg,#087f46,#0aa86b);
  color:white;
  padding:28px 15px;
">
  <div style="font-size:18px;font-weight:700">
    মোট অনুমোদিত সদস্য
  </div>

  <div id="memberCountHero" style="
    font-size:52px;
    font-weight:900;
    line-height:1.3;
  ">০</div>

  <div style="font-size:14px">
    উত্তর নলটেক সমাজ কল্যাণ সংগঠন
  </div>
</section>

        <section class="tiles">
          <article><b id="memberCount">০</b><span>মোট সদস্য</span></article>
          <article><b id="pendingCount">০</b><span>নতুন আবেদন</span></article>
          <article><b id="donationTotal">৳ ০</b><span>মোট অনুদান</span></article>
          <article><b id="expenseTotal">৳ ০</b><span>মোট খরচ</span></article>
        </section>

        <section class="panel">
          <h2 class="heading-blue">আর্থিক হিসাবের সংক্ষিপ্ত বিবরণ</h2>
          <div id="financeReport">লোড হচ্ছে...</div>
        </section>
    </div>

      <div data-page="members" hidden>
        <section class="panel">
          <h2 class="heading-red">সদস্য আবেদন</h2>
          <div id="applicationList">লোড হচ্ছে...</div>
        </section>
        <section class="panel">
          <h2 class="heading-blue">সদস্য তালিকা</h2>

<button class="primary" id="assignOldMemberNumbers">
  পুরোনো সদস্যদের নম্বর তৈরি করুন
</button>

<div id="memberList">লোড হচ্ছে...</div>
<section class="panel">
  <h2 class="heading-red">নিষ্ক্রিয় সদস্য</h2>
  <p>পুরোনো সদস্যদের আবার সক্রিয় করুন।</p>
  <div id="inactiveMemberList">
    লোড হচ্ছে...
  </div>
</section>
        </section>
      </div>

      <div data-page="idcards" hidden>
  <section class="panel">
    <h2>🪪 সদস্য আইডি কার্ড</h2>
    <p>অনুমোদিত সদস্যদের আইডি কার্ড দেখুন ও প্রিন্ট করুন।</p>

    <input
      id="adminCardSearch"
      type="search"
      placeholder="সদস্যের নাম বা আইডি দিয়ে খুঁজুন"
      style="width:100%;margin:12px 0"
    >

    <div id="adminCardList">
      <p>সদস্য তালিকা লোড হচ্ছে...</p>
    </div>
  </section>

  <section
    id="adminCardPreview"
    class="panel"
    hidden
    style="margin-top:16px"
  >
    <h3>সদস্য আইডি কার্ড</h3>

    <div id="adminCardPreviewContent"></div>

    <button
      id="adminCardPrint"
      class="primary"
      style="margin-top:15px"
    >
      🖨️ আইডি কার্ড প্রিন্ট করুন
    </button>
  </section>
</div>

      <div data-page="finance" hidden>

      <section class="panel">
  <h2 class="heading-green">মাসিক চাঁদার নির্ধারিত টাকা</h2>

  <label>প্রতি মাসে একজন সদস্যের চাঁদা (টাকা)</label>
  <input
    id="monthlyDueSetting"
    type="number"
    min="100"
    max="5000"
    placeholder="যেমন: ২০০"
  >

  <button class="primary" id="saveMonthlyDueSetting">
    মাসিক চাঁদা সংরক্ষণ করুন
  </button>
</section>
        <section class="panel">
          <h2 class="heading-green">মাসিক চাঁদা নির্ধারণ</h2>
          <label>সদস্য নির্বাচন</label>
          <select id="dueMember"></select>
          <div id="dueMemberDetails"
     class="noticeitem"
     style="margin-top:10px;"
     hidden>
</div>
          <label>মাস</label>
          <input id="dueMonth" type="month">
          <label>চাঁদার পরিমাণ</label>
          <input id="dueAmount" type="number" min="100" max="5000">
          <button class="primary" id="saveDue">চাঁদা নির্ধারণ করুন</button>
        </section>

        <section class="panel">
          <h2 class="heading-blue">চাঁদা জমা গ্রহণ</h2>
          <label>সদস্য নির্বাচন</label>
          <select id="payMember"></select>
          <div id="payMemberDetails"
     class="noticeitem"
     style="margin-top:10px;"
     hidden>
</div>
          <label>মাস</label>
          <input id="payMonth" type="month">
          <label>জমার পরিমাণ</label>
          <input id="payAmount" type="number" min="1">
          <label>জমার মাধ্যম</label>
          <select id="payMethod">
            <option>নগদ</option>
            <option>বিকাশ</option>
            <option>নগদ (Nagad)</option>
            <option>ব্যাংক</option>
            <option>অন্যান্য</option>
          </select>
          <button class="primary" id="savePayment">জমা সংরক্ষণ ও রশিদ তৈরি</button>
        </section>

        <section class="panel donation-panel">
          <h2 class="heading-purple">🤲 অনুদান ও মানবিক সহায়তা</h2>
          <p>সংগঠনের জনকল্যাণমূলক তহবিলে প্রাপ্ত অনুদানের তথ্য সংরক্ষণ করুন।</p>
          <label>দাতার নাম</label>
          <input id="donor" placeholder="দাতার নাম">
          <label>পরিমাণ</label>
          <input id="donationAmount" type="number" min="1">
          <label>উদ্দেশ্য</label>
          <input id="donationPurpose" placeholder="অনুদানের উদ্দেশ্য">
          <button class="primary" id="saveDonation">🤲 অনুদান সংরক্ষণ করুন</button>
        </section>

        <section class="panel">
          <h2 class="heading-red">খরচ যোগ করুন</h2>
          <label>খরচের বিবরণ</label>
          <input id="expensePurpose" placeholder="খরচের বিবরণ">
          <label>পরিমাণ</label>
          <input id="expenseAmount" type="number" min="1">
          <label>তারিখ</label>
          <input id="expenseDate" type="date">
          <button class="primary" id="saveExpense">খরচ সংরক্ষণ করুন</button>
        </section>

        <section class="panel">
         <h2 class="heading-blue">আর্থিক হিসাব</h2>  
         <section class="panel">
  <h2 class="heading-blue">বিকাশ নম্বর পরিবর্তন</h2>

  <label for="adminBkashNumber">বিকাশ পার্সোনাল নম্বর</label>
  <input
    type="tel"
    id="adminBkashNumber"
    placeholder="+880 1XXXXXXXXX"
  >

  <button
    type="button"
    id="saveAdminBkashNumber"
    class="btn"
  >
    নম্বর সংরক্ষণ করুন
  </button>

  <p id="adminBkashMessage"></p>
</section>
         <div id="financeReport2">লোড হচ্ছে...</div>
                 <section class="panel">
          <h2 class="heading-purple">আর্থিক রেকর্ড এডিট ও রিসিট</h2>
          <p>চাঁদা, জমা, অনুদান ও খরচের তথ্য এখানে দেখা ও এডিট করা যাবে।</p>
          <div id="adminFinanceRecords">আর্থিক রেকর্ড লোড হচ্ছে...</div>
        </section>

        <section class="panel">
          <h2 class="heading-blue">সদস্যদের পেমেন্ট আবেদন</h2>
          <div id="adminPaymentApplications">
            পেমেন্ট আবেদন লোড হচ্ছে...
          </div>
        </section> 
        </section>
      </div>

      <div data-page="content" hidden>
        <section class="panel">
          <h2 class="heading-red">নোটিশ প্রকাশ</h2>
          <label>নোটিশের শিরোনাম</label>
          <input id="noticeTitle">
          <label>নোটিশের বিবরণ</label>
          <textarea id="noticeBody"></textarea>
          <button class="primary" id="publishNotice">নোটিশ প্রকাশ করুন</button>
        </section>

        <section class="panel">
          <h2 class="heading-purple">কার্যক্রম যোগ করুন</h2>
          <label>কার্যক্রমের শিরোনাম</label>
          <input id="activityTitle">
          <label>বিবরণ</label>
          <textarea id="activityBody"></textarea>
          <button class="primary" id="saveActivity">কার্যক্রম প্রকাশ করুন</button>
        </section>
      </div>

      <div data-page="rulesAdmin" hidden>
        <section class="panel">
          <h2 class="heading-orange">নিয়ম-কানুন পরিচালনা</h2>
          <label>নিয়মের শিরোনাম</label>
          <input id="ruleTitle" placeholder="যেমন: ১. সদস্যপদ">
          <label>নিয়মের বিস্তারিত</label>
          <textarea id="ruleBody" rows="5"></textarea>
          <button class="primary" id="saveRule">নিয়ম সংরক্ষণ করুন</button>
          <button class="secondary" id="cancelRuleEdit" hidden>সম্পাদনা বাতিল</button>
        </section>

        <section class="panel">
          <h2 class="heading-blue">প্রকাশিত নিয়মাবলি</h2>
          <div id="adminRules">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="constitutionAdmin" hidden>
        <section class="panel">
          <h2 class="heading-purple">গঠনতন্ত্র পরিচালনা</h2>
          <p>গঠনতন্ত্র সাধারণ সভায় অনুমোদনের পর অনুমোদিত হিসেবে চিহ্নিত করুন।</p>

          <label>গঠনতন্ত্রের অনুমোদনের অবস্থা</label>
          <select id="constitutionStatus">
            <option value="draft">অনুমোদনের অপেক্ষায়</option>
            <option value="approved">সাধারণ সভায় অনুমোদিত</option>
          </select>
          <button class="secondary" id="saveConstitutionStatus">অবস্থা সংরক্ষণ করুন</button>

          <label>ধারা / অধ্যায়ের শিরোনাম</label>
          <input id="constitutionTitle" placeholder="যেমন: প্রথম অধ্যায় — নাম ও পরিচয়">
          <label>বিস্তারিত</label>
          <textarea id="constitutionBody" rows="7" placeholder="গঠনতন্ত্রের বিস্তারিত লিখুন"></textarea>
          <button class="primary" id="saveConstitution">গঠনতন্ত্র সংরক্ষণ করুন</button>
          <button class="secondary" id="cancelConstitutionEdit" hidden>সম্পাদনা বাতিল</button>
        </section>

        <section class="panel">
          <h2 class="heading-blue">সংরক্ষিত গঠনতন্ত্র</h2>
          <div id="adminConstitution">লোড হচ্ছে...</div>
        </section>
      </div>

      <div data-page="contact" hidden>${contactHTML()}</div>
    </main>

    ${bottomNavigation([
      { id: 'dashboard', icon: '⌂', label: 'হোম' },
      { id: 'members', icon: '♙', label: 'সদস্য' },
      { id: 'finance', icon: '🤲', label: 'হিসাব' },
      { id: 'content', icon: '▤', label: 'প্রকাশনা' },
      { id: 'contact', icon: '☎', label: 'যোগাযোগ' }
    ])}

    ${footer()}`;

  bindLogout();
  setupNavigation();
  bindContactPage();

  $('#saveDue').onclick = saveDue;
  $('#saveMonthlyDueSetting').onclick = saveMonthlyDueSetting;
  $('#saveAdminBkashNumber').onclick = saveAdminBkashNumber;
  $('#savePayment').onclick = savePayment;
  $('#saveDonation').onclick = saveDonation;
  $('#saveExpense').onclick = saveExpense;
  $('#publishNotice').onclick = publishNotice;
  $('#saveActivity').onclick = saveActivity;
  $('#saveRule').onclick = saveRule;
  $('#cancelRuleEdit').onclick = cancelRuleEdit;
  $('#saveConstitution').onclick = saveConstitution;
  $('#cancelConstitutionEdit').onclick = cancelConstitutionEdit;
  $('#saveConstitutionStatus').onclick = saveConstitutionStatus;
 
  setupAdminMemberCards();
  $('#assignOldMemberNumbers').onclick = assignOldMemberNumbers;
  await refreshAdmin();
}
async function setupAdminMemberCards() {
  const list = document.getElementById('adminCardList');
  const search = document.getElementById('adminCardSearch');
  const preview = document.getElementById('adminCardPreview');
  const previewContent = document.getElementById('adminCardPreviewContent');
  const printButton = document.getElementById('adminCardPrint');

  if (!list || !search || !preview || !previewContent) return;

  let members = [];

  const esc = value => String(value || 'তথ্য নেই').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  try {
    const users = await getList('users');

    members = users.filter(member =>
      member.status === 'approved' &&
      member.role !== 'admin'
    );

    if (!members.length) {
      list.innerHTML = '<p>অনুমোদিত সদস্য পাওয়া যায়নি।</p>';
      return;
    }

    function renderList() {
      const term = search.value.trim().toLowerCase();

      const filtered = members.filter(member => {
        const name = member.fullName || member.name || '';
        const id = member.memberNumber != null
  ? formatMemberNumber(member.memberNumber, 'আইডি নেই')
  : (member.memberId || member.id || 'আইডি নেই');
        return name.toLowerCase().includes(term) ||
          String(id).toLowerCase().includes(term);
      });

      if (!filtered.length) {
        list.innerHTML = '<p>কোনো সদস্য পাওয়া যায়নি।</p>';
        return;
      }

      list.innerHTML = filtered.map((member, index) => {
        const name = member.fullName || member.name || 'নাম নেই';
        const id = member.memberNumber != null
  ? formatMemberNumber(member.memberNumber, 'আইডি নেই')
  : (member.memberId || member.id || 'আইডি নেই');

        return `
          <div class="panel" style="margin:10px 0">
            <b>${esc(name)}</b>
            <p>সদস্য আইডি: ${esc(id)}</p>
            <button class="primary" data-card-index="${index}">
              আইডি কার্ড দেখুন
            </button>
          </div>
        `;
      }).join('');

      list.querySelectorAll('[data-card-index]').forEach(button => {
        button.onclick = () => {
          const filtered = members.filter(member => {
            const term = search.value.trim().toLowerCase();
            const name = (member.fullName || member.name || '').toLowerCase();
            const id = String(member.memberId || member.id || '').toLowerCase();
            return name.includes(term) || id.includes(term);
          });

          const member = filtered[Number(button.dataset.cardIndex)];
          if (member) showCard(member);
        };
      });
    }

    function showCard(member) {
   const id = formatMemberNumber(
  member.memberNumber ?? member.memberId ?? member.memberNo,
  'আইডি নেই'
);
      const name = member.fullName || member.name || 'সদস্যের নাম';
      const phone = member.phone || member.phoneNumber || '';
      const blood = member.bloodGroup || '';
      const address = member.address || '';
      const occupation = member.occupation || '';
      const photo = member.photoURL || member.photoUrl || member.photo || '';

      const joiningDate =
  member.approvedAt ||
  member.joinDate ||
  member.joiningDate ||
  member.createdAt;

const joinDate = dateText(joiningDate);

        

      previewContent.innerHTML = `
        <div style="
          max-width:480px;
          margin:auto;
          border:3px solid #d7a72c;
          border-radius:22px;
          overflow:hidden;
          background:white;
          color:#064b25;
          font-family:system-ui,sans-serif;
          box-shadow:0 5px 18px #0002
        ">
          <div style="
            text-align:center;
            padding:15px 10px 25px;
            color:white;
            background:linear-gradient(130deg,#003d1c,#00813a);
            clip-path:polygon(0 0,100% 0,100% 80%,70% 100%,0 82%)
          ">
            <img src="/logo.png" style="
              width:65px;height:65px;object-fit:contain;
              border:3px solid #e5bd45;border-radius:50%;
              background:white;padding:3px
            ">
            <h3 style="margin:8px 0 3px">
              উত্তর নলটেক সমাজ কল্যাণ সংগঠন
            </h3>
            <small>একতাই শক্তি · Unity is Strength</small>
            <div style="
              display:inline-block;margin-top:10px;padding:7px 20px;
              background:linear-gradient(90deg,#e9b735,#fff0a0);
              color:#075126;font-weight:900;border-radius:10px 20px
            ">★ সদস্য পরিচয়পত্র ★</div>
          </div>

          <div style="
            display:grid;grid-template-columns:34% 1fr;
            gap:10px;padding:10px
          ">
            <div>
              <div style="
                padding:4px;border:3px solid #d9aa32;
                border-radius:15px;background:#e8f3e8
              ">
                ${
                  photo
                    ? `<img src="${esc(photo)}" style="
                        width:100%;aspect-ratio:3/4;object-fit:cover;
                        border-radius:10px
                      ">`
                    : `<div style="
                        aspect-ratio:3/4;display:flex;
                        align-items:center;justify-content:center;
                        font-size:11px
                      ">ছবি নেই</div>`
                }
              </div>

              <div style="
                margin-top:6px;padding:5px;text-align:center;
                color:white;background:#00813a;border-radius:20px;
                font-size:11px;font-weight:900
              ">অনুমোদিত সদস্য</div>
            </div>

            <div style="min-width:0">
              <h3 style="margin:0 0 6px;overflow-wrap:anywhere">
                ${esc(name)}
              </h3>

              <div style="
                padding:7px;color:white;background:#00652c;
                border:2px solid #d9aa32;border-radius:12px;
                font-size:11px;overflow-wrap:anywhere
              ">সদস্য আইডি: ${esc(id)}</div>

              <div style="font-size:12px;line-height:1.5">
                <p>মোবাইল: ${esc(phone)}</p>
                <p>রক্তের গ্রুপ: ${esc(blood)}</p>
                <p>ঠিকানা: ${esc(address)}</p>
                <p>পেশা: ${esc(occupation)}</p>
                <p>সদস্যপদ: অনুমোদিত</p>
                <p>যোগদানের তারিখ: ${esc(joinDate)}</p>
              </div>
            </div>
          </div>

          <div style="
            text-align:center;padding:8px;
            background:#fff0a0;color:#075126;
            font-weight:900;font-size:12px
          ">উত্তর নলটেক সমাজ কল্যাণ সংগঠন</div>

          <div style="
            text-align:center;padding:12px;
            background:#00451e;color:white;font-size:11px
          ">
            সামাজিক উন্নয়ন, মানবকল্যাণ ও ঐক্যের জন্য আমরা একসাথে
          </div>
        </div>
      `;

      preview.hidden = false;
      preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    search.oninput = renderList;

    printButton.onclick = () => {
      window.print();
    };

    renderList();

  } catch (error) {
    console.error(error);
    list.innerHTML = '<p>সদস্য তালিকা লোড করা যায়নি।</p>';
  }
}

/* DEFAULT CONSTITUTION STORAGE */

async function ensureDefaultConstitution(items) {
  const chapters = items.filter(item => item.id !== '_settings');

  if (chapters.length) return chapters;

  const defaults = defaultConstitution();

  for (let i = 0; i < defaults.length; i++) {
    await addDoc(collection(db, 'constitution'), {
      ...defaults[i],
      sortOrder: i + 1,
      isDefault: true,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });
  }

  return (await getList('constitution'))
    .filter(x => x.id !== '_settings');
}

/* ADMIN DATA */

async function editAdminMember(uid) {
  try {
    const snap = await getDoc(doc(db, 'users', uid));

    if (!snap.exists()) {
      throw new Error('সদস্যের তথ্য পাওয়া যায়নি।');
    }

    const member = snap.data();

    const fullName = prompt(
      'সদস্যের নাম:',
      member.fullName || member.name || ''
    );
    if (fullName === null) return;

    const phone = prompt(
      'মোবাইল নম্বর:',
      member.phone || ''
    );
    if (phone === null) return;

    const address = prompt(
      'ঠিকানা:',
      member.address || ''
    );
    if (address === null) return;

    const bloodGroup = prompt(
      'রক্তের গ্রুপ:',
      member.bloodGroup || ''
    );
    if (bloodGroup === null) return;

    const occupation = prompt(
      'পেশা:',
      member.occupation || ''
    );
    if (occupation === null) return;

    const updatedData = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      bloodGroup: bloodGroup.trim(),
      occupation: occupation.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    };

    await updateDoc(doc(db, 'users', uid), updatedData);

    await setDoc(
      doc(db, 'publicMembers', uid),
      {
        ...updatedData,
        status: member.status || 'approved'
      },
      { merge: true }
    );

    alert('সদস্যের তথ্য আপডেট হয়েছে।');

    await refreshAdmin();

  } catch (error) {
    alert('সদস্যের তথ্য এডিট করা যায়নি: ' + error.message);
  }
}


function renderAdminFinanceRecords(
  dues,
  payments,
  donations,
  expenses
) {
  const box = $('#adminFinanceRecords');
  if (!box) return;

  const records = [
    ...dues.map(x => ({ ...x, kind: 'dues' })),
    ...payments.map(x => ({ ...x, kind: 'payments' })),
    ...donations.map(x => ({ ...x, kind: 'donations' })),
    ...expenses.map(x => ({ ...x, kind: 'expenses' }))
  ];

  if (!records.length) {
    box.innerHTML = 'কোনো আর্থিক রেকর্ড নেই।';
    return;
  }

  const labels = {
    dues: 'নির্ধারিত চাঁদা',
    payments: 'চাঁদা জমা',
    donations: 'অনুদান',
    expenses: 'খরচ'
  };

  box.innerHTML = records.map(item => {
    const title =
      item.kind === 'dues'
        ? item.memberName || 'নাম পাওয়া যায়নি'
        : item.kind === 'payments'
          ? item.memberName || item.memberPhone || 'সদস্য'
          : item.kind === 'donations'
            ? item.donor || 'দাতা'
            : item.purpose || 'খরচ';

    return `
      <div class="noticeitem">
        <b>${escapeHTML(labels[item.kind])}</b>

        <p>${escapeHTML(title)}</p>

        ${
          item.kind === 'dues' || item.kind === 'payments'
            ? `
              <p>সদস্য নম্বর:
                ${escapeHTML(
                  item.kind === 'dues'
                    ? item.memberNumber || item.memberId || 'নেই'
                    : item.memberNumber || item.memberId || 'নেই'
                )}
              </p>
              <p>মোবাইল:
                ${escapeHTML(item.memberPhone || 'নেই')}
              </p>
            `
            : ''
        }

        <p>মাস / তারিখ:
          ${escapeHTML(item.month || item.date || '')}
        </p>

        <p>পরিমাণ: ${money(item.amount)}</p>

        ${
          item.kind === 'payments'
            ? `
              <p>রশিদ: ${escapeHTML(receiptNumber(item))}</p>
              <button class="primary"
                data-admin-receipt="${escapeHTML(item.id)}">
                রিসিট দেখুন / প্রিন্ট
              </button>
            `
            : ''
        }

        <button class="secondary"
          data-edit-finance="${escapeHTML(item.kind)}"
          data-finance-id="${escapeHTML(item.id)}">
          এডিট
        </button>

        <button class="secondary"
          data-delete-finance="${escapeHTML(item.kind)}"
          data-finance-id="${escapeHTML(item.id)}">
          মুছে ফেলুন
        </button>
      </div>
    `;
  }).join('');

  box.querySelectorAll('[data-edit-finance]').forEach(button => {
    button.onclick = () => editAdminFinanceRecord(
      button.dataset.editFinance,
      button.dataset.financeId
    );
  });

  box.querySelectorAll('[data-delete-finance]').forEach(button => {
    button.onclick = () => deleteAdminFinanceRecord(
      button.dataset.deleteFinance,
      button.dataset.financeId
    );
  });

  box.querySelectorAll('[data-admin-receipt]').forEach(button => {
    button.onclick = async () => {
      const payment = payments.find(
        p => p.id === button.dataset.adminReceipt
      );

      if (payment) openReceipt(payment);
    };
  });
}


async function deleteAdminFinanceRecord(kind, id) {
  if (!confirm('এই রিসিট এবং সংশ্লিষ্ট আবেদন মুছে ফেলতে চান?')) {
    return;
  }

  try {
    if (kind === 'payments') {
      const paymentRef = doc(db, 'payments', id);

      await runTransaction(db, async transaction => {
        const paymentSnap = await transaction.get(paymentRef);

        if (!paymentSnap.exists()) {
          throw new Error('রিসিট পাওয়া যায়নি।');
        }

        const payment = paymentSnap.data();

        const applicationId =
          payment.applicationId ||
          (id.startsWith('app_') ? id.slice(4) : '');

        let applicationRef = null;
        let applicationSnap = null;

        if (applicationId) {
          applicationRef = doc(
            db,
            'paymentApplications',
            applicationId
          );

          applicationSnap = await transaction.get(applicationRef);
        }

        transaction.delete(paymentRef);

        if (applicationSnap && applicationSnap.exists()) {
          transaction.delete(applicationRef);
        }
      });
    } else {
      await deleteDoc(doc(db, kind, id));
    }

    alert('রিসিট ও সংশ্লিষ্ট আবেদন মুছে ফেলা হয়েছে।');
    await refreshAdmin();

  } catch (error) {
    console.error('DELETE FINANCE RECORD ERROR:', error);
    alert('মুছতে সমস্যা হয়েছে: ' + error.message);
  }
}



async function refreshAdmin() {
  try {
    const [
      users,
      dues,
      payments,
      donations,
      expenses,
      rules,
      constitution
    ] = await Promise.all([
      getList('users'),
      getList('dues'),
      getList('payments'),
      getList('donations'),
      getList('expenses'),
      getList('rules'),
      getList('constitution')
    ]);

    await loadConstitutionStatus();

    const monthlyDueSnap = await getDoc(
      doc(db, 'publicFinance', 'settings')
    );

    const monthlyDue = monthlyDueSnap.exists()
      ? Number(monthlyDueSnap.data().monthlyDue || 0)
      : 0;

    $('#monthlyDueSetting').value = monthlyDue || '';

    if (!$('#dueAmount').value) {
      $('#dueAmount').value = monthlyDue || '';
    }

    $('#payAmount').value = monthlyDue || '';

    // অনুমোদিত সদস্যদের তালিকা
    let members = await Promise.all(
      users
        .filter(u =>
          u.status === 'approved' &&
          u.role !== 'admin'
        )
        .map(async u => {
          const uid = u.uid || u.id;
          let photoURL = u.photoURL || '/logo.png';

          try {
            const photoSnap = await getDoc(
              doc(db, 'memberPhotos', uid)
            );

            if (photoSnap.exists()) {
              const photoData =
                photoSnap.data().photoData;

              if (photoData) {
                photoURL = photoData;
              }
            }
          } catch (photoError) {
            console.error(
              'ADMIN MEMBER PHOTO ERROR:',
              uid,
              photoError
            );
          }

          return {
            ...u,
            uid,
            photoURL: photoURL || '/logo.png'
          };
        })
    );

    const pending = users.filter(
      u => u.status === 'pending'
    );
    
const inactiveMembers = users.filter(
  u => u.status === 'inactive' &&
       u.role !== 'admin'
);
    
    // সদস্য সংখ্যা
    $('#memberCount').textContent =
      members.length.toLocaleString('bn-BD');

    $('#memberCountHero').textContent =
      members.length.toLocaleString('bn-BD');

    $('#pendingCount').textContent =
      pending.length.toLocaleString('bn-BD');

    // মোট জমা
    const paymentSum = payments.reduce(
      (s, x) => s + Number(x.amount || 0), 0
    );

    // মোট অনুদান
    const donationSum = donations.reduce(
      (s, x) => s + Number(x.amount || 0), 0
    );

    // মোট খরচ
    const expenseSum = expenses.reduce(
      (s, x) => s + Number(x.amount || 0), 0
    );

    // পাবলিক আর্থিক সারাংশ
    const totalPayment = Number(paymentSum) || 0;
    const totalDonation = Number(donationSum) || 0;
    const totalExpense = Number(expenseSum) || 0;

    const totalIncome = totalPayment + totalDonation;
    const remainingBalance = totalIncome - totalExpense;

    await setDoc(doc(db, 'publicFinance', 'summary'), {
      paymentTotal: totalPayment,
      donationTotal: totalDonation,
      totalIncome: totalIncome,
      expenseTotal: totalExpense,
      balance: remainingBalance,

      approvedMemberCount: members.filter(
        u => u.role !== 'admin'
      ).length,

      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    });

    $('#donationTotal').textContent = money(donationSum);
    $('#expenseTotal').textContent = money(expenseSum);

    // নতুন সদস্য আবেদন

$('#applicationList').innerHTML = pending.length
  ? pending.map(u => {
      const applicantId = u.id || u.uid || '';
      return `
        <div class="applicant">
          <div style="line-height:1.9;padding:8px 0;">
            <b>নাম: ${escapeHTML(u.fullName || u.name || 'নাম পাওয়া যায়নি')}</b>
            <p>ইমেইল: ${escapeHTML(u.email || 'নেই')}</p>
            <p>মোবাইল: ${escapeHTML(u.phone || 'নেই')}</p>
            <p>ঠিকানা: ${escapeHTML(u.address || 'নেই')}</p>
            <p>আবেদন: অনুমোদনের অপেক্ষায়</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button
              data-approve="${escapeHTML(applicantId)}"
              ${!applicantId ? 'disabled' : ''}
            >অনুমোদন</button>
            <button
              data-reject="${escapeHTML(applicantId)}"
              ${!applicantId ? 'disabled' : ''}
            >বাতিল</button>
          </div>
        </div>
      `;
    }).join('')
  : 'নতুন আবেদন নেই।';

document.querySelectorAll('[data-approve]').forEach(button => {
  button.onclick = async () => {
    const applicantId = button.dataset.approve;

    if (!applicantId) {
      alert('আবেদনকারীর ID পাওয়া যায়নি।');
      return;
    }

    button.disabled = true;

    try {
      await changeStatus(applicantId, 'approved');
    } catch (error) {
      console.error('APPROVE ERROR:', error);
      alert('অনুমোদন করা যায়নি: ' + error.message);
      button.disabled = false;
    }
  };
});

document.querySelectorAll('[data-reject]').forEach(button => {
  button.onclick = async () => {
    const applicantId = button.dataset.reject;

    if (!applicantId) {
      alert('আবেদনকারীর ID পাওয়া যায়নি।');
      return;
    }

    button.disabled = true;

    try {
      await changeStatus(applicantId, 'rejected');
    } catch (error) {
      console.error('REJECT ERROR:', error);
      alert('বাতিল করা যায়নি: ' + error.message);
      button.disabled = false;
    }
  };
});
    // অনুমোদিত সদস্য তালিকা
    $('#memberList').innerHTML = members.length
      ? members.map(u => {
          const memberId = String(u.id || '');

          const photoURL =
            typeof u.photoURL === 'string' &&
            u.photoURL
              ? u.photoURL
              : '/logo.png';

          return `
            <div class="noticeitem">
              <div style="display:flex;align-items:center;gap:12px;">
                <img
                  src="${escapeHTML(photoURL)}"
                  alt="সদস্যের ছবি"
                  style="width:75px;height:75px;border-radius:50%;object-fit:cover;"
                >
                <div>
                  <b>${escapeHTML(u.fullName || u.name || 'নাম পাওয়া যায়নি')}</b>
                  <p>ফোন: ${escapeHTML(u.phone || 'নেই')}</p>
                  <p>ইমেইল: ${escapeHTML(u.email || 'নেই')}</p>
                </div>
              </div>

              <p>ঠিকানা: ${escapeHTML(u.address || 'নেই')}</p>
              <p>রক্তের গ্রুপ: ${escapeHTML(u.bloodGroup || 'নেই')}</p>
              <p>পেশা: ${escapeHTML(u.occupation || 'নেই')}</p>
              <p>সদস্য আইডি: ${escapeHTML(memberId.slice(0, 10).toUpperCase())}</p>
              <p>ভূমিকা: ${escapeHTML(u.role || 'member')}</p>

              <button
                class="primary"
                data-edit-member="${escapeHTML(memberId)}"
              >
                সদস্যের তথ্য এডিট
              </button>

              <button
                class="secondary"
                data-deactivate="${escapeHTML(memberId)}"
              >
                সদস্য নিষ্ক্রিয় করুন
              </button>
            </div>
          `;
        }).join('')
      : 'কোনো অনুমোদিত সদস্য নেই।';

    // সদস্যের তথ্য এডিট বাটন
    document.querySelectorAll('#memberList [data-edit-member]')
      .forEach(button => {
        button.onclick = () =>
          editAdminMember(button.dataset.editMember);
      });

    // সদস্য নিষ্ক্রিয় করার বাটন
    document.querySelectorAll('#memberList [data-deactivate]')
      .forEach(button => {
        button.onclick = async () => {
          const id = button.dataset.deactivate;

          if (!confirm('এই সদস্যকে নিষ্ক্রিয় করতে চান?')) {
            return;
          }

          button.disabled = true;

          try {
            await deactivateMember(id);
              
            await refreshAdmin();

            alert('সদস্য নিষ্ক্রিয় করা হয়েছে।');

          } catch (error) {
            console.error(error);

            alert('নিষ্ক্রিয় করা যায়নি: ' + error.message);

            button.disabled = false;
          }
        };
      });

    // চাঁদা ও পেমেন্টের সদস্য তালিকা
    const options = members.map(u => `
      <option value="${escapeHTML(u.id)}"
        data-phone="${escapeHTML(u.phone || '')}"
        data-name="${escapeHTML(u.fullName || u.name || '')}"
        data-member-number="${escapeHTML(u.memberNumber || '')}"
        data-address="${escapeHTML(u.address || '')}">
        সদস্য নং ${escapeHTML(u.memberNumber || 'নেই')} —
        ${escapeHTML(u.fullName || u.name || 'নাম নেই')} |
        ${escapeHTML(u.phone || 'ফোন নেই')}
      </option>
    `).join('');

    // সদস্য নির্বাচন বক্সে তালিকা বসানো
    const dueSelect = $('#dueMember');
    const paySelect = $('#payMember');

    if (dueSelect) {
      dueSelect.innerHTML =
        '<option value="">সদস্য নির্বাচন করুন</option>' + options;
    }

    if (paySelect) {
      paySelect.innerHTML =
        '<option value="">সদস্য নির্বাচন করুন</option>' + options;
    }

    // সদস্যের তথ্য দেখানোর ফাংশন
    function showMemberDetails(selectId, detailsId) {
      const select = $(selectId);
      const details = $(detailsId);

      if (!select || !details) return;

      const option = select.options[select.selectedIndex];

      if (!select.value || !option) {
        details.hidden = true;
        details.innerHTML = '';
        return;
      }

      details.hidden = false;

      details.innerHTML = `
        <b>সদস্য নম্বর:
          ${escapeHTML(option.dataset.memberNumber || 'নেই')}
        </b>
        <p>নাম:
          ${escapeHTML(option.dataset.name || 'নাম নেই')}
        </p>
        <p>ফোন:
          ${escapeHTML(option.dataset.phone || 'নেই')}
        </p>
        <p>ঠিকানা:
          ${escapeHTML(option.dataset.address || 'নেই')}
        </p>
      `;
    }

    // চাঁদা নির্ধারণের সদস্য
    if (dueSelect) {
      dueSelect.onchange = () =>
        showMemberDetails(
          '#dueMember',
          '#dueMemberDetails'
        );

      showMemberDetails(
        '#dueMember',
        '#dueMemberDetails'
      );
    }

    // চাঁদা জমা গ্রহণের সদস্য
    if (paySelect) {
      paySelect.onchange = () =>
        showMemberDetails(
          '#payMember',
          '#payMemberDetails'
        );

      showMemberDetails(
        '#payMember',
        '#payMemberDetails'
      );
    }

    // আর্থিক হিসাব
    const dueSum = dues.reduce(
      (s, x) => s + Number(x.amount || 0), 0
    );

    const report = `
      <p>মোট নির্ধারিত চাঁদা: <b>${money(dueSum)}</b></p>
      <p>মোট জমা: <b>${money(paymentSum)}</b></p>
      <p>মোট অনুদান: <b>${money(donationSum)}</b></p>
      <p>মোট খরচ: <b>${money(expenseSum)}</b></p>
      <p>জমা ও অনুদান থেকে খরচ বাদে:
        <b>${money(paymentSum + donationSum - expenseSum)}</b>
      </p>
    `;

    $('#financeReport').innerHTML = report;
    $('#financeReport2').innerHTML = report;

    renderAdminFinanceRecords(
      dues,
      payments,
      donations,
      expenses
    );

    // নিয়ম-কানুন
    renderAdminRules(rules);

    // গঠনতন্ত্র
    const constitutionItems =
      await ensureDefaultConstitution(constitution);

    renderAdminConstitution(
      sortByOrder(constitutionItems)
    );

    await loadAdminPaymentApplications();

    if ($('#constitutionStatus')) {
      $('#constitutionStatus').value = constitutionStatus;
    }

  } catch (error) {
    console.error(error);
    alert('অ্যাডমিন তথ্য লোড হয়নি। Firestore Rules পরীক্ষা করুন।');
  }
}


async function deactivateMember(uid) {
  const userRef = doc(db, 'users', uid);
  const publicRef = doc(db, 'publicMembers', uid);

  await runTransaction(db, async transaction => {
    const userSnap = await transaction.get(userRef);
    const publicSnap = await transaction.get(publicRef);

    if (!userSnap.exists()) {
      throw new Error('সদস্যের তথ্য পাওয়া যায়নি।');
    }

    transaction.update(userRef, {
      status: 'inactive',
      deactivatedAt: serverTimestamp()
    });

    if (publicSnap.exists()) {
      transaction.set(publicRef, {
        status: 'inactive',
        deactivatedAt: serverTimestamp()
      }, { merge: true });
    }
  });
}

async function reactivateMember(uid) {
  const userRef = doc(db, 'users', uid);
  const publicRef = doc(db, 'publicMembers', uid);

  await runTransaction(db, async transaction => {
    const userSnap = await transaction.get(userRef);
    const publicSnap = await transaction.get(publicRef);

    if (!userSnap.exists()) {
      throw new Error('পুরোনো সদস্যের তথ্য পাওয়া যায়নি।');
    }

    const user = userSnap.data();

    const oldNumber =
      user.memberNumber ||
      (publicSnap.exists()
        ? publicSnap.data().memberNumber
        : '');

    if (!oldNumber) {
      throw new Error('পুরোনো সদস্য নম্বর পাওয়া যায়নি।');
    }

    const publicData = {
      uid: uid,
      fullName: user.fullName || user.name || '',
      name: user.name || user.fullName || '',
      phone: user.phone || '',
      email: user.email || '',
      address: user.address || '',
      bloodGroup: user.bloodGroup || '',
      occupation: user.occupation || '',
      memberNumber: String(oldNumber),
      role: user.role || 'member',
      status: 'approved'
    };

    transaction.set(userRef, {
      status: 'approved',
      memberNumber: String(oldNumber),
      reactivatedAt: serverTimestamp()
    }, { merge: true });

    transaction.set(publicRef, {
      ...publicData,
      reactivatedAt: serverTimestamp()
    }, { merge: true });
  });
}


async function changeStatus(uid, status) {
  if (!uid) {
    throw new Error('আবেদনকারীর ID পাওয়া যায়নি।');
  }

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    throw new Error('আবেদনকারীর তথ্য পাওয়া যায়নি।');
  }

  const userData = userSnap.data();

  if (status === 'rejected') {
    await updateDoc(userRef, {
      status: 'rejected'
    });

    await refreshAdmin();
    alert('আবেদন বাতিল করা হয়েছে।');
    return;
  }

  if (status !== 'approved') {
    throw new Error('অনুমোদনের অবস্থা সঠিক নয়।');
  }

  // বর্তমান সদস্য নম্বরগুলো পড়া
  const [usersSnap, publicSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'publicMembers'))
  ]);

  const usedNumbers = new Set();

  function addUsedNumber(value) {
    const number = Number(value);

    if (Number.isInteger(number) && number > 0) {
      usedNumbers.add(number);
    }
  }

  usersSnap.forEach(item => {
    if (item.id !== uid) {
      addUsedNumber(item.data().memberNumber);
    }
  });

  publicSnap.forEach(item => {
    if (item.id !== uid) {
      addUsedNumber(item.data().memberNumber);
    }
  });

  // প্রথম খালি সদস্য নম্বর খোঁজা
  let memberNumber = 1;

  while (usedNumbers.has(memberNumber)) {
    memberNumber++;
  }

  const memberNumberText = String(memberNumber);
  const approvedAt = serverTimestamp();

  // সদস্যের মূল তথ্য অনুমোদন
  await updateDoc(userRef, {
    status: 'approved',
    memberNumber: memberNumberText,
    approvedAt
  });

  // QR যাচাইয়ের জন্য পাবলিক সদস্য তথ্য
  await setDoc(
    doc(db, 'publicMembers', uid),
    {
      uid: uid,
      fullName: userData.fullName || userData.name || '',
      name: userData.name || userData.fullName || '',
      phone: userData.phone || '',
      email: userData.email || '',
      address: userData.address || '',
      bloodGroup: userData.bloodGroup || '',
      occupation: userData.occupation || '',
      photoURL: userData.photoURL || '',
      memberNumber: memberNumberText,
      role: userData.role || 'member',
      status: 'approved',
      approvedAt
    },
    { merge: true }
  );

  await refreshAdmin();

  alert(
    'সদস্য অনুমোদন হয়েছে। সদস্য নম্বর: ' +
    memberNumberText
  );
}
      
async function assignOldMemberNumbers() {
  const button = $('#assignOldMemberNumbers');

  if (!confirm('পুরোনো সদস্যদের তথ্য ও নম্বর আপডেট করতে চান?')) {
    return;
  }

  button.disabled = true;
  button.textContent = 'সদস্যদের তথ্য আপডেট হচ্ছে...';

  try {
    const users = await getList('users');

    await runTransaction(db, async transaction => {
      const sequenceRef = doc(db, 'publicMeta', 'memberSequence');

      const approved = users.filter(member =>
        member.status === 'approved' &&
        member.role !== 'admin'
      );

      const refs = approved.map(member => ({
        userRef: doc(db, 'users', member.id),
        publicRef: doc(db, 'publicMembers', member.id)
      }));

      const sequenceSnap = await transaction.get(sequenceRef);

      const snapshots = await Promise.all(
        refs.flatMap(item => [
          transaction.get(item.userRef),
          transaction.get(item.publicRef)
        ])
      );

      let lastNumber = sequenceSnap.exists()
        ? Number(sequenceSnap.data().lastNumber || 0)
        : 0;

      const records = [];

      for (let i = 0; i < refs.length; i++) {
        const userSnap = snapshots[i * 2];
        const publicSnap = snapshots[i * 2 + 1];

        if (!userSnap.exists()) continue;

        const data = userSnap.data();

        const memberNumber =
          data.memberNumber ||
          (publicSnap.exists()
            ? publicSnap.data().memberNumber
            : '');

        const numericNumber = Number(memberNumber);

        if (Number.isInteger(numericNumber)) {
          lastNumber = Math.max(lastNumber, numericNumber);
        }

        records.push({
          userRef: refs[i].userRef,
          publicRef: refs[i].publicRef,
          data,
          memberNumber
        });
      }

      const getTime = value => {
        if (!value) return 0;
        if (value.toDate) return value.toDate().getTime();

        const time = new Date(value).getTime();
        return Number.isNaN(time) ? 0 : time;
      };

      records.sort((a, b) =>
        getTime(a.data.approvedAt || a.data.createdAt) -
        getTime(b.data.approvedAt || b.data.createdAt)
      );

      for (const member of records) {
        let memberNumber = member.memberNumber;

        if (!memberNumber) {
          lastNumber++;
          memberNumber = String(lastNumber).padStart(3, '0');
        }

        if (member.data.memberNumber !== memberNumber) {
          transaction.set(member.userRef, {
            memberNumber
          }, { merge: true });
        }

        const publicData = {
          ...member.data,
          memberNumber,
          status: 'approved',
          role: 'member'
        };

        delete publicData.password;

        transaction.set(
          member.publicRef,
          publicData,
          { merge: true }
        );
      }

      transaction.set(sequenceRef, {
        lastNumber,
        updatedAt: serverTimestamp()
      }, { merge: true });
    });

    alert('সদস্যদের তথ্য সফলভাবে আপডেট হয়েছে।');

    await refreshAdmin();

  } catch (error) {
    console.error('OLD MEMBER NUMBER ERROR:', error);
    alert('সদস্যদের তথ্য আপডেট হয়নি: ' + error.message);

  } finally {
    button.disabled = false;
    button.textContent = 'পুরোনো সদস্যদের নম্বর তৈরি করুন';
  }
}

async function saveMonthlyDueSetting() {
  try {
    const amount = Number($('#monthlyDueSetting').value);

    if (!Number.isFinite(amount) || amount < 100 || amount > 5000) {
      throw new Error('মাসিক চাঁদা ১০০ থেকে ৫,০০০ টাকার মধ্যে দিন।');
    }

    await setDoc(doc(db, 'publicFinance', 'settings'), {
      monthlyDue: amount,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    }, { merge: true });

    $('#dueAmount').value = amount;
    $('#payAmount').value = amount;

    alert('মাসিক চাঁদার নির্ধারিত টাকা সংরক্ষণ হয়েছে।');
  } catch (error) {
    alert(error.message);
  }
}

async function saveAdminBkashNumber() {
  const input = $('#adminBkashNumber');
  const message = $('#adminBkashMessage');
  const button = $('#saveAdminBkashNumber');

  try {
    const number = input.value.trim();

    if (!/^\+8801\d{9}$/.test(number.replace(/[\s-]/g, ''))) {
      throw new Error('সঠিক বাংলাদেশি বিকাশ নম্বর লিখুন।');
    }

    button.disabled = true;
    message.textContent = 'নম্বর সংরক্ষণ হচ্ছে...';

    await setDoc(doc(db, 'publicFinance', 'settings'), {
      bkashNumber: number,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    }, { merge: true });

    message.textContent = 'বিকাশ নম্বর সফলভাবে সংরক্ষণ হয়েছে।';
  } catch (error) {
    message.textContent = 'সংরক্ষণ করা যায়নি: ' + error.message;
  } finally {
    button.disabled = false;
  }
}

/* DUES AND PAYMENTS */

function selectedMember(selector) {
  const select = $(selector);

  if (!select) {
    throw new Error('সদস্য নির্বাচন করার তালিকা পাওয়া যায়নি।');
  }

  const uid = select.value;

  if (!uid) {
    throw new Error('আগে একজন সদস্য নির্বাচন করুন।');
  }

  const option = select.options[select.selectedIndex];

  return {
    uid,
    phone: option?.dataset.phone || option?.textContent.trim() || ''
  };
}

/* MEMBER PAYMENT APPLICATION SYSTEM */

async function loadMemberPaymentApplications() {
  const box = document.getElementById('myPaymentApplications');
  if (!box) return;

  try {
    const applications = await getList(
      'paymentApplications',
      [where('memberUid', '==', currentUser.uid)]
    );

    const statusText = {
      pending: 'যাচাইয়ের অপেক্ষায়',
      approved: 'অনুমোদিত',
      rejected: 'বাতিল'
    };

    applications.sort((a, b) => {
      const at = a.createdAt?.toMillis?.() || 0;
      const bt = b.createdAt?.toMillis?.() || 0;
      return bt - at;
    });

    box.innerHTML = applications.length
      ? applications.map(item => `
          <div class="noticeitem">
            <b>আবেদন: ${escapeHTML(item.method || '')}</b>
            <p>পরিমাণ: ${money(item.amount)}</p>
            <p>তারিখ: ${escapeHTML(item.date || '')}</p>
            <p>অবস্থা:
              <strong>${escapeHTML(statusText[item.status] || item.status || '')}</strong>
            </p>
            ${item.receiptNo
              ? `<p>রশিদ নম্বর: ${escapeHTML(item.receiptNo)}</p>`
              : ''}
            ${item.status === 'rejected' && item.adminNote
              ? `<p>কারণ: ${escapeHTML(item.adminNote)}</p>`
              : ''}
          </div>
        `).join('')
      : 'এখনো কোনো পেমেন্ট আবেদন করা হয়নি।';
  } catch (error) {
    console.error('MEMBER PAYMENT APPLICATION LOAD:', error);
    box.textContent = 'আবেদনের তথ্য লোড করা যায়নি।';
  }
}

  function setupMemberPaymentApplications() {
  const trxButton = document.getElementById('showTrxForm');
  const noTrxButton = document.getElementById('showNoTrxForm');
  const form = document.getElementById('paymentApplicationForm');
  const submitButton = document.getElementById('submitPaymentApplication');
  const message = document.getElementById('applicationMessage');
  

  if (!trxButton || !noTrxButton || !form || !submitButton) return;

  let applicationMode = '';

  function openApplicationForm(mode) {
    applicationMode = mode;
    form.hidden = false;

    document.getElementById('trxField').hidden = mode !== 'trx';
    document.getElementById('lastFourField').hidden = mode !== 'no-trx';

    message.textContent = '';
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  trxButton.onclick = () => openApplicationForm('trx');
  noTrxButton.onclick = () => openApplicationForm('no-trx');

  const copyButton = document.getElementById('copyBkashNumber');

  if (copyButton) {
    copyButton.onclick = async () => {
      const number = document.getElementById('memberBkashNumber')
        ?.textContent.trim();

      if (!number) return;

      try {
        await navigator.clipboard.writeText(number);
        copyButton.textContent = 'নম্বর কপি হয়েছে';
      } catch (error) {
        alert('নম্বর কপি করা যায়নি। নম্বরটি হাতে কপি করুন।');
      }
    };
  }

  submitButton.onclick = async () => {
    try {
      const amount = Number(
        document.getElementById('applicationAmount').value
      );
      const date = document.getElementById('applicationDate').value;
      const method = document.getElementById('applicationMethod').value;
      const trxId = document.getElementById('applicationTrxId').value.trim();
      const lastFour = document.getElementById('applicationLastFour').value.trim();

      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('সঠিক টাকার পরিমাণ লিখুন।');
      }

      if (!date) {
        throw new Error('টাকা পাঠানোর তারিখ নির্বাচন করুন।');
      }

      if (!method) {
        throw new Error('পেমেন্ট মাধ্যম নির্বাচন করুন।');
      }

      if (applicationMode === 'trx' && !trxId) {
        throw new Error('TrxID লিখুন।');
      }

      if (applicationMode === 'no-trx' && !/^\d{4}$/.test(lastFour)) {
        throw new Error('পাঠানো নম্বরের শেষ ৪টি সংখ্যা লিখুন।');
      }

      if (!applicationMode) {
        throw new Error('আগে আবেদন পদ্ধতি নির্বাচন করুন।');
      }

      submitButton.disabled = true;
      message.textContent = 'আবেদন জমা হচ্ছে...';

      await addDoc(collection(db, 'paymentApplications'), {
        memberUid: currentUser.uid,
        memberName: profile.fullName || profile.name || currentUser.displayName || '',
        memberPhone: profile.phone || currentUser.phoneNumber || '',
        amount,
        date,
        method,
        applicationType: applicationMode,
        trxId: applicationMode === 'trx' ? trxId : '',
        senderLastFour: applicationMode === 'no-trx' ? lastFour : '',
        status: 'pending',
        createdAt: serverTimestamp()
      });

      message.textContent =
        'আবেদন জমা হয়েছে। অ্যাডমিন যাচাই করার পর টাকা হিসাবে যোগ হবে।';

      document.getElementById('applicationAmount').value = '';
      document.getElementById('applicationDate').value = '';
      document.getElementById('applicationTrxId').value = '';
      document.getElementById('applicationLastFour').value = '';

      await loadMemberPaymentApplications();

    } catch (error) {
      console.error('PAYMENT APPLICATION ERROR:', error);
      message.textContent = 'আবেদন জমা হয়নি: ' + error.message;
    } finally {
      submitButton.disabled = false;
    }
  };

  loadMemberPaymentApplications();
}

/* ADMIN PAYMENT APPLICATION REVIEW */

async function loadAdminPaymentApplications() {
  const box = document.getElementById('adminPaymentApplications');
  if (!box) return;

  try {
    const applications = await getList('paymentApplications');

    applications.sort((a, b) => {
      const at = a.createdAt?.toMillis?.() || 0;
      const bt = b.createdAt?.toMillis?.() || 0;
      return bt - at;
    });

    box.innerHTML = applications.length
      ? applications.map(item => `
          <div class="noticeitem">
            <b>${escapeHTML(item.memberName || 'সদস্য')}</b>
            <p>মোবাইল: ${escapeHTML(item.memberPhone || '')}</p>
            <p>পরিমাণ: ${money(item.amount)}</p>
            <p>তারিখ: ${escapeHTML(item.date || '')}</p>
            <p>মাধ্যম: ${escapeHTML(item.method || '')}</p>
            <p>আবেদন:
              ${item.applicationType === 'trx'
                ? 'TrxID দিয়ে'
                : 'TrxID ছাড়া'}
            </p>
            ${item.trxId
              ? `<p>TrxID: ${escapeHTML(item.trxId)}</p>`
              : ''}
            ${item.senderLastFour
              ? `<p>পাঠানো নম্বরের শেষ ৪ সংখ্যা: ${escapeHTML(item.senderLastFour)}</p>`
              : ''}
            <p>অবস্থা: ${item.status === 'pending'
              ? 'অপেক্ষমাণ'
              : item.status === 'approved'
                ? 'অনুমোদিত'
                : 'বাতিল'}</p>
            ${item.status === 'pending' ? `
              <button class="primary"
                data-approve-payment-app="${escapeHTML(item.id)}">
                অনুমোদন ও টাকা জমা
              </button>
              <button class="danger-btn"
                data-reject-payment-app="${escapeHTML(item.id)}">
                আবেদন বাতিল
              </button>
            ` : ''}
          </div>
        `).join('')
      : 'কোনো পেমেন্ট আবেদন নেই।';

    box.querySelectorAll('[data-approve-payment-app]').forEach(button => {
      button.onclick = async () => {
        if (!confirm('যাচাই করে এই আবেদন অনুমোদন ও টাকা জমা করতে চান?')) {
          return;
        }

        button.disabled = true;

        try {
          await reviewPaymentApplication(
            button.dataset.approvePaymentApp,
            'approved'
          );
          alert('আবেদন অনুমোদিত হয়েছে। টাকা জমা ও রশিদ তৈরি হয়েছে।');
          await refreshAdmin();
        } catch (error) {
          alert('অনুমোদন করা যায়নি: ' + error.message);
          button.disabled = false;
        }
      };
    });

    box.querySelectorAll('[data-reject-payment-app]').forEach(button => {
      button.onclick = async () => {
        const note = prompt('বাতিলের কারণ লিখুন:');
        if (note === null) return;

        button.disabled = true;

        try {
          await reviewPaymentApplication(
            button.dataset.rejectPaymentApp,
            'rejected',
            note.trim()
          );
          alert('আবেদন বাতিল করা হয়েছে।');
          await refreshAdmin();
        } catch (error) {
          alert('বাতিল করা যায়নি: ' + error.message);
          button.disabled = false;
        }
      };
    });

  } catch (error) {
    console.error('ADMIN PAYMENT APPLICATION LOAD:', error);
    box.textContent = 'আবেদন লোড করা যায়নি: ' + error.message;
  }
}

async function reviewPaymentApplication(id, decision, adminNote = '') {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('ভুল সিদ্ধান্ত নির্বাচন করা হয়েছে।');
  }

  const applicationRef = doc(db, 'paymentApplications', id);
  const paymentRef = doc(db, 'payments', 'app_' + id);

  await runTransaction(db, async transaction => {
    const applicationSnap = await transaction.get(applicationRef);

    if (!applicationSnap.exists()) {
      throw new Error('আবেদন পাওয়া যায়নি।');
    }

    const application = applicationSnap.data();

    if (application.status !== 'pending') {
      throw new Error('এই আবেদন আগে যাচাই করা হয়েছে।');
    }

    if (decision === 'rejected') {
      transaction.update(applicationRef, {
        status: 'rejected',
        adminNote,
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser.uid
      });
      return;
    }

    const existingPayment = await transaction.get(paymentRef);

    if (existingPayment.exists()) {
      throw new Error('এই আবেদনের টাকা আগে জমা হয়েছে।');
    }

    const receiptNo =
      'UNSKS-' + paymentRef.id.slice(-10).toUpperCase();

    transaction.set(paymentRef, {
      memberUid: application.memberUid,
      memberName: application.memberName || '',
      memberId: String(application.memberUid).slice(0, 10).toUpperCase(),
      memberPhone: application.memberPhone || '',
      month: String(application.date || '').slice(0, 7),
      date: application.date || '',
      amount: Number(application.amount),
      method: application.method || '',
      status: 'approved',
      receiptNo,
      applicationId: id,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    transaction.update(applicationRef, {
      status: 'approved',
      receiptNo,
      reviewedAt: serverTimestamp(),
      reviewedBy: currentUser.uid
    });
  });
}

async function saveDue() {
  try {
    const member = selectedMember('#dueMember');
    const month = $('#dueMonth').value;

    const amount = Number(
      $('#dueAmount').value ||
      $('#monthlyDueSetting').value
    );

    if (!month) {
      throw new Error('চাঁদার মাস নির্বাচন করুন।');
    }

    if (!Number.isFinite(amount) || amount < 100 || amount > 5000) {
      throw new Error('চাঁদার পরিমাণ ১০০ থেকে ৫,০০০ টাকার মধ্যে দিন।');
    }

    const existingDues = await getList('dues', [
      where('memberUid', '==', member.uid),
      where('month', '==', month)
    ]);

    if (existingDues.length) {
      throw new Error('এই সদস্যের এই মাসের চাঁদা আগে ধার্য করা হয়েছে।');
    }

    const memberSnap = await getDoc(doc(db, 'users', member.uid));

    if (!memberSnap.exists()) {
      throw new Error('সদস্যের তথ্য পাওয়া যায়নি।');
    }

    const memberData = memberSnap.data();

    const memberName =
      memberData.fullName ||
      memberData.name ||
      'নাম পাওয়া যায়নি';

    const memberNumber =
      memberData.memberNumber || '';

    await addDoc(collection(db, 'dues'), {
      memberUid: member.uid,
      memberName,
      memberNumber,
      memberId: memberNumber || member.uid.slice(0, 10).toUpperCase(),
      memberPhone: memberData.phone || member.phone,
      month,
      amount,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert('নির্বাচিত সদস্যের চাঁদা নির্ধারণ করা হয়েছে।');

    $('#dueAmount').value = '';

    await refreshAdmin();

  } catch (error) {
    alert('চাঁদা নির্ধারণে সমস্যা হয়েছে: ' + error.message);
  }
}

async function savePayment() {
  try {
    const member = selectedMember('#payMember');
    const month = $('#payMonth').value;
    const amount = Number($('#payAmount').value);
    const method = $('#payMethod').value;

    if (!month || amount <= 0) {
      throw new Error('মাস ও সঠিক জমার পরিমাণ দিন।');
    }

    const memberSnap = await getDoc(doc(db, 'users', member.uid));
    const memberData = memberSnap.exists() ? memberSnap.data() : {};

    const memberName = memberData.name ||
      memberData.fullName ||
      member.phone ||
      'নাম সংরক্ষিত নেই';

    const memberId = member.uid.slice(0, 10).toUpperCase();

    const paymentRef = await addDoc(collection(db, 'payments'), {
      memberUid: member.uid,
      memberName,
      memberId,
      memberPhone: member.phone,
      month,
      amount,
      method,
      status: 'approved',
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    const receiptNo =
      'UNSKS-' + paymentRef.id.slice(-10).toUpperCase();

    await updateDoc(paymentRef, { receiptNo });

    alert('জমা সংরক্ষণ হয়েছে। ডিজিটাল রশিদ তৈরি হয়েছে।');

    $('#payAmount').value = '';
    await refreshAdmin();

  } catch (error) {
    console.error(error);
    alert('জমা সংরক্ষণে সমস্যা হয়েছে: ' + error.message);
  }
}

/* DONATIONS AND EXPENSES */

async function saveDonation() {
  try {
    const donor = $('#donor').value.trim();
    const amount = Number($('#donationAmount').value);
    const purpose = $('#donationPurpose').value.trim();

    if (!donor || amount <= 0 || !purpose) {
      throw new Error('সব তথ্য পূরণ করুন।');
    }

    await addDoc(collection(db, 'donations'), {
      donor,
      amount,
      purpose,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert('অনুদান সংরক্ষণ হয়েছে।');

    $('#donor').value = '';
    $('#donationAmount').value = '';
    $('#donationPurpose').value = '';

    await refreshAdmin();

  } catch (error) {
    alert(error.message);
  }
}

async function saveExpense() {
  try {
    const purpose = $('#expensePurpose').value.trim();
    const amount = Number($('#expenseAmount').value);
    const date = $('#expenseDate').value;

    if (!purpose || amount <= 0 || !date) {
      throw new Error('সব তথ্য পূরণ করুন।');
    }

    await addDoc(collection(db, 'expenses'), {
      purpose,
      amount,
      date,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert('খরচ সংরক্ষণ হয়েছে।');

    $('#expensePurpose').value = '';
    $('#expenseAmount').value = '';
    $('#expenseDate').value = '';

    await refreshAdmin();

  } catch (error) {
    alert(error.message);
  }
}

/* NOTICES AND ACTIVITIES */

async function publishNotice() {
  try {
    const title = $('#noticeTitle').value.trim();
    const body = $('#noticeBody').value.trim();

    if (!title || !body) {
      throw new Error('শিরোনাম ও বিবরণ লিখুন।');
    }

    await addDoc(collection(db, 'notices'), {
      title,
      body,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert('নোটিশ প্রকাশ হয়েছে।');
    $('#noticeTitle').value = '';
    $('#noticeBody').value = '';

  } catch (error) {
    alert(error.message);
  }
}

async function saveActivity() {
  try {
    const title = $('#activityTitle').value.trim();
    const body = $('#activityBody').value.trim();

    if (!title || !body) {
      throw new Error('শিরোনাম ও বিবরণ লিখুন।');
    }

    await addDoc(collection(db, 'activities'), {
      title,
      body,
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert('কার্যক্রম প্রকাশ হয়েছে।');
    $('#activityTitle').value = '';
    $('#activityBody').value = '';

  } catch (error) {
    alert(error.message);
  }
}

/* ADMIN RULE MANAGEMENT */

function renderAdminRules(rules) {
  const box = $('#adminRules');
  if (!box) return;

  box.innerHTML = rules.length
    ? rules.map(r => `
      <div class="noticeitem">
        <h3>${escapeHTML(r.title)}</h3>
        <p>${escapeHTML(r.body)}</p>
        <button class="secondary"
          data-edit-rule="${escapeHTML(r.id)}">সম্পাদনা</button>
        <button class="danger-btn"
          data-delete-rule="${escapeHTML(r.id)}">মুছুন</button>
      </div>`).join('')
    : '<p>এখনো কোনো নিয়ম সংরক্ষণ করা হয়নি।</p>';

  document.querySelectorAll('[data-edit-rule]').forEach(button => {
    button.onclick = () => editRule(button.dataset.editRule, rules);
  });

  document.querySelectorAll('[data-delete-rule]').forEach(button => {
    button.onclick = () => deleteRule(button.dataset.deleteRule);
  });
}

async function saveRule() {
  try {
    const title = $('#ruleTitle').value.trim();
    const body = $('#ruleBody').value.trim();

    if (!title || !body) {
      throw new Error('নিয়মের শিরোনাম ও বিস্তারিত লিখুন।');
    }

    if (editingTermId) {
      await updateDoc(doc(db, 'rules', editingTermId), {
        title,
        body,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid
      });

      alert('নিয়ম সম্পাদনা করা হয়েছে।');

    } else {
      await addDoc(collection(db, 'rules'), {
        title,
        body,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      });

      alert('নতুন নিয়ম সংরক্ষণ হয়েছে।');
    }

    cancelRuleEdit();
    renderAdminRules(await getList('rules'));

  } catch (error) {
    alert(error.message);
  }
}

function editRule(id, rules) {
  const rule = rules.find(r => r.id === id);
  if (!rule) return;

  editingTermId = id;

  $('#ruleTitle').value = rule.title || '';
  $('#ruleBody').value = rule.body || '';
  $('#saveRule').textContent = 'পরিবর্তন সংরক্ষণ করুন';
  $('#cancelRuleEdit').hidden = false;

  document.querySelector('[data-page-link="rulesAdmin"]')?.click();
}

function cancelRuleEdit() {
  editingTermId = null;

  $('#ruleTitle').value = '';
  $('#ruleBody').value = '';
  $('#saveRule').textContent = 'নিয়ম সংরক্ষণ করুন';
  $('#cancelRuleEdit').hidden = true;
}

async function deleteRule(id) {
  if (!confirm('আপনি কি এই নিয়মটি মুছে ফেলতে চান?')) return;

  try {
    await deleteDoc(doc(db, 'rules', id));
    alert('নিয়ম মুছে ফেলা হয়েছে।');
    renderAdminRules(await getList('rules'));

  } catch (error) {
    alert('নিয়ম মুছতে সমস্যা হয়েছে: ' + error.message);
  }
}

/* ADMIN CONSTITUTION MANAGEMENT */

function renderAdminConstitution(items) {
  const box = $('#adminConstitution');
  if (!box) return;

  const sorted = sortByOrder(
    items.filter(item => item.id !== '_settings')
  );

  box.innerHTML = sorted.length
    ? sorted.map(item => `
      <div class="noticeitem">
        <h3>${escapeHTML(item.title)}</h3>
        <p>${escapeHTML(item.body)}</p>
        <button class="secondary"
          data-edit-constitution="${escapeHTML(item.id)}">সম্পাদনা</button>
        <button class="danger-btn"
          data-delete-constitution="${escapeHTML(item.id)}">মুছুন</button>
      </div>`).join('')
    : '<p>গঠনতন্ত্রের কোনো অংশ নেই।</p>';

  document.querySelectorAll('[data-edit-constitution]').forEach(button => {
    button.onclick = () =>
      editConstitution(button.dataset.editConstitution, sorted);
  });

  document.querySelectorAll('[data-delete-constitution]').forEach(button => {
    button.onclick = () =>
      deleteConstitution(button.dataset.deleteConstitution);
  });
}

async function saveConstitution() {
  try {
    const title = $('#constitutionTitle').value.trim();
    const body = $('#constitutionBody').value.trim();

    if (!title || !body) {
      throw new Error('গঠনতন্ত্রের শিরোনাম ও বিস্তারিত লিখুন।');
    }

    if (editingConstitutionId) {
      await updateDoc(doc(db, 'constitution', editingConstitutionId), {
        title,
        body,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid
      });

      alert('গঠনতন্ত্র সম্পাদনা করা হয়েছে।');

    } else {
      const existing = (await getList('constitution'))
        .filter(item => item.id !== '_settings');

      const nextOrder = existing.reduce(
        (max, item) => Math.max(max, Number(item.sortOrder || 0)), 0
      ) + 1;

      await addDoc(collection(db, 'constitution'), {
        title,
        body,
        sortOrder: nextOrder,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      });

      alert('গঠনতন্ত্র সংরক্ষণ হয়েছে।');
    }

    cancelConstitutionEdit();
    renderAdminConstitution(await getList('constitution'));

  } catch (error) {
    alert(error.message);
  }
}

function editConstitution(id, items) {
  if (id === '_settings') return;

  const item = items.find(x => x.id === id);
  if (!item) return;

  editingConstitutionId = id;

  $('#constitutionTitle').value = item.title || '';
  $('#constitutionBody').value = item.body || '';
  $('#saveConstitution').textContent = 'পরিবর্তন সংরক্ষণ করুন';
  $('#cancelConstitutionEdit').hidden = false;

  document.querySelector('[data-page-link="constitutionAdmin"]')?.click();
}

function cancelConstitutionEdit() {
  editingConstitutionId = null;

  $('#constitutionTitle').value = '';
  $('#constitutionBody').value = '';
  $('#saveConstitution').textContent = 'গঠনতন্ত্র সংরক্ষণ করুন';
  $('#cancelConstitutionEdit').hidden = true;
}

async function deleteConstitution(id) {
  if (id === '_settings') return;

  if (!confirm('আপনি কি এই গঠনতন্ত্রের অংশটি মুছে ফেলতে চান?')) return;

  try {
    await deleteDoc(doc(db, 'constitution', id));
    alert('গঠনতন্ত্রের অংশ মুছে ফেলা হয়েছে।');
    renderAdminConstitution(await getList('constitution'));

  } catch (error) {
    alert('মুছতে সমস্যা হয়েছে: ' + error.message);
  }
}
async function login() {
  const message = $('#message');
  const button = $('#sendOtp');

  const email = $('#email').value.trim();
  const password = $('#password').value;

  if (!email || !password) {
    message.textContent = 'ইমেইল ও পাসওয়ার্ড লিখুন।';
    return;
  }

  button.disabled = true;
  message.textContent = 'লগইন হচ্ছে...';

  try {
    await signInWithEmailAndPassword(auth, email, password);
    message.textContent = 'লগইন সফল হয়েছে।';
  } catch (error) {
    console.error('LOGIN ERROR:', error);
    message.textContent =
      error.code === 'auth/invalid-credential'
        ? 'ইমেইল অথবা পাসওয়ার্ড ভুল।'
        : error.message || 'লগইন করা যায়নি।';
  } finally {
    button.disabled = false;
  }
}
/* APP START */
async function registerMember() {
  const message = document.querySelector('#message');

  const fullName = document.querySelector('#fullName')?.value.trim();
  const email = document.querySelector('#email')?.value.trim();
  const password = document.querySelector('#password')?.value;
  const phone = document.querySelector('#memberPhone')?.value.trim();
  const address = document.querySelector('#memberAddress')?.value.trim();
  const bloodGroup = document.querySelector('#bloodGroup')?.value;
  const occupation = document.querySelector('#memberOccupation')?.value.trim();

  if (!fullName || !email || !password || !phone || !address || !bloodGroup) {
    message.textContent = 'সব প্রয়োজনীয় তথ্য পূরণ করুন।';
    return;
  }

  if (password.length < 6) {
    message.textContent = 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    return;
  }

  try {
    message.textContent = 'অ্যাকাউন্ট তৈরি হচ্ছে...';

    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await setDoc(doc(db, 'users', credential.user.uid), {
      fullName,
      email,
      phone,
      address,
      bloodGroup,
      occupation,
      role: 'member',
      status: 'pending',
      createdAt: serverTimestamp()
    });

    message.textContent =
      'অ্যাকাউন্ট তৈরি হয়েছে। অ্যাডমিন অনুমোদনের অপেক্ষায় থাকুন।';

  } catch (error) {
    console.error(error);
    message.textContent =
      error.code === 'auth/email-already-in-use'
        ? 'এই ইমেইলে আগে থেকেই অ্যাকাউন্ট আছে।'
        : error.message;
  }
}
const publicVerifyUid = new URLSearchParams(window.location.search).get('verify');

if (publicVerifyUid) {
  showPublicVerification(publicVerifyUid);
}

async function syncMember16JoiningDate(adminUid) {
  try {
    const users = await getList('users');

    const member = users.find(item =>
      Number(item.memberNumber) === 16
    );

    if (!member) {
      console.warn('016 নম্বর সদস্য users তালিকায় নেই।');
      return;
    }

    const uid = member.uid || member.id;

    if (!uid) {
      console.warn('016 নম্বর সদস্যের UID পাওয়া যায়নি।');
      return;
    }

    const joiningDate =
      member.createdAt ||
      member.joinDate;

    if (!joiningDate) {
      console.warn(
        '016 নম্বর সদস্যের users রেকর্ডেও joining date নেই।',
        member
      );
      return;
    }

    await setDoc(
      doc(db, 'publicMembers', uid),
      {
        createdAt: joiningDate
      },
      { merge: true }
    );

    console.log('016 নম্বর সদস্যের joining date কপি হয়েছে।');

  } catch (error) {
    console.error('016 JOIN DATE SYNC ERROR:', error);
  }
}

onAuthStateChanged(auth, async user => {
  if (publicVerifyUid) return;
  if (!user) {
    currentUser = null;
    profile = null;
    confirmation = null;

    loginView();
    return;
  }

  try {
    await loadUser(user);

    const adminSnap = await getDoc(doc(db, 'users', user.uid));

    if (
      adminSnap.exists() &&
      adminSnap.data().role === 'admin' &&
      adminSnap.data().status === 'approved'
    ) {
      await syncAllPublicVerification(user.uid);
      await syncMember16JoiningDate(user.uid);
    }

  } catch (error) {
    console.error(error);

    app.innerHTML = `
      <main>
        <section class="panel">
          <h2 class="heading-red">তথ্য লোড করা যায়নি</h2>
          <p>${escapeHTML(error.message)}</p>
          <button class="secondary" id="tryAgain">
            আবার চেষ্টা করুন
          </button>
          <button class="ghost" id="errorLogout">
            লগআউট
          </button>
        </section>
      </main>
    `;

    $('#tryAgain').onclick = () => loadUser(user);
    $('#errorLogout').onclick = () => signOut(auth);
  }
});


async function showPublicVerification(uid) {
  const app = document.getElementById('app') || document.body;

  const escHtml = value =>
    String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));

  app.innerHTML = `
    <div style="max-width:480px;margin:30px auto;padding:20px;text-align:center;font-family:Arial,sans-serif">
      <img src="/logo.png" style="width:85px;height:85px;object-fit:contain">
      <h2>সদস্য পরিচয় যাচাই</h2>
      <p>তথ্য লোড হচ্ছে...</p>
    </div>`;

  try {
    if (!uid) {
      throw new Error('সদস্যের পরিচয় পাওয়া যায়নি');
    }

    const snap = await getDoc(
      doc(db, 'publicVerification', uid)
    );

    if (!snap.exists()) {
      throw new Error('এই সদস্যের যাচাই তথ্য পাওয়া যায়নি');
    }

    const member = snap.data();

    let photo =
      member.photoData ||
      member.photoURL ||
      '';

    // পাবলিক যাচাই তথ্যতে ছবি না থাকলে
    // সদস্যের নিজস্ব প্রোফাইল ছবি খুঁজবে
    if (!photo) {
      try {
        const photoSnap = await getDoc(
          doc(db, 'memberPhotos', uid)
        );

        if (photoSnap.exists()) {
          photo =
            photoSnap.data().photoData ||
            '';
        }
      } catch (photoError) {
        console.error(
          'VERIFY MEMBER PHOTO ERROR:',
          photoError
        );
      }
    }

    // ছবি না থাকলে সংগঠনের লোগো
    photo = photo || '/logo.png';

    const status = String(
      member.status || 'pending'
    );

    const statusText = {
      approved: 'অনুমোদিত সদস্য',
      pending: 'অনুমোদনের অপেক্ষায়',
      inactive: 'নিষ্ক্রিয় সদস্য',
      rejected: 'আবেদন বাতিল'
    }[status] || status;

    app.innerHTML = `
      <div style="
        max-width:480px;
        margin:25px auto;
        padding:22px;
        border:1px solid #ddd;
        border-radius:15px;
        text-align:center;
        font-family:Arial,sans-serif;
        background:#fff;
        box-shadow:0 3px 12px #0001
      ">
        <img
          src="/logo.png"
          alt="সংগঠনের লোগো"
          style="width:85px;height:85px;object-fit:contain"
        >

        <h2 style="margin:10px 0">
          উত্তর নলটেক সমাজ কল্যাণ সংগঠন
        </h2>

        <h3 style="color:#167345">
          সদস্য পরিচয় যাচাই
        </h3>

        <img
          src="${escHtml(photo)}"
          alt="সদস্যের ছবি"
          onerror="this.onerror=null;this.src='/logo.png'"
          style="
            width:125px;
            height:145px;
            object-fit:cover;
            border:2px solid #ddd;
            border-radius:8px;
            margin:15px auto;
            display:block
          "
        >

        <div style="text-align:left;line-height:2.1">
          <p>
            <b>নাম:</b>
            ${escHtml(member.fullName || 'তথ্য নেই')}
          </p>

          <p>
            <b>সদস্য নম্বর:</b>
            ${escHtml(member.memberNumber || 'তথ্য নেই')}
          </p>

          <p>
            <b>ঠিকানা:</b>
            ${escHtml(member.address || 'তথ্য নেই')}
          </p>

          <p>
            <b>সদস্যপদ:</b>
            <span style="
              color:${status === 'approved' ? 'green' : 'red'};
              font-weight:bold
            ">
              ${escHtml(statusText)}
            </span>
          </p>
        </div>

        <p style="font-size:12px;color:#777;margin-top:20px">
          এটি সংগঠনের পাবলিক সদস্য যাচাই পৃষ্ঠা।
        </p>
      </div>
    `;
  } catch (error) {
    app.innerHTML = `
      <div style="
        max-width:450px;
        margin:40px auto;
        padding:25px;
        text-align:center;
        font-family:Arial
      ">
        <img
          src="/logo.png"
          style="width:75px;height:75px;object-fit:contain"
        >
        <h2>যাচাই করা যায়নি</h2>
        <p>
          ${escHtml(error.message || 'তথ্য লোড করতে সমস্যা হয়েছে')}
        </p>
      </div>
    `;
  }
}
    
async function syncAllPublicVerification(adminUid) {
  try {
    // অ্যাডমিন যাচাই
    const adminSnap = await getDoc(doc(db, 'users', adminUid));

    if (
      !adminSnap.exists() ||
      adminSnap.data().role !== 'admin' ||
      adminSnap.data().status !== 'approved'
    ) {
      console.log('শুধু অনুমোদিত অ্যাডমিন এই কাজ করতে পারবেন।');
      return;
    }

    // সব সদস্যের তথ্য সংগ্রহ
    const usersSnap = await getDocs(collection(db, 'users'));
    let synced = 0;

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;
      const member = userDoc.data();

      if (member.status !== 'approved') continue;

      // সদস্যের ছবি সংগ্রহ
      const photoSnap = await getDoc(doc(db, 'memberPhotos', uid));
      const photoData = photoSnap.exists()
        ? String(photoSnap.data().photoData || '')
        : '';

      // প্রত্যেক সদস্যের জন্য আলাদা QR যাচাই তথ্য
      await setDoc(doc(db, 'publicVerification', uid), {
        fullName: String(member.fullName || ''),
        memberNumber: String(member.memberNumber || ''),
        address: String(member.address || ''),
        status: String(member.status || ''),
        photoData,
        updatedAt: serverTimestamp()
      });

      synced++;
    }

    console.log('QR যাচাইয়ের তথ্য তৈরি হয়েছে। মোট সদস্য:', synced);

  } catch (error) {
    console.error('QR তথ্য তৈরিতে সমস্যা:', error);
  }
}

