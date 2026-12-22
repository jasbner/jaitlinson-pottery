// Bucket vote (vote.jaitlinson.com). Plain ES modules, no build step.
//
// Pages: ./ is the home page (the organiser starts decisions there); ./?d=<id> is one
// decision. Voters are signed in anonymously and invisibly; the organiser signs in with
// Google. Data: bv_polls/{id} and bv_polls/{id}/ballots/{uid} (see firestore.rules).
import { tally, cleanScores } from './tally.js';
import { ADMIN_EMAIL, useEmulators, firebaseConfig, SDK } from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const word = (v) => (v == 0 ? 'Hard no' : v < 4 ? 'Meh' : v < 7 ? 'Fine' : v < 9 ? 'Into it' : 'Yes please');
const say = (id, t, bad) => { $(id).textContent = t; $(id).classList.toggle('bad', !!bad); };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAIL = 'M14 30 L26 132 Q28 140 37 140 L83 140 Q92 140 94 132 L106 30 Z';
const DEPTH = 110; // inside height of the pail, in SVG units
const clampN = (v) => Math.max(2, Math.min(50, Math.round(+v) || 2));

/* ---------- buckets ---------- */
function drawBuckets(el, names, pre) {
  el.innerHTML = names.map((n, i) => `<figure class="bk"><svg viewBox="0 0 120 150" role="img" aria-label="Bucket for ${esc(n)}">
    <defs><clipPath id="${pre}${i}"><path d="${PAIL}"/></clipPath></defs>
    <ellipse class="sh" cx="60" cy="145" rx="42" ry="5"/>
    <path class="hd" d="M16 34 C16 -8 104 -8 104 34"/>
    <path class="pl" d="${PAIL}"/>
    <g clip-path="url(#${pre}${i})"><g class="lq"><rect x="0" y="140" width="120" height="130"/><ellipse cx="60" cy="140" rx="52" ry="4"/></g>
    <path class="sv" d="M28 34 L36 132 L44 132 L36 34 Z"/></g>
    <line class="ln" x1="18" x2="102" y1="${140 - DEPTH / 2}" y2="${140 - DEPTH / 2}"/>
    <ellipse class="rm" cx="60" cy="30" rx="46" ry="6"/>
  </svg><figcaption><b>${esc(n)}</b><span class="pc">0%</span><small class="nt"></small></figcaption></figure>`).join('');
}

function showRound(el, rounds, k, names, sayEl) {
  const r = rounds[k];
  el.querySelectorAll('.bk').forEach((f, i) => {
    const outAt = rounds.findIndex((x, j) => j < k && x.out === i);
    const on = r.act[i];
    f.classList.toggle('out', !on);
    f.classList.toggle('win', r.win === i);
    f.querySelector('.lq').style.transform = `translateY(${(-(on ? r.pct[i] : 0) / 100) * DEPTH}px)`;
    f.querySelector('.pc').textContent = on ? Math.round(r.pct[i]) + '%' : '—';
    f.querySelector('.nt').textContent = r.win === i ? 'Winner' : outAt >= 0 ? `Out in round ${outAt + 1}` : r.out === i ? 'Emptiest — out' : '';
  });
  const pc = (i) => Math.round(r.pct[i]) + '%';
  let h;
  if (r.win != null) {
    h = r.act.filter(Boolean).length === 1
      ? `<b>${esc(names[r.win])}</b> is the last bucket standing.`
      : `<b>${esc(names[r.win])}</b> fills past the line with ${pc(r.win)} of the drops. Winner.`;
  } else {
    h = `Round ${k + 1}: no bucket is past halfway. <b>${esc(names[r.out])}</b> is emptiest at ${pc(r.out)}${r.tie ? ' (tied — knocked out on lower total score)' : ''}, so it's knocked out and each voter's drops are re-poured over what's left.`;
  }
  if (r.spilt) h += ` ${r.spilt} ballot${r.spilt > 1 ? 's' : ''} rated everything left at 0 and sat this round out.`;
  sayEl.innerHTML = h;
}

