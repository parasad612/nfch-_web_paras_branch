// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAtWfUCnDBmjA839FiuuLNFBFb41Az-dnQ",
  authDomain: "nfch-cms.firebaseapp.com",
  projectId: "nfch-cms",
  storageBucket: "nfch-cms.firebasestorage.app",
  messagingSenderId: "238559428009",
  appId: "1:238559428009:web:598691f6c56e617d9858b8",
  measurementId: "G-H8KNPFLY21"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const auth = getAuth(app);
const db = getFirestore(app);

export { app, analytics, auth, db };
