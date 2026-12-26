import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  Activity, BookOpen, CalendarDays, CalendarCheck, Bell, Check, CheckCircle2,
  ChevronLeft, ChevronRight, Clock3, Cloud, CloudOff, Download, Flame, Heart,
  KeyRound, Leaf, ListChecks, LockKeyhole, LogOut, Moon, Plus, Settings2,
  ShieldCheck, Sparkles, Sun, Target, Trash2, TrendingUp, Upload, Wind, X,
  RefreshCw, AlertCircle
} from 'lucide-react';
import './styles.css';

const STORAGE_KEY = 'quietly-private-v1';
const CACHE_PREFIX = 'quietly-encrypted-v1:';
const TABLE = 'quietly_vaults';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const supabase = SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const todayKey = () => new Date().toLocaleDateString('en-CA');
const dateLabel = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const defaultState = { entries: {}, goals: { omTarget: 30 }, notes: [], reminders: { practices: {} }, settings: { name: 'My space', notificationsEnabled: false } };
const practices = [
  { id: 'breathing', title: 'Deep breathing', detail: 'Gentle, unforced breathing', target: '5 min', icon: Wind },
  { id: 'om', title: 'Om chanting', detail: 'Chant aloud, comfortably', target: '30 min', icon: Sparkles },
  { id: 'silence', title: 'Quiet sitting', detail: 'A few minutes without a task', target: '5 min', icon: Moon },
  { id: 'planning', title: 'Plan my day', detail: 'Choose three meaningful priorities', target: '3 priorities', icon: CalendarDays },
  { id: 'movement', title: 'Movement / walk', detail: 'Any comfortable movement counts', target: 'My choice', icon: Activity },
  { id: 'health', title: 'Health basics', detail: 'Food, hydration and prescribed care', target: 'Daily', icon: Heart },
  { id: 'giving', title: 'Daan / seva', detail: 'Wednesday: Budh · Saturday: Shani', target: 'When applicable', icon: Leaf },
  { id: 'bayleaf', title: 'Bay leaf ritual', detail: 'Optional personal ritual; burn safely', target: '2 leaves', icon: Flame },
];
const emptyEntry = () => ({ checks: {}, omMinutes: 0, breathingMinutes: 0, mood: 3, peace: 3, focus: 3, overthinking: 3, arguments: 0, gratitude: '', reflection: '', priorities: ['', '', ''], plannerTasks: [] });

function parseStored(key) {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : null; } catch { return null; }
}
function localCacheKey(userId) { return `${CACHE_PREFIX}${userId}`; }
function hasMeaningfulData(state) {
  if (!state) return false;
  return Object.keys(state.entries || {}).length > 0 || (state.notes || []).length > 0 || Object.keys(state.reminders?.practices || {}).length > 0 || Number(state.goals?.omTarget || 30) !== 30;
}
function mergeLegacy(remoteState, legacyState) {
  if (!legacyState || !hasMeaningfulData(legacyState)) return remoteState || defaultState;
  const remote = remoteState || defaultState;
  const notes = new Map((remote.notes || []).map(n => [String(n.id), n]));
  (legacyState.notes || []).forEach(n => { if (!notes.has(String(n.id))) notes.set(String(n.id), n); });
  return {
    ...remote,
    ...legacyState,
    entries: { ...(remote.entries || {}), ...(legacyState.entries || {}) },
    notes: [...notes.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))),
    goals: { ...(remote.goals || {}), ...(legacyState.goals || {}) },
    settings: { ...(remote.settings || {}), ...(legacyState.settings || {}) },
    reminders: { ...(remote.reminders || {}), ...(legacyState.reminders || {}), practices: { ...(remote.reminders?.practices || {}), ...(legacyState.reminders?.practices || {}) } },
  };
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
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}
async function encryptState(state, key, saltString) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = encoder.encode(JSON.stringify(state));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, clear);
  return {
    version: 1,
    algorithm: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations: 310000,
    salt: saltString,
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}
async function decryptState(vault, passphrase) {
  if (!vault || vault.version !== 1 || !vault.salt || !vault.iv || !vault.ciphertext) throw new Error('This encrypted backup is not recognised.');
  const salt = fromBase64(vault.salt);
  const key = await deriveEncryptionKey(passphrase, salt);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(vault.iv) }, key, fromBase64(vault.ciphertext));
  const parsed = JSON.parse(decoder.decode(clear));
  return { state: { ...defaultState, ...parsed, reminders: { ...defaultState.reminders, ...(parsed.reminders || {}), practices: { ...(parsed.reminders?.practices || {}) } }, settings: { ...defaultState.settings, ...(parsed.settings || {}) } }, key, saltString: vault.salt };
}

