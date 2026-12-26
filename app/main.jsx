import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  Activity, AlertCircle, ArrowDownRight, ArrowUpRight, Bell, BookOpen, CalendarDays,
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clock3,
  Cloud, CloudOff, Coffee, Compass, Download, Flame, Heart, Leaf, ListTodo, LockKeyhole,
  LogOut, Moon, MoreHorizontal, Pause, Play, Plus, RefreshCw, RotateCcw, Settings,
  ShieldCheck, Sparkles, Sun, Target, Timer, Trash2, Upload, Wind, X, Zap
} from 'lucide-react';
import './styles.css';

const APP_VERSION = '2.1.0';
const LEGACY_STORAGE_KEY = 'quietly-private-v1';
const CACHE_PREFIX = 'quietly-encrypted-v1:';
const LOCAL_REMINDERS_FIRED_KEY = 'quietly-local-reminders-fired-v1';
const VAULT_TABLE = 'quietly_vaults';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const supabase = SUPABASE_URL && SUPABASE_ANON_KEY
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

const todayKey = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
};
const localTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
const dateLabel = (key, options = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', options);
const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const defaultNotificationSchedules = () => [
  { key: 'morning', kind: 'morning', label: 'Morning launch', enabled: true, time: '07:45', frequency: 'daily' },
  { key: 'practice', kind: 'practice', label: 'Spiritual practice', enabled: true, time: '08:15', frequency: 'daily' },
  { key: 'evening', kind: 'evening', label: 'Evening shutdown', enabled: true, time: '21:00', frequency: 'daily' },
  { key: 'weekly', kind: 'weekly', label: 'Weekly review', enabled: true, time: '10:00', frequency: 'weekly', weekday: 7 },
];
const defaultState = {
  entries: {},
  notes: [],
  goals: { omTarget: 30 },
  settings: {
    name: 'My space', notificationsEnabled: false, timezone: localTimezone(),
    quietHours: { enabled: true, start: '21:30', end: '07:00' },
    notificationSchedules: defaultNotificationSchedules(),
  },
};
const habits = [
  { id: 'breathing', title: 'Breathe', description: '5 minutes, gently and naturally', target: '5 min', icon: Wind },
  { id: 'om', title: 'Om practice', description: 'Chant aloud, without forcing your voice', target: '30 min', icon: Sparkles },
  { id: 'silence', title: 'Sit quietly', description: 'A few minutes without solving anything', target: '5 min', icon: Moon },
  { id: 'movement', title: 'Move your body', description: 'A walk or comfortable movement', target: 'Daily', icon: Activity },
  { id: 'health', title: 'Health basics', description: 'Food, hydration and prescribed care', target: 'Daily', icon: Heart },
  { id: 'giving', title: 'Daan / seva', description: 'Wednesday Budh · Saturday Shani', target: 'Wed / Sat', icon: Leaf },
  { id: 'bayleaf', title: 'Bay leaf ritual', description: 'Optional personal ritual; burn safely', target: '2 leaves', icon: Flame },
];

function parseStored(key) {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : null; } catch { return null; }
}
function localCacheKey(userId) { return `${CACHE_PREFIX}${userId}`; }
function hasMeaningfulData(state) {
  if (!state) return false;
  return Object.keys(state.entries || {}).length > 0 || (state.notes || []).length > 0 || Number(state.goals?.omTarget || 30) !== 30;
}
function normalizeEntry(entry = {}) {
  const oldPriorities = Array.isArray(entry.priorities) ? entry.priorities : ['', '', ''];
  const tasks = Array.isArray(entry.tasks) ? entry.tasks : Array.isArray(entry.plannerTasks) ? entry.plannerTasks : [];
  return {
    ...entry,
    checks: { ...(entry.checks || {}) },
    tasks: tasks.map((task) => ({
      ...task,
      id: String(task.id || uid()),
      category: task.category || 'career',
      estimate: Number(task.estimate || 25),
      reminderEnabled: !!(task.reminderEnabled ?? task.remindMe),
      reminderTime: task.reminderTime || task.time || '',
    })),
    mainOutcome: String(entry.mainOutcome ?? ''),
    anchors: {
      career: entry.anchors?.career ?? oldPriorities[0] ?? '',
      health: entry.anchors?.health ?? oldPriorities[1] ?? '',
      relationships: entry.anchors?.relationships ?? oldPriorities[2] ?? '',
    },
    peace: Number(entry.peace ?? 3), focus: Number(entry.focus ?? 3),
    overthinking: Number(entry.overthinking ?? 3), mood: Number(entry.mood ?? 3),
    arguments: Number(entry.arguments ?? 0), omMinutes: Number(entry.omMinutes ?? 0),
    breathingMinutes: Number(entry.breathingMinutes ?? 0), movementMinutes: Number(entry.movementMinutes ?? 0),
    sleepHours: Number(entry.sleepHours ?? 0), focusSessions: Number(entry.focusSessions ?? 0),
    focusMinutes: Number(entry.focusMinutes ?? 0), resetLog: Array.isArray(entry.resetLog) ? entry.resetLog : [],
  };
}
function normalizeState(raw = {}) {
  const base = {
    ...defaultState,
    ...raw,
    settings: {
      ...defaultState.settings,
      ...(raw.settings || {}),
      timezone: raw.settings?.timezone || localTimezone(),
      quietHours: { ...defaultState.settings.quietHours, ...(raw.settings?.quietHours || {}) },
      notificationSchedules: Array.isArray(raw.settings?.notificationSchedules)
        ? raw.settings.notificationSchedules
        : defaultNotificationSchedules(),
    },
    goals: { ...defaultState.goals, ...(raw.goals || {}) },
    entries: Object.fromEntries(Object.entries(raw.entries || {}).map(([key, value]) => [key, normalizeEntry(value)])),
    notes: Array.isArray(raw.notes) ? raw.notes : [],
  };
  return base;
}
function mergeLegacy(remoteState, legacyState) {
  if (!legacyState || !hasMeaningfulData(legacyState)) return normalizeState(remoteState || defaultState);
  const remote = normalizeState(remoteState || defaultState);
  const legacy = normalizeState(legacyState);
  const notes = new Map((remote.notes || []).map((n) => [String(n.id), n]));
  legacy.notes.forEach((n) => { if (!notes.has(String(n.id))) notes.set(String(n.id), n); });
  return normalizeState({
    ...remote,
    ...legacy,
    entries: { ...remote.entries, ...legacy.entries },
    notes: [...notes.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
    settings: { ...remote.settings, ...legacy.settings },
  });
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function toBase64(bytes) {
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}
function fromBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
async function deriveEncryptionKey(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}
async function encryptState(state, key, saltString) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = encoder.encode(JSON.stringify(state));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, clear);
  return { version: 1, algorithm: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', iterations: 310000, salt: saltString, iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)) };
}
async function decryptState(vault, passphrase) {
  if (!vault || vault.version !== 1 || !vault.salt || !vault.iv || !vault.ciphertext) throw new Error('This encrypted backup is not recognised.');
  const key = await deriveEncryptionKey(passphrase, fromBase64(vault.salt));
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(vault.iv) }, key, fromBase64(vault.ciphertext));
  return { state: normalizeState(JSON.parse(decoder.decode(clear))), key, saltString: vault.salt };
}
function getClockInTimezone(now, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone || localTimezone(), year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const weekday = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[values.weekday] || 1;
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}`, weekday };
}
function isInsideQuietHours(time, quietHours = {}) {
  if (!quietHours.enabled) return false;
  const start = quietHours.start || '21:30';
  const end = quietHours.end || '07:00';
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}
async function showBrowserNotification(title, body, screen = 'Today', tag = 'quietly-reminder') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const options = {
    body, icon: '/icon-192.png', badge: '/icon-192.png', tag, renotify: false,
    data: { screen },
  };
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, options);
  } else {
    new Notification(title, options);
  }
  return true;
}
function getFiredReminderMap() {
  try { return JSON.parse(localStorage.getItem(LOCAL_REMINDERS_FIRED_KEY) || '{}'); }
  catch { return {}; }
}
function rememberFiredReminder(key, firedMap) {
  firedMap[key] = new Date().toISOString();
  const entries = Object.entries(firedMap).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 400);
  localStorage.setItem(LOCAL_REMINDERS_FIRED_KEY, JSON.stringify(Object.fromEntries(entries)));
}

function startOfWeekKeys(count = 7) {
  return Array.from({ length: count }, (_, index) => {
    const d = new Date(); d.setDate(d.getDate() - (count - 1 - index));
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
  });
}

function initialScreenFromNotification() {
  const allowed = ['Today', 'Planner', 'Reset', 'Insights'];
  const url = new URL(window.location.href);
  const requested = url.searchParams.get('screen');
  if (!allowed.includes(requested)) return 'Today';
  url.searchParams.delete('screen');
  window.history.replaceState({}, '', url);
  return requested;
}

function App() {
  const [stage, setStage] = useState(supabase ? 'loading' : 'setup');
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultConfirm, setVaultConfirm] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [data, setData] = useState(defaultState);
  const [tab, setTab] = useState(initialScreenFromNotification);
  const [day, setDay] = useState(todayKey());
  const [showSettings, setShowSettings] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [toast, setToast] = useState('');
  const [syncStatus, setSyncStatus] = useState('offline');
  const [syncDetail, setSyncDetail] = useState('');
  const [notificationPermission, setNotificationPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const [notificationsAllowedOnDevice, setNotificationsAllowedOnDevice] = useState(() => ('Notification' in window ? Notification.permission === 'granted' : false));
  const [notificationBusy, setNotificationBusy] = useState(false);
  const keyRef = useRef(null);
  const saltRef = useRef('');
  const contextRef = useRef(null);
  const handledUserIdRef = useRef(null);
  const saveTimerRef = useRef(null);
  const pendingWriteRef = useRef(false);
  const suppressVaultSaveRef = useRef(false);
  const lastSyncedAtRef = useRef(0);
  const toastTimerRef = useRef(null);
  const reminderStateRef = useRef(data);
  const reminderCheckBusyRef = useRef(false);

  useEffect(() => { reminderStateRef.current = data; }, [data]);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const writeVault = useCallback(async (nextState, encryptionKey, saltString, userId) => {
    const vault = await encryptState(nextState, encryptionKey, saltString);
    const clientTime = new Date().toISOString();
    localStorage.setItem(localCacheKey(userId), JSON.stringify({ updatedAt: clientTime, vault }));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    if (!navigator.onLine) { setSyncStatus('offline'); setSyncDetail('Encrypted changes are saved on this device and will sync when online.'); return; }
    setSyncStatus('syncing');
    const { data: saved, error } = await supabase.from(VAULT_TABLE).upsert({ user_id: userId, vault }, { onConflict: 'user_id' }).select('updated_at').single();
    if (error) { setSyncStatus('error'); setSyncDetail(`Saved locally. Cloud sync failed: ${error.message}`); return; }
    const syncedAt = saved?.updated_at || clientTime;
    lastSyncedAtRef.current = Date.parse(syncedAt);
    localStorage.setItem(localCacheKey(userId), JSON.stringify({ updatedAt: syncedAt, vault }));
    setSyncStatus('synced'); setSyncDetail(`Last synced ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
  }, []);

  const prepareSignedInUser = useCallback(async (signedInUser) => {
    setStage('loading'); setUser(signedInUser); setVaultError(''); keyRef.current = null;
    const localVault = parseStored(localCacheKey(signedInUser.id));
    const legacyState = parseStored(LEGACY_STORAGE_KEY);
    let remoteRow = null; let fetchError = null;
    try {
      const result = await supabase.from(VAULT_TABLE).select('user_id,vault,updated_at').eq('user_id', signedInUser.id).maybeSingle();
      remoteRow = result.data; fetchError = result.error;
    } catch (error) { fetchError = error; }
    if (fetchError && !localVault) {
      setVaultError(`Couldn't reach your encrypted vault. Check your connection and try again. ${fetchError.message || ''}`);
      setStage('vault-unavailable'); return;
    }
    const cloudTime = remoteRow?.updated_at ? Date.parse(remoteRow.updated_at) : 0;
    const localTime = localVault?.updatedAt ? Date.parse(localVault.updatedAt) : 0;
    const selected = localVault && localTime > cloudTime
      ? { source: 'local', vault: localVault.vault, updatedAt: localVault.updatedAt }
      : remoteRow ? { source: 'cloud', vault: remoteRow.vault, updatedAt: remoteRow.updated_at }
        : localVault ? { source: 'local', vault: localVault.vault, updatedAt: localVault.updatedAt } : null;
    contextRef.current = { signedInUser, localVault, remoteRow, legacyState, selected, cloudTime, fetchError };
    setVaultPassword(''); setVaultConfirm(''); setStage(selected ? 'unlock-vault' : 'create-vault');
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return;
      if (session?.user) { if (handledUserIdRef.current !== session.user.id) { handledUserIdRef.current = session.user.id; prepareSignedInUser(session.user); } }
      else setStage('login');
    }).catch(() => { if (alive) setStage('login'); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      if (session?.user) {
        if (handledUserIdRef.current !== session.user.id) { handledUserIdRef.current = session.user.id; setTimeout(() => prepareSignedInUser(session.user), 0); }
      } else {
        handledUserIdRef.current = null;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        keyRef.current = null; saltRef.current = ''; setUser(null); setData(defaultState); setStage('login'); setSyncStatus('offline');
      }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [prepareSignedInUser]);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
      setNotificationsAllowedOnDevice(Notification.permission === 'granted');
    } else {
      setNotificationPermission('unsupported');
      setNotificationsAllowedOnDevice(false);
    }
    const refreshPermission = () => {
      if ('Notification' in window) {
        setNotificationPermission(Notification.permission);
        setNotificationsAllowedOnDevice(Notification.permission === 'granted');
      } else {
        setNotificationPermission('unsupported');
        setNotificationsAllowedOnDevice(false);
      }
    };
    window.addEventListener('focus', refreshPermission);
    return () => window.removeEventListener('focus', refreshPermission);
  }, []);

  const signIn = async (event) => {
    event.preventDefault(); setAuthBusy(true); setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setAuthBusy(false); if (error) setAuthError(error.message);
  };
  const signOut = async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (user && keyRef.current && stage === 'app') await writeVault(data, keyRef.current, saltRef.current, user.id);
    keyRef.current = null; saltRef.current = ''; setData(defaultState); setUser(null); setStage('login');
    await supabase.auth.signOut();
  };

  const unlockVault = async (event) => {
    event.preventDefault(); setVaultBusy(true); setVaultError('');
    try {
      const context = contextRef.current;
      if (!context) throw new Error('Your account session is not ready. Please sign in again.');
      let loaded = defaultState; let encryptionKey; let saltString; let needsVaultWrite = false;
      if (context.selected) {
        const result = await decryptState(context.selected.vault, vaultPassword);
        loaded = result.state; encryptionKey = result.key; saltString = result.saltString;
        if (context.legacyState && hasMeaningfulData(context.legacyState)) { loaded = mergeLegacy(loaded, context.legacyState); needsVaultWrite = true; }
        if (context.selected.source === 'local') needsVaultWrite = true;
        lastSyncedAtRef.current = context.selected.source === 'cloud' ? context.cloudTime : 0;
      } else {
        if (vaultPassword.length < 10) throw new Error('Choose a vault passphrase with at least 10 characters.');
        if (vaultPassword !== vaultConfirm) throw new Error('The two vault passphrases do not match.');
        const salt = crypto.getRandomValues(new Uint8Array(16)); saltString = toBase64(salt);
        encryptionKey = await deriveEncryptionKey(vaultPassword, salt);
        loaded = context.legacyState ? normalizeState(context.legacyState) : normalizeState(defaultState); needsVaultWrite = true;
      }
      keyRef.current = encryptionKey; saltRef.current = saltString; suppressVaultSaveRef.current = true;
      setData(normalizeState(loaded)); setStage('app'); setVaultPassword(''); setVaultConfirm('');
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      if (needsVaultWrite) await writeVault(loaded, encryptionKey, saltString, context.signedInUser.id);
      else {
        const chosen = context.selected;
        localStorage.setItem(localCacheKey(context.signedInUser.id), JSON.stringify({ updatedAt: chosen.updatedAt || new Date().toISOString(), vault: chosen.vault }));
        setSyncStatus(context.fetchError ? 'offline' : 'synced'); setSyncDetail(context.fetchError ? 'Using this device’s encrypted copy.' : 'Your devices are in sync.');
      }
    } catch (error) {
      setVaultError(error.name === 'OperationError' ? 'That vault passphrase did not unlock your data. Please try again.' : error.message || 'Could not unlock your vault.');
    } finally { setVaultBusy(false); }
  };

  const saveNow = useCallback(async (nextState) => {
    if (!user || !keyRef.current || !saltRef.current) return;
    pendingWriteRef.current = true;
    try { await writeVault(nextState, keyRef.current, saltRef.current, user.id); }
    finally { pendingWriteRef.current = false; }
  }, [user, writeVault]);

  useEffect(() => {
    if (stage !== 'app' || !user || !keyRef.current) return undefined;
    if (suppressVaultSaveRef.current) { suppressVaultSaveRef.current = false; return undefined; }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    pendingWriteRef.current = true;
    saveTimerRef.current = setTimeout(() => { saveTimerRef.current = null; saveNow(data); }, 550);
    return () => { if (saveTimerRef.current) { clearTimeout(saveTimerRef.current); saveTimerRef.current = null; } };
  }, [data, stage, user, saveNow]);

  const refreshCloud = useCallback(async () => {
    if (!supabase || !user || !keyRef.current || pendingWriteRef.current || !navigator.onLine) return;
    const { data: row, error } = await supabase.from(VAULT_TABLE).select('vault,updated_at').eq('user_id', user.id).maybeSingle();
    if (error || !row?.vault) return;
    const remoteTime = Date.parse(row.updated_at || '') || 0;
    const localRecord = parseStored(localCacheKey(user.id));
    const localTime = Date.parse(localRecord?.updatedAt || '') || 0;
    if (localRecord?.vault && localTime > remoteTime) {
      const { data: saved, error: uploadError } = await supabase.from(VAULT_TABLE).upsert({ user_id: user.id, vault: localRecord.vault }, { onConflict: 'user_id' }).select('updated_at').single();
      if (!uploadError) {
        const syncedAt = saved?.updated_at || localRecord.updatedAt; lastSyncedAtRef.current = Date.parse(syncedAt);
        localStorage.setItem(localCacheKey(user.id), JSON.stringify({ updatedAt: syncedAt, vault: localRecord.vault }));
        setSyncStatus('synced'); setSyncDetail('Offline changes have synced.');
      }
      return;
    }
    if (remoteTime <= lastSyncedAtRef.current) return;
    try {
      const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(row.vault.iv) }, keyRef.current, fromBase64(row.vault.ciphertext));
      const remoteState = normalizeState(JSON.parse(decoder.decode(clear)));
      if (pendingWriteRef.current) return;
      suppressVaultSaveRef.current = true; setData(remoteState); lastSyncedAtRef.current = remoteTime;
      localStorage.setItem(localCacheKey(user.id), JSON.stringify({ updatedAt: row.updated_at, vault: row.vault }));
      setSyncStatus('synced'); setSyncDetail('A change from your other device was synced.');
    } catch { setSyncStatus('error'); setSyncDetail('Could not read a cloud update. Your local data is unchanged.'); }
  }, [user]);

  useEffect(() => {
    if (stage !== 'app' || !user) return undefined;
    const timer = setInterval(refreshCloud, 12000);
    const refresh = () => refreshCloud();
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); };
  }, [stage, user, refreshCloud]);

  const enableBrowserNotifications = async () => {
    if (!('Notification' in window)) { notify('This browser does not support notifications.'); return; }
    const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isAppleMobile && !window.matchMedia('(display-mode: standalone)').matches && !window.navigator.standalone) {
      notify('On iPhone, add Quietly to your Home Screen and open it there first.'); return;
    }
    setNotificationBusy(true);
    try {
      let permission = Notification.permission;
      if (permission === 'default') permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      setNotificationsAllowedOnDevice(permission === 'granted');
      if (permission !== 'granted') {
        throw new Error(permission === 'denied' ? 'Notifications are blocked in browser settings.' : 'Notification permission was not granted.');
      }
      setData((prev) => ({ ...prev, settings: { ...prev.settings, notificationsEnabled: true } }));
      notify('Browser notifications are enabled on this device.');
    } catch (error) { notify(error.message || 'Could not enable browser notifications.'); }
    finally { setNotificationBusy(false); }
  };
  const sendTestNotification = async () => {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      notify('Enable browser notifications on this device first.'); return;
    }
    try {
      await showBrowserNotification('Quietly · Test', 'This device can display a reminder while Quietly is running.', 'Today', 'quietly-test-local');
      notify('Test notification shown.');
    } catch { notify('Could not show a test notification.'); }
  };

  // Reminder schedules live inside the encrypted vault and are checked locally
  // on each device. No push service, remote notification API or scheduler is used.
  useEffect(() => {
    if (stage !== 'app' || !user) return undefined;
    let stopped = false;
    const tick = async () => {
      if (stopped || reminderCheckBusyRef.current) return;
      const state = reminderStateRef.current;
      const settings = state.settings || {};
      if (!settings.notificationsEnabled || !('Notification' in window) || Notification.permission !== 'granted') return;
      reminderCheckBusyRef.current = true;
      try {
        const timezone = settings.timezone || localTimezone();
        const clock = getClockInTimezone(new Date(), timezone);
        const fired = getFiredReminderMap();
        const quietNow = isInsideQuietHours(clock.time, settings.quietHours || {});
        for (const item of settings.notificationSchedules || []) {
          if (!item.enabled || !item.time || item.time !== clock.time || quietNow) continue;
          if (item.frequency === 'weekly' && Number(item.weekday || 7) !== clock.weekday) continue;
          const fireKey = `routine:${item.key}:${clock.date}`;
          if (fired[fireKey]) continue;
          const copy = {
            morning: ['A calmer start', 'Choose the one thing that would make today meaningful.', 'Today'],
            practice: ['A moment for your practice', 'Take a few minutes for breathing and your Om practice.', 'Today'],
            evening: ['Close the day gently', 'Notice what can wait until tomorrow. You do not need to solve everything tonight.', 'Reset'],
            weekly: ['A weekly pause', 'Look back without judgement, then choose what matters next.', 'Insights'],
          }[item.kind] || [item.label || 'A gentle reminder', 'Take a moment for something you planned.', 'Today'];
          const shown = await showBrowserNotification(copy[0], copy[1], copy[2], `quietly-${fireKey}`);
          if (shown) rememberFiredReminder(fireKey, fired);
        }
        const todaysEntry = state.entries?.[clock.date];
        for (const task of todaysEntry?.tasks || []) {
          if (!task.reminderEnabled || task.done) continue;
          const reminderTime = task.reminderTime || task.time;
          if (!reminderTime || reminderTime !== clock.time) continue;
          const fireKey = `task:${task.id}:${clock.date}`;
          if (fired[fireKey]) continue;
          const shown = await showBrowserNotification('Quietly · Planned task', 'A task you scheduled is due. Open Planner when you are ready.', 'Planner', `quietly-${fireKey}`);
          if (shown) rememberFiredReminder(fireKey, fired);
        }
      } catch { /* Browser or OS notification delivery can be unavailable temporarily. */ }
      finally { reminderCheckBusyRef.current = false; }
    };
    tick();
    const timer = setInterval(tick, 15000);
    const checkWhenActive = () => { if (document.visibilityState === 'visible') tick(); };
    window.addEventListener('focus', checkWhenActive);
    document.addEventListener('visibilitychange', checkWhenActive);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', checkWhenActive);
      document.removeEventListener('visibilitychange', checkWhenActive);
    };
  }, [stage, user]);

  const [resetDraft, setResetDraft] = useState('');
  const [resetControl, setResetControl] = useState('');
  const [resetResponse, setResetResponse] = useState('');
  const [resetStep, setResetStep] = useState(0);
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusLength, setFocusLength] = useState(25);
  const focusTimerRef = useRef(null);
  const focusEndAtRef = useRef(null);
  const focusCompletedRef = useRef(false);
  const focusDayRef = useRef(day);

  useEffect(() => {
    if (!focusRunning) return undefined;
    if (!focusEndAtRef.current) focusEndAtRef.current = Date.now() + focusSeconds * 1000;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((focusEndAtRef.current - Date.now()) / 1000));
      setFocusSeconds(remaining);
      if (remaining === 0 && !focusCompletedRef.current) {
        focusCompletedRef.current = true;
        focusEndAtRef.current = null;
        setFocusRunning(false);
        setData((prev) => {
          const sessionDay = focusDayRef.current || day;
          const current = normalizeEntry(prev.entries?.[sessionDay] || {});
          return { ...prev, entries: { ...prev.entries, [sessionDay]: { ...current, focusSessions: current.focusSessions + 1, focusMinutes: current.focusMinutes + focusLength } } };
        });
        notify('Focus session complete. Take a short pause.');
      }
    };
    tick();
    focusTimerRef.current = setInterval(tick, 500);
    return () => clearInterval(focusTimerRef.current);
  }, [focusRunning, focusSeconds === 0, day, focusLength, notify]);

  const dayEntry = normalizeEntry(data.entries?.[day] || {});
  const updateEntry = (patch) => setData((prev) => ({
    ...prev,
    entries: { ...prev.entries, [day]: normalizeEntry({ ...(prev.entries?.[day] || {}), ...patch }) },
  }));
  const updateHabit = (id, value) => updateEntry({ checks: { ...dayEntry.checks, [id]: value } });
  const changeDay = (amount) => {
    const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + amount);
    const offset = d.getTimezoneOffset(); setDay(new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10));
  };
  const addTask = (task) => updateEntry({ tasks: [...dayEntry.tasks, task] });
  const updateTask = (taskId, patch) => updateEntry({ tasks: dayEntry.tasks.map((task) => task.id === taskId ? { ...task, ...patch } : task) });
  const removeTask = (taskId) => updateEntry({ tasks: dayEntry.tasks.filter((task) => task.id !== taskId) });
  const saveReset = () => {
    if (!resetDraft.trim() && !resetControl.trim() && !resetResponse.trim()) { notify('Write down what is on your mind first.'); return; }
    const record = { id: uid(), at: new Date().toISOString(), thought: resetDraft.trim(), control: resetControl.trim(), response: resetResponse.trim() };
    updateEntry({ resetLog: [...dayEntry.resetLog, record] });
    setResetDraft(''); setResetControl(''); setResetResponse(''); setResetStep(0); notify('Reset saved. You can return to your day.');
  };
  const startFocus = () => {
    focusDayRef.current = day;
    if (focusSeconds === 0) { setFocusSeconds(focusLength * 60); focusCompletedRef.current = false; focusEndAtRef.current = Date.now() + focusLength * 60 * 1000; }
    else focusEndAtRef.current = Date.now() + focusSeconds * 1000;
    setFocusRunning(true);
  };
  const pauseFocus = () => {
    if (focusEndAtRef.current) setFocusSeconds(Math.max(0, Math.ceil((focusEndAtRef.current - Date.now()) / 1000)));
    focusEndAtRef.current = null; setFocusRunning(false);
  };
  const resetFocus = () => { focusEndAtRef.current = null; focusCompletedRef.current = false; setFocusRunning(false); setFocusSeconds(focusLength * 60); };
  const sevenDays = useMemo(() => startOfWeekKeys(), [day]);
  const completedTasks = dayEntry.tasks.filter((task) => task.done).length;
  const saveReflection = (text) => {
    if (!text.trim()) return;
    setData((prev) => ({ ...prev, notes: [{ id: uid(), date: todayKey(), title: 'A reflection', body: text.trim() }, ...prev.notes] }));
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `quietly-backup-${todayKey()}.json`; a.click(); URL.revokeObjectURL(url); notify('Private backup downloaded.');
  };
  const importData = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { const parsed = JSON.parse(reader.result); if (!parsed.entries) throw new Error('Invalid backup'); setData(normalizeState(parsed)); notify('Backup imported and will sync.'); }
      catch { notify('That backup file could not be read.'); }
    };
    reader.readAsText(file);
  };
  const deleteEverything = async () => {
    if (!confirm('Permanently delete all Quietly entries and your cloud vault? This cannot be undone.')) return;
    try {
      const { error } = await supabase.from(VAULT_TABLE).delete().eq('user_id', user.id);
      if (error) throw error;
      localStorage.removeItem(LOCAL_REMINDERS_FIRED_KEY);
      localStorage.removeItem(localCacheKey(user.id)); keyRef.current = null; saltRef.current = '';
      contextRef.current = { signedInUser: user, localVault: null, remoteRow: null, legacyState: null, selected: null, cloudTime: 0, localTime: 0, fetchError: null };
      setData(normalizeState(defaultState)); setShowSettings(false); setStage('create-vault'); notify('Your data was deleted. Create a new vault to start again.');
    } catch { notify('Could not delete cloud data. Please try again.'); }
  };

  if (stage === 'setup') return <SetupScreen/>;
  if (stage === 'loading') return <LoadingScreen text="Preparing your private space…"/>;
  if (stage === 'login') return <AuthScreen email={email} setEmail={setEmail} password={password} setPassword={setPassword} busy={authBusy} error={authError} onSubmit={signIn}/>;
  if (stage === 'vault-unavailable') return <MessageScreen title="Your private vault is unavailable" message={vaultError} action="Try again" onAction={() => user && prepareSignedInUser(user)} onSignOut={signOut}/>;
  if (stage === 'create-vault' || stage === 'unlock-vault') return <VaultScreen mode={stage === 'create-vault' ? 'create' : 'unlock'} email={user?.email} password={vaultPassword} setPassword={setVaultPassword} confirm={vaultConfirm} setConfirm={setVaultConfirm} busy={vaultBusy} error={vaultError} onSubmit={unlockVault} onSignOut={signOut}/>;

  const navigation = [
    { key: 'Today', label: 'Today', icon: Sun },
    { key: 'Planner', label: 'Planner', icon: CalendarDays },
    { key: 'Reset', label: 'Reset', icon: Wind },
    { key: 'Insights', label: 'Insights', icon: Compass },
  ];
  const setTabAndScroll = (value) => { setTab(value); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return <div className="app-shell">
    <aside className="sidebar">
      <Brand/>
      <div className="side-label">YOUR SPACE</div>
      {navigation.map((item) => <button key={item.key} className={`nav-item ${tab === item.key ? 'active' : ''}`} onClick={() => setTabAndScroll(item.key)}><item.icon size={18}/><span>{item.label}</span></button>)}
      <div className="sidebar-bottom">
        <div className="privacy-mini"><LockKeyhole size={16}/><div><b>Private by design</b><span>Encrypted personal vault</span></div></div>
        <button className="nav-item" onClick={() => setShowSettings(true)}><Settings size={18}/>Settings & reminders</button>
      </div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <div className="mobile-brand"><Brand compact/></div>
        <div className="top-date"><span className="live-dot"/> YOUR SPACE, YOUR PACE</div>
        <div className="top-actions">
          <button className={`sync-pill ${syncStatus}`} onClick={refreshCloud} title={syncDetail || 'Sync status'}>
            {syncStatus === 'syncing' ? <RefreshCw size={15} className="spin"/> : syncStatus === 'offline' ? <CloudOff size={15}/> : syncStatus === 'error' ? <AlertCircle size={15}/> : <Cloud size={15}/>}
            <span>{syncStatus === 'syncing' ? 'Syncing' : syncStatus === 'offline' ? 'Offline' : syncStatus === 'error' ? 'Sync issue' : 'Synced'}</span>
          </button>
          <button className="icon-button" aria-label="Settings and reminders" onClick={() => setShowSettings(true)}><Bell size={18}/></button>
          <button className="privacy-button" onClick={() => setShowPrivacy(true)}><ShieldCheck size={16}/><span>Private</span></button>
        </div>
      </header>
      <div className="page-wrap">
        {tab === 'Today' && <TodayPage
          day={day} setDay={setDay} changeDay={changeDay} entry={dayEntry} updateEntry={updateEntry}
          updateHabit={updateHabit} habits={habits} tasks={dayEntry.tasks} completedTasks={completedTasks}
          onNavigate={setTabAndScroll} onAddNote={saveReflection} notify={notify} omTarget={data.goals?.omTarget || 30}
        />}
        {tab === 'Planner' && <PlannerPage
          day={day} setDay={setDay} changeDay={changeDay} entry={dayEntry} tasks={dayEntry.tasks}
          addTask={addTask} updateTask={updateTask} removeTask={removeTask} focusSeconds={focusSeconds}
          focusRunning={focusRunning} focusLength={focusLength} setFocusLength={(minutes) => { pauseFocus(); focusCompletedRef.current = false; setFocusLength(minutes); setFocusSeconds(minutes * 60); }}
          startFocus={startFocus} pauseFocus={pauseFocus} resetFocus={resetFocus} notify={notify}
        />}
        {tab === 'Reset' && <ResetPage
          resetDraft={resetDraft} setResetDraft={setResetDraft} resetControl={resetControl} setResetControl={setResetControl}
          resetResponse={resetResponse} setResetResponse={setResetResponse} resetStep={resetStep} setResetStep={setResetStep}
          saveReset={saveReset} resetLog={dayEntry.resetLog} notify={notify}
        />}
        {tab === 'Insights' && <InsightsPage data={data} days={sevenDays} setTab={setTabAndScroll}/>}
      </div>
      <footer className="footer">QUIETLY · A PERSONAL PRACTICE IN SHOWING UP FOR YOURSELF</footer>
    </main>
    <nav className="mobile-nav" aria-label="Main navigation">{navigation.map((item) => <button key={item.key} className={tab === item.key ? 'active' : ''} onClick={() => setTabAndScroll(item.key)}><item.icon size={19}/><span>{item.label}</span></button>)}</nav>
    {showSettings && <SettingsModal
      close={() => setShowSettings(false)} data={data} setData={setData} notificationPermission={notificationPermission}
      notificationsAllowedOnDevice={notificationsAllowedOnDevice} notificationBusy={notificationBusy} enableBrowserNotifications={enableBrowserNotifications}
      sendTestNotification={sendTestNotification} exportData={exportData} importData={importData}
      user={user} signOut={signOut} deleteEverything={deleteEverything}
    />}
    {showPrivacy && <PrivacyModal close={() => setShowPrivacy(false)}/>}
    {toast && <div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>;
}

function Brand({ compact = false }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}><div className="brand-mark"><Leaf size={19}/></div>{!compact && <div><b>quietly</b><span>your personal space</span></div>}</div>;
}
function SetupScreen() {
  return <div className="gate-shell"><div className="gate-card"><Brand/><div className="gate-icon"><Cloud size={25}/></div><div className="eyebrow">ONE-TIME SETUP</div><h1>Connect your private space.</h1><p>Quietly uses your private Supabase project only to sync your encrypted vault. Browser reminders are checked locally on each device while the app is running.</p><ol className="setup-steps"><li>Create a project at <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a>.</li><li>Run <code>supabase/schema.sql</code> in its SQL Editor.</li><li>Create your one user under Authentication → Users and disable public sign-ups.</li><li>Configure the two Supabase environment variables from <code>.env.example</code>.</li></ol><p className="small-muted">The frontend uses only the Supabase publishable/anon key. Never put a service-role key in Vercel.</p></div></div>;
}
function AuthScreen({ email, setEmail, password, setPassword, busy, error, onSubmit }) {
  return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><LockKeyhole size={25}/></div><div className="eyebrow">YOUR PRIVATE ACCOUNT</div><h1>Welcome back.</h1><p>Sign in to open your encrypted space and sync it across your devices.</p><form onSubmit={onSubmit} className="gate-form"><label>Email address<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your account password"/></label>{error && <div className="form-error"><AlertCircle size={16}/>{error}</div>}<button className="primary-button block-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}</button></form><div className="gate-footnote"><ShieldCheck size={15}/> No public sign-up. Only your Supabase account can access this vault.</div></div></div>;
}
function VaultScreen({ mode, email, password, setPassword, confirm, setConfirm, busy, error, onSubmit, onSignOut }) {
  return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><LockKeyhole size={25}/></div><div className="eyebrow">{mode === 'create' ? 'CREATE YOUR PRIVATE VAULT' : 'UNLOCK YOUR PRIVATE VAULT'}</div><h1>{mode === 'create' ? 'Choose a vault passphrase.' : 'Your data is encrypted.'}</h1><p>{mode === 'create' ? 'This separate passphrase encrypts your journal and daily check-ins before syncing. Use the same passphrase on your phone and computer.' : 'Enter the same passphrase you used on your first device. It is never sent to the server.'}</p><form onSubmit={onSubmit} className="gate-form"><label>Vault passphrase<input type="password" autoComplete="new-password" required minLength={mode === 'create' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'create' ? 'At least 10 characters' : 'Your vault passphrase'}/></label>{mode === 'create' && <label>Confirm vault passphrase<input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Enter it again"/></label>}{error && <div className="form-error"><AlertCircle size={16}/>{error}</div>}<button className="primary-button block-button" disabled={busy}>{busy ? 'Securing your vault…' : mode === 'create' ? 'Create encrypted vault' : 'Unlock vault'}</button></form><div className="gate-footnote"><ShieldCheck size={15}/> Signed in as {email}. Your vault passphrase cannot be recovered. Keep it safe.</div><button className="text-button" onClick={onSignOut}>Sign out</button></div></div>;
}
function LoadingScreen({ text }) { return <div className="gate-shell"><div className="gate-card loading-card"><Brand/><div className="loading-spinner"><RefreshCw size={24}/></div><h2>{text}</h2></div></div>; }
function MessageScreen({ title, message, action, onAction, onSignOut }) { return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><CloudOff size={25}/></div><h1>{title}</h1><p>{message}</p><button className="primary-button block-button" onClick={onAction}>{action}</button><button className="text-button" onClick={onSignOut}>Sign out</button></div></div>; }

function TodayPage({ day, setDay, changeDay, entry, updateEntry, updateHabit, habits: habitList, tasks, completedTasks, onNavigate, omTarget }) {
  const openTasks = tasks.filter((task) => !task.done).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  const weekday = new Date(`${day}T12:00:00`).getDay();
  const visibleHabits = habitList.filter((habit) => habit.id !== 'giving' || weekday === 3 || weekday === 6);
  const todaysDone = visibleHabits.filter((habit) => entry.checks[habit.id]).length;
  const anchors = [
    { key: 'career', label: 'Career', prompt: 'One meaningful work outcome', icon: Target },
    { key: 'health', label: 'Health', prompt: 'One thing for my health', icon: Heart },
    { key: 'relationships', label: 'Relationships', prompt: 'How I want to show up at home', icon: Leaf },
  ];
  const today = day === todayKey();
  return <>
    <section className="welcome-row">
      <div><div className="eyebrow">{dateLabel(day).toUpperCase()}</div><h1>Make space for<br/><em>what matters.</em></h1><p className="subhead">You don't have to solve everything today. Choose what deserves your attention.</p></div>
      <div className="welcome-art"><div className="welcome-sun"><Sun size={31}/></div><span>PAUSE · CHOOSE · BEGIN</span></div>
    </section>
    <div className="day-switch"><button onClick={() => changeDay(-1)} aria-label="Previous day"><ChevronLeft size={17}/></button><span>{today ? 'Today' : dateLabel(day)}</span><button onClick={() => changeDay(1)} aria-label="Next day"><ChevronRight size={17}/></button><button className="text-link" onClick={() => setDay(todayKey())}>Today</button></div>
    <section className="today-overview">
      <div className="overview-main"><div className="eyebrow">TODAY'S ANCHOR</div><h2>What would make today meaningful?</h2><p>Choose one outcome. Everything else is secondary.</p><div className="anchor-input"><Target size={18}/><input value={entry.mainOutcome} onChange={(e) => updateEntry({ mainOutcome: e.target.value })} placeholder="The one important thing I want to move forward…"/></div></div>
      <div className="overview-progress"><div className="progress-ring" style={{ '--progress': `${(completedTasks + todaysDone) / Math.max(1, tasks.length + visibleHabits.length) * 100}%` }}><span>{Math.round((completedTasks + todaysDone) / Math.max(1, tasks.length + visibleHabits.length) * 100)}%</span></div><small>Daily follow-through</small><span>{completedTasks + todaysDone} of {tasks.length + visibleHabits.length} marked</span></div>
    </section>
    <div className="section-heading section-heading-spaced"><div><div className="eyebrow">THREE LIFE AREAS</div><h2>Keep your balance</h2></div><span className="muted-count">Small intentions, not pressure</span></div>
    <section className="anchor-grid">
      {anchors.map(({ key, label, prompt, icon: Icon }) => <article className="anchor-card" key={key}><div className="anchor-card-top"><span className="anchor-icon"><Icon size={17}/></span><b>{label}</b></div><input value={entry.anchors[key] || ''} onChange={(e) => updateEntry({ anchors: { ...entry.anchors, [key]: e.target.value } })} placeholder={prompt}/></article>)}
    </section>
    <section className="section-block practice-block">
      <div className="section-heading"><div><div className="eyebrow">YOUR DAILY PRACTICE</div><h2>Show up, then let go.</h2><p className="section-intro">A few meaningful practices. No streaks and no guilt for missed days.</p></div><span className="muted-count">{todaysDone}/{visibleHabits.length}</span></div>
      <div className="habit-list">{visibleHabits.map((habit) => { const Icon = habit.icon; const done = !!entry.checks[habit.id]; return <button key={habit.id} className={`habit-row ${done ? 'is-done' : ''}`} onClick={() => updateHabit(habit.id, !done)}><span className="habit-icon"><Icon size={18}/></span><span className="habit-copy"><b>{habit.title}</b><small>{habit.description}</small></span><span className="habit-target">{habit.id === 'om' ? `${omTarget} min` : habit.target}</span><span className={`habit-check ${done ? 'checked' : ''}`}>{done ? <Check size={14}/> : <Plus size={14}/>}</span></button>; })}</div>
      <div className="practice-duration-grid"><label>Breathing time <span>minutes</span><input type="number" min="0" max="60" value={entry.breathingMinutes} onChange={(e) => updateEntry({ breathingMinutes: Math.max(0, Math.min(60, Number(e.target.value))) })}/></label><label>Om chanting <span>minutes · target {omTarget}</span><input type="number" min="0" max="180" value={entry.omMinutes} onChange={(e) => updateEntry({ omMinutes: Math.max(0, Math.min(180, Number(e.target.value))) })}/></label><label>Movement <span>minutes</span><input type="number" min="0" max="300" value={entry.movementMinutes} onChange={(e) => updateEntry({ movementMinutes: Math.max(0, Math.min(300, Number(e.target.value))) })}/></label><label>Sleep <span>hours</span><input type="number" min="0" max="24" step="0.5" value={entry.sleepHours} onChange={(e) => updateEntry({ sleepHours: Math.max(0, Math.min(24, Number(e.target.value))) })}/></label></div>
      <div className="practice-note"><Sparkles size={16}/><span>Track the practice, not whether you think a planet or outcome has changed.</span></div>
    </section>
    <section className="two-column-layout">
      <div className="section-block next-actions-card"><div className="section-heading"><div><div className="eyebrow">NEXT UP</div><h2>Planned actions</h2></div><button className="small-text-button" onClick={() => onNavigate('Planner')}>Open planner <ArrowUpRight size={14}/></button></div>
        {openTasks.length === 0 ? <div className="quiet-empty"><ListTodo size={21}/><b>Your day has room.</b><span>Add only the tasks that genuinely need your attention.</span><button className="text-link" onClick={() => onNavigate('Planner')}>Plan a task</button></div> : <div className="mini-task-list">{openTasks.slice(0, 4).map((task) => <div key={task.id} className="mini-task"><span className="mini-time">{task.time || '—'}</span><span>{task.title}</span><span className={`category-dot ${task.category || 'career'}`}/></div>)}</div>}
      </div>
      <div className="section-block checkin-card"><div className="section-heading"><div><div className="eyebrow">AWARENESS, NOT JUDGEMENT</div><h2>How am I today?</h2></div><Heart size={19}/></div>
        <RatingRow label="Inner peace" value={entry.peace} onChange={(value) => updateEntry({ peace: value })} low="Restless" high="Peaceful"/>
        <RatingRow label="Focus" value={entry.focus} onChange={(value) => updateEntry({ focus: value })} low="Scattered" high="Present"/>
        <RatingRow label="Overthinking" value={entry.overthinking} onChange={(value) => updateEntry({ overthinking: value })} low="A lot" high="Very little"/>
      </div>
    </section>
    <section className="section-block reflection-card"><div className="section-heading"><div><div className="eyebrow">EVENING RELEASE</div><h2>What can I put down?</h2></div><Moon size={20}/></div><p className="section-intro">You don't have to carry every unfinished thought into tomorrow.</p><textarea rows="3" value={entry.reflection || ''} onChange={(e) => updateEntry({ reflection: e.target.value })} placeholder="A worry, an expectation, a conversation… what can wait?"/><div className="reflection-bottom"><label>One thing I'm grateful for <input value={entry.gratitude || ''} onChange={(e) => updateEntry({ gratitude: e.target.value })} placeholder="Something small is enough."/></label><span><CheckCircle2 size={15}/> Auto-saves to your encrypted vault</span></div></section>
  </>;
}

function RatingRow({ label, value, onChange, low, high }) {
  return <div className="rating-row"><div className="rating-heading"><b>{label}</b><span>{value}/5</span></div><div className="rating-buttons">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n === value ? 'selected' : ''} onClick={() => onChange(n)} aria-label={`${label}: ${n} out of 5`}>{n}</button>)}</div><div className="rating-labels"><span>{low}</span><span>{high}</span></div></div>;
}