// Round buttons + autoplay for one set of buckets.
function player(bEl, rEl, sayEl, names) {
  let rounds = [], k = 0, timer = null;
  const go = (j) => {
    k = j;
    showRound(bEl, rounds, k, names(), sayEl);
    rEl.querySelectorAll('[data-r]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.r === k));
  };
  const stop = () => { clearInterval(timer); timer = null; };
  const play = () => {
    stop();
    if (reduce) return go(rounds.length - 1);
    bEl.querySelectorAll('.lq').forEach((l) => (l.style.transform = 'translateY(0)'));
    setTimeout(() => {
      go(0);
      timer = setInterval(() => (k + 1 < rounds.length ? go(k + 1) : stop()), 1700);
    }, 250);
  };
  rEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    stop();
    b.dataset.r != null ? go(+b.dataset.r) : play();
  });
  return {
    set(rs, autoplay) {
      rounds = rs;
      rEl.innerHTML = rs.map((_, j) => `<button type="button" data-r="${j}" aria-pressed="false">Round ${j + 1}</button>`).join('') + '<button type="button">Replay</button>';
      autoplay ? play() : go(rs.length - 1);
    },
    stop,
  };
}

/* ---------- which page ---------- */
const pid = (new URLSearchParams(location.search).get('d') || '').replace(/[^A-Za-z0-9]/g, '') || null;
$('home').hidden = !!pid;
$('poll').hidden = !pid;
$('newLink').hidden = !pid;

/* ---------- demo (works before Firebase loads) ---------- */
if (!pid) {
  const names = ['Tacos', 'Ramen', 'Pizza', 'Thai'];
  const ballots = [[9, 6, 3, 0], [2, 9, 7, 4], [8, 0, 6, 9], [3, 8, 9, 2], [7, 5, 0, 8]];
  drawBuckets($('demoB'), names, 'd');
  player($('demoB'), $('demoR'), $('demoSay'), () => names).set(tally(ballots, 4), true);
}

/* ---------- Firebase ---------- */
let fb;
try {
  const [app, auth, fs] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
  ]);
  const a = app.initializeApp(firebaseConfig);
  fb = { ...auth, ...fs, auth: auth.getAuth(a), db: fs.getFirestore(a) };
  if (useEmulators) {
    auth.connectAuthEmulator(fb.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fs.connectFirestoreEmulator(fb.db, '127.0.0.1', 8080);
  }
} catch (err) {
  console.error(err);
  $('status').textContent = 'Couldn’t load the voting service. Check your connection and reload.';
  if (pid) { $('pBody').hidden = true; $('pMissing').hidden = false; $('pMissing').textContent = 'Couldn’t load the voting service. Check your connection and reload.'; }
}
if (useEmulators) $('status').textContent = 'Local test mode: using the Firebase emulators, not live data.';

let user = null;
const isAdmin = (u) => !!u && !u.isAnonymous && u.emailVerified && u.email === ADMIN_EMAIL
  && u.providerData.some((p) => p.providerId === 'google.com');

function drawWho() {
  const w = $('who');
  if (user && !user.isAnonymous) {
    w.innerHTML = `Signed in as ${esc(user.email)}. <button type="button" class="link" id="out">Sign out</button>`;
    $('out').onclick = () => fb.signOut(fb.auth).then(() => location.reload());
  } else if (pid) {
    w.innerHTML = '<a href="./">Organiser?</a>';
  } else w.textContent = '';
}

async function googleSignIn(msgId) {
  try {
    await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
  } catch (err) {
    if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') say(msgId, 'Sign-in didn’t work. Try again.', 1);
  }
}

/* ---------- home: organiser's create form + list ---------- */
const draft = { opts: ['', '', ''] };
function drawOpts() {
  const o = draft.opts;
  $('opts').innerHTML = o.map((v, i) => `<div class="row"><input type="text" id="opt${i}" maxlength="40" placeholder="${['Tacos', 'Ramen', 'Pizza', 'Thai', 'Burgers', 'Sushi'][i]}" aria-label="Choice ${i + 1}" value="${esc(v)}">${o.length > 2 ? `<button type="button" class="x" data-del="${i}" aria-label="Remove choice ${i + 1}">×</button>` : ''}</div>`).join('');
  $('addOpt').disabled = o.length >= 6;
}
$('opts').addEventListener('input', (e) => { const m = e.target.id.match(/^opt(\d)$/); if (m) draft.opts[+m[1]] = e.target.value; });
$('opts').addEventListener('click', (e) => { const d = e.target.closest('[data-del]'); if (d) { draft.opts.splice(+d.dataset.del, 1); drawOpts(); } });
$('addOpt').onclick = () => { if (draft.opts.length < 6) { draft.opts.push(''); drawOpts(); $('opt' + (draft.opts.length - 1)).focus(); } };
$('n').onchange = (e) => (e.target.value = clampN(e.target.value));
$('nDown').onclick = () => ($('n').value = clampN(+$('n').value - 1));
$('nUp').onclick = () => ($('n').value = clampN(+$('n').value + 1));
drawOpts();
$('signIn').onclick = () => googleSignIn('guestMsg');

