const authAccess = '__Host-genius-access';
const authRefresh = '__Host-genius-refresh';
const authVerifier = '__Host-genius-google';
const authEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function authConfig(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  return {origin:url.origin, key:env.SUPABASE_ANON_KEY};
}

function cookieValue(request, key) {
  const row = request.headers.get('Cookie')?.split(';').map(item => item.trim()).find(item => item.startsWith(key + '='));
  try {
    return row ? decodeURIComponent(row.slice(key.length + 1)) : '';
  } catch {
    return '';
  }
}

function authCookie(key, value, age) {
  return key + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + age + '; Secure; HttpOnly; SameSite=Lax';
}

function withCookies(page, cookies) {
  if (!cookies.length) return page;
  const headers = new Headers(page.headers);
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(page.body, {status:page.status, headers});
}

function authRedirect(path) {
  return new Response(null, {status:303, headers:{Location:path,'Cache-Control':'private, no-store'}});
}

function returnPath(candidate) {
  if (typeof candidate !== 'string' || !candidate.startsWith('/') || candidate.startsWith('//')) return '/my-trips';
  const url = new URL(candidate, 'https://local.invalid');
  if (url.origin !== 'https://local.invalid') return '/my-trips';
  if (url.pathname === '/my-trips' || /^\/tickets\/[a-f0-9-]{36}$/i.test(url.pathname)) return url.pathname;
  if (url.pathname === '/') {
    const tour = url.searchParams.get('tour');
    return departures.some(item => item.id === tour) ? '/?tour=' + encodeURIComponent(tour) : '/';
  }
  return '/my-trips';
}

function travelerSignIn(destination) {
  return authRedirect('/sign-in?return_to=' + encodeURIComponent(returnPath(destination)));
}

function authRequest(config, path, body, token) {
  const headers = {apikey:config.key};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(config.origin + '/auth/v1/' + path, {
    method:body === undefined ? 'GET' : 'POST', headers, body:body === undefined ? undefined : JSON.stringify(body)
  });
}

function sessionCookies(session) {
  if (!session?.access_token || !session.refresh_token) return [];
  // Keep the access cookie briefly beyond token expiry so a rotated session can be detected.
  const accessAge = Math.min(Math.max(Number(session.expires_in) || 3600, 60), 86400);
  return [authCookie(authAccess, session.access_token, accessAge), authCookie(authRefresh, session.refresh_token, 2592000)];
}

async function travelerSession(request, env) {
  const config = authConfig(env);
  if (!config) return {user:null, cookies:[]};
  let token = cookieValue(request, authAccess);
  const refresh = cookieValue(request, authRefresh);
  let cookies = [];
  let identity = token && await authRequest(config, 'user', undefined, token);
  if ((!identity || identity.status === 401 || identity.status === 403) && refresh) {
    const rotated = await authRequest(config, 'token?grant_type=refresh_token', {refresh_token:refresh});
    if (!rotated.ok) return {user:null, cookies};
    const session = await rotated.json();
    cookies = sessionCookies(session);
    token = session.access_token;
    identity = token && await authRequest(config, 'user', undefined, token);
  }
  if (!identity?.ok) return {user:null, cookies};
  const record = await identity.json();
  const email = record.email?.trim().toLowerCase();
  const user = record.id && record.email_confirmed_at && authEmail.test(email ?? '') ?
    {id:'supabase:' + record.id, email} : null;
  return {user, cookies};
}