function PlannerPage({ day, setDay, changeDay, entry, tasks, addTask, updateTask, removeTask, focusSeconds, focusRunning, focusLength, setFocusLength, startFocus, pauseFocus, resetFocus, notify }) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [category, setCategory] = useState('career');
  const [estimate, setEstimate] = useState(25);
  const [remind, setRemind] = useState(false);
  const sorted = [...tasks].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  const doneCount = tasks.filter((task) => task.done).length;
  const add = (event) => {
    event.preventDefault(); if (!title.trim()) return;
    addTask({ id: uid(), title: title.trim(), time, category, estimate: Number(estimate), reminderEnabled: !!(remind && time), reminderTime: time, done: false, createdAt: new Date().toISOString() });
    setTitle(''); setTime(''); setCategory('career'); setEstimate(25); setRemind(false); notify('Task added to your plan.');
  };
  const minutes = Math.floor(focusSeconds / 60).toString().padStart(2, '0');
  const seconds = (focusSeconds % 60).toString().padStart(2, '0');
  return <>
    <div className="page-intro planner-intro"><div className="eyebrow">PLAN WITH INTENTION</div><h1>A realistic plan,<br/><em>not a packed day.</em></h1><p>Protect time for important work, health and the people who matter.</p></div>
    <div className="day-switch planner-day-switch"><button onClick={() => changeDay(-1)} aria-label="Previous day"><ChevronLeft size={17}/></button><span>{dateLabel(day)}</span><button onClick={() => changeDay(1)} aria-label="Next day"><ChevronRight size={17}/></button><button className="text-link" onClick={() => setDay(todayKey())}>Today</button><input className="date-input" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)}/></div>
    <section className="planner-summary"><div><div className="eyebrow">TODAY'S COMMITMENT</div><div className="planner-summary-number">{doneCount}<span> / {tasks.length} tasks completed</span></div><div className="thin-progress"><span style={{ width: `${tasks.length ? doneCount / tasks.length * 100 : 0}%` }}/></div><small>Complete what matters. Move the rest without guilt.</small></div><div className="planner-summary-icon"><CalendarDays size={28}/></div></section>
    <section className="section-block planner-composer-section"><div className="section-heading"><div><div className="eyebrow">ADD THE NEXT ACTION</div><h2>Build your day</h2></div><Plus size={19}/></div>
      <form className="task-form" onSubmit={add}>
        <label className="task-title-field">Task or outcome<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Complete the API design review" maxLength={120}/></label>
        <label>Area<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="career">Career</option><option value="health">Health</option><option value="relationships">Relationships</option><option value="personal">Personal</option></select></label>
        <label>Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)}/></label>
        <label>Estimate<select value={estimate} onChange={(e) => setEstimate(Number(e.target.value))}><option value="15">15 min</option><option value="25">25 min</option><option value="50">50 min</option><option value="90">90 min</option></select></label>
        <label className="task-reminder-check"><input type="checkbox" checked={remind} disabled={!time} onChange={(e) => setRemind(e.target.checked)}/> Remind me</label>
        <button className="primary-button" type="submit" disabled={!title.trim()}><Plus size={16}/> Add task</button>
      </form>
      {sorted.length === 0 ? <div className="quiet-empty"><ListTodo size={23}/><b>Nothing scheduled yet.</b><span>Start with one important action. You can add more as the day becomes clearer.</span></div> : <div className="task-list">{sorted.map((task) => <article key={task.id} className={`task-card ${task.done ? 'task-done' : ''}`}>
        <button className={`task-check ${task.done ? 'checked' : ''}`} onClick={() => updateTask(task.id, { done: !task.done })} aria-label={task.done ? 'Mark task incomplete' : 'Complete task'}>{task.done ? <Check size={15}/> : null}</button>
        <div className="task-time">{task.time || 'Flexible'}<small>{task.estimate || 25} min</small></div>
        <div className="task-main"><b>{task.title}</b><span className="task-meta"><span className={`category-pill ${task.category || 'career'}`}>{task.category || 'career'}</span>{task.reminderEnabled && <><Bell size={12}/> Reminder set</>}</span></div>
        <button className="icon-button subtle" onClick={() => updateTask(task.id, { reminderEnabled: !task.reminderEnabled, reminderTime: task.time || '' })} disabled={!task.time} title={task.reminderEnabled ? 'Remove reminder' : 'Add reminder'}><Bell size={15}/></button>
        <button className="icon-button subtle danger-hover" onClick={() => removeTask(task.id)} aria-label="Delete task"><Trash2 size={15}/></button>
      </article>)}</div>}
    </section>
    <section className="section-block focus-session"><div className="focus-copy"><div className="eyebrow">PROTECT YOUR ATTENTION</div><h2>One thing at a time.</h2><p>Use a short focus block. You can change the duration and stop whenever you need.</p><div className="focus-lengths"><button className={focusLength === 25 ? 'active' : ''} onClick={() => setFocusLength(25)}>25 min</button><button className={focusLength === 50 ? 'active' : ''} onClick={() => setFocusLength(50)}>50 min</button></div></div>
      <div className="focus-timer"><div className="timer-face"><Timer size={16}/><strong>{minutes}:{seconds}</strong></div><div className="timer-actions">{focusRunning ? <button className="primary-button" onClick={pauseFocus}><Pause size={15}/> Pause</button> : <button className="primary-button" onClick={startFocus}><Play size={15}/> {focusSeconds === 0 ? 'Start again' : 'Start focus'}</button>}<button className="secondary-button" onClick={resetFocus}><RotateCcw size={15}/> Reset</button></div></div>
    </section>
    <section className="section-block schedule-note"><Clock3 size={18}/><div><b>Leave breathing room.</b><p>A plan is a guide, not a contract. Your completed focus sessions are recorded in Insights. Reschedule tasks when real life changes.</p><small>Today: {entry.focusSessions || 0} focus sessions · {entry.focusMinutes || 0} focused minutes</small></div></section>
  </>;
}