$('mk').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  const opts = draft.opts.map((s) => s.trim()).filter(Boolean);
  const n = clampN($('n').value);
  if (!q) return say('mkMsg', 'Add a question first.', 1);
  if (opts.length < 2) return say('mkMsg', 'Add at least two choices.', 1);
  if (new Set(opts.map((s) => s.toLowerCase())).size < opts.length) return say('mkMsg', 'Two choices have the same name.', 1);
  $('create').disabled = true;
  say('mkMsg', 'Creating…');
  try {
    const ref = await fb.addDoc(fb.collection(fb.db, 'bv_polls'), { q, opts, n, closed: false, at: fb.serverTimestamp() });
    location.href = './?d=' + ref.id;
  } catch (err) {
    console.error(err);
    say('mkMsg', 'Couldn’t save that. Try again.', 1);
    $('create').disabled = false;
  }
};

let homeStarted = false;
function startHome() {
  if (homeStarted) return;
  homeStarted = true;
  const counts = new Map(); // poll id -> {unsub, bs: cleaned ballots}
  let polls = [];
  const draw = () => {
    $('recentEmpty').hidden = polls.length > 0;
    $('recent').innerHTML = polls.map((p) => {
      const c = counts.get(p.id);
      const bs = c?.bs;
      let r = bs == null ? '…' : `${bs.length} of ${p.n} in`;
      if (bs?.length && (p.closed || bs.length >= p.n)) r = 'Decided: ' + p.opts[tally(bs, p.opts.length).at(-1).win];
      else if (p.closed) r = `Closed · ${bs?.length ?? 0} votes`;
      return `<li><a href="./?d=${esc(p.id)}"><span>${esc(p.q)}</span><span>${esc(r)}</span></a></li>`;
    }).join('');
  };
  fb.onSnapshot(fb.query(fb.collection(fb.db, 'bv_polls'), fb.orderBy('at', 'desc'), fb.limit(20)), (snap) => {
    polls = snap.docs.map((d) => ({ id: d.id, ...cleanPoll(d.data()) }));
    const ids = new Set(polls.map((p) => p.id));
    for (const [id, c] of counts) if (!ids.has(id)) { c.unsub(); counts.delete(id); }
    for (const p of polls) {
      if (counts.has(p.id)) continue;
      const c = { bs: null };
      c.unsub = fb.onSnapshot(fb.collection(fb.db, 'bv_polls', p.id, 'ballots'), (s) => {
        c.bs = s.docs.map((d) => cleanScores(d.data().s, p.opts.length)).filter(Boolean);
        draw();
      }, () => {});
      counts.set(p.id, c);
    }
    draw();
  }, (err) => { console.error(err); say('mkMsg', 'Couldn’t load your decisions.', 1); });
}

function drawHome() {
  const admin = isAdmin(user);
  $('mk').hidden = !admin;
  $('mine').hidden = !admin;
  $('guest').hidden = admin;
  if (user && !user.isAnonymous && !admin) {
    $('guestText').textContent = `${user.email} isn’t the organiser account, so it can’t start decisions here.`;
    $('signIn').hidden = true;
  }
  if (admin) startHome();
}

/* ---------- one decision ---------- */
function cleanPoll(d) {
  const opts = Array.isArray(d?.opts) ? d.opts.slice(0, 6).map(String) : [];
  return { q: String(d?.q ?? ''), opts, n: clampN(d?.n), closed: !!d?.closed };
}

let poll = null, ballots = [], pollLoaded = false, ballotsLoaded = false, built = '', lastRes = '', sliders = null;
let touched = false; // has this voter moved a slider since the page loaded?
const pollPlayer = player($('pollB'), $('pollR'), $('pollSay'), () => poll?.opts || []);
const mine = () => ballots.find((b) => b.id === user?.uid)?.s;