function signInPage(config, destination, {email='', status='', verify=false} = {}) {
  const hidden = '<input type="hidden" name="return_to" value="' + escapeHTML(destination) + '">';
  const alert = status ? '<p class="booking-status" role="status">' + escapeHTML(status) + '</p>' : '';
  let form = '<p>Traveler accounts are being set up. You can still browse the tours.</p>';
  if (config && verify) {
    form = `<p>Enter the one-time code sent to <strong>${escapeHTML(email)}</strong>.</p>
      <form class="auth-form" method="post" action="/auth/email/verify">${hidden}
      <input type="hidden" name="email" value="${escapeHTML(email)}">
      <label for="code">Email code</label><input id="code" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6,10}" required>
      <button class="button primary">Verify email</button></form>
      <a href="/sign-in?return_to=${encodeURIComponent(destination)}">Use a different email or request a new code</a>`;
  } else if (config) {
    form = `<a class="button outline" href="/auth/google?return_to=${encodeURIComponent(destination)}">Continue with Google</a>
      <form class="auth-form" method="post" action="/auth/email/start">${hidden}
      <label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" maxlength="254" required>
      <button class="button primary">Send sign-in code</button></form>
      <p>Use your email to create an account or sign in. No password required.</p>`;
  }
  return accountPage('Sign in', '<section class="auth-panel">' + alert + form + '<a href="/#trips">Browse trips</a></section>', false);
}

function base64URL(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

async function handleAuth(request, env, url) {
  const config = authConfig(env);
  const {pathname:path} = url;
  const destination = returnPath(url.searchParams.get('return_to'));
  if (path === '/sign-in' && request.method === 'GET') return signInPage(config, destination);
  if (!config) return signInPage(null, '/my-trips');
  if (path === '/auth/google' && request.method === 'GET') {
    const verifier = base64URL(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const callback = new URL('/auth/callback', url.origin);
    const authorize = new URL('/auth/v1/authorize', config.origin);
    authorize.search = new URLSearchParams({provider:'google', redirect_to:callback.href, code_challenge:base64URL(new Uint8Array(hash)), code_challenge_method:'s256'});
    return withCookies(authRedirect(authorize.href), [authCookie(authVerifier, JSON.stringify({verifier,destination}), 600)]);
  }
  if (path === '/auth/callback' && request.method === 'GET') {
    let state;
    try {
      state = JSON.parse(cookieValue(request, authVerifier));
    } catch {
      // A callback without its local verifier cannot create a session.
    }
    const cookies = [authCookie(authVerifier, '', 0)];
    const code = url.searchParams.get('code');
    if (!state?.verifier || !code) return withCookies(signInPage(config, destination, {status:'Google sign-in could not finish. Please try again.'}), cookies);
    const result = await authRequest(config, 'token?grant_type=pkce', {auth_code:code, code_verifier:state.verifier});
    const session = result.ok ? sessionCookies(await result.json()) : [];
    return withCookies(session.length ? authRedirect(returnPath(state.destination)) :
      signInPage(config, returnPath(state.destination), {status:'Google sign-in could not finish. Please try again.'}), [...cookies, ...session]);
  }
  if (request.method !== 'POST') return response('Page not found', 404);
  if (request.headers.get('Origin') !== url.origin) return response('Invalid request', 403);
  if (path === '/auth/sign-out') {
    const token = cookieValue(request, authAccess);
    if (token) await authRequest(config, 'logout?scope=local', {}, token).catch(() => {});
    return withCookies(authRedirect('/'), [authCookie(authAccess,'',0),authCookie(authRefresh,'',0)]);
  }
  if (path !== '/auth/email/start' && path !== '/auth/email/verify') return response('Page not found', 404);
  const data = await request.formData();
  const target = returnPath(data.get('return_to'));
  const email = String(data.get('email') ?? '').trim().toLowerCase();
  if (email.length > 254 || !authEmail.test(email)) return signInPage(config, target, {status:'Enter a valid email address.'});
  if (path === '/auth/email/start') {
    const result = await authRequest(config, 'otp', {email, create_user:true});
    if (!result.ok) return signInPage(config, target, {status:'A code could not be sent right now. Please wait a moment and try again.'});
    return signInPage(config, target, {email, verify:true});
  }
  const code = String(data.get('code') ?? '').trim();
  if (!/^\d{6,10}$/.test(code)) return signInPage(config, target, {email, verify:true, status:'Enter the numeric code from your email.'});
  const result = await authRequest(config, 'verify', {email, token:code, type:'email'});
  const cookies = result.ok ? sessionCookies(await result.json()) : [];
  return cookies.length ? withCookies(authRedirect(target), cookies) :
    signInPage(config, target, {email, verify:true, status:'That code is invalid or expired. Try again or request a new code.'});
}
