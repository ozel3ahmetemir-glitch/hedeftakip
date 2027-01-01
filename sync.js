(function () {
  'use strict';

  const SUPABASE_URL = 'https://obxowwvwjbjhciamywim.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_-kXaRxS5u3UBfDZ_yPve1A_KtEMhmk1';
  const SYNCED_USER_KEY = 'hedeftakip_cloud_synced_user_v1';
  const TABLE_NAME = 'user_states';
  const PUSH_DEBOUNCE_MS = 350;

  function makeClientId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  const CLIENT_ID = makeClientId();

  let client = null;
  let channel = null;
  let currentUser = null;
  let callbacks = {
    getState: () => null,
    applyRemoteState: () => {},
    mergeInitialState: () => null,
    onStatusChange: () => {}
  };

  let pushTimer = null;
  let dirty = false;
  let isPushing = false;
  let pendingPushAfterCurrent = false;
  let lastPushedHash = '';
  let lastAppliedServerTime = 0;
  let activeSessionInitId = 0;

  const status = {
    available: false,
    signedIn: false,
    email: '',
    state: 'signed_out', // 'unavailable' | 'signed_out' | 'connecting' | 'live' | 'syncing' | 'offline' | 'error'
    lastSyncAt: null,
    errorCode: ''
  };

  function emitStatus() {
    try {
      callbacks.onStatusChange({ ...status });
    } catch (err) {
      // UI callback hatası senkronizasyonu durdurmasın
    }
  }

  function setStatus(patch) {
    Object.assign(status, patch);
    emitStatus();
  }

  function getRedirectUrl() {
    if (location.protocol === 'https:' || location.protocol === 'http:') {
      return `${location.origin}${location.pathname}`;
    }
    return 'https://ozel3ahmetemir-glitch.github.io/hedeftakip/';
  }

  function getSyncedUserId() {
    try {
      return localStorage.getItem(SYNCED_USER_KEY) || '';
    } catch (err) {
      return '';
    }
  }

  function setSyncedUserId(userId) {
    try {
      if (userId) localStorage.setItem(SYNCED_USER_KEY, userId);
      else localStorage.removeItem(SYNCED_USER_KEY);
    } catch (err) {
      // Depolama erişilemiyorsa yoksay
    }
  }

  function stablePayloadHash(stateObj) {
    if (!stateObj || typeof stateObj !== 'object') return '';
    try {
      const clone = { ...stateObj };
      delete clone.updatedAt;
      return JSON.stringify(clone);
    } catch (err) {
      return '';
    }
  }

  function parseServerMs(isoStr, payloadObj) {
    const serverMs = isoStr ? Date.parse(isoStr) : 0;
    const payloadMs = payloadObj && typeof payloadObj.updatedAt === 'number' ? payloadObj.updatedAt : 0;
    return Math.max(Number.isFinite(serverMs) ? serverMs : 0, payloadMs);
  }

  function cleanupChannel() {
    if (client && channel) {
      try {
        client.removeChannel(channel);
      } catch (err) {
        // Kapatma hatasını yoksay
      }
    }
    channel = null;
  }

  function subscribeRealtime(userId) {
    if (!client || !userId) return;
    cleanupChannel();

    channel = client
      .channel(`hedeftakip-sync-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: TABLE_NAME,
          filter: `user_id=eq.${userId}`
        },
        (change) => {
          if (!currentUser || currentUser.id !== userId) return;
          const row = change && change.new;
          if (!row || !row.payload || typeof row.payload !== 'object') return;
          if (row.client_id && row.client_id === CLIENT_ID) return;

          const remoteMs = parseServerMs(row.updated_at, row.payload);
          if (remoteMs && remoteMs < lastAppliedServerTime) return;
          lastAppliedServerTime = Math.max(lastAppliedServerTime, remoteMs || Date.now());

          lastPushedHash = stablePayloadHash(row.payload);
          dirty = false;
          callbacks.applyRemoteState(row.payload, remoteMs);
          setStatus({ state: 'live', lastSyncAt: Date.now(), errorCode: '' });
        }
      )
      .subscribe((subStatus) => {
        if (!currentUser || currentUser.id !== userId) return;
        if (subStatus === 'SUBSCRIBED') {
          setStatus({ state: isPushing ? 'syncing' : 'live', errorCode: '' });
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
          if (!navigator.onLine) {
            setStatus({ state: 'offline', errorCode: '' });
          } else {
            setStatus({ state: 'connecting', errorCode: '' });
          }
        }
      });
  }

  async function pushNow(force) {
    if (!client || !currentUser) return false;
    if (!navigator.onLine) {
      dirty = true;
      setStatus({ state: 'offline', errorCode: '' });
      return false;
    }

    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }

    const snapshot = callbacks.getState();
    if (!snapshot || typeof snapshot !== 'object') return false;

    const hash = stablePayloadHash(snapshot);
    if (!force && hash && hash === lastPushedHash) {
      dirty = false;
      return true;
    }

    if (isPushing) {
      pendingPushAfterCurrent = true;
      dirty = true;
      return false;
    }

    isPushing = true;
    dirty = false;
    setStatus({ state: 'syncing', errorCode: '' });

    try {
      const payloadToSend = {
        ...snapshot,
        updatedAt: typeof snapshot.updatedAt === 'number' ? snapshot.updatedAt : Date.now()
      };

      const { data: row, error } = await client
        .from(TABLE_NAME)
        .upsert(
          {
            user_id: currentUser.id,
            payload: payloadToSend,
            client_id: CLIENT_ID
          },
          { onConflict: 'user_id' }
        )
        .select('updated_at')
        .single();

      if (error) throw error;

      lastPushedHash = hash;
      if (row && row.updated_at) {
        const srv = Date.parse(row.updated_at);
        if (Number.isFinite(srv)) {
          lastAppliedServerTime = Math.max(lastAppliedServerTime, srv);
        }
      }
      setSyncedUserId(currentUser.id);
      setStatus({ state: 'live', lastSyncAt: Date.now(), errorCode: '' });
      return true;
    } catch (err) {
      dirty = true;
      setStatus({
        state: navigator.onLine ? 'error' : 'offline',
        errorCode: err && err.message ? err.message : 'sync_error'
      });
      return false;
    } finally {
      isPushing = false;
      if (pendingPushAfterCurrent) {
        pendingPushAfterCurrent = false;
        schedulePush();
      }
    }
  }

  function schedulePush() {
    if (!client || !currentUser) return;
    dirty = true;
    if (!navigator.onLine) {
      setStatus({ state: 'offline', errorCode: '' });
      return;
    }
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      pushNow(false);
    }, PUSH_DEBOUNCE_MS);
  }

  async function pullAndReconcile(isFirstConnect) {
    if (!client || !currentUser) return false;
    if (!navigator.onLine) {
      setStatus({ state: 'offline', errorCode: '' });
      return false;
    }

    const userId = currentUser.id;
    setStatus({ state: 'syncing', errorCode: '' });

    try {
      const { data: row, error } = await client
        .from(TABLE_NAME)
        .select('payload, client_id, updated_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      if (!currentUser || currentUser.id !== userId) return false;

      const localState = callbacks.getState();
      const localUpdatedAt = localState && typeof localState.updatedAt === 'number' ? localState.updatedAt : 0;
      const previouslySyncedThisUser = getSyncedUserId() === userId;

      if (!row || !row.payload || typeof row.payload !== 'object' || Object.keys(row.payload).length === 0) {
        // Bulutta henüz kayıt yok -> bu cihazdaki verileri ilk kez buluta gönder
        setSyncedUserId(userId);
        return await pushNow(true);
      }

      const remoteMs = parseServerMs(row.updated_at, row.payload);
      lastAppliedServerTime = Math.max(lastAppliedServerTime, remoteMs);

      if (isFirstConnect && !previouslySyncedThisUser) {
        // Bu cihaz bu hesapla ilk kez bağlanıyor: verileri güvenli şekilde birleştir
        const mergeResult = callbacks.mergeInitialState(row.payload, remoteMs);
        setSyncedUserId(userId);
        if (mergeResult && mergeResult.shouldPush) {
          return await pushNow(true);
        }
        lastPushedHash = stablePayloadHash(callbacks.getState());
        dirty = false;
        setStatus({ state: 'live', lastSyncAt: Date.now(), errorCode: '' });
        return true;
      }

      // Daha önce eşleştirilmiş cihaz: yerel çevrimdışı değişiklik daha yeniyse gönder, değilse bulutu uygula
      if (dirty && localUpdatedAt > remoteMs) {
        return await pushNow(true);
      }

      const remoteHash = stablePayloadHash(row.payload);
      const localHash = stablePayloadHash(localState);

      if (remoteHash !== localHash) {
        if (localUpdatedAt > remoteMs && !isFirstConnect) {
          return await pushNow(true);
        }
        lastPushedHash = remoteHash;
        dirty = false;
        callbacks.applyRemoteState(row.payload, remoteMs);
      } else {
        lastPushedHash = remoteHash;
        dirty = false;
      }

      setSyncedUserId(userId);
      setStatus({ state: 'live', lastSyncAt: Date.now(), errorCode: '' });
      return true;
    } catch (err) {
      setStatus({
        state: navigator.onLine ? 'error' : 'offline',
        errorCode: err && err.message ? err.message : 'pull_error'
      });
      return false;
    }
  }

  async function handleSignedIn(user) {
    if (!user) return;
    const isSameUser = currentUser && currentUser.id === user.id;
    currentUser = user;
    const myInitId = ++activeSessionInitId;

    setStatus({
      signedIn: true,
      email: user.email || '',
      state: navigator.onLine ? 'connecting' : 'offline',
      errorCode: ''
    });

    if (!isSameUser || !channel) {
      await pullAndReconcile(!isSameUser);
      if (myInitId !== activeSessionInitId || !currentUser || currentUser.id !== user.id) return;
      subscribeRealtime(user.id);
    }
  }

  function handleSignedOut() {
    activeSessionInitId += 1;
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    cleanupChannel();
    currentUser = null;
    dirty = false;
    isPushing = false;
    pendingPushAfterCurrent = false;
    lastPushedHash = '';
    lastAppliedServerTime = 0;
    setStatus({
      signedIn: false,
      email: '',
      state: 'signed_out',
      lastSyncAt: null,
      errorCode: ''
    });
  }

  async function init(opts) {
    if (opts && typeof opts === 'object') {
      callbacks = { ...callbacks, ...opts };
    }

    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      setStatus({
        available: false,
        signedIn: false,
        state: navigator.onLine ? 'unavailable' : 'offline',
        errorCode: ''
      });
      return;
    }

    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });

    setStatus({ available: true, state: 'signed_out', errorCode: '' });

    client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session || !session.user) {
        handleSignedOut();
      } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
        handleSignedIn(session.user);
      } else if (event === 'TOKEN_REFRESHED' && session.user) {
        currentUser = session.user;
        if (!channel) subscribeRealtime(session.user.id);
      }
    });

    try {
      const { data: sessionData } = await client.auth.getSession();
      if (sessionData && sessionData.session && sessionData.session.user) {
        await handleSignedIn(sessionData.session.user);
      }
    } catch (err) {
      setStatus({
        state: navigator.onLine ? 'error' : 'offline',
        errorCode: err && err.message ? err.message : 'session_error'
      });
    }

    window.addEventListener('online', () => {
      if (!currentUser) return;
      if (dirty) {
        pushNow(true).then(() => subscribeRealtime(currentUser.id));
      } else {
        pullAndReconcile(false).then(() => subscribeRealtime(currentUser.id));
      }
    });

    window.addEventListener('offline', () => {
      if (!currentUser) return;
      setStatus({ state: 'offline', errorCode: '' });
    });

    document.addEventListener('visibilitychange', () => {
      if (!currentUser) return;
      if (document.hidden) {
        if (dirty || pushTimer) {
          pushNow(false);
        }
      } else if (navigator.onLine) {
        if (dirty) {
          pushNow(true);
        } else {
          pullAndReconcile(false);
        }
        if (!channel || channel.state !== 'joined') {
          subscribeRealtime(currentUser.id);
        }
      }
    });

    window.addEventListener('pagehide', () => {
      if (currentUser && (dirty || pushTimer)) {
        pushNow(false);
      }
    });
  }

  async function signIn(email, password) {
    if (!client) return { ok: false, error: 'SDK_UNAVAILABLE' };
    try {
      const { data: authData, error } = await client.auth.signInWithPassword({
        email: String(email || '').trim(),
        password: String(password || '')
      });
      if (error) return { ok: false, error: error.message || 'AUTH_ERROR' };
      if (authData && authData.user) {
        await handleSignedIn(authData.user);
      }
      return { ok: true, needsConfirmation: false };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'NETWORK_ERROR' };
    }
  }

  async function signUp(email, password) {
    if (!client) return { ok: false, error: 'SDK_UNAVAILABLE' };
    try {
      const { data: authData, error } = await client.auth.signUp({
        email: String(email || '').trim(),
        password: String(password || ''),
        options: {
          emailRedirectTo: getRedirectUrl()
        }
      });
      if (error) return { ok: false, error: error.message || 'AUTH_ERROR' };
      const hasSession = Boolean(authData && authData.session && authData.user);
      if (hasSession) {
        await handleSignedIn(authData.user);
        return { ok: true, needsConfirmation: false };
      }
      return { ok: true, needsConfirmation: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'NETWORK_ERROR' };
    }
  }

  async function signOut() {
    if (!client) return { ok: false };
    try {
      if (currentUser && (dirty || pushTimer)) {
        await pushNow(false);
      }
      await client.auth.signOut();
      setSyncedUserId('');
      handleSignedOut();
      return { ok: true };
    } catch (err) {
      handleSignedOut();
      return { ok: false, error: err && err.message ? err.message : 'SIGNOUT_ERROR' };
    }
  }

  async function syncNow() {
    if (!client || !currentUser) return false;
    if (dirty) {
      const pushed = await pushNow(true);
      if (!channel || channel.state !== 'joined') subscribeRealtime(currentUser.id);
      return pushed;
    }
    const pulled = await pullAndReconcile(false);
    if (!channel || channel.state !== 'joined') subscribeRealtime(currentUser.id);
    return pulled;
  }

  window.HedefSync = {
    init,
    schedulePush,
    pushNow,
    syncNow,
    signIn,
    signUp,
    signOut,
    getStatus: () => ({ ...status })
  };
})();