function drawPoll() {
  if (!pollLoaded) return;
  $('pMissing').hidden = !!poll;
  $('pBody').hidden = !poll;
  if (!poll) return;
  const k = poll.opts.length;
  const bs = counted().map((b) => b.s);
  const done = poll.closed || bs.length >= poll.n;
  const my = mine();
  const key = [k, done, poll.q].join('|');
  if (key !== built) {
    built = key;
    lastRes = '';
    pollPlayer.stop();
    document.title = poll.q + ' · Bucket vote';
    $('pQ').textContent = poll.q;
    if (!sliders || sliders.length !== k) sliders = my ? [...my] : Array(k).fill(5);
    $('sliders').innerHTML = poll.opts.map((o, i) => `<div class="sl"><div class="top"><b>${esc(o)}</b><span><em id="w${i}"></em> · <span id="d${i}"></span></span></div>
      <input type="range" id="s${i}" min="0" max="10" step="1" value="${sliders[i]}" aria-label="How you feel about ${esc(o)}" ${done ? 'disabled' : ''}>
      <div class="ends"><span>Hard no</span><span>Yes please</span></div></div>`).join('');
    drawBuckets($('pollB'), poll.opts, 'p');
    $('voteBtn').hidden = done;
    $('vHead').textContent = done ? 'Voting is closed' : 'Your vote';
    if (done) say('vMsg', '');
    drawDrops();
  }
  // Ballots usually arrive after the poll: show a returning voter their own vote.
  if (my && !touched && my.join() !== sliders.join()) {
    sliders = [...my];
    sliders.forEach((v, i) => ($('s' + i).value = v));
    drawDrops();
  }
  $('pCount').textContent = !ballotsLoaded ? 'Counting votes…'
    : done ? (poll.closed && bs.length < poll.n ? `Closed early with ${bs.length} of ${poll.n} votes` : `All ${poll.n} votes are in`)
    : `${bs.length} of ${poll.n} votes in`;
  $('pDrops').innerHTML = Array.from({ length: Math.max(poll.n, bs.length) }, (_, i) => `<i class="${i < bs.length ? 'on' : ''}"></i>`).join('');
  if (!done && $('voteBtn').textContent !== 'Saving…') $('voteBtn').textContent = my ? 'Update my vote' : 'Cast my vote';
  $('owner').hidden = !isAdmin(user);
  $('closeBtn').hidden = done;

  const pb = $('pollB');
  if (!ballotsLoaded) return;
  if (!done) {
    pb.classList.add('hidden');
    $('locked').hidden = false;
    $('res').hidden = true;
    $('banner').innerHTML = '';
    $('locked').textContent = `The buckets stay covered until all ${poll.n} votes are in — ${poll.n - bs.length} to go.`;
    return;
  }
  pb.classList.remove('hidden');
  $('locked').hidden = bs.length > 0;
  $('res').hidden = !bs.length;
  if (!bs.length) { $('locked').textContent = 'Voting closed with no votes.'; $('banner').innerHTML = ''; return; }
  const sig = JSON.stringify(bs);
  if (sig === lastRes) return;
  const first = !lastRes;
  lastRes = sig;
  const rs = tally(bs, k);
  const w = rs.at(-1).win;
  $('banner').innerHTML = `<div class="win-banner">The group picked<b>${esc(poll.opts[w])}</b>${rs.length > 1 ? `after ${rs.length - 1} knock-out round${rs.length > 2 ? 's' : ''}` : 'in the first pour'} · ${bs.length} vote${bs.length > 1 ? 's' : ''}</div>`;
  pollPlayer.set(rs, first);
  const avg = poll.opts.map((_, i) => bs.reduce((a, s) => a + s[i], 0) / bs.length);
  $('avg').innerHTML = poll.opts.map((o, i) => {
    const no = bs.filter((s) => s[i] === 0).length;
    return `<div class="bar"><span>${esc(o)}</span><span class="tr"><i style="width:${avg[i] * 10}%"></i></span><span class="v">${avg[i].toFixed(1)} / 10${no ? ` · ${no} hard no` : ''}</span></div>`;
  }).join('');
}

function drawDrops() {
  if (!sliders) return;
  const sum = sliders.reduce((a, b) => a + b, 0);
  sliders.forEach((v, i) => {
    $('w' + i).textContent = word(v);
    $('d' + i).textContent = (sum ? Math.round((v / sum) * 100) : 0) + ' drops';
  });
  if ($('voteBtn').textContent !== 'Saving…') $('voteBtn').disabled = !sum || !user || !ballotsLoaded;
  if (!sum) say('vMsg', 'Slide at least one choice above 0 so your drops have somewhere to go.');
  else if ($('vMsg').dataset.hint) say('vMsg', '');
  $('vMsg').dataset.hint = sum ? '' : '1';
}
$('sliders').addEventListener('input', (e) => {
  const m = e.target.id.match(/^s(\d)$/);
  if (m && sliders) { touched = true; sliders[+m[1]] = +e.target.value; drawDrops(); }
});

