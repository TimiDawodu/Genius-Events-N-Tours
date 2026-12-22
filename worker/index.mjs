const encoder = new TextEncoder();
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
});

function response(message, status = 200) {
  return new Response(message, { status, headers: { 'Cache-Control': 'no-store' } });
}

function checkoutSettings(env) {
  if (!env.DB || !authConfig(env) || !env.BACHS_API_KEY || !env.BACHS_WEBHOOK_SECRET || !env.RESEND_API_KEY || !env.TICKET_FROM_EMAIL) return {};
  try {
    return JSON.parse(env.BACHS_TOUR_PRODUCTS ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function productFor(tour, settings) {
  if (tour.retired) return null;
  const product = settings[tour.id];
  if (!product || !/^prod_[a-zA-Z0-9]+$/.test(product.id) || !/^[1-9]\d*(\.\d{1,2})?$/.test(product.amount) || product.currency !== 'NGN' || !Number.isSafeInteger(product.capacity) || product.capacity < 1 || !Number.isSafeInteger(Math.round(Number(product.amount) * 100))) return null;
  return product;
}

function tripDate(tour) {
  return dateLabel.format(new Date(tour.date + 'T12:00:00Z'));
}

function showCheckout(url) {
  return Response.json({checkout:url}, {headers:{'Cache-Control':'no-store'}});
}

async function checkout(request, env, id, origin, user) {
  if (!user) return response('Sign in to book this departure.', 401);
  if (request.headers.get('Origin') !== origin) return response('Invalid checkout request.', 403);
  const tour = departures.find(item => item.id === id);
  const product = tour && productFor(tour, checkoutSettings(env));
  if (!product || tour.date < new Date().toISOString().slice(0, 10)) return response('Bookings are pending for this departure.', 404);
  const sandbox = Number(env.BACHS_API_KEY.startsWith('sk_sandbox_'));
  const apiHost = sandbox ? 'sandbox-api.bachs.io' : 'api.bachs.io';
  const checkoutHost = sandbox ? 'sandbox-checkout.bachs.io' : 'checkout.bachs.io';
  const order = crypto.randomUUID();
  const amount = Math.round(Number(product.amount) * 100);
  const reserved = await env.DB.prepare(`
    INSERT OR IGNORE INTO bookings
      (id, traveler_id, email, tour_id, tour_name, departure, destination, duration, product_id, amount_minor, sandbox, capacity, status)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending'
    WHERE (SELECT COUNT(*) FROM bookings
      WHERE tour_id = ? AND departure = ? AND sandbox = ? AND status IN ('pending','paid')) < ?
  `).bind(order, user.id, user.email, tour.id, tour.name, tour.date, tour.city, tour.days,
    product.id, amount, sandbox, product.capacity, tour.id, tour.date, sandbox, product.capacity).run();

  if (!reserved.meta.changes) {
    const previous = await env.DB.prepare(`SELECT checkout_url FROM bookings
      WHERE traveler_id = ? AND tour_id = ? AND departure = ? AND sandbox = ? AND status = 'pending'`)
      .bind(user.id, tour.id, tour.date, sandbox).first();
    if (previous?.checkout_url) return showCheckout(previous.checkout_url);
    return response(previous ? 'Your checkout is being prepared. Refresh My Trips shortly.' : 'This departure is currently full.', 409);
  }

  const result = await fetch('https://' + apiHost + '/v1/checkout-sessions', {
    method:'POST',
    headers:{Authorization:'Bearer ' + env.BACHS_API_KEY, 'Content-Type':'application/json', 'Idempotency-Key':order},
    body:JSON.stringify({
      product_cart:[{product_id:product.id, quantity:1}],
      customer:{email:user.email},
      metadata:{genius_order:order, genius_departure:tour.id},
      success_url:origin + '/my-trips?checkout=returned',
      cancel_url:origin + '/my-trips'
    })
  });
  if (!result.ok) {
    if ([400,401,403,404,422].includes(result.status)) {
      await env.DB.prepare("UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(order).run();
    }
    return response('Checkout is temporarily unavailable. Return to the tour and try again.', 502);
  }
  const {checkout_url:link, checkout_id:checkoutId} = await result.json();
  const url = new URL(link);
  if (url.protocol !== 'https:' || url.host !== checkoutHost || !/^chk_[a-zA-Z0-9]+$/.test(checkoutId ?? '')) {
    return response('Checkout is temporarily unavailable.', 502);
  }
  await env.DB.prepare('UPDATE bookings SET checkout_id = ?, checkout_url = ? WHERE id = ?')
    .bind(checkoutId, url.href, order).run();
  return showCheckout(url.href);
}

async function verify(request, raw, secret) {
  const parts = (request.headers.get('X-Bachs-Signature-V2') ?? '').split(',').map(part => part.trim());
  const timestamp = parts.find(part => part.startsWith('t='))?.slice(2);
  if (!/^\d{10}$/.test(timestamp ?? '') || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['verify']);
  const prefix = encoder.encode(timestamp + '.');
  const message = new Uint8Array(prefix.length + raw.byteLength);
  message.set(prefix);
  message.set(new Uint8Array(raw), prefix.length);
  for (const part of parts) {
    const hex = /^v1=([\da-f]{64})$/i.exec(part)?.[1];
    if (!hex) continue;
    const signature = Uint8Array.from(hex.match(/../g), octet => Number.parseInt(octet, 16));
    if (await crypto.subtle.verify('HMAC', key, signature, message)) return true;
  }
  return false;
}

async function ticket(request, env) {
  if (!env.DB || !env.BACHS_WEBHOOK_SECRET) return response('Ticket delivery is unavailable.', 503);
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 64000 || !await verify(request, raw, env.BACHS_WEBHOOK_SECRET)) return response('Invalid signature.', 400);
  const event = JSON.parse(new TextDecoder().decode(raw));
  const payment = event.data;
  if (event.type === 'checkout.expired') {
    const checkoutId = payment?.checkout_id;
    if (checkoutId) await env.DB.prepare("UPDATE bookings SET status = 'expired', checkout_url = NULL WHERE checkout_id = ? AND status = 'pending'").bind(checkoutId).run();
    return response('Acknowledged');
  }
  if (event.type !== 'collection.succeeded') return response('Ignored');
  const order = payment?.metadata?.genius_order;
  if (!/^[0-9a-f-]{36}$/i.test(order ?? '')) return response('Ignored');
  const booking = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(order).first();
  if (!booking) return response('Payment requires manual reconciliation.', 422);
  if (!booking.checkout_id) return response('Checkout is still being recorded. Retry notification.', 503);
  const cart = payment.product_cart;
  if (booking.checkout_id !== payment.checkout_id ||
      !['SUCCEEDED','OVERPAID'].includes(payment.status) || payment.currency !== 'NGN' ||
      !/^\d+(\.\d{1,2})?$/.test(payment.amount) ||
      Math.round(Number(payment.amount) * 100) < booking.amount_minor ||
      cart?.length !== 1 || cart[0].product_id !== booking.product_id || cart[0].quantity !== 1) {
    return response('Payment requires manual reconciliation.', 422);
  }
  const capacity = productFor({id:booking.tour_id}, checkoutSettings(env))?.capacity ?? booking.capacity;
  await env.DB.prepare(`UPDATE bookings SET status = 'paid', paid_at = CURRENT_TIMESTAMP, checkout_url = NULL
    WHERE id = ? AND (status = 'pending' OR (status = 'expired' AND
      (SELECT COUNT(*) FROM bookings AS held WHERE held.tour_id = bookings.tour_id
       AND held.departure = bookings.departure AND held.sandbox = bookings.sandbox
       AND held.status IN ('pending','paid')) < ?))`).bind(order, capacity).run();
  const paid = await env.DB.prepare('SELECT status, emailed_at FROM bookings WHERE id = ?').bind(order).first();
  if (paid.status !== 'paid') {
    await env.DB.prepare("UPDATE bookings SET status = 'review' WHERE id = ? AND status = 'expired'").bind(order).run();
    return response('Late payment requires manual reconciliation.', 422);
  }
  if (paid.emailed_at) return response('Acknowledged');
  if (!env.RESEND_API_KEY || !env.TICKET_FROM_EMAIL) return response('Email delivery is unavailable. Retry notification.', 503);
  const reference = ticketReference(booking);
  const text = [
    'GENIUS EVENTS & TOURS', '', 'Your payment is confirmed. This email is your ticket.',
    '', booking.tour_name, tripDate({date:booking.departure}) + ' · ' + booking.duration + ' days', booking.destination,
    'Admission: one traveler', 'Ticket reference: ' + reference, '',
    'View or print your ticket: ' + new URL('/tickets/' + order, request.url).href
  ].join('\n');
  const sent = await fetch('https://api.resend.com/emails', {
    method:'POST',
    headers:{Authorization:'Bearer ' + env.RESEND_API_KEY, 'Content-Type':'application/json',
      'Idempotency-Key':'genius-ticket/' + booking.checkout_id},
    body:JSON.stringify({from:env.TICKET_FROM_EMAIL, to:[booking.email], subject:'Your ticket · ' + booking.tour_name, text})
  });
  if (!sent.ok) return response('Ticket delivery failed. Retry notification.', 502);
  await env.DB.prepare('UPDATE bookings SET emailed_at = CURRENT_TIMESTAMP WHERE id = ? AND emailed_at IS NULL').bind(order).run();
  return response('Ticket queued');
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
}

function ticketReference(booking) {
  return 'GET-' + booking.id.toUpperCase();
}

function accountPage(title, content, signedIn = true) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Genius Events &amp; Tours</title><link rel="stylesheet" href="/styles.css"><script src="/account.js" defer></script></head><body><header class="top account-nav"><a class="brand header-wordmark" href="/">genius events <span class="wordmark-amp">&amp;</span> tours</a><nav aria-label="Account"><a href="/my-trips">My Trips</a>${signedIn ? '<form method="post" action="/auth/sign-out"><button type="submit">Sign out</button></form>' : ''}</nav></header><main class="wrap account-page"><h1>${title}</h1>${content}</main></body></html>`,
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}

async function myTrips(request, env, user) {
  if (!env.DB) return accountPage('My Trips', '<p>Booking history is being set up.</p><a class="button primary" href="/#trips">Explore trips</a>');
  const {results} = await env.DB.prepare(`SELECT id, tour_name, departure, destination, sandbox, status, checkout_url
    FROM bookings WHERE traveler_id = ? AND status IN ('pending','paid','review') ORDER BY departure, created_at DESC`).bind(user.id).all();
  const message = new URL(request.url).searchParams.has('checkout') ?
    '<p class="booking-status">If you just paid, your ticket will appear here as soon as Bachs confirms the payment. <a href="/my-trips">Refresh bookings</a></p>' : '';
  const items = results.map(row => {
    const action = row.status === 'paid' ? '<a class="button primary" href="/tickets/' + escapeHTML(row.id) + '">View ticket</a>'
      : row.checkout_url ? '<a class="button outline" href="' + escapeHTML(row.checkout_url) + '">Continue checkout</a>' : '';
    return `<li><h2>${escapeHTML(row.tour_name)}</h2><p>${tripDate({date:row.departure})} · ${escapeHTML(row.destination)}</p><p>${row.sandbox ? 'Test booking · ' : ''}${row.status === 'paid' ? 'Payment confirmed' : row.status === 'review' ? 'Payment under review' : 'Payment pending'}</p>${action}</li>`;
  }).join('');
  return accountPage('My Trips', message + (items ? '<ul class="account-bookings">' + items + '</ul>' : '<p>Your bookings will appear here when you start checkout.</p>') + '<a class="button outline" href="/#trips">Explore trips</a>');
}

async function showTicket(env, id, user) {
  if (!env.DB || !/^[0-9a-f-]{36}$/i.test(id)) return response('Ticket unavailable', 404);
  const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND traveler_id = ? AND status = 'paid'").bind(id, user.id).first();
  if (!booking) return response('Ticket unavailable', 404);
  return accountPage('Your ticket', `<article class="print-ticket"><p class="eyebrow">Genius Events &amp; Tours</p><h2>${escapeHTML(booking.tour_name)}</h2>
    <dl><dt>Departure</dt><dd>${tripDate({date:booking.departure})}</dd><dt>Destination</dt><dd>${escapeHTML(booking.destination)}</dd>
    <dt>Admission</dt><dd>One traveler</dd><dt>Traveler email</dt><dd>${escapeHTML(booking.email)}</dd><dt>Ticket reference</dt><dd>${escapeHTML(ticketReference(booking))}</dd></dl>
    ${booking.sandbox ? '<p>Test ticket · No admission</p>' : '<p>Present this ticket reference at check-in.</p>'}</article>
    <button class="button primary print-action" type="button" data-print>Print ticket</button>`);
}

function downloadSource(request, env) {
  const ownerEmail = env.SOURCE_DOWNLOAD_OWNER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail) return response('Page not found', 404);
  if (!request.headers.get('oai-authenticated-user-id')) {
    const url = new URL('/signin-with-chatgpt', request.url);
    url.searchParams.set('return_to', new URL(request.url).pathname);
    return new Response(null, {status:302, headers:{Location:url.href, 'Cache-Control':'private, no-store'}});
  }
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (email !== ownerEmail) return response('Page not found', 404);
  const parts = sourceArchive.entries.flatMap(entry => [entry.header, entry.data ?? siteAssets[entry.asset].data]);
  parts.push(sourceArchive.trailer);
  let index = 0;
  const body = request.method === 'HEAD' ? null : new ReadableStream({
    pull(controller) {
      if (index === parts.length) {
        controller.close();
        return;
      }
      controller.enqueue(Uint8Array.from(atob(parts[index++]), character => character.charCodeAt(0)));
    }
  });
  return new Response(body, {headers:{
    'Content-Type':'application/zip',
    'Content-Disposition':'attachment; filename="genius-events-and-tours-source.zip"',
    'Content-Length':String(sourceArchive.size),
    'Cache-Control':'private, no-store'
  }});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const {pathname:path, origin} = url;
    try {
      if (request.method === 'POST' && path === '/api/webhooks/bachs') return await ticket(request, env);
      if (path === '/sign-in' || path.startsWith('/auth/')) return await handleAuth(request, env, url);
      if (request.method === 'POST' && path.startsWith('/api/checkout/')) {
        const {user,cookies} = await travelerSession(request, env);
        return withCookies(await checkout(request, env, path.slice('/api/checkout/'.length), origin, user), cookies);
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return response('Method not allowed', 405);

      if (path === '/my-trips' || path.startsWith('/tickets/')) {
        const {user,cookies} = await travelerSession(request, env);
        if (!user) return withCookies(travelerSignIn(path), cookies);
        const page = path === '/my-trips' ? await myTrips(request, env, user) : await showTicket(env, path.slice('/tickets/'.length), user);
        return withCookies(page, cookies);
      }
      if (path === '/downloads/genius-events-and-tours-source.zip') return downloadSource(request, env);

      if (path === '/tours.js') {
        const settings = checkoutSettings(env);
        const publicTours = departures.map(tour => {
          const product = productFor(tour, settings);
          const available = product && tour.date >= new Date().toISOString().slice(0, 10);
          return available ? {...tour, bookable:true, price:Number(product.amount), testCheckout:env.BACHS_API_KEY.startsWith('sk_sandbox_')} : tour;
        });
        return new Response('window.departures = ' + JSON.stringify(publicTours) + ';window.events2027 = ' + JSON.stringify(events2027) + ';', {headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}});
      }
      const asset = siteAssets[path === '/' ? '/index.html' : path];
      if (typeof asset !== 'object' || !asset.type) return response('Page not found', 404);
      return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(asset.data), char => char.charCodeAt(0)), {
        headers:{'Content-Type':asset.type, 'Cache-Control':path.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache'}
      });
    } catch {
      return response('The service is temporarily unavailable.', 502);
    }
  }
};