function ResetPage({ resetDraft, setResetDraft, resetControl, setResetControl, resetResponse, setResetResponse, resetStep, setResetStep, saveReset, resetLog, notify }) {
  const steps = [
    { title: 'Pause before responding.', text: 'Take five gentle breaths. Let your shoulders soften. You do not need to solve anything in this moment.' },
    { title: 'Name what is occupying your mind.', text: 'Write it plainly. Separate what happened from the story your mind is building around it.' },
    { title: 'Separate control from concern.', text: 'What part can you influence? What part belongs to someone else, the past or an uncertain future?' },
    { title: 'Choose a response, not a reaction.', text: 'Choose one useful action, a calmer conversation, or permission to leave this for later.' },
  ];
  return <>
    <div className="page-intro reset-intro"><div className="eyebrow">A MOMENT TO RETURN TO YOURSELF</div><h1>You can pause<br/><em>before you react.</em></h1><p>Not every thought needs an answer. Not every disagreement needs to be won.</p></div>
    <section className="reset-panel">
      <div className="reset-progress"><span>RESET PRACTICE</span><span>STEP {resetStep + 1} OF 4</span></div><div className="reset-progress-bar"><span style={{ width: `${(resetStep + 1) * 25}%` }}/></div>
      <div className="reset-step-heading"><div className="reset-symbol">{resetStep === 0 ? <Wind size={25}/> : resetStep === 1 ? <BookOpen size={25}/> : resetStep === 2 ? <Compass size={25}/> : <Heart size={25}/>}</div><div><div className="eyebrow">STEP {resetStep + 1}</div><h2>{steps[resetStep].title}</h2><p>{steps[resetStep].text}</p></div></div>
      {resetStep === 0 && <div className="breath-guide"><div className="breath-orb"><span>Breathe<br/>gently</span></div><p>Try five comfortable breaths. No breath-holding and no need to make them deep.</p><button className="secondary-button" onClick={() => setResetStep(1)}>I've paused <ArrowDownRight size={15}/></button></div>}
      {resetStep === 1 && <label className="reset-input-label">What is bothering me right now?<textarea rows="4" value={resetDraft} onChange={(e) => setResetDraft(e.target.value)} placeholder="Write the thought without trying to fix it…"/></label>}
      {resetStep === 2 && <label className="reset-input-label">What part is within my control?<textarea rows="4" value={resetControl} onChange={(e) => setResetControl(e.target.value)} placeholder="My words, my next action, asking a question, taking a break…"/></label>}
      {resetStep === 3 && <label className="reset-input-label">What response would reflect the person I want to be?<textarea rows="4" value={resetResponse} onChange={(e) => setResetResponse(e.target.value)} placeholder="One calm action, a conversation later, or letting this wait…"/></label>}
      <div className="reset-controls"><button className="secondary-button" onClick={() => setResetStep(Math.max(0, resetStep - 1))} disabled={resetStep === 0}><ChevronLeft size={15}/> Back</button>{resetStep < 3 ? <button className="primary-button" onClick={() => setResetStep(Math.min(3, resetStep + 1))}>Continue <ChevronRight size={15}/></button> : <button className="primary-button" onClick={saveReset}><Check size={15}/> Save and return</button>}</div>
    </section>
    <section className="section-block reset-principles"><div className="eyebrow">A FEW REMINDERS</div><div className="principle-grid"><article><b>Not every thought is a fact.</b><p>You can notice a thought without obeying it.</p></article><article><b>Not every argument needs a winner.</b><p>You can pause and return when both of you are calmer.</p></article><article><b>Not everything is yours to carry.</b><p>Focus on your actions, not on controlling every outcome.</p></article></div></section>
    {resetLog.length > 0 && <section className="section-block reset-history"><div className="section-heading"><div><div className="eyebrow">TODAY'S RESETS</div><h2>Times you chose to pause</h2></div><span className="muted-count">{resetLog.length} saved</span></div>{resetLog.slice().reverse().map((record) => <article className="reset-history-item" key={record.id}><small>{new Date(record.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small><div><b>{record.response || 'Paused before reacting'}</b><p>{record.control || record.thought || 'A moment of reflection.'}</p></div></article>)}</section>}
  </>;
}

function InsightsPage({ data, days, setTab }) {
  const records = days.map((key) => ({ key, entry: normalizeEntry(data.entries?.[key] || {}) }));
  const avg = (field) => {
    const values = records.filter((record) => data.entries?.[record.key]?.[field] != null).map((record) => Number(record.entry[field]));
    return values.length ? (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1) : '—';
  };
  const completed = records.reduce((sum, record) => sum + record.entry.tasks.filter((task) => task.done).length, 0);
  const planned = records.reduce((sum, record) => sum + record.entry.tasks.length, 0);
  const practices = records.reduce((sum, record) => sum + habits.filter((habit) => record.entry.checks[habit.id]).length, 0);
  const totalOm = Object.values(data.entries || {}).reduce((sum, entry) => sum + Number(entry.omMinutes || 0), 0);
  const totalResets = Object.values(data.entries || {}).reduce((sum, entry) => sum + (entry.resetLog || []).length, 0);
  return <>
    <div className="page-intro insights-intro"><div className="eyebrow">NOTICE THE PATTERNS</div><h1>Your progress,<br/><em>without judgement.</em></h1><p>Look back to understand what supports you. These numbers are observations, not grades.</p></div>
    <section className="insight-stat-grid"><InsightStat label="Inner peace" value={avg('peace')} suffix="/ 5" trend="Higher is better"/><InsightStat label="Focus" value={avg('focus')} suffix="/ 5" trend="Higher is better"/><InsightStat label="Less overthinking" value={avg('overthinking')} suffix="/ 5" trend="Higher means less rumination"/><InsightStat label="Task follow-through" value={planned ? `${Math.round(completed / planned * 100)}%` : '—'} suffix="" trend={`${completed} of ${planned} tasks`}/></section>
    <section className="section-block trend-section"><div className="section-heading"><div><div className="eyebrow">LAST SEVEN DAYS</div><h2>How the days felt</h2></div></div><div className="trend-chart">{records.map((record) => {
      const value = data.entries?.[record.key]?.peace;
      const height = value ? `${Number(value) * 20}%` : '4%';
      return <div className="trend-day" key={record.key}><span className="trend-value">{value || '—'}</span><div className="trend-track"><div className="trend-fill" style={{ height }}/></div><small>{dateLabel(record.key, { weekday: 'short' }).slice(0, 2)}</small></div>;
    })}</div><div className="chart-legend"><span><i className="legend-dot peace"/> Inner peace (1–5)</span><span>Unrecorded days are left blank.</span></div></section>
    <section className="insight-stat-grid secondary-stats"><InsightStat label="Om chanting recorded" value={totalOm} suffix=" min" trend="Across all recorded days"/><InsightStat label="Daily practices checked" value={practices} suffix="" trend="Across the last 7 days"/><InsightStat label="Reset pauses saved" value={totalResets} suffix="" trend="Every pause counts"/><InsightStat label="Focused time" value={records.reduce((sum, r) => sum + r.entry.focusMinutes, 0)} suffix=" min" trend="Last 7 days"/><InsightStat label="Movement" value={records.reduce((sum, r) => sum + r.entry.movementMinutes, 0)} suffix=" min" trend="Last 7 days"/><InsightStat label="Check-in days" value={records.filter((r) => data.entries?.[r.key]).length} suffix=" / 7" trend="No streak required"/></section>
    <section className="section-block insight-guidance"><Sparkles size={19}/><div><b>Look for patterns, not proof.</b><p>For example, notice whether days with a spiritual practice also felt more peaceful, or whether a lighter plan helped you focus. This app records your experience; it cannot establish that one habit caused a change.</p></div></section>
    <section className="section-block insight-actions"><div><div className="eyebrow">KEEP THE SYSTEM SIMPLE</div><h2>What would help next?</h2><p>Plan your next day or take a short reset. You don't need to review everything again.</p></div><div className="inline-actions"><button className="secondary-button" onClick={() => setTab('Planner')}><CalendarDays size={15}/> Open planner</button><button className="primary-button" onClick={() => setTab('Reset')}><Wind size={15}/> Take a reset</button></div></section>
  </>;
}
function InsightStat({ label, value, suffix, trend }) { return <article className="insight-stat"><span>{label}</span><b>{value}<small>{suffix}</small></b><em>{trend}</em></article>; }

function SettingsModal({ close, data, setData, notificationPermission, notificationsAllowedOnDevice, notificationBusy, enableBrowserNotifications, sendTestNotification, exportData, importData, user, signOut, deleteEverything }) {
  const schedules = data.settings.notificationSchedules || defaultNotificationSchedules();
  const updateSchedule = (key, patch) => setData((prev) => ({ ...prev, settings: { ...prev.settings, notificationSchedules: (prev.settings.notificationSchedules || defaultNotificationSchedules()).map((item) => item.key === key ? { ...item, ...patch } : item) } }));
  const updateQuietHours = (patch) => setData((prev) => ({ ...prev, settings: { ...prev.settings, quietHours: { ...prev.settings.quietHours, ...patch } } }));
  return <Modal title="Settings & reminders" close={close}>
    <div className="settings-content">
      <section className="settings-section"><div className="eyebrow">PERSONAL PRACTICE</div><h3>Om chanting target</h3><p>Set a comfortable target and increase it only when the practice feels sustainable.</p><div className="settings-inline-row"><label>Daily target<select value={data.goals?.omTarget || 30} onChange={(e) => setData((prev) => ({ ...prev, goals: { ...prev.goals, omTarget: Number(e.target.value) } }))}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label></div></section>
      <section className="settings-section"><div className="eyebrow">DEVICE NOTIFICATIONS</div><h3>Browser reminders</h3><p>Quietly checks reminder times on this device while the app is running. No push service, notification server or paid scheduler is used.</p>
        <div className="push-status"><span className={`push-status-dot ${notificationsAllowedOnDevice ? 'on' : ''}`}/><div><b>{notificationsAllowedOnDevice ? 'Browser permission is allowed' : 'Browser permission is not enabled'}</b><small>{notificationPermission === 'denied' ? 'Notifications are blocked in this browser’s site settings.' : notificationPermission === 'unsupported' ? 'This browser does not support notifications.' : 'Each device asks for notification permission separately.'}</small></div></div>
        <div className="settings-action-row"><button className="primary-button" onClick={enableBrowserNotifications} disabled={notificationBusy || notificationPermission === 'denied' || notificationPermission === 'unsupported'}><Bell size={15}/>{notificationBusy ? 'Enabling…' : notificationsAllowedOnDevice ? 'Permission enabled' : 'Enable on this device'}</button><button className="secondary-button" onClick={sendTestNotification} disabled={!notificationsAllowedOnDevice}>Test this device</button></div>
        <p className="settings-footnote">Important: reminders are not guaranteed after you fully close Quietly or the browser. Background tabs and phones may pause timers to save battery. On iPhone, add Quietly to your Home Screen from Safari before enabling notifications.</p>
      </section>
      <section className="settings-section"><div className="eyebrow">A FEW GENTLE NUDGES</div><h3>Choose when to remind you</h3><p>Schedules are included in your encrypted vault and sync between devices. Each device checks them locally when Quietly is open.</p>
        <div className="global-reminder-toggle"><div><b>Deliver scheduled reminders</b><small>Pause or resume scheduled reminders on all devices.</small></div><label className="switch-label"><input type="checkbox" checked={!!data.settings.notificationsEnabled} onChange={(e) => setData((prev) => ({ ...prev, settings: { ...prev.settings, notificationsEnabled: e.target.checked } }))}/><span>{data.settings.notificationsEnabled ? 'On' : 'Off'}</span></label></div>
        <div className="schedule-settings">{schedules.map((item) => <div className="schedule-setting-row" key={item.key}><div className="schedule-setting-copy"><b>{item.label}</b><small>{item.frequency === 'weekly' ? 'Once a week' : 'Daily'}{item.kind === 'weekly' ? ' · Sunday' : ''}</small></div><label className="switch-label"><input type="checkbox" checked={!!item.enabled} onChange={(e) => updateSchedule(item.key, { enabled: e.target.checked })}/><span>On</span></label><input type="time" value={item.time} onChange={(e) => updateSchedule(item.key, { time: e.target.value })}/></div>)}</div>
        <div className="settings-inline-row"><label>Timezone<select value={data.settings.timezone || localTimezone()} onChange={(e) => setData((prev) => ({ ...prev, settings: { ...prev.settings, timezone: e.target.value } }))}><option value="Asia/Kolkata">India · Asia/Kolkata</option><option value="Asia/Dubai">Dubai</option><option value="Europe/London">London</option><option value="Europe/Berlin">Central Europe</option><option value="America/New_York">New York</option><option value="America/Los_Angeles">Los Angeles</option><option value={localTimezone()}>{localTimezone()} · this device</option></select></label></div>
        <div className="quiet-hours"><div><b>Quiet hours</b><small>No routine notifications during this window.</small></div><label className="switch-label"><input type="checkbox" checked={!!data.settings.quietHours?.enabled} onChange={(e) => updateQuietHours({ enabled: e.target.checked })}/><span>On</span></label><input type="time" value={data.settings.quietHours?.start || '21:30'} disabled={!data.settings.quietHours?.enabled} onChange={(e) => updateQuietHours({ start: e.target.value })}/><span>to</span><input type="time" value={data.settings.quietHours?.end || '07:00'} disabled={!data.settings.quietHours?.enabled} onChange={(e) => updateQuietHours({ end: e.target.value })}/></div>
        <p className="settings-footnote">Your schedule settings are encrypted with the rest of your vault. Quiet hours suppress routine reminders; task reminders you explicitly set can still appear.</p>
      </section>
      <section className="settings-section"><div className="eyebrow">YOUR DATA</div><h3>Private vault and backups</h3><div className="account-row"><div><b>{user?.email}</b><small>Signed in · client-side encrypted sync</small></div><button className="secondary-button compact" onClick={signOut}><LogOut size={15}/> Sign out</button></div><div className="backup-actions"><button className="primary-button" onClick={exportData}><Download size={15}/> Export data</button><label className="secondary-button"><Upload size={15}/> Import backup<input type="file" accept="application/json" onChange={(e) => importData(e.target.files?.[0])} hidden/></label></div><div className="danger-zone"><b>Delete all my data</b><p>This deletes your encrypted vault and personal records.</p><button className="danger-button" onClick={deleteEverything}><Trash2 size={15}/> Delete my data</button></div></section>
      <p className="settings-version">Quietly {APP_VERSION} · Personal use only</p>
    </div>
  </Modal>;
}
function PrivacyModal({ close }) {
  return <Modal title="Your privacy matters" close={close}><div className="privacy-content"><div className="privacy-icon"><LockKeyhole size={25}/></div><h3>Your journal and personal entries are encrypted before they leave this device.</h3><p>Quietly derives an AES-GCM encryption key from your private vault passphrase in the browser. Supabase stores encrypted vault data for cross-device sync.</p><ul><li>No public sign-up in this app; only your account can sign in.</li><li>Row-level security limits access to your own records.</li><li>Journal entries, reflections, ratings and task names are encrypted.</li><li>Reminder schedules are part of your encrypted vault. Each browser checks reminders locally; no notification schedule is sent to Supabase.</li><li>Your vault passphrase cannot be recovered. Keep it in a password manager.</li></ul><p className="warning-text">Anyone able to unlock your device and use your open browser session may access the app. Sign out on shared devices.</p></div></Modal>;
}
function Modal({ title, close, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="Close"><X size={19}/></button></div>{children}</div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