$('voteBtn').onclick = async () => {
  if (!poll || !user) return;
  const b = $('voteBtn');
  b.disabled = true;
  b.textContent = 'Saving…';
  try {
    await fb.setDoc(fb.doc(fb.db, 'bv_polls', pid, 'ballots', user.uid), { s: sliders.slice(0, poll.opts.length), at: fb.serverTimestamp() });
    say('vMsg', 'Vote saved. You can change it until everyone’s in.');
  } catch (err) {
    console.error(err);
    say('vMsg', err?.code === 'permission-denied' ? 'Voting on this decision has closed.' : 'Couldn’t save your vote. Try again.', 1);
  } finally {
    b.textContent = mine() ? 'Update my vote' : 'Cast my vote';
    drawDrops();
  }
};

const link = () => new URL('./?d=' + pid, location.href).href;
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText(link()); say('shareMsg', 'Link copied.'); }
  catch { say('shareMsg', link()); }
};
if (navigator.share) {
  $('shareBtn').hidden = false;
  $('shareBtn').onclick = () => navigator.share({ title: poll?.q || 'Bucket vote', text: 'Vote here:', url: link() }).catch(() => {});
}
$('closeBtn').onclick = () => fb.updateDoc(fb.doc(fb.db, 'bv_polls', pid), { closed: true }).catch(() => say('vMsg', 'Couldn’t close voting.', 1));
let delArm = 0;
$('delBtn').onclick = async () => {
  if (Date.now() - delArm > 4000) { delArm = Date.now(); $('delBtn').textContent = 'Tap again to delete for everyone'; return; }
  try {
    const s = await fb.getDocs(fb.collection(fb.db, 'bv_polls', pid, 'ballots'));
    await Promise.all(s.docs.map((d) => fb.deleteDoc(d.ref)));
    await fb.deleteDoc(fb.doc(fb.db, 'bv_polls', pid));
    location.href = './';
  } catch (err) { console.error(err); say('vMsg', 'Couldn’t delete it.', 1); }
};

let pollStarted = false;
function startPoll() {
  if (pollStarted) return;
  pollStarted = true;
  const timer = setTimeout(() => { if (!pollLoaded || !ballotsLoaded) $('status').textContent = 'Can’t reach the votes yet — what you see may be out of date.'; }, 10000);
  fb.onSnapshot(fb.doc(fb.db, 'bv_polls', pid), (snap) => {
    poll = snap.exists() ? cleanPoll(snap.data()) : null;
    pollLoaded = true;
    resolveBallots();
    if (ballotsLoaded) clearTimeout(timer);
    drawPoll();
  }, (err) => { console.error(err); poll = null; pollLoaded = true; drawPoll(); });
  fb.onSnapshot(fb.collection(fb.db, 'bv_polls', pid, 'ballots'), (snap) => {
    ballots = snap.docs.map((d) => ({ id: d.id, raw: d.data().s }));
    ballotsLoaded = true;
    if (pollLoaded) clearTimeout(timer);
    resolveBallots();
    drawPoll();
    drawDrops();
  }, (err) => { console.error(err); $('status').textContent = 'Couldn’t load the votes. Reload to try again.'; });
}
// Ballots arrive raw; clean them against the poll's number of choices once both are known.
function resolveBallots() {
  const k = poll?.opts.length;
  ballots = ballots.map((b) => ({ ...b, s: k ? cleanScores(b.raw, k) : null }));
}
const counted = () => ballots.filter((b) => b.s);

/* ---------- auth ---------- */
if (fb) {
  fb.onAuthStateChanged(fb.auth, (u) => {
    user = u;
    drawWho();
    if (pid) {
      if (!u) {
        fb.signInAnonymously(fb.auth).catch((err) => {
          console.error(err);
          say('vMsg', 'Couldn’t set up voting in this browser. Reload to try again.', 1);
        });
        return;
      }
      startPoll();
      drawPoll();
      drawDrops();
    } else {
      drawHome();
    }
  });
}
