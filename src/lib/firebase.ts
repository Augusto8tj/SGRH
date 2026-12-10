import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

export const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}

// Cache estritamente em memória para o token OAuth do Google Drive (nunca gravado em storage)
let cachedDriveAccessToken: string | null = null;
const driveTokenListeners = new Set<(token: string | null) => void>();

function notifyDriveTokenListeners() {
  for (const listener of driveTokenListeners) {
    listener(cachedDriveAccessToken);
  }
}

export function setDriveAccessToken(token: string | null): void {
  cachedDriveAccessToken = token;
  notifyDriveTokenListeners();
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  if (cachedDriveAccessToken !== null) {
    cachedDriveAccessToken = null;
    notifyDriveTokenListeners();
  }
}

export function subscribeDriveAccessToken(
  listener: (token: string | null) => void
): () => void {
  driveTokenListeners.add(listener);
  return () => {
    driveTokenListeners.delete(listener);
  };
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearDriveAccessToken();
  }
});

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded') ||
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('free daily read units')
  );
}

export function extrairMensagemErroAmigavel(
  error: unknown,
  fallback = 'Ocorreu um erro ao comunicar com o banco de dados.'
): string {
  if (isFirestoreQuotaError(error)) {
    return 'Limite diário gratuito de leituras do Firestore atingido. A cota reinicia à meia-noite (horário do Pacífico / madrugada no Brasil) ou pode ser liberada imediatamente fazendo upgrade do banco no Console do Firebase.';
  }
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
    if (parsed.error) {
      if (isFirestoreQuotaError(parsed.error)) {
        return 'Limite diário gratuito de leituras do Firestore atingido. A cota reinicia à meia-noite (horário do Pacífico) ou pode ser liberada fazendo upgrade no Console do Firebase.';
      }
      if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
        return `Permissão insuficiente para ${parsed.operationType ?? 'acessar'} "${parsed.path ?? 'recurso'}". Verifique seu perfil RBAC.`;
      }
      return parsed.path
        ? `Falha em "${parsed.path}": ${parsed.error}`
        : parsed.error;
    }
  } catch {
    // mensagem simples
  }
  return raw;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function loginWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    setDriveAccessToken(credential.accessToken);
  }
  return result;
}

export async function authorizeGoogleDrive(): Promise<string> {
  const driveProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    driveProvider.addScope(scope);
  }
  const currentEmail = auth.currentUser?.email;
  if (currentEmail) {
    driveProvider.setCustomParameters({ login_hint: currentEmail });
  }
  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter autorização de leitura no Google Drive.');
  }
  setDriveAccessToken(credential.accessToken);
  return credential.accessToken;
}

export async function logoutFirebase() {
  clearDriveAccessToken();
  return signOut(auth);
}

let connectionTested = false;
const SESSION_CONN_TEST_KEY = 'sgrh_firestore_conn_checked_v1';

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_CONN_TEST_KEY)) {
      return true;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    try {
      sessionStorage.setItem(SESSION_CONN_TEST_KEY, '1');
    } catch {
      // ignora bloqueio de storage
    }
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase: cliente Firestore offline.');
      return false;
    }
    return true;
  }
}
