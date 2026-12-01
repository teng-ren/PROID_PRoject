import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type DocumentData
} from "firebase/firestore";
import {
  getDownloadURL,
  getStorage,
  ref,
  uploadString
} from "firebase/storage";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const configured = Object.values(config).every(Boolean);
const app = configured ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const storage = app ? getStorage(app) : null;

export function isFirebaseConfigured(): boolean {
  return configured;
}

export interface SupportReport {
  id: string;
  details: string;
  pageUrl: string;
  pageTitle: string;
  status: string;
  screenshotPath?: string;
  screenshotUrl?: string;
  createdAt?: Date;
}

export interface SupportMessage {
  id: string;
  text: string;
  authorRole: "visitor" | "staff";
  createdAt?: Date;
}

function requireFirebase() {
  if (!app || !auth || !db || !storage) {
    throw new Error("Firebase is not configured. Copy .env.example to .env and add your Firebase web app settings.");
  }
  return { auth, db, storage };
}

export async function getVisitor(): Promise<User> {
  const { auth } = requireFirebase();
  if (auth.currentUser) return auth.currentUser;
  const credentials = await signInAnonymously(auth);
  return credentials.user;
}

export async function createReport(input: {
  details: string;
  pageUrl: string;
  pageTitle: string;
  screenshotDataUrl?: string;
}): Promise<string> {
  const user = await getVisitor();
  const { db, storage } = requireFirebase();
  const reportRef = doc(collection(db, "reports"));
  let screenshotPath: string | undefined;

  if (input.screenshotDataUrl) {
    screenshotPath = `reports/${user.uid}/${reportRef.id}.jpg`;
    await uploadString(ref(storage, screenshotPath), input.screenshotDataUrl, "data_url", {
      contentType: "image/jpeg"
    });
  }

  await setDoc(reportRef, {
    ownerUid: user.uid,
    details: input.details,
    pageUrl: input.pageUrl,
    pageTitle: input.pageTitle,
    screenshotPath: screenshotPath ?? null,
    status: "open",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return reportRef.id;
}

export async function sendVisitorMessage(reportId: string, text: string): Promise<void> {
  const user = await getVisitor();
  const { db } = requireFirebase();
  await addDoc(collection(db, "reports", reportId, "messages"), {
    ownerUid: user.uid,
    text,
    authorRole: "visitor",
    createdAt: serverTimestamp()
  });
}

export function watchMessages(
  reportId: string,
  onMessages: (messages: SupportMessage[]) => void,
  onError: (error: Error) => void
): () => void {
  const { db } = requireFirebase();
  const messagesQuery = query(
    collection(db, "reports", reportId, "messages"),
    orderBy("createdAt", "asc")
  );
  return onSnapshot(messagesQuery, (snapshot) => {
    onMessages(snapshot.docs.map((message) => ({
      id: message.id,
      text: message.get("text") as string,
      authorRole: message.get("authorRole") as SupportMessage["authorRole"],
      createdAt: message.get("createdAt")?.toDate()
    })));
  }, (error) => onError(error));
}

export async function signInStaff(email: string, password: string): Promise<boolean> {
  const { auth } = requireFirebase();
  const result = await signInWithEmailAndPassword(auth, email, password);
  const token = await result.user.getIdTokenResult(true);
  if (token.claims.staff !== true) {
    await signOut(auth);
    throw new Error("This account is not authorized for the staff inbox.");
  }
  return true;
}

export function watchStaffReports(
  onReports: (reports: SupportReport[]) => void,
  onError: (error: Error) => void
): () => void {
  const { db, storage } = requireFirebase();
  const reportsQuery = query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(50));
  return onSnapshot(reportsQuery, (snapshot) => {
    void Promise.all(snapshot.docs.map(async (report) => {
      const data: DocumentData = report.data();
      const path = data.screenshotPath as string | null;
      let screenshotUrl: string | undefined;
      if (path) screenshotUrl = await getDownloadURL(ref(storage, path));
      return {
        id: report.id,
        details: data.details as string,
        pageUrl: data.pageUrl as string,
        pageTitle: data.pageTitle as string,
        status: data.status as string,
        screenshotPath: path ?? undefined,
        screenshotUrl,
        createdAt: data.createdAt?.toDate()
      };
    })).then(onReports).catch(onError);
  }, onError);
}

export async function replyAsStaff(reportId: string, text: string): Promise<void> {
  const { auth, db } = requireFirebase();
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to the staff inbox before replying.");
  await addDoc(collection(db, "reports", reportId, "messages"), {
    ownerUid: user.uid,
    text,
    authorRole: "staff",
    createdAt: serverTimestamp()
  });
  await setDoc(doc(db, "reports", reportId), {
    status: "open",
    updatedAt: serverTimestamp()
  }, { merge: true });
}

export function onStaffAuthChange(callback: (user: User | null) => void): () => void {
  const { auth } = requireFirebase();
  return onAuthStateChanged(auth, callback);
}

export async function staffSignOut(): Promise<void> {
  const { auth } = requireFirebase();
  await signOut(auth);
}