function App() {
  const [stage, setStage] = useState(supabase ? 'loading' : 'setup');
  const [user, setUser] = useState(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultConfirm, setVaultConfirm] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [data, setData] = useState(defaultState);
  const [tab, setTab] = useState('Today');
  const [day, setDay] = useState(todayKey());
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState('');
  const [syncStatus, setSyncStatus] = useState('offline');
  const [syncDetail, setSyncDetail] = useState('');
  const [notificationPermission, setNotificationPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const keyRef = useRef(null);
  const saltRef = useRef('');
  const lastSyncedAtRef = useRef(0);
  const pendingWriteRef = useRef(false);
  const suppressPushRef = useRef(false);
  const contextRef = useRef(null);
  const saveTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const handledUserIdRef = useRef(null);
  const notificationCheckRef = useRef(null);

  const notify = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const enableNotifications = async () => {
    if (!('Notification' in window)) { setNotificationPermission('unsupported'); notify('This browser does not support notifications'); return; }
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === 'granted') {
      setData((prev) => ({ ...prev, settings: { ...prev.settings, notificationsEnabled: true } }));
      notify('Reminders are enabled on this device');
    } else if (permission === 'denied') notify('Allow notifications for Quietly in your browser settings');
  };

  const toggleNotifications = async () => {
    if (notificationPermission === 'granted') {
      setData((prev) => ({ ...prev, settings: { ...prev.settings, notificationsEnabled: !prev.settings?.notificationsEnabled } }));
      notify(data.settings?.notificationsEnabled ? 'Reminders paused' : 'Reminders enabled');
      return;
    }
    await enableNotifications();
  };

  const sendTestNotification = async () => {
    if (notificationPermission !== 'granted' || !('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification('Quietly · Test reminder', { body: 'Notifications are working on this device.', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'quietly-test-notification' });
      notify('Test notification sent');
    } catch { notify('Could not show a test notification on this device'); }
  };

  const prepareSignedInUser = useCallback(async (signedInUser) => {
    setStage('loading');
    handledUserIdRef.current = signedInUser.id;
    setUser(signedInUser);
    setVaultError('');
    keyRef.current = null;
    const localVault = parseStored(localCacheKey(signedInUser.id));
    const legacyState = parseStored(STORAGE_KEY);
    let remoteRow = null;
    let fetchError = null;
    try {
      const result = await supabase.from(TABLE).select('user_id, vault, updated_at').eq('user_id', signedInUser.id).maybeSingle();
      remoteRow = result.data;
      fetchError = result.error;
    } catch (error) { fetchError = error; }

    if (fetchError && !localVault) {
      setVaultError(`Couldn't reach your encrypted vault. Check your internet connection and try again. ${fetchError.message || ''}`);
      setStage('vault-unavailable');
      return;
    }
    const cloudTime = remoteRow?.updated_at ? Date.parse(remoteRow.updated_at) : 0;
    const localTime = localVault?.updatedAt ? Date.parse(localVault.updatedAt) : 0;
    const selected = localVault && localTime > cloudTime ? { source: 'local', vault: localVault.vault, updatedAt: localVault.updatedAt } : remoteRow ? { source: 'cloud', vault: remoteRow.vault, updatedAt: remoteRow.updated_at } : localVault ? { source: 'local', vault: localVault.vault, updatedAt: localVault.updatedAt } : null;
    contextRef.current = { signedInUser, localVault, remoteRow, legacyState, selected, cloudTime, localTime, fetchError };
    setVaultPassword('');
    setVaultConfirm('');
    if (selected) setStage('unlock-vault');
    else setStage('create-vault');
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return;
      if (session?.user) {
        if (handledUserIdRef.current !== session.user.id) prepareSignedInUser(session.user);
      } else setStage('login');
    }).catch(() => { if (alive) setStage('login'); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      if (session?.user) {
        // Avoid reinitialising the vault for token refresh events.
        if (handledUserIdRef.current !== session.user.id) {
          handledUserIdRef.current = session.user.id;
          setTimeout(() => prepareSignedInUser(session.user), 0);
        }
      } else {
        handledUserIdRef.current = null;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null; pendingWriteRef.current = false;
        setUser(null); setData(defaultState); keyRef.current = null; setStage('login'); setSyncStatus('offline');
      }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [prepareSignedInUser]);

  const signIn = async (event) => {
    event.preventDefault(); setAuthBusy(true); setAuthError('');
    const { data: result, error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
    setAuthBusy(false);
    if (error) { setAuthError(error.message); return; }
    // Supabase's SIGNED_IN auth event initialises the private vault.
  };
  const signOut = async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null; pendingWriteRef.current = false;
    if (stage === 'app' && user && keyRef.current) {
      await saveNow(data);
    }
    keyRef.current = null; saltRef.current = ''; setData(defaultState); setUser(null); setStage('login');
    await supabase.auth.signOut();
  };

  const writeVault = useCallback(async (nextState, key, saltString, userId) => {
    const vault = await encryptState(nextState, key, saltString);
    const clientTime = new Date().toISOString();
    const localRecord = { updatedAt: clientTime, vault };
    localStorage.setItem(localCacheKey(userId), JSON.stringify(localRecord));
    // Remove the previous app's unencrypted local data after it has been migrated.
    localStorage.removeItem(STORAGE_KEY);
    if (!navigator.onLine) { setSyncStatus('offline'); setSyncDetail('Saved securely on this device. Waiting for a connection.'); return; }
    setSyncStatus('syncing'); setSyncDetail('Encrypting and syncing your changes…');
    const { data: saved, error } = await supabase.from(TABLE).upsert({ user_id: userId, vault }, { onConflict: 'user_id' }).select('updated_at').single();
    if (error) {
      setSyncStatus('error'); setSyncDetail(`Saved on this device. Cloud sync failed: ${error.message}`); return;
    }
    const serverTime = saved?.updated_at || clientTime;
    lastSyncedAtRef.current = Date.parse(serverTime);
    localStorage.setItem(localCacheKey(userId), JSON.stringify({ updatedAt: serverTime, vault }));
    setSyncStatus('synced'); setSyncDetail(`Synced ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
  }, []);

  const unlockVault = async (event) => {
    event.preventDefault(); setVaultBusy(true); setVaultError('');
    try {
      const context = contextRef.current;
      if (!context) throw new Error('Your vault session is not ready. Please sign in again.');
      const pass = vaultPassword;
      let key; let saltString; let loadedState = defaultState; let needsPush = false;
      if (context.selected) {
        const opened = await decryptState(context.selected.vault, pass);
        key = opened.key; saltString = opened.saltString; loadedState = opened.state;
        if (context.legacyState && hasMeaningfulData(context.legacyState)) {
          loadedState = mergeLegacy(loadedState, context.legacyState); needsPush = true;
        }
        if (context.selected.source === 'local' && context.remoteRow) needsPush = true;
        if (context.selected.source === 'local' && !context.remoteRow) needsPush = true;
        if (context.fetchError) setSyncDetail('Opened your local encrypted copy. Cloud sync will retry when connected.');
        else if (context.selected.source === 'cloud') lastSyncedAtRef.current = context.cloudTime;
        else lastSyncedAtRef.current = 0;
      } else {
        if (pass.length < 10) throw new Error('Choose a vault passphrase with at least 10 characters.');
        if (pass !== vaultConfirm) throw new Error('The two vault passphrases do not match.');
        const salt = crypto.getRandomValues(new Uint8Array(16));
        saltString = toBase64(salt); key = await deriveEncryptionKey(pass, salt);
        loadedState = context.legacyState ? { ...defaultState, ...context.legacyState } : defaultState;
        needsPush = true;
      }
      keyRef.current = key; saltRef.current = saltString;
      suppressPushRef.current = true;
      setData(loadedState); setStage('app'); setVaultPassword(''); setVaultConfirm('');
      localStorage.removeItem(STORAGE_KEY);
      if (needsPush) await writeVault(loadedState, key, saltString, context.signedInUser.id);
      else {
        const chosenVault = context.selected.vault;
        const chosenTime = context.selected.updatedAt || new Date().toISOString();
        localStorage.setItem(localCacheKey(context.signedInUser.id), JSON.stringify({ updatedAt: chosenTime, vault: chosenVault }));
        setSyncStatus(context.fetchError ? 'offline' : 'synced');
        setSyncDetail(context.fetchError ? 'Using this device’s encrypted copy.' : 'Your devices are in sync.');
      }
    } catch (error) {
      setVaultError(error.message === 'The operation failed for an operation-specific reason' || error.name === 'OperationError' ? 'That vault passphrase did not unlock the data. Please try again.' : (error.message || 'Could not unlock the vault.'));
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
    if (suppressPushRef.current) { suppressPushRef.current = false; return undefined; }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    pendingWriteRef.current = true;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      saveNow(data).finally(() => { pendingWriteRef.current = false; });
    }, 650);
    return () => {
      if (saveTimerRef.current) { clearTimeout(saveTimerRef.current); saveTimerRef.current = null; pendingWriteRef.current = false; }
    };
  }, [data, stage, user, saveNow]);

  const refreshCloud = useCallback(async () => {
    if (!supabase || !user || !keyRef.current || pendingWriteRef.current || !navigator.onLine) return;
    const { data: row, error } = await supabase.from(TABLE).select('vault, updated_at').eq('user_id', user.id).maybeSingle();
    if (error || !row?.vault) return;
    const remoteTime = Date.parse(row.updated_at || '') || 0;
    const localRecord = parseStored(localCacheKey(user.id));
    const localTime = localRecord?.updatedAt ? Date.parse(localRecord.updatedAt) : 0;
    if (localRecord?.vault && localTime > remoteTime) {
      const { data: saved, error: pushError } = await supabase.from(TABLE).upsert({ user_id: user.id, vault: localRecord.vault }, { onConflict: 'user_id' }).select('updated_at').single();
      if (!pushError) {
        const serverTime = saved?.updated_at || localRecord.updatedAt;
        lastSyncedAtRef.current = Date.parse(serverTime);
        localStorage.setItem(localCacheKey(user.id), JSON.stringify({ updatedAt: serverTime, vault: localRecord.vault }));
        setSyncStatus('synced'); setSyncDetail('Your offline changes have synced.');
      }
      return;
    }
    if (remoteTime <= lastSyncedAtRef.current) return;
    try {
      const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(row.vault.iv) }, keyRef.current, fromBase64(row.vault.ciphertext));
      const remoteState = { ...defaultState, ...JSON.parse(decoder.decode(clear)) };
      if (pendingWriteRef.current) return;
      suppressPushRef.current = true;
      setData(remoteState);
      lastSyncedAtRef.current = remoteTime;
      const localRecord = { updatedAt: row.updated_at, vault: row.vault };
      localStorage.setItem(localCacheKey(user.id), JSON.stringify(localRecord));
      setSyncStatus('synced'); setSyncDetail('A change from your other device was synced.');
    } catch {
      setSyncStatus('error'); setSyncDetail('Could not read a cloud update. Your local data is unchanged.');
    }
  }, [user]);

  useEffect(() => {
    if (stage !== 'app' || !user) return undefined;
    const interval = setInterval(refreshCloud, 12000);
    const onFocus = () => refreshCloud();
    const onOnline = () => refreshCloud();
    window.addEventListener('focus', onFocus); window.addEventListener('online', onOnline);
    return () => { clearInterval(interval); window.removeEventListener('focus', onFocus); window.removeEventListener('online', onOnline); };
  }, [stage, user, refreshCloud]);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  const checkDueReminders = useCallback(async () => {
    if (stage !== 'app' || !user || !data.settings?.notificationsEnabled || notificationPermission !== 'granted') return;
    if (!('serviceWorker' in navigator)) return;
    const now = new Date();
    const today = todayKey();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const todaysEntry = { ...emptyEntry(), ...(data.entries?.[today] || {}) };
    const due = [];
    Object.entries(data.reminders?.practices || {}).forEach(([practiceId, reminder]) => {
      if (!reminder?.enabled || !reminder.time || todaysEntry.checks?.[practiceId]) return;
      const [hour, minute] = reminder.time.split(':').map(Number);
      const at = hour * 60 + minute;
      if (Number.isFinite(at) && nowMinutes >= at && nowMinutes < at + 2) {
        const practice = practices.find((p) => p.id === practiceId);
        if (practice) due.push({ id: `practice-${practiceId}`, title: practice.title, body: 'A gentle reminder for your daily practice.' });
      }
    });
    (todaysEntry.plannerTasks || []).forEach((task) => {
      if (!task.reminderEnabled || !task.reminderTime || task.done) return;
      const [hour, minute] = task.reminderTime.split(':').map(Number);
      const at = hour * 60 + minute;
      if (Number.isFinite(at) && nowMinutes >= at && nowMinutes < at + 2) {
        due.push({ id: `task-${task.id}`, title: task.title || 'Your planned task', body: 'It is time for something you planned to do.' });
      }
    });
    if (!due.length) return;
    try {
      const registration = await navigator.serviceWorker.ready;
      for (const reminder of due) {
        const dedupeKey = `quietly-notified:${user.id}:${today}:${reminder.id}`;
        if (localStorage.getItem(dedupeKey)) continue;
        localStorage.setItem(dedupeKey, String(Date.now()));
        await registration.showNotification(`Quietly · ${reminder.title}`, {
          body: reminder.body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: `${today}-${reminder.id}`,
          data: { url: '/' },
          renotify: false,
        });
      }
    } catch {
      // Notification support varies by browser and installed-PWA mode.
    }
  }, [data, notificationPermission, stage, user]);

  useEffect(() => {
    if (stage !== 'app' || !user) return undefined;
    checkDueReminders();
    notificationCheckRef.current = setInterval(checkDueReminders, 20000);
    const onFocus = () => checkDueReminders();
    const onVisible = () => { if (document.visibilityState === 'visible') checkDueReminders(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (notificationCheckRef.current) clearInterval(notificationCheckRef.current);
      notificationCheckRef.current = null;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stage, user, checkDueReminders]);

  useEffect(() => {
    if ('Notification' in window) setNotificationPermission(Notification.permission);
  }, []);

  const entry = { ...emptyEntry(), ...(data.entries[day] || {}) };
  const updateEntry = (patch) => setData((prev) => ({ ...prev, entries: { ...prev.entries, [day]: { ...(prev.entries[day] || emptyEntry()), ...patch } } }));
  const updateChecks = (id, value) => updateEntry({ checks: { ...entry.checks, [id]: value } });
  const allDays = useMemo(() => Object.keys(data.entries).sort(), [data.entries]);
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.toLocaleDateString('en-CA'); }), []);
  const completedToday = practices.filter((p) => entry.checks[p.id]).length;
  const average = (field) => { const vals = last7.map((k) => data.entries[k]?.[field]).filter((v) => typeof v === 'number'); return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—'; };
  const shiftDay = (n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); setDay(d.toLocaleDateString('en-CA')); };
  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `quietly-backup-${todayKey()}.json`; a.click(); URL.revokeObjectURL(url); notify('Private backup downloaded');
  };
  const importData = (file) => {
    if (!file) return;
    const reader = new FileReader(); reader.onload = () => { try { const parsed = JSON.parse(reader.result); if (!parsed.entries) throw new Error(); setData({ ...defaultState, ...parsed, reminders: { ...defaultState.reminders, ...(parsed.reminders || {}), practices: { ...(parsed.reminders?.practices || {}) } }, settings: { ...defaultState.settings, ...(parsed.settings || {}) } }); notify('Backup imported and will sync'); } catch { notify('That backup file could not be read'); } };
    reader.readAsText(file);
  };
  const deleteEverything = async () => {
    if (!confirm('Permanently delete all Quietly entries from this device and your cloud vault? This cannot be undone.')) return;
    try {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null; pendingWriteRef.current = false;
      const { error } = await supabase.from(TABLE).delete().eq('user_id', user.id);
      if (error) throw error;
      localStorage.removeItem(localCacheKey(user.id)); localStorage.removeItem(STORAGE_KEY);
      keyRef.current = null; saltRef.current = ''; lastSyncedAtRef.current = 0;
      contextRef.current = { signedInUser: user, localVault: null, remoteRow: null, legacyState: null, selected: null, cloudTime: 0, localTime: 0, fetchError: null };
      setData(defaultState); setShowSettings(false); setVaultPassword(''); setVaultConfirm(''); setStage('create-vault');
      notify('Your data was deleted. Create a new vault to start again.');
    } catch { notify('Could not delete cloud data. Please try again.'); }
  };

  if (stage === 'setup') return <SetupScreen/>;
  if (stage === 'loading') return <LoadingScreen text="Preparing your private space…"/>;
  if (stage === 'login') return <AuthScreen email={authEmail} setEmail={setAuthEmail} password={authPassword} setPassword={setAuthPassword} busy={authBusy} error={authError} onSubmit={signIn}/>;
  if (stage === 'vault-unavailable') return <MessageScreen title="Your encrypted vault is unavailable" message={vaultError} action="Try again" onAction={() => user && prepareSignedInUser(user)} onSignOut={signOut}/>;
  if (stage === 'create-vault' || stage === 'unlock-vault') return <VaultScreen mode={stage === 'create-vault' ? 'create' : 'unlock'} email={user?.email} password={vaultPassword} setPassword={setVaultPassword} confirm={vaultConfirm} setConfirm={setVaultConfirm} busy={vaultBusy} error={vaultError} onSubmit={unlockVault} onSignOut={signOut}/>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Leaf size={20}/></div><div><b>quietly</b><span>your personal space</span></div></div>
      <div className="side-label">YOUR SPACE</div>
      {['Today', 'Planner', 'My progress', 'Journal'].map((t) => <button key={t} className={`nav-item ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t === 'Today' ? <Sun size={18}/> : t === 'Planner' ? <CalendarCheck size={18}/> : t === 'My progress' ? <TrendingUp size={18}/> : <BookOpen size={18}/>}<span>{t}</span></button>)}
      <div className="sidebar-bottom"><div className="privacy-mini"><LockKeyhole size={16}/><div><b>Encrypted private vault</b><span>Only your account can access it</span></div></div><button className="nav-item" onClick={() => setShowSettings(true)}><Settings2 size={18}/>Settings & backup</button></div>
    </aside>
    <main className="main-content">
      <header className="topbar"><div className="mobile-brand"><div className="brand-mark"><Leaf size={18}/></div><b>quietly</b></div><div className="top-date"><span className="live-dot"/> YOUR SPACE, YOUR PACE</div><div className="top-actions"><button className={`sync-pill ${syncStatus}`} onClick={() => refreshCloud()} title={syncDetail || 'Sync status'}>{syncStatus === 'syncing' ? <RefreshCw size={15} className="spin"/> : syncStatus === 'offline' ? <CloudOff size={15}/> : syncStatus === 'error' ? <AlertCircle size={15}/> : <Cloud size={15}/>}<span>{syncStatus === 'syncing' ? 'Syncing' : syncStatus === 'offline' ? 'Offline' : syncStatus === 'error' ? 'Sync issue' : 'Synced'}</span></button><button className="privacy-button" onClick={() => setShowPrivacy(true)}><ShieldCheck size={16}/><span>Private</span></button></div></header>
      <div className="page-wrap">
        {tab === 'Today' && <>
          <section className="welcome-row"><div><div className="eyebrow">{dateLabel(day).toUpperCase()}</div><h1>A little more <em>peace,</em><br/>one day at a time.</h1><p className="subhead">You don't have to control everything. Just return to what matters today.</p></div><div className="sun-art"><div className="sun-circle"><Sun size={34}/></div><span>PAUSE · BREATHE · BEGIN</span></div></section>
          <div className="day-switch"><button onClick={() => shiftDay(-1)} aria-label="Previous day"><ChevronLeft size={17}/></button><span>{day === todayKey() ? 'Today' : dateLabel(day)}</span><button onClick={() => shiftDay(1)} disabled={day >= todayKey()} aria-label="Next day"><ChevronRight size={17}/></button><button className="today-link" onClick={() => setDay(todayKey())}>Go to today</button></div>
          <section className="summary-grid"><div className="summary-card progress-card"><div className="card-top"><span>DAILY PRACTICE</span><Sparkles size={17}/></div><div className="progress-number">{completedToday}<small> / {practices.length}</small></div><div className="progress-track"><div style={{ width: `${completedToday / practices.length * 100}%` }}/></div><p>Small steps count. Consistency over perfection.</p></div><div className="summary-card quote-card"><div className="quote-mark">“</div><p>Let go of what you cannot control. Give your attention to what you can.</p><span>A REMINDER FOR TODAY</span></div></section>
          <section className="section-block"><div className="section-heading"><div><div className="eyebrow">YOUR DAILY RHYTHM</div><h2>Practices & habits</h2></div><span className="muted-count">{completedToday} completed</span></div><div className="practice-grid">{practices.map((p) => { const Icon = p.icon; const checked = !!entry.checks[p.id]; return <button key={p.id} className={`practice-card ${checked ? 'done' : ''}`} onClick={() => updateChecks(p.id, !checked)}><div className="practice-icon"><Icon size={19}/></div><div className="practice-copy"><b>{p.title}</b><span>{p.detail}</span></div><div className="practice-meta"><small>{p.target}</small><span className={`check-circle ${checked ? 'checked' : ''}`}>{checked ? <Check size={14}/> : <Plus size={14}/>}</span></div></button>; })}</div></section>
          <section className="section-block"><div className="section-heading"><div><div className="eyebrow">AWARENESS, NOT JUDGEMENT</div><h2>How am I today?</h2></div><span className="small-note">A quick check-in</span></div><div className="checkin-grid"><Scale label="Inner peace" value={entry.peace} onChange={(v) => updateEntry({ peace: v })} low="Restless" high="Peaceful"/><Scale label="Focus" value={entry.focus} onChange={(v) => updateEntry({ focus: v })} low="Scattered" high="Present"/><Scale label="Overthinking" value={entry.overthinking} onChange={(v) => updateEntry({ overthinking: v })} low="A lot" high="Very little"/><Scale label="Mood" value={entry.mood} onChange={(v) => updateEntry({ mood: v })} low="Low" high="Good"/></div><div className="extra-row"><label>Arguments / tense moments today <select value={entry.arguments} onChange={(e) => updateEntry({ arguments: Number(e.target.value) })}><option value="0">None</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4 or more</option></select></label><label>Om chanting (minutes) <input type="number" min="0" max="180" value={entry.omMinutes} onChange={(e) => updateEntry({ omMinutes: Math.max(0, Math.min(180, Number(e.target.value))) })}/></label><label>Breathing (minutes) <input type="number" min="0" max="60" value={entry.breathingMinutes} onChange={(e) => updateEntry({ breathingMinutes: Math.max(0, Math.min(60, Number(e.target.value))) })}/></label></div></section>
          <section className="section-block journal-card"><div className="section-heading"><div><div className="eyebrow">A MOMENT TO REFLECT</div><h2>Clear the mind</h2></div><BookOpen size={20}/></div><div className="reflection-prompts"><div><b>What can I let go of today?</b><textarea value={entry.reflection} onChange={(e) => updateEntry({ reflection: e.target.value })} placeholder="A thought, an expectation, an argument…" rows="2"/></div><div><b>One thing I'm grateful for</b><textarea value={entry.gratitude} onChange={(e) => updateEntry({ gratitude: e.target.value })} placeholder="It can be something very small." rows="2"/></div></div></section>
          <section className="section-block priorities-card"><div className="section-heading"><div><div className="eyebrow">GENTLE STRUCTURE</div><h2>Three things that matter</h2></div><Target size={20}/></div><p className="section-intro">A short list is enough. You can leave the rest for another day.</p>{entry.priorities.map((v, i) => <div className="priority-line" key={i}><span>0{i + 1}</span><input value={v} onChange={(e) => { const a = [...entry.priorities]; a[i] = e.target.value; updateEntry({ priorities: a }); }} placeholder={['One important work task', 'One thing for my health', 'One thing for home / relationships'][i]}/></div>)}</section>
          <div className="save-note"><CheckCircle2 size={16}/> Changes save on this device and sync to your other signed-in devices.</div>
        </>}
        {tab === 'Planner' && <DayPlanner date={day} onShiftDay={shiftDay} onToday={() => setDay(todayKey())} entry={entry} onUpdateEntry={updateEntry} reminders={data.reminders || defaultState.reminders} onUpdateReminders={(reminders) => setData((p) => ({ ...p, reminders: { ...p.reminders, ...reminders } }))} notificationsEnabled={!!data.settings?.notificationsEnabled} notificationPermission={notificationPermission} onToggleNotifications={toggleNotifications} onSendTestNotification={sendTestNotification}/>}
        {tab === 'My progress' && <Progress data={data} days={last7} avg={average}/>}
        {tab === 'Journal' && <Journal data={data} setData={setData}/>}
      </div>
      <footer className="footer">QUIETLY · A PRIVATE PRACTICE IN SHOWING UP FOR YOURSELF</footer>
    </main>
    <nav className="mobile-nav" aria-label="Main navigation">{['Today', 'Planner', 'My progress', 'Journal'].map((t) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t === 'Today' ? <Sun size={18}/> : t === 'Planner' ? <CalendarCheck size={18}/> : t === 'My progress' ? <TrendingUp size={18}/> : <BookOpen size={18}/>}<span>{t === 'My progress' ? 'Progress' : t}</span></button>)}</nav>
    {showPrivacy && <Modal title="Your privacy matters" close={() => setShowPrivacy(false)}><div className="privacy-content"><div className="privacy-icon"><LockKeyhole size={25}/></div><h3>Your journal is encrypted before it leaves this device.</h3><p>Quietly uses your vault passphrase to encrypt your entries in your browser. Supabase stores the encrypted data so your devices can sync; it does not receive your vault passphrase or readable journal entries.</p><ul><li>One sign-in account; no public sign-up in this app</li><li>Row-level security limits database access to your account</li><li>Client-side AES-GCM encryption protects the stored content</li><li>Your vault passphrase cannot be reset by us; keep it safe</li></ul><p className="warning-text">Anyone who can unlock your device and your browser session may access the open app. Sign out on shared devices.</p></div></Modal>}
    {showSettings && <Modal title="Settings & backup" close={() => setShowSettings(false)}><div className="settings-content"><div className="setting-row"><div><b>Om chanting target</b><span>Set the daily target you are working towards.</span></div><select value={data.goals.omTarget} onChange={(e) => setData((p) => ({ ...p, goals: { ...p.goals, omTarget: Number(e.target.value) } }))}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></div><div className="account-row"><div><b>{user?.email}</b><span>Signed in · encrypted cloud sync</span></div><button className="secondary-button compact" onClick={signOut}><LogOut size={15}/> Sign out</button></div><div className="backup-actions"><button className="primary-button" onClick={exportData}><Download size={16}/> Export my data</button><label className="secondary-button"><Upload size={16}/> Import backup<input type="file" accept="application/json" onChange={(e) => importData(e.target.files?.[0])} hidden/></label></div><div className="danger-zone"><b>Delete all my data</b><p>This permanently clears your entries from this device and the cloud vault.</p><button className="danger-button" onClick={deleteEverything}><Trash2 size={15}/> Delete my data</button></div><p className="tiny-legal">Exported JSON backups are not encrypted. Store them somewhere private. The vault passphrase is required on each new device.</p></div></Modal>}
    {toast && <div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>;
}

function SetupScreen() { return <div className="gate-shell"><div className="gate-card"><Brand/><div className="gate-icon"><Cloud size={25}/></div><div className="eyebrow">ONE-TIME SETUP</div><h1>Connect your private sync.</h1><p>To sync between your computer and phone, connect a Supabase project. Your entries will be encrypted in the browser before they are uploaded.</p><ol className="setup-steps"><li>Create a project at <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a>.</li><li>Run the SQL in <code>supabase/schema.sql</code> from the Supabase SQL Editor.</li><li>Create your single user in Authentication → Users and disable public sign-ups.</li><li>Copy <code>.env.example</code> to <code>.env.local</code> and add your project URL and publishable/anon key. Add the same values in Vercel → Project Settings → Environment Variables.</li><li>Redeploy the Vercel project.</li></ol><p className="small-muted">The downloadable project includes a setup guide. No Supabase service-role key belongs in this app.</p></div></div>; }
function Brand(){return <div className="brand gate-brand"><div className="brand-mark"><Leaf size={20}/></div><div><b>quietly</b><span>your personal space</span></div></div>;}
function LoadingScreen({ text }) { return <div className="gate-shell"><div className="gate-card loading-card"><Brand/><div className="loading-spinner"><RefreshCw size={24}/></div><h2>{text}</h2></div></div>; }
function AuthScreen({ email, setEmail, password, setPassword, busy, error, onSubmit }) { return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><LockKeyhole size={25}/></div><div className="eyebrow">YOUR PRIVATE ACCOUNT</div><h1>Welcome back.</h1><p>Sign in to open your encrypted space and sync it across your devices.</p><form onSubmit={onSubmit} className="gate-form"><label>Email address<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your account password"/></label>{error && <div className="form-error"><AlertCircle size={16}/>{error}</div>}<button className="primary-button block-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in securely'}</button></form><div className="gate-footnote"><ShieldCheck size={15}/> There is no public sign-up in this app. Only the account you create in Supabase can sign in.</div></div></div>; }
function VaultScreen({ mode, email, password, setPassword, confirm, setConfirm, busy, error, onSubmit, onSignOut }) { return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><KeyRound size={25}/></div><div className="eyebrow">{mode === 'create' ? 'CREATE YOUR PRIVATE VAULT' : 'UNLOCK YOUR PRIVATE VAULT'}</div><h1>{mode === 'create' ? 'Choose a vault passphrase.' : 'Your data is encrypted.'}</h1><p>{mode === 'create' ? 'This separate passphrase encrypts your journal and daily check-ins before syncing. Use the same passphrase on your phone and computer.' : 'Enter the same vault passphrase you used on your first device. It is never sent to the server.'}</p><form onSubmit={onSubmit} className="gate-form"><label>Vault passphrase<input type="password" autoComplete="new-password" required minLength={mode === 'create' ? 10 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'create' ? 'At least 10 characters' : 'Your vault passphrase'}/></label>{mode === 'create' && <label>Confirm vault passphrase<input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Enter it again"/></label>}{error && <div className="form-error"><AlertCircle size={16}/>{error}</div>}<button className="primary-button block-button" disabled={busy}>{busy ? 'Securing your vault…' : mode === 'create' ? 'Create encrypted vault' : 'Unlock vault'}</button></form><div className="gate-footnote"><ShieldCheck size={15}/> Signed in as {email}. Your vault passphrase is not recoverable, so keep it safe.</div><button className="text-button" onClick={onSignOut}>Sign out</button></div></div>; }
function MessageScreen({ title, message, action, onAction, onSignOut }) { return <div className="gate-shell"><div className="gate-card auth-card"><Brand/><div className="gate-icon"><CloudOff size={25}/></div><h1>{title}</h1><p>{message}</p><button className="primary-button block-button" onClick={onAction}>{action}</button><button className="text-button" onClick={onSignOut}>Sign out</button></div></div>; }
function Scale({ label, value, onChange, low, high }) { return <div className="scale-card"><div className="scale-title">{label}</div><div className="scale-buttons">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => onChange(n)} className={value === n ? 'selected' : ''}>{n}</button>)}</div><div className="scale-labels"><span>{low}</span><span>{high}</span></div></div>; }
function DayPlanner({ date, onShiftDay, onToday, entry, onUpdateEntry, reminders, onUpdateReminders, notificationsEnabled, notificationPermission, onToggleNotifications, onSendTestNotification }) {
  const [taskTitle, setTaskTitle] = useState('');
  const [taskTime, setTaskTime] = useState('');
  const [taskReminder, setTaskReminder] = useState(true);
  const tasks = entry.plannerTasks || [];
  const sortedTasks = [...tasks].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  const completed = tasks.filter((task) => task.done).length;

  const addTask = (event) => {
    event.preventDefault();
    if (!taskTitle.trim()) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    onUpdateEntry({ plannerTasks: [...tasks, { id, title: taskTitle.trim(), time: taskTime, reminderTime: taskTime, reminderEnabled: Boolean(taskReminder && taskTime), done: false, createdAt: Date.now() }] });
    setTaskTitle(''); setTaskTime(''); setTaskReminder(true);
  };
  const updateTask = (id, patch) => onUpdateEntry({ plannerTasks: tasks.map((task) => task.id === id ? { ...task, ...patch } : task) });
  const removeTask = (id) => onUpdateEntry({ plannerTasks: tasks.filter((task) => task.id !== id) });
  const setPracticeReminder = (practiceId, patch) => {
    const current = reminders?.practices?.[practiceId] || { enabled: false, time: '09:00' };
    onUpdateReminders({ practices: { ...(reminders?.practices || {}), [practiceId]: { ...current, ...patch } } });
  };
  const notificationsActive = notificationsEnabled && notificationPermission === 'granted';
  const permissionText = notificationPermission === 'unsupported'
    ? 'This browser does not support web notifications.'
    : notificationPermission === 'denied'
      ? 'Notifications are blocked by your browser. Allow them in your browser or device settings, then return here.'
      : notificationPermission === 'default'
        ? 'Allow notifications on this device to receive reminders.'
        : notificationsEnabled
          ? 'Notifications are enabled on this device.'
          : 'Your reminders are saved, but notifications are currently paused.';

  return <>
    <div className="page-intro planner-intro"><div className="eyebrow">MAKE SPACE FOR WHAT MATTERS</div><h1>Plan your day,<br/><em>one thing at a time.</em></h1><p>Give the day a gentle shape. You can adjust it as life happens.</p></div>
    <div className="day-switch planner-day-switch"><button onClick={() => onShiftDay(-1)} aria-label="Previous day"><ChevronLeft size={17}/></button><span>{date === todayKey() ? 'Today' : dateLabel(date)}</span><button onClick={() => onShiftDay(1)} aria-label="Next day"><ChevronRight size={17}/></button><button className="today-link" onClick={onToday}>Go to today</button></div>
    <section className="planner-overview">
      <div><div className="eyebrow">TODAY'S PLAN</div><div className="planner-count">{completed}<span> / {tasks.length} tasks complete</span></div><div className="progress-track"><div style={{ width: `${tasks.length ? completed / tasks.length * 100 : 0}%` }}/></div></div>
      <div className="planner-date-chip"><CalendarCheck size={20}/><span>{dateLabel(date)}</span></div>
    </section>
    <section className="section-block planner-section">
      <div className="section-heading"><div><div className="eyebrow">YOUR PLAN</div><h2>Tasks for the day</h2></div><span className="muted-count">{tasks.length} planned</span></div>
      <form className="task-composer" onSubmit={addTask}>
        <label className="task-title-field">What would you like to do?<input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="e.g. Finish the design review" maxLength={120}/></label>
        <label className="task-time-field">Time<input type="time" value={taskTime} onChange={(e) => setTaskTime(e.target.value)}/></label>
        <label className="task-reminder-option"><input type="checkbox" checked={taskReminder} disabled={!taskTime} onChange={(e) => setTaskReminder(e.target.checked)}/> Remind me</label>
        <button className="primary-button" type="submit" disabled={!taskTitle.trim()}><Plus size={16}/> Add task</button>
      </form>
      {sortedTasks.length === 0 ? <div className="empty-state planner-empty"><ListChecks size={25}/><b>Your day is open.</b><span>Add a few tasks to give it structure without overloading it.</span></div> : <div className="planner-task-list">{sortedTasks.map((task) => <article key={task.id} className={`planner-task ${task.done ? 'task-done' : ''}`}>
        <button className={`task-check ${task.done ? 'checked' : ''}`} onClick={() => updateTask(task.id, { done: !task.done })} aria-label={task.done ? 'Mark task incomplete' : 'Complete task'}>{task.done ? <Check size={15}/> : null}</button>
        <div className="planner-task-copy"><b>{task.title}</b><span>{task.time ? <><Clock3 size={13}/> {task.time}</> : 'No time set'}{task.reminderEnabled && task.reminderTime ? <><Bell size={12}/> Reminder at {task.reminderTime}</> : null}</span></div>
        <button className="task-delete" onClick={() => removeTask(task.id)} aria-label="Delete task"><Trash2 size={15}/></button>
      </article>)}</div>}
    </section>
    <section className="section-block priorities-card planner-priorities">
      <div className="section-heading"><div><div className="eyebrow">THREE THINGS THAT MATTER</div><h2>Your priorities</h2></div><Target size={20}/></div>
      <p className="section-intro">Keep the list small. These priorities are also visible on your Today page.</p>
      {(entry.priorities || ['', '', '']).map((value, index) => <div className="priority-line" key={index}><span>0{index + 1}</span><input value={value} onChange={(e) => { const next = [...(entry.priorities || ['', '', ''])]; next[index] = e.target.value; onUpdateEntry({ priorities: next }); }} placeholder={['One important work task', 'One thing for my health', 'One thing for home / relationships'][index]}/></div>)}
    </section>
    <section className="section-block reminder-section">
      <div className="section-heading"><div><div className="eyebrow">GENTLE NUDGES</div><h2>Daily practice reminders</h2><p className="section-intro">Choose which habits you want Quietly to remind you about, and when.</p></div><Bell size={21}/></div>
      <div className="notification-control"><div className="notification-control-copy"><b>{notificationsActive ? 'Notifications are on' : 'Notifications are paused on this device'}</b><span>{permissionText}</span></div><div className="notification-actions"><button className={notificationsActive ? 'secondary-button' : 'primary-button'} onClick={onToggleNotifications} disabled={notificationPermission === 'unsupported' || notificationPermission === 'denied'}>{notificationsActive ? 'Pause reminders' : notificationPermission === 'default' ? 'Allow notifications' : 'Turn on reminders'}</button>{notificationPermission === 'granted' && <button className="secondary-button" onClick={onSendTestNotification}>Send test</button>}</div></div>
      <div className="practice-reminder-list">{practices.map((practice) => {
        const reminder = reminders?.practices?.[practice.id] || { enabled: false, time: '09:00' };
        const Icon = practice.icon;
        return <div className="practice-reminder-row" key={practice.id}>
          <div className="reminder-practice"><span className="practice-icon"><Icon size={17}/></span><div><b>{practice.title}</b><small>{practice.detail}</small></div></div>
          <label className="reminder-toggle"><input type="checkbox" checked={!!reminder.enabled} onChange={(e) => setPracticeReminder(practice.id, { enabled: e.target.checked, time: reminder.time || '09:00' })}/><span>On</span></label>
          <input className="reminder-time" type="time" value={reminder.time || '09:00'} disabled={!reminder.enabled} onChange={(e) => setPracticeReminder(practice.id, { time: e.target.value })} aria-label={`${practice.title} reminder time`}/>
        </div>;
      })}</div>
      <p className="notification-limitation">Reminders are stored in your encrypted vault and work across your signed-in devices as settings. Notifications are delivered by the device where Quietly is open. Browsers may pause timers when the app is in the background, and reminders are not guaranteed if the app is fully closed. Reliable closed-app push reminders would require an additional push service and server-side scheduler.</p>
    </section>
  </>;
}

function Progress({ data, days, avg }) { const records = days.map((k) => ({ key: k, entry: data.entries[k] })); const count = records.filter((x) => x.entry).length; const totalOm = Object.values(data.entries).reduce((s, e) => s + (Number(e.omMinutes) || 0), 0); const totalBreath = Object.values(data.entries).reduce((s, e) => s + (Number(e.breathingMinutes) || 0), 0); return <><div className="page-intro"><div className="eyebrow">LOOK BACK WITH KINDNESS</div><h1>Your progress,<br/><em>not your perfection.</em></h1><p>Notice patterns over time. A difficult day doesn't erase the work you've done.</p></div><div className="metric-grid"><Metric label="Check-in days" value={count} suffix="/ 7"/><Metric label="Om chanting" value={totalOm} suffix=" min total"/><Metric label="Breathing" value={totalBreath} suffix=" min total"/><Metric label="Tasks completed" value={records.reduce((sum, r) => sum + (r.entry?.plannerTasks || []).filter((task) => task.done).length, 0)} suffix={` / ${records.reduce((sum, r) => sum + (r.entry?.plannerTasks || []).length, 0)} planned`}/></div><section className="section-block"><div className="section-heading"><div><div className="eyebrow">LAST 7 DAYS</div><h2>Daily practices completed</h2></div></div><div className="week-chart">{records.map((r) => { const n = r.entry ? practices.filter((p) => r.entry.checks?.[p.id]).length : 0; return <div className="bar-column" key={r.key}><div className="bar-value">{n || ''}</div><div className="bar-track"><div className="bar-fill" style={{ height: `${n / 8 * 100}%` }}/></div><span>{new Date(`${r.key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2)}</span></div>; })}</div><p className="chart-caption">Number of daily practices marked complete. Empty days simply mean no entry was recorded.</p></section><section className="section-block"><div className="section-heading"><div><div className="eyebrow">YOUR CHECK-INS</div><h2>Average self-ratings</h2></div></div><div className="averages-grid"><Average label="Inner peace" value={avg('peace')}/><Average label="Focus" value={avg('focus')}/><Average label="Overthinking" value={avg('overthinking')}/><Average label="Mood" value={avg('mood')}/></div><p className="chart-caption">Ratings are personal observations, not a diagnosis or a score. For overthinking, a lower number means less overthinking.</p></section><section className="section-block insight-card"><Sparkles size={19}/><div><b>Look for your own patterns</b><p>For example, do days with chanting also tend to feel calmer? Does planning help you focus? Quietly records your check-ins but does not claim that one practice caused a change.</p></div></section></>; }
function Metric({ label, value, suffix }) { return <div className="metric-card"><span>{label}</span><b>{value}<small>{suffix}</small></b></div>; }
function Average({ label, value }) { return <div className="average-card"><span>{label}</span><b>{value}<small> / 5</small></b></div>; }
function Journal({ data, setData }) { const notes = data.notes || []; const [draft, setDraft] = useState(''); const [title, setTitle] = useState(''); const add = () => { if (!draft.trim()) return; setData((p) => ({ ...p, notes: [{ id: Date.now(), date: todayKey(), title: title.trim() || 'A reflection', body: draft.trim() }, ...(p.notes || [])] })); setDraft(''); setTitle(''); }; return <><div className="page-intro"><div className="eyebrow">A PRIVATE PLACE TO UNLOAD</div><h1>Make room for<br/><em>what matters.</em></h1><p>Write without editing yourself. Your reflections are encrypted before syncing.</p></div><section className="section-block journal-editor"><label>Title (optional)<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A thought to put down"/></label><label>Your reflection<textarea rows="5" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="What is on your mind? What are you learning to release?"/></label><button className="primary-button" onClick={add} disabled={!draft.trim()}><Plus size={16}/> Save reflection</button></section><section className="section-block"><div className="section-heading"><div><div className="eyebrow">YOUR NOTES</div><h2>Past reflections</h2></div><span className="muted-count">{notes.length} saved</span></div>{notes.length === 0 ? <div className="empty-state"><BookOpen size={25}/><b>Your journal starts here.</b><span>When you want to clear your mind, write a few lines.</span></div> : <div className="journal-list">{notes.map((n) => <article className="journal-entry" key={n.id}><div className="journal-entry-top"><span>{dateLabel(n.date)}</span><button onClick={() => setData((p) => ({ ...p, notes: p.notes.filter((x) => x.id !== n.id) }))} aria-label="Delete reflection"><Trash2 size={15}/></button></div><b>{n.title}</b><p>{n.body}</p></article>)}</div>}</section></>; }
function Modal({ title, close, children }) { return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}><div className="modal"><div className="modal-head"><h2>{title}</h2><button onClick={close}><X size={19}/></button></div>{children}</div></div>; }

createRoot(document.getElementById('root')).render(<App/>);
