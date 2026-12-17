/** Web push only. Loaded when needed, because the Android app never uses it. */
export { initializeApp, getApps, getApp } from 'firebase/app';
export { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';
