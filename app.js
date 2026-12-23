import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, signOut, GoogleAuthProvider, signInWithPopup
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, setDoc, getDoc, getDocs, updateDoc,
  deleteDoc, query, where, orderBy, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-ai.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app-check.js";

const appEl = document.getElementById("app");
const toastEl = document.getElementById("toast");
const configured = !JSON.stringify(firebaseConfig).includes("PASTE_");
let auth = null, db = null, aiModel = null, appCheck = null;
if (configured) {
  const firebaseApp = initializeApp(firebaseConfig);
  try { appCheck = initializeAppCheck(firebaseApp, { provider: new ReCaptchaEnterpriseProvider("6LcZCEouAAAAAA0zIpHTy3w9z1JJQvPBj6lZ-wrL"), isTokenAutoRefreshEnabled: true }); } catch (e) {}
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
  try {
    const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });
    aiModel = getGenerativeModel(ai, { model: "gemini-3.8-flash", generationConfig: { temperature: 0.35, maxOutputTokens: 700 } });
  } catch (e) { aiModel = null; }
}

const state = {
  user: null, profile: null, selectedRole: "hr", authMode: "signin",
  jobs: [], currentJob: null, candidates: [], shares: [], requests: [], outcomes: [], wishlist: [],
  tab: "upload", search: "", filter: "all", sort: "rank", modal: null, busy: false, chatOpen: false, chatBusy: false, chatMessages: [{ role: "assistant", text: "Ask me about this job, why a candidate surfaced, keyword stuffing, exploration slots, or what to ask the department head." }]
};

const esc = (v = "") => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add("show"); setTimeout(() => toastEl.classList.remove("show"), 3400); }
function busy(v) { state.busy = v; render(); }
function roleLabel(role) { return role === "dept" ? "Department Head" : "HR"; }
function emailOf() { return (state.user?.email || "").toLowerCase(); }

const SYNONYMS = {
  "java": ["jvm", "spring"], "spring boot": ["spring", "microservices"], "microservices": ["distributed systems", "services", "event driven"],
  "rest api": ["api", "apis", "endpoints", "http"], "postgresql": ["postgres", "relational", "sql", "database", "schemas"],
  "redis": ["cache", "caching"], "kafka": ["queues", "event pipelines", "streaming", "event driven"],
  "docker": ["containers", "deployment"], "aws": ["cloud", "ecs", "s3"], "system design": ["scalable", "architecture", "distributed"],
  "react": ["frontend", "component", "ui"], "typescript": ["javascript", "typed"], "python": ["scripts", "automation"],
  "sql": ["queries", "database", "relational"], "recruitment": ["hiring", "sourcing", "screening", "talent"],
  "employee relations": ["grievance", "engagement", "workplace"], "training": ["learning", "workshops", "development"]
};
const ACTION = ["built","designed","led","reduced","improved","automated","launched","delivered","managed","created","optimised","optimized","implemented","handled","owned","shipped","increased","cut","saved"];
const ADJACENT = ["adjacent","career switch","operations","analyst","consultant","self taught","independent","internal tools","automation","data engineer","product engineer","systems builder","non traditional"];

function parseKeywords(text) { return [...new Set(String(text || "").split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean))]; }
function includesPhrase(text, phrase) { return text.includes(phrase.toLowerCase()); }
function scoreResume(job, name, fileName, text) {
  const lower = text.toLowerCase();
  const keywords = job.keywords?.length ? job.keywords : parseKeywords(job.keywordsText || "");
  const matched = keywords.filter(k => includesPhrase(lower, k));
  const synonymHits = keywords.filter(k => !matched.includes(k) && (SYNONYMS[k] || []).some(s => lower.includes(s)));
  const keywordScore = keywords.length ? Math.round(100 * matched.length / keywords.length) : 0;
  const metrics = (text.match(/\b\d+(\.\d+)?\s*(%|percent|million|users|customers|daily|hours|minutes|seconds|gb|transactions|orders|clinics|drivers|teams)?\b/gi) || []).length;
  const actions = ACTION.filter(a => lower.includes(a)).length;
  const years = Math.max(0, ...[...text.matchAll(/(\d+)\+?\s*years?/gi)].map(m => Number(m[1]) || 0));
  const projectWords = ["production","platform","system","dashboard","pipeline","service","application","tool","project","clients","users"].filter(w => lower.includes(w)).length;
  let evidence = 18 + Math.min(28, actions * 4) + Math.min(24, metrics * 4) + Math.min(14, years * 3) + Math.min(16, projectWords * 2) + Math.min(14, synonymHits.length * 4);
  if (keywordScore >= 80 && metrics <= 1 && actions <= 2) evidence = Math.min(evidence, 24);
  evidence = Math.max(5, Math.min(97, Math.round(evidence)));
  const adjacent = ADJACENT.filter(a => lower.includes(a)).length;
  let uncertainty = Math.round((100 - keywordScore) * .55 + Math.min(25, synonymHits.length * 6) + Math.min(18, adjacent * 6) + (evidence >= 70 && keywordScore < 40 ? 14 : 0));
  uncertainty = Math.max(4, Math.min(96, uncertainty));
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter(s => s.length > 35);
  const quotes = sentences.sort((a,b) => {
    const score = s => ACTION.filter(x => s.toLowerCase().includes(x)).length + (/\d/.test(s) ? 2 : 0);
    return score(b) - score(a);
  }).slice(0, 3);
  const criteria = keywords.slice(0, 6).map(k => ({
    label: k,
    status: matched.includes(k) ? "Meets" : synonymHits.includes(k) ? "Evidence in other words" : "Unknown"
  }));
  const reason = keywordScore < 35 && evidence >= 65
    ? "Strong evidence written without the exact JD keywords. A keyword screen may bury this profile."
    : keywordScore >= 80 && evidence < 35
      ? "Keyword rich but evidence is thin. Check for keyword stuffing before advancing."
      : adjacent >= 2
        ? "Adjacent background with transferable evidence. Title may not match the JD."
        : "Evidence and keyword signals are broadly aligned.";
  return { name, fileName, resumeText: text.slice(0, 30000), keywordScore, evidenceScore: evidence, uncertaintyScore: uncertainty, matchedKeywords: matched, synonymKeywords: synonymHits, evidenceQuotes: quotes, criteria, reason };
}

function learnedModel() {
  const outcomes = state.outcomes.filter(o => o.features);
  if (outcomes.length < 4 || !outcomes.some(o => o.good) || !outcomes.some(o => !o.good)) return null;
  const X = outcomes.map(o => [1, (o.features.evidence||0)/100, (o.features.keyword||0)/100, (o.features.uncertainty||0)/100]);
  const y = outcomes.map(o => o.good ? 1 : 0);
  let w = [0, 0.4, 0.1, 0.2];
  const sigmoid = z => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  for (let epoch = 0; epoch < 900; epoch++) {
    const grad = [0,0,0,0];
    X.forEach((x,i) => {
      const pred = sigmoid(w.reduce((sum,wi,j)=>sum+wi*x[j],0));
      x.forEach((xj,j)=>{ grad[j] += (pred-y[i])*xj; });
    });
    w = w.map((wi,j)=> wi - 0.35 * (grad[j]/X.length + (j===0?0:0.01*wi)));
  }
  const predict = features => sigmoid(w[0] + w[1]*(features.evidence||0)/100 + w[2]*(features.keyword||0)/100 + w[3]*(features.uncertainty||0)/100);
  const correct = outcomes.filter((o,i)=>(predict(o.features)>=0.5?1:0)===y[i]).length;
  const rate = type => {
    const rows = outcomes.filter(o => o.type === type);
    return rows.length ? Math.round(100 * rows.filter(o=>o.good).length / rows.length) : null;
  };
  return { weights: { bias:w[0], evidence:w[1], keyword:w[2], uncertainty:w[3] }, predict, accuracy: Math.round(100*correct/outcomes.length), explorationRate: rate("exploration"), usualRate: rate("usual"), count: outcomes.length, algorithm: "Logistic regression trained in browser by gradient descent" };
}
function enrich(candidate) {
  const model = state.currentJob?.learningPaused ? null : learnedModel();
  let boost = 0, chance = null;
  if (model) {
    chance = Math.max(5, Math.min(95, Math.round(100 * model.predict({ evidence:candidate.evidenceScore, keyword:candidate.keywordScore, uncertainty:candidate.uncertaintyScore }))));
    boost = Math.max(-10, Math.min(10, Math.round((chance - 50) / 5)));
  }
  const weakEvidencePenalty = candidate.evidenceScore < 35 ? 25 : candidate.evidenceScore < 50 ? 10 : 0;
  const topFit = Math.max(0, Math.round(candidate.evidenceScore * .62 + candidate.keywordScore * .38 + boost - weakEvidencePenalty));
  const explorationScore = Math.round(candidate.evidenceScore * .65 + candidate.uncertaintyScore * .35 - candidate.keywordScore * .12 + boost);
  const wish = (state.wishlist||[]).find(w => wishlistMatchesCandidate(w, candidate));
  return { ...candidate, learnedBoost: boost, learnedChance: chance, topFit, explorationScore: explorationScore + (wish ? 18 : 0), previouslyWishlisted: !!wish, wishlistedBy: wish?.addedByRole || "", wishlistNote: wish?.note || "" };
}
function normKey(v="") { return String(v).toLowerCase().replace(/https?:\/\/(www\.)?linkedin\.com\/in\//,"").replace(/[^a-z0-9@.]/g,""); }
function wishlistMatchesCandidate(w,c) {
  const text = normKey((c.name||"")+" "+(c.resumeText||""));
  const keys = [w.name,w.linkedinUrl,w.email].map(normKey).filter(x=>x.length>=4);
  return keys.some(k=>text.includes(k));
}
function allocations() {
  const job = state.currentJob;
  if (!job) return { normal: [], exploration: [], rest: [], all: [] };
  const all = state.candidates.map(enrich);
  const slots = Math.max(1, Number(job.slots || 6));
  const share = Math.max(0, Math.min(50, Number(job.explorationShare || 15))) / 100;
  let explorationCount = Math.round(slots * share);
  if (all.length >= 2 && share > 0) explorationCount = Math.max(1, explorationCount);
  explorationCount = Math.min(explorationCount, Math.max(0, slots - 1), Math.max(0, all.length - 1));
  const explorationPool = all.filter(c => (c.previouslyWishlisted || (c.evidenceScore >= Number(job.evidenceBar || 55) && c.uncertaintyScore >= 55)) && c.keywordScore < 80)
    .sort((a,b) => b.explorationScore - a.explorationScore);
  const exploration = explorationPool.slice(0, explorationCount);
  const explorationIds = new Set(exploration.map(c => c.id));
  const normalCount = Math.min(Math.max(0, slots - exploration.length), Math.max(0, all.length - exploration.length));
  const normal = [...all].filter(c => !explorationIds.has(c.id)).sort((a,b) => b.topFit - a.topFit).slice(0, normalCount);
  const picked = new Set([...normal, ...exploration].map(c => c.id));
  const rest = all.filter(c => !picked.has(c.id)).sort((a,b) => b.topFit - a.topFit);
  return { normal, exploration, rest, all };
}
function candidateType(id) {
  const a = allocations();
  if (a.exploration.some(c => c.id === id)) return "exploration";
  if (a.normal.some(c => c.id === id)) return "usual";
  return "usual";
}

async function loadProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return snap.data();
  const profile = { email: user.email.toLowerCase(), name: user.displayName || user.email.split("@")[0], role: state.selectedRole, createdAt: serverTimestamp() };
  await setDoc(ref, profile);
  return profile;
}
async function loadJobs() {
  const q = query(collection(db, "jobs"), where("ownerUid", "==", state.user.uid));
  const snap = await getDocs(q);
  state.jobs = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
}
async function loadJobData() {
  if (!state.currentJob) return;
  const jobId = state.currentJob.id;
  const load = async (name) => {
    const snap = await getDocs(query(collection(db, name), where("ownerUid", "==", state.user.uid), where("jobId", "==", jobId)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  };
  [state.candidates, state.requests, state.outcomes] = await Promise.all([load("candidates"), load("departmentRequests"), load("outcomes")]);
  try {
    const ownWish = await getDocs(query(collection(db,"wishlistProfiles"), where("ownerUid","==",state.user.uid), where("jobId","==",jobId)));
    const deptWish = await getDocs(query(collection(db,"wishlistProfiles"), where("hrEmail","==",emailOf()), where("jobTitle","==",state.currentJob.title)));
    const map = new Map(); [...ownWish.docs,...deptWish.docs].forEach(d=>map.set(d.id,{id:d.id,...d.data()})); state.wishlist=[...map.values()];
  } catch(e) { state.wishlist=[]; }
  const shareSnap = await getDocs(query(collection(db, "profileShares"), where("fromUid", "==", state.user.uid), where("jobId", "==", jobId)));
  state.shares = shareSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  state.candidates.sort((a,b) => (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
}
async function loadDeptInbox() {
  const snap = await getDocs(query(collection(db, "profileShares"), where("toEmail", "==", emailOf())));
  state.shares = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  try { const [mine,shared]=await Promise.all([getDocs(query(collection(db,"wishlistProfiles"), where("addedByEmail","==",emailOf()))),getDocs(query(collection(db,"wishlistProfiles"), where("deptHeadEmail","==",emailOf())))]); const map=new Map(); [...mine.docs,...shared.docs].forEach(d=>map.set(d.id,{id:d.id,...d.data()})); state.wishlist=[...map.values()]; } catch(e){ state.wishlist=[]; }
}

function shell(content) {
  const user = state.user;
  return `<header class="topbar"><div class="topin">
    <div><div class="logo">Explora<span>.</span></div><div class="tag">Skills over pedigree, before the invite.</div></div>
    ${user ? `<div class="row"><span class="chip">${esc(roleLabel(state.profile?.role))}</span><span class="small muted">${esc(user.email)}</span><button class="btn secondary" data-action="signout">Sign out</button></div>` : ""}
  </div></header><main class="wrap">${content}</main>${chatWidget()}${state.modal || ""}`;
}

function chatWidget() {
  if (!state.user) return "";
  const messages = state.chatMessages.map(m=>`<div class="chatmsg ${m.role}">${esc(m.text)}</div>`).join("");
  return `<div class="chatwrap">
    ${state.chatOpen ? `<section class="chatpanel"><div class="between"><div><b>Explora AI</b><div class="small muted">Gemini free tier via Firebase AI Logic. Human decides.</div></div><button class="btn secondary" data-action="togglechat">Close</button></div>
    <div class="chatlog">${messages}${state.chatBusy?`<div class="chatmsg assistant">Thinking…</div>`:""}</div>
    <form id="chatForm"><textarea name="message" required placeholder="Why did Strong No Keywords surface?"></textarea><button class="btn" style="width:100%;margin-top:8px" ${state.chatBusy?"disabled":""}>Ask Explora AI</button></form>
    <p class="small muted">Uses current job and candidate scores as context. Fake resumes only for testing. If free quota ends, Explora falls back to transparent local explanation.</p></section>` : ""}
    <button class="chatfab" data-action="togglechat">Ask AI</button>
  </div>`;
}
function localChatAnswer(question) {
  const q = question.toLowerCase();
  const alloc = state.currentJob ? allocations() : { normal:[], exploration:[], all:[] };
  const topExploration = alloc.exploration[0];
  if (q.includes("exploration") || q.includes("surface") || q.includes("why")) {
    return topExploration ? `${topExploration.name} surfaced in Exploration because evidence is ${topExploration.evidenceScore}, uncertainty is ${topExploration.uncertaintyScore}, and keyword match is only ${topExploration.keywordScore}. Explora reserves slots for strong evidence written in different words, then a human approves.` : "Exploration reserves ten to fifteen percent of slots for candidates above the evidence bar whose exact keyword match is low but related evidence is strong. Upload resumes to see who surfaces.";
  }
  if (q.includes("stuff") || q.includes("keyword")) return "Keyword score is literal. Evidence score rewards action words, metrics, production work, experience and related skills in other words. A stuffing guard caps evidence when keywords are high but metrics and action words are thin.";
  if (q.includes("learn") || q.includes("machine") || q.includes("model")) return "Explora trains logistic regression in the browser from recorded outcomes. It uses evidence, keyword and uncertainty features, activates after four outcomes with good and poor results, and only nudges ranking. Human approval stays.";
  if (q.includes("department") || q.includes("dept")) return "Send the exploration profile to the department head with one clear ask: please test this candidate for the missing keyword area and share Test them, Need more info, or Not suitable with feedback.";
  return "I can explain candidate scores, exploration picks, keyword stuffing, outcome learning, and department head review. Ask about a candidate or this job.";
}
async function askExploraAI(question) {
  const job = state.currentJob;
  const alloc = job ? allocations() : { normal:[], exploration:[], all:[] };
  const context = job ? {
    job: { title:job.title, department:job.department, jd:(job.jd||"").slice(0,2500), keywords:job.keywords, slots:job.slots, explorationShare:job.explorationShare, evidenceBar:job.evidenceBar },
    normal: alloc.normal.map(c=>({name:c.name,keyword:c.keywordScore,evidence:c.evidenceScore,uncertainty:c.uncertaintyScore,rank:c.topFit,reason:c.reason,quotes:c.evidenceQuotes})),
    exploration: alloc.exploration.map(c=>({name:c.name,keyword:c.keywordScore,evidence:c.evidenceScore,uncertainty:c.uncertaintyScore,rank:c.explorationScore,reason:c.reason,quotes:c.evidenceQuotes})),
    candidates: alloc.all.map(c=>({name:c.name,keyword:c.keywordScore,evidence:c.evidenceScore,uncertainty:c.uncertaintyScore,reason:c.reason}))
  } : { role: state.profile?.role, jobs: state.jobs.map(j=>j.title) };
  if (!aiModel) return localChatAnswer(question) + "\n\nGemini is not enabled yet in Firebase AI Logic, so this answer came from Explora local explanation.";
  const prompt = `You are Explora AI, a hiring assistant inside Explora. Answer clearly and briefly. Human recruiter decides. Never claim Greenhouse integration is built. Never auto reject. Explora facts: keyword score is literal; evidence score rewards action, metrics, production work, experience and related skills in other words; uncertainty flags strong profiles keyword screens may bury; exploration reserves slots above evidence bar; actual machine learning is logistic regression trained in browser by gradient descent from recorded outcomes after four outcomes with good and poor results, nudging ranking only. Do not say Explora has no ML. Use context below for candidate facts. If candidate context is missing, say no job or candidates are loaded and ask HR to open a job or upload resumes, while still explaining Explora mechanism.\n\nContext JSON:\n${JSON.stringify(context).slice(0,12000)}\n\nQuestion: ${question}`;
  try {
    if (appCheck) await getToken(appCheck, true);
    const result = await aiModel.generateContent(prompt);
    return result.response.text().trim() || localChatAnswer(question);
  } catch (e) {
    return localChatAnswer(question) + "\n\nGemini free tier did not respond, possibly AI Logic not enabled or quota reached, so Explora used local explanation. Error: " + (e.message || "unknown");
  }
}

function setupScreen() {
  return shell(`<section class="hero"><div>
    <span class="chip amber">Firebase config needed</span>
    <h1>Explora is ready for your free Firebase project.</h1>
    <p>Paste your public Firebase web config into <b>firebase-config.js</b>, enable Email/Password and Google sign-in, create Firestore, publish the included rules, then deploy this folder to Firebase Hosting.</p>
    <p>One public link. Same app for HR and Department Head. Proper free database and API. No demo profiles are included.</p>
  </div><div class="card"><h2>Setup checklist</h2><ol>
    <li>Create Firebase project on Spark free plan.</li><li>Add a Web app and copy its public config.</li>
    <li>Enable Authentication: Email/Password and Google.</li><li>Create Firestore database.</li><li>Publish <b>firestore.rules</b>.</li><li>Deploy with Firebase Hosting.</li>
  </ol><p class="muted small">Full exact steps are in README.md in this package.</p></div></section>`);
}
function loginScreen() {
  return shell(`<section class="hero"><div>
    <span class="chip">Exploration Slot, as a working app</span>
    <h1>Do not let keywords bury strong people.</h1>
    <p>HR uploads resumes for a job. Explora keeps the normal shortlist, then reserves exploration slots for strong candidates written in different words. Department Heads review profiles sent to them and give a verdict. Outcomes teach Explora what actually worked.</p>
    <div class="row"><span class="chip green">Free Firebase Spark</span><span class="chip">Multiple accounts</span><span class="chip amber">Human decides</span></div>
  </div><div class="card">
    <h2>${state.authMode === "signin" ? "Sign in" : "Create account"}</h2>
    <p class="muted small">I am signing in as</p>
    <div class="rolegrid">
      <button class="role ${state.selectedRole === "hr" ? "active" : ""}" data-action="role" data-role="hr"><b>HR</b><br><span class="muted small">Jobs, uploads, shortlists</span></button>
      <button class="role ${state.selectedRole === "dept" ? "active" : ""}" data-action="role" data-role="dept"><b>Department Head</b><br><span class="muted small">Profiles sent for testing</span></button>
    </div>
    <form id="authForm">
      <label>Email</label><input name="email" type="email" required autocomplete="email" placeholder="you@gmail.com">
      <label>Password for Explora</label><input name="password" type="password" required minlength="6" autocomplete="current-password" placeholder="Choose an Explora password">
      <p class="muted small">Do not enter your Gmail password. This is Firebase email sign-in for Explora.</p>
      <button class="btn" style="width:100%" ${state.busy ? "disabled" : ""}>${state.authMode === "signin" ? "Sign in" : "Create account"}</button>
    </form>
    <button class="btn secondary" style="width:100%;margin-top:10px" data-action="google">Continue with Google</button>
    <p class="small muted" style="text-align:center">${state.authMode === "signin" ? "New here?" : "Already have an account?"}
      <button class="btn ghost" data-action="authmode">${state.authMode === "signin" ? "Create account" : "Sign in"}</button></p>
  </div></section>`);
}
function jobsScreen() {
  const cards = state.jobs.map(job => `<article class="card">
    <div class="between"><div><span class="chip">${esc(job.status || "Open")}</span><h2>${esc(job.title)}</h2>
    <p class="muted">${esc(job.department || "")}${job.location ? " · " + esc(job.location) : ""}</p></div></div>
    <p class="small muted">Dept head: ${esc(job.deptHeadEmail || "Not set")}</p>
    <p class="small">${esc((job.jd || "").slice(0, 180))}${(job.jd || "").length > 180 ? "…" : ""}</p>
    <div class="row"><button class="btn" data-action="openjob" data-id="${job.id}">Open job</button>
    <button class="btn secondary" data-action="duplicatejob" data-id="${job.id}">Duplicate</button>
    <button class="btn danger" data-action="deletejob" data-id="${job.id}">Delete job</button></div>
  </article>`).join("");
  return shell(`<div class="between"><div><h1>Jobs</h1><p class="muted">One card per role. This month never mixes with last month.</p></div>
    <button class="btn" data-action="newjob">+ New job</button></div>
    ${state.jobs.length ? `<section class="grid">${cards}</section>` : `<section class="card empty"><h2>No jobs yet</h2><p>Create your first job, paste the JD and keywords, then upload resumes.</p><button class="btn" data-action="newjob">Create job</button></section>`}
    ${futureCard()}`);
}
function futureCard() {
  return `<section class="card future" style="margin-top:20px"><span class="chip grey">Future development · To be implemented</span>
  <h2>Future prospects</h2><p>In future, it would be nice to connect Explora to an ATS like Greenhouse. We have not built that connection.</p>
  <div class="row"><button class="btn secondary" disabled>Greenhouse · Proposal · Not connected</button><span class="chip grey">Company SSO later</span><span class="chip grey">Email notifications later</span></div></section>`;
}

function candidateCard(c, type) {
  const shares = state.shares.filter(s => s.candidateId === c.id);
  const awaiting = shares.some(s => s.status === "awaiting");
  const outcome = state.outcomes.some(o => o.candidateId === c.id);
  return `<article class="card candidate">
    <div class="between"><div><span class="chip ${type === "exploration" ? "amber" : ""}">${type === "exploration" ? "Exploration profile" : "Usual screening"}</span>
    ${c.learnedChance !== null ? `<span class="chip green">Learned ${c.learnedChance}% ${c.learnedBoost >= 0 ? "+" : ""}${c.learnedBoost}</span>` : ""}${c.previouslyWishlisted ? `<span class="chip green">Previously wishlisted${c.wishlistedBy ? " by "+esc(c.wishlistedBy) : ""} · Strong match</span>` : ""}
    <h3>${esc(c.name)}</h3><div class="muted small">${esc(c.fileName || "Pasted resume")}</div></div></div>
    <div class="scoregrid">
      <div class="score"><b>${c.keywordScore}</b><span>Keyword</span></div>
      <div class="score"><b>${c.evidenceScore}</b><span>Evidence</span></div>
      <div class="score"><b>${c.uncertaintyScore}</b><span>Uncertainty</span></div>
      <div class="score"><b>${type === "exploration" ? c.explorationScore : c.topFit}</b><span>Rank score</span></div>
    </div>
    <p>${esc(c.reason)}</p>
    ${(c.evidenceQuotes || []).slice(0,2).map(q => `<div class="quote">“${esc(q)}”</div>`).join("")}
    <div class="row">
      <button class="btn secondary" data-action="details" data-id="${c.id}">View evidence</button>
      <button class="btn" data-action="senddept" data-id="${c.id}" data-type="${type}">Send to dept head</button>
      <button class="btn secondary" data-action="outcome" data-id="${c.id}" data-type="${type}">Record outcome</button>
      ${awaiting ? `<span class="chip amber">Awaiting feedback</span>` : ""}${outcome ? `<span class="chip green">Outcome recorded</span>` : ""}
    </div></article>`;
}
function filtered(list, type) {
  let rows = list.map(c => ({ ...c, _type: type || candidateType(c.id) }));
  const q = state.search.trim().toLowerCase();
  if (q) rows = rows.filter(c => JSON.stringify(c).toLowerCase().includes(q));
  if (state.filter === "exploration") rows = rows.filter(c => c._type === "exploration");
  if (state.filter === "usual") rows = rows.filter(c => c._type === "usual");
  if (state.filter === "sent") rows = rows.filter(c => state.shares.some(s => s.candidateId === c.id));
  if (state.filter === "awaiting") rows = rows.filter(c => state.shares.some(s => s.candidateId === c.id && s.status === "awaiting"));
  if (state.filter === "outcome") rows = rows.filter(c => state.outcomes.some(o => o.candidateId === c.id));
  if (state.sort === "evidence") rows.sort((a,b)=>b.evidenceScore-a.evidenceScore);
  if (state.sort === "keyword") rows.sort((a,b)=>b.keywordScore-a.keywordScore);
  if (state.sort === "uncertainty") rows.sort((a,b)=>b.uncertaintyScore-a.uncertaintyScore);
  return rows;
}
function searchFilters() {
  const filters = [["all","All"],["exploration","Exploration picks"],["usual","Usual top-fit"],["sent","Sent to dept head"],["awaiting","Awaiting feedback"],["outcome","Outcome recorded"]];
  return `<div class="between"><input class="search" id="searchBox" placeholder="Search name, skill, evidence…" value="${esc(state.search)}">
  <select id="sortBox" style="width:auto"><option value="rank">Sort: Rank</option><option value="evidence">Evidence</option><option value="keyword">Keyword</option><option value="uncertainty">Uncertainty</option></select></div>
  <div class="filters">${filters.map(([v,l]) => `<button class="filter ${state.filter===v?"active":""}" data-action="filter" data-filter="${v}">${l}</button>`).join("")}</div>`;
}
function jobScreen() {
  const job = state.currentJob, a = allocations();
  const tabs = [["upload","Upload"],["normal","Normal Shortlist"],["exploration","Exploration Shortlist"],["candidates","Candidates"],["feed","Sourcing Feed"],["department","Department"],["learning","Learning"],["details","Job details"],["future","Future"]];
  let body = "";
  if (state.tab === "upload") body = `<section class="card"><h2>Upload resumes</h2>
    <p class="muted">Upload fake test resumes for presentation, or real resumes only where you have the right to process them. TXT, MD, PDF and DOCX are parsed in the browser. Paste also works.</p>
    <label>Resume files</label><input id="resumeFiles" type="file" multiple accept=".txt,.md,.pdf,.docx">
    <label>Or paste one resume</label><input id="pasteName" placeholder="Candidate name">
    <textarea id="pasteResume" placeholder="Paste resume text here"></textarea>
    <div class="row" style="margin-top:14px"><button class="btn" data-action="analyze" ${state.busy?"disabled":""}>Analyze resumes</button>
    <span class="muted small">Keyword match is literal. Evidence and uncertainty are scored separately.</span></div></section>`;
  if (state.tab === "normal") {
    const rows = filtered(a.normal, "usual");
    body = `${searchFilters()}<section>${rows.length ? rows.map(c=>candidateCard(c,"usual")).join("") : `<div class="card empty"><h2>No normal shortlist yet</h2><p>Upload resumes in this job first.</p></div>`}</section>`;
  }
  if (state.tab === "exploration") {
    const rows = filtered(a.exploration, "exploration");
    body = `${searchFilters()}<div class="notice" style="margin-bottom:14px">Reserved exploration slots: strong evidence, uncertain keyword fit. Human approval still decides.</div>
    <section>${rows.length ? rows.map(c=>candidateCard(c,"exploration")).join("") : `<div class="card empty"><h2>No exploration picks yet</h2><p>Upload more resumes, or lower the evidence bar in Job details.</p></div>`}</section>`;
  }
  if (state.tab === "candidates") {
    const rows = filtered(a.all);
    body = `${searchFilters()}<p class="muted">${rows.length} candidate(s) in this job. Nobody is auto rejected.</p>
    <section>${rows.length ? rows.map(c=>candidateCard(c,c._type)).join("") : `<div class="card empty"><h2>No candidates yet</h2><p>Only resumes you upload in this job will appear.</p></div>`}</section>`;
  }
  if (state.tab === "feed") body = feedTab(job);
  if (state.tab === "department") body = departmentTab(job, a);
  if (state.tab === "learning") body = learningTab(job);
  if (state.tab === "details") body = jobDetailsTab(job);
  if (state.tab === "future") body = futureCard();
  return shell(`<button class="btn ghost" data-action="backjobs">← Jobs</button>
    <div class="between"><div><h1>${esc(job.title)}</h1><p class="muted">${esc(job.department || "")} · Dept head ${esc(job.deptHeadEmail || "not set")} · ${state.candidates.length} resumes</p></div>
    <button class="btn danger" data-action="deletejob" data-id="${job.id}">Delete job</button></div>
    ${a.all.some(c=>c.previouslyWishlisted) ? `<div class="success" style="margin:12px 0"><b>Notification:</b> Previously wishlisted candidate applied to ${esc(job.title)}: ${a.all.filter(c=>c.previouslyWishlisted).map(c=>esc(c.name)).join(", ")}. Strong match, review before keyword rejection.</div>` : ""}
    <nav class="tabs">${tabs.map(([v,l]) => `<button class="tab ${state.tab===v?"active":""} ${v==="future"?"grey":""}" data-action="tab" data-tab="${v}">${l}${v==="future"?" · Soon":""}</button>`).join("")}</nav>
    ${body}`);
}

function feedTab(job) {
  const mockProfiles = [
    {name:"Anitha Raj",headline:"Distributed systems builder",time:"2h",post:"Shipped a queue redesign today. Production traffic now handles 2 million daily orders, latency down 38 percent. Caching and event pipelines did the heavy lifting.",tags:"Relevant to "+job.title+" · Adjacent stack · Strong evidence"},
    {name:"Imran Sheikh",headline:"Systems builder · Internal tools",time:"5h",post:"Built an internal platform now used by 400 staff. Automated reporting saved the team 20 hours every week.",tags:"Relevant to "+job.title+" · Non traditional title"},
    {name:"Kavya Reddy",headline:"Data engineer · Streaming reliability",time:"1d",post:"Incident review done. New monitoring caught pipeline failures before customers noticed. Reliability is a product feature.",tags:"Relevant to "+job.title+" · Adjacent role"},
    {name:"Meera Joseph",headline:"Operations analyst moving into backend",time:"2d",post:"Automated manual reconciliation with scripts and dashboards. Learning distributed systems by rebuilding our workflow service.",tags:"Career switch · Transferable evidence"}
  ];
  const initials = n => n.split(" ").map(x=>x[0]).join("").slice(0,2).toUpperCase();
  const mockCards = mockProfiles.map((m,i)=>`<article class="card candidate" style="border-radius:12px;padding:0;overflow:hidden">
    <div style="display:flex;gap:12px;align-items:center;padding:14px 16px 8px"><div style="width:52px;height:52px;border-radius:50%;background:#0a66c2;color:white;display:flex;align-items:center;justify-content:center;font-weight:800">${initials(m.name)}</div>
    <div><b>${m.name}</b><div class="small muted">${m.headline}</div><div class="small muted">${m.time} · Mock post · Not real LinkedIn data</div></div></div>
    <div style="padding:4px 16px 12px"><p>${m.post}</p><p class="small muted">${m.tags}</p></div>
    <div style="display:flex;gap:8px;border-top:1px solid #e5e7eb;padding:10px 16px;flex-wrap:wrap">
    <button class="btn" data-action="mockwish" data-index="${i}">♡ Like and wishlist</button>
    <button class="btn secondary" disabled>Comment · Future</button><button class="btn secondary" disabled>View profile · Future</button></div></article>`).join("");
  const cards = state.wishlist.map(w=>`<article class="card candidate">
    <span class="chip ${w.liked ? "green" : "amber"}">${w.liked ? "Wishlisted" : "In feed"}</span>
    <span class="chip">Added by ${esc(w.addedByRole || "HR")}</span>
    <h3>${esc(w.name)}</h3><p class="muted">${esc(w.headline || "")}</p>
    <p>${esc(w.note || "")}</p><p class="small muted">${esc(w.skills || "")}</p>
    ${w.linkedinUrl ? `<p><a href="${esc(w.linkedinUrl)}" target="_blank" rel="noopener">Open LinkedIn profile</a></p>` : ""}
    <div class="row"><button class="btn" data-action="togglewish" data-id="${w.id}">${w.liked ? "Remove wishlist" : "Like and wishlist"}</button>
    <button class="btn danger" data-action="deletewish" data-id="${w.id}">Delete</button></div>
    <p class="small muted">If this person later applies to ${esc(job.title)}, Explora flags Previously wishlisted and protects them in Exploration review.</p></article>`).join("");
  return `<section class="card future" style="padding:0;overflow:hidden"><div style="background:#0a66c2;color:white;padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><b style="font-size:22px">in</b><input disabled value="Search people relevant to ${esc(job.title)}" style="flex:1;min-width:180px"><button class="btn secondary" disabled>Sign in with LinkedIn · Future</button></div>
  <div style="padding:14px 16px"><span class="chip grey">Future ambition · Mock UI · Not real LinkedIn data</span><h2>${esc(job.title)} Sourcing Feed</h2>
  <p class="muted">Mimics future LinkedIn integration for this job card only. Scroll posts from potential candidates doing relevant work, Like and wishlist while scrolling. Liked people appear in department head panel too, department likes appear here. Later, if a liked candidate applies when opening comes, Explora shows Previously wishlisted notification badge on candidate card.</p>
  <div class="row"><span class="chip">Job specific feed</span><span class="chip green">Shared HR and Department wishlist</span><span class="chip amber">Application match notification</span></div></div>
  <section style="padding:0 16px 16px;display:flex;flex-direction:column;gap:14px">${mockCards}</section></section>
  <section class="card" style="margin-top:16px"><h2>Sourcing Feed for ${esc(job.title)}</h2>
  <p class="muted">Open LinkedIn people search for this job, sign in on LinkedIn, scroll relevant people there, then paste profile link here and wishlist. HR and department head wishlist appear in both feeds. LinkedIn blocks embedding its logged in feed inside other apps, so Explora launches the right LinkedIn search instead of scraping it.</p>
  <div class="row"><a class="btn" target="_blank" rel="noopener" href="https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(job.title+" "+(job.keywords||[]).slice(0,5).join(" "))}">Open LinkedIn people search for ${esc(job.title)}</a>
  <a class="btn secondary" target="_blank" rel="noopener" href="https://www.linkedin.com/feed/">Open LinkedIn feed</a></div>
  <form id="wishlistForm"><label>Name</label><input name="name" required placeholder="Candidate name">
  <label>Headline</label><input name="headline" placeholder="Backend builder, distributed systems">
  <label>LinkedIn profile URL</label><input name="linkedinUrl" type="url" placeholder="https://www.linkedin.com/in/...">
  <label>Email if known</label><input name="email" type="email">
  <label>Skills or work you noticed</label><textarea name="skills" placeholder="Built payment queues, caching, production systems"></textarea>
  <label>Why wishlist</label><textarea name="note" placeholder="Strong work, title different, keywords may bury later"></textarea>
  <button class="btn" style="margin-top:12px">Add to feed and wishlist</button></form></section>
  <section style="margin-top:16px">${cards || `<div class="card empty"><h2>Feed empty</h2><p>Add first profile you spotted.</p></div>`}</section>`;
}

function departmentTab(job, a) {
  const summary = `Normal shortlist: ${a.normal.map(c=>c.name).join(", ") || "none"}. Exploration shortlist: ${a.exploration.map(c=>c.name).join(", ") || "none"}.`;
  const rows = state.requests.map(r => `<article class="card candidate"><span class="chip ${r.status==="replied"?"green":"amber"}">${esc(r.status)}</span>
    <h3>${esc(r.subject)}</h3><p class="muted small">To ${esc(r.toEmail)} · ${esc(r.type)}</p><p>${esc(r.message)}</p>
    ${r.reply ? `<div class="quote"><b>Department reply:</b> ${esc(r.reply)}</div>` : ""}
    <div class="row"><button class="btn secondary" data-action="copyrequest" data-id="${r.id}">Copy message</button>
    <a class="btn secondary" href="mailto:${encodeURIComponent(r.toEmail)}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.message)}">Open email</a>
    <button class="btn secondary" data-action="markrequest" data-id="${r.id}">Mark sent</button>
    <button class="btn" data-action="replyrequest" data-id="${r.id}">Record reply</button></div></article>`).join("");
  const feedback = state.shares.filter(s=>s.status==="feedback").map(s=>`<div class="quote"><b>${esc(s.candidateSnapshot?.name || "Candidate")}</b> · ${s.type==="exploration"?"Exploration":"Usual"} · ${esc(s.verdict || "")}${s.score?` · Score ${esc(s.score)}`:""}<br>${esc(s.feedback || "")}</div>`).join("");
  return `<section class="card"><h2>Ask the department</h2><p class="muted">Ask for their suggestion before you finalise testing or interviews.</p>
    <form id="deptForm"><label>Department contact email</label><input name="toEmail" type="email" required value="${esc(job.deptHeadEmail || "")}">
    <label>What do you want their suggestion on?</label><select name="type"><option>Review the shortlist</option><option>Confirm must-haves</option><option>Suggest panel or work sample</option><option>Review JD and keywords</option><option>General suggestion</option></select>
    <label>Subject</label><input name="subject" required value="Suggestion requested: ${esc(job.title)} shortlist">
    <label>Message</label><textarea name="message" required>Hello,

We are hiring for ${esc(job.title)}. ${esc(summary)}

Could you please share your suggestion on the shortlist and the work sample we should use for testing? Exploration profiles are strong candidates whose resumes use different words from the JD, so a keyword screen may have buried them.

Thank you.</textarea>
    <button class="btn" style="margin-top:12px">Save department request</button></form></section>
    ${feedback ? `<section class="card" style="margin-top:16px"><h2>Dept head feedback</h2>${feedback}</section>` : ""}
    <section style="margin-top:16px">${rows || `<div class="card empty">No department requests yet.</div>`}</section>`;
}
function learningTab(job) {
  const model = learnedModel();
  const rows = state.outcomes;
  return `<section class="card"><div class="between"><div><h2>Outcome learning</h2>
    <p class="muted">Actual machine learning: logistic regression trains in the browser by gradient descent from outcomes stored in Firestore. Features are evidence, keyword and uncertainty. It nudges ranking only. HR and dept head still decide.</p></div>
    <button class="btn secondary" data-action="togglelearning">${job.learningPaused ? "Resume learning" : "Pause learning"}</button></div>
    ${model ? `<div class="kpis">
      <div class="card kpi"><span class="muted">Outcomes trained</span><b>${model.count}</b></div>
      <div class="card kpi"><span class="muted">Exploration success</span><b>${model.explorationRate ?? "—"}%</b></div>
      <div class="card kpi"><span class="muted">Usual success</span><b>${model.usualRate ?? "—"}%</b></div>
    </div><p><b>${esc(model.algorithm)}</b>. Training accuracy ${model.accuracy}%. Weights: evidence ${model.weights.evidence.toFixed(2)}, keyword ${model.weights.keyword.toFixed(2)}, uncertainty ${model.weights.uncertainty.toFixed(2)}.</p>`
    : `<div class="notice">Model is untrained until at least 4 outcomes are recorded, with both good and poor results. Record outcomes from candidate cards or dept head verdicts.</div>`}
    <h3>Recorded outcomes</h3>${rows.length ? rows.map(o=>`<div class="quote"><b>${esc(o.candidateName || "Candidate")}</b> · ${esc(o.type)} · ${o.good ? "Good outcome" : "Poor outcome"}${o.score?` · Score ${esc(o.score)}`:""} · ${esc(o.source || "")}</div>`).join("") : `<p class="muted">No outcomes yet.</p>`}
  </section>`;
}
function jobDetailsTab(job) {
  return `<section class="card"><h2>Job details</h2><form id="jobForm">
    <label>Job title</label><input name="title" required value="${esc(job.title)}">
    <label>Department</label><input name="department" value="${esc(job.department || "")}">
    <label>Department head email</label><input name="deptHeadEmail" type="email" value="${esc(job.deptHeadEmail || "")}">
    <label>Location</label><input name="location" value="${esc(job.location || "")}">
    <label>Status</label><select name="status"><option ${job.status==="Open"?"selected":""}>Open</option><option ${job.status==="Closed"?"selected":""}>Closed</option><option ${job.status==="Archived"?"selected":""}>Archived</option></select>
    <label>Job description</label><textarea name="jd" required>${esc(job.jd || "")}</textarea>
    <label>JD keywords, comma separated</label><textarea name="keywordsText">${esc((job.keywords || []).join(", "))}</textarea>
    <div class="grid"><div><label>Shortlist slots</label><input name="slots" type="number" min="1" max="50" value="${esc(job.slots || 6)}"></div>
    <div><label>Exploration share %</label><input name="explorationShare" type="number" min="0" max="50" value="${esc(job.explorationShare || 15)}"></div>
    <div><label>Evidence bar</label><input name="evidenceBar" type="number" min="0" max="100" value="${esc(job.evidenceBar || 55)}"></div></div>
    <button class="btn" style="margin-top:14px">Save job</button></form></section>`;
}
function deptScreen() {
  const rows = state.shares.map(s => {
    const c = s.candidateSnapshot || {};
    return `<article class="card candidate"><span class="chip ${s.type==="exploration"?"amber":""}">${s.type==="exploration"?"Exploration profile":"Usual screening"}</span>
    <span class="chip ${s.status==="feedback"?"green":"amber"}">${esc(s.status)}</span>
    <h2>${esc(c.name || "Candidate")}</h2><p class="muted">${esc(s.jobTitle || "")} · Sent by ${esc(s.fromEmail || "")}</p>
    <div class="scoregrid"><div class="score"><b>${c.keywordScore ?? "—"}</b><span>Keyword</span></div>
    <div class="score"><b>${c.evidenceScore ?? "—"}</b><span>Evidence</span></div>
    <div class="score"><b>${c.uncertaintyScore ?? "—"}</b><span>Uncertainty</span></div>
    <div class="score"><b>${c.learnedChance ?? "—"}</b><span>Learned %</span></div></div>
    <p>${esc(c.reason || "")}</p>${(c.evidenceQuotes||[]).map(q=>`<div class="quote">“${esc(q)}”</div>`).join("")}
    <details><summary><b>View resume text</b></summary><pre style="white-space:pre-wrap">${esc(c.resumeText || "")}</pre></details>
    ${s.status === "feedback" ? `<div class="success"><b>Your verdict:</b> ${esc(s.verdict)}${s.score?` · Score ${esc(s.score)}`:""}<br>${esc(s.feedback || "")}</div>`
    : `<form class="verdictForm" data-id="${s.id}"><label>Verdict</label><select name="verdict"><option>Test them</option><option>Need more info</option><option>Not suitable</option></select>
      <label>Work sample score, optional</label><input name="score" type="number" min="0" max="100">
      <label>Feedback</label><textarea name="feedback" placeholder="What should HR know?"></textarea>
      <button class="btn" style="margin-top:10px">Send verdict to HR</button></form>`}
    </article>`;
  }).join("");
  const wishCards = state.wishlist.map(w=>`<div class="quote"><b>${esc(w.name)}</b> · ${esc(w.jobTitle||"")} · ${esc(w.headline||"")}<br>${esc(w.note||"")}</div>`).join("");
  return shell(`<h1>Profiles for you</h1><section class="card"><h2>Sourcing Feed wishlist</h2><p class="muted">Spotted someone strong on LinkedIn? Wishlist here for HR job. No WhatsApp needed. If they later apply, Explora flags match.</p>
  <form id="deptWishlistForm"><label>HR email</label><input name="hrEmail" type="email" required><label>Job title</label><input name="jobTitle" required placeholder="Backend Engineer">
  <label>Name</label><input name="name" required><label>Headline</label><input name="headline"><label>LinkedIn URL</label><input name="linkedinUrl" type="url">
  <label>Skills noticed</label><textarea name="skills"></textarea><label>Why wishlist</label><textarea name="note"></textarea>
  <button class="btn" style="margin-top:12px">Wishlist for HR</button></form>${wishCards}</section><p class="muted">Exploration means strong evidence may have been buried by keywords. Usual screening means normal top-fit shortlist.</p>
  ${rows || `<section class="card empty"><h2>No profiles sent to you yet</h2><p>When HR sends a profile to ${esc(emailOf())}, it will appear here on any device.</p></section>`}
  ${futureCard()}`);
}

function modal(title, body) {
  state.modal = `<div class="modalback"><div class="modal"><div class="between"><h2>${esc(title)}</h2><button class="btn secondary" data-action="closemodal">Close</button></div>${body}</div></div>`;
  render();
}
function newJobModal() {
  modal("New job", `<form id="newJobForm">
    <label>Job title</label><input name="title" required placeholder="Backend Engineer">
    <label>Department</label><input name="department" placeholder="Engineering">
    <label>Department head email</label><input name="deptHeadEmail" type="email" placeholder="depthead@example.com">
    <label>Location</label><input name="location" placeholder="Bengaluru">
    <label>Job description</label><textarea name="jd" required placeholder="Paste the job description"></textarea>
    <label>JD keywords, comma separated</label><textarea name="keywordsText" placeholder="Java, Spring Boot, Microservices, REST API, PostgreSQL, Redis, Kafka, Docker, AWS, System Design"></textarea>
    <div class="grid"><div><label>Shortlist slots</label><input name="slots" type="number" value="6" min="1" max="50"></div>
    <div><label>Exploration share %</label><input name="explorationShare" type="number" value="15" min="0" max="50"></div>
    <div><label>Evidence bar</label><input name="evidenceBar" type="number" value="55" min="0" max="100"></div></div>
    <button class="btn" style="margin-top:14px">Create job</button></form>`);
}
async function extractFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt") || name.endsWith(".md")) return await file.text();
  if (name.endsWith(".docx")) {
    if (!window.mammoth) throw new Error("DOCX parser did not load. Paste the resume text instead.");
    const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value;
  }
  if (name.endsWith(".pdf")) {
    const pdfjs = await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.worker.min.mjs";
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map(item => item.str).join(" ") + "\n";
    }
    if (!text.trim()) throw new Error("No text found in PDF. It may be scanned. Paste the resume text instead.");
    return text;
  }
  throw new Error("Use TXT, MD, PDF or DOCX, or paste resume text.");
}
function candidateName(fileName, text, fallback) {
  if (fallback) return fallback;
  const first = text.split(/\n/).map(x=>x.trim()).find(x => x.length >= 3 && x.length <= 60 && !x.includes("@"));
  return first || fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
}
async function analyze() {
  const job = state.currentJob;
  const files = [...(document.getElementById("resumeFiles")?.files || [])];
  const paste = document.getElementById("pasteResume")?.value.trim();
  const pasteName = document.getElementById("pasteName")?.value.trim();
  if (!files.length && !paste) return toast("Choose resume files or paste one resume.");
  busy(true);
  try {
    const items = [];
    for (const file of files) items.push({ fileName: file.name, text: await extractFile(file), fallback: "" });
    if (paste) items.push({ fileName: "Pasted resume", text: paste, fallback: pasteName });
    for (const item of items) {
      const name = candidateName(item.fileName, item.text, item.fallback);
      const scored = scoreResume(job, name, item.fileName, item.text);
      const existing = state.candidates.find(c => c.fileName === item.fileName && c.name === name);
      const data = { ...scored, ownerUid: state.user.uid, jobId: job.id, updatedAt: serverTimestamp() };
      if (existing) await updateDoc(doc(db, "candidates", existing.id), data);
      else await addDoc(collection(db, "candidates"), { ...data, createdAt: serverTimestamp() });
    }
    await loadJobData();
    state.tab = "exploration";
    toast(`${items.length} resume(s) analyzed. Check Exploration Shortlist.`);
  } catch (e) { toast(e.message || "Could not analyze resumes."); }
  busy(false);
}
async function deleteJob(jobId) {
  const job = state.jobs.find(j => j.id === jobId) || state.currentJob;
  if (!confirm(`Delete job "${job.title}"? Candidates, department requests, sent profiles and outcomes for this job will also be deleted.`)) return;
  busy(true);
  try {
    const batch = writeBatch(db);
    for (const name of ["candidates","departmentRequests","outcomes"]) {
      const snap = await getDocs(query(collection(db,name), where("ownerUid","==",state.user.uid), where("jobId","==",jobId)));
      snap.docs.forEach(d => batch.delete(d.ref));
    }
    const shares = await getDocs(query(collection(db,"profileShares"), where("fromUid","==",state.user.uid), where("jobId","==",jobId)));
    shares.docs.forEach(d => batch.delete(d.ref));
    batch.delete(doc(db,"jobs",jobId));
    await batch.commit();
    state.currentJob = null; state.candidates = []; state.shares = []; state.requests = []; state.outcomes = [];
    await loadJobs(); toast("Job deleted.");
  } catch(e) { toast(e.message || "Could not delete job."); }
  busy(false);
}
async function handleAction(action, el) {
  try {
    if (action === "togglechat") { state.chatOpen = !state.chatOpen; render(); }
    if (action === "role") { state.selectedRole = el.dataset.role; render(); }
    if (action === "authmode") { state.authMode = state.authMode === "signin" ? "create" : "signin"; render(); }
    if (action === "google") {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      state.profile = await loadProfile(result.user);
    }
    if (action === "signout") { await signOut(auth); state.currentJob = null; state.jobs = []; state.candidates = []; state.shares = []; }
    if (action === "newjob") newJobModal();
    if (action === "closemodal") { state.modal = null; render(); }
    if (action === "openjob") {
      state.currentJob = state.jobs.find(j => j.id === el.dataset.id); state.tab = "upload"; state.search = ""; state.filter = "all";
      busy(true); await loadJobData(); busy(false);
    }
    if (action === "backjobs") { state.currentJob = null; await loadJobs(); render(); }
    if (action === "duplicatejob") {
      const job = state.jobs.find(j => j.id === el.dataset.id);
      const { id, createdAt, updatedAt, ...copy } = job;
      await addDoc(collection(db,"jobs"), { ...copy, title: job.title + " copy", ownerUid: state.user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      await loadJobs(); toast("Job duplicated without candidates."); render();
    }
    if (action === "deletejob") await deleteJob(el.dataset.id);
    if (action === "tab") { state.tab = el.dataset.tab; render(); }
    if (action === "filter") { state.filter = el.dataset.filter; render(); }
    if (action === "analyze") await analyze();
    if (action === "details") {
      const c = allocations().all.find(x => x.id === el.dataset.id);
      modal(c.name, `<p>${esc(c.reason)}</p><div class="scoregrid">
        <div class="score"><b>${c.keywordScore}</b><span>Keyword</span></div><div class="score"><b>${c.evidenceScore}</b><span>Evidence</span></div>
        <div class="score"><b>${c.uncertaintyScore}</b><span>Uncertainty</span></div><div class="score"><b>${c.learnedChance ?? "—"}</b><span>Learned %</span></div></div>
        <h3>Criteria</h3>${(c.criteria||[]).map(x=>`<div class="quote"><b>${esc(x.label)}</b> · ${esc(x.status)}</div>`).join("")}
        <h3>Cited evidence</h3>${(c.evidenceQuotes||[]).map(q=>`<div class="quote">“${esc(q)}”</div>`).join("")}
        <details><summary><b>Resume text</b></summary><pre style="white-space:pre-wrap">${esc(c.resumeText)}</pre></details>`);
    }
    if (action === "senddept") {
      const c = allocations().all.find(x => x.id === el.dataset.id);
      modal("Send profile to dept head", `<form id="sendDeptForm" data-id="${c.id}" data-type="${el.dataset.type}">
        <p><b>${esc(c.name)}</b> · ${el.dataset.type === "exploration" ? "Exploration profile" : "Usual screening"}</p>
        <label>Department head email</label><input name="toEmail" type="email" required value="${esc(state.currentJob.deptHeadEmail || "")}">
        <label>Note</label><textarea name="note" placeholder="Please test this candidate and share your verdict."></textarea>
        <button class="btn" style="margin-top:12px">Send profile</button>
        <p class="muted small">The dept head signs in to this same Explora link, chooses Department Head, and uses this email.</p></form>`);
    }
    if (action === "outcome") {
      const c = allocations().all.find(x => x.id === el.dataset.id);
      modal("Record outcome", `<form id="outcomeForm" data-id="${c.id}" data-type="${el.dataset.type}">
        <p><b>${esc(c.name)}</b> · ${esc(el.dataset.type)}</p>
        <label>Outcome</label><select name="good"><option value="true">Good outcome</option><option value="false">Poor outcome</option></select>
        <label>Work sample or interview score, optional</label><input name="score" type="number" min="0" max="100">
        <label>Note</label><textarea name="note"></textarea>
        <button class="btn" style="margin-top:12px">Save outcome and retrain</button></form>`);
    }
    if (action === "copyrequest") {
      const r = state.requests.find(x=>x.id===el.dataset.id);
      await navigator.clipboard.writeText(`Subject: ${r.subject}\n\n${r.message}`); toast("Message copied.");
    }
    if (action === "markrequest") { await updateDoc(doc(db,"departmentRequests",el.dataset.id), { status:"sent", updatedAt:serverTimestamp() }); await loadJobData(); render(); }
    if (action === "replyrequest") {
      const reply = prompt("Paste department reply");
      if (reply) { await updateDoc(doc(db,"departmentRequests",el.dataset.id), { status:"replied", reply, updatedAt:serverTimestamp() }); await loadJobData(); render(); }
    }
    if (action === "mockwish") {
      const mocks=[{name:"Anitha Raj",headline:"Distributed systems builder",skills:"caching event pipelines production queues",note:"Mock future LinkedIn feed wishlist"},{name:"Imran Sheikh",headline:"Systems builder",skills:"internal tools automation platform",note:"Mock future LinkedIn feed wishlist"},{name:"Kavya Reddy",headline:"Data engineer",skills:"streaming reliability event pipelines",note:"Mock future LinkedIn feed wishlist"},{name:"Meera Joseph",headline:"Operations analyst",skills:"automation dashboards workflow service",note:"Mock future LinkedIn feed wishlist"}];
      const m=mocks[Number(el.dataset.index)];
      await addDoc(collection(db,"wishlistProfiles"),{...m,email:"",linkedinUrl:"",ownerUid:state.user.uid,hrEmail:emailOf(),jobId:state.currentJob.id,jobTitle:state.currentJob.title,deptHeadEmail:state.currentJob.deptHeadEmail||"",addedByEmail:emailOf(),addedByRole:"HR",liked:true,mock:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      await loadJobData(); toast("Mock profile wishlisted. Future feed preview."); render();
    }
    if (action === "togglewish") { const w=state.wishlist.find(x=>x.id===el.dataset.id); await updateDoc(doc(db,"wishlistProfiles",w.id),{liked:!w.liked,updatedAt:serverTimestamp()}); await loadJobData(); render(); }
    if (action === "deletewish") { await deleteDoc(doc(db,"wishlistProfiles",el.dataset.id)); await loadJobData(); render(); }
    if (action === "togglelearning") {
      const paused = !state.currentJob.learningPaused;
      await updateDoc(doc(db,"jobs",state.currentJob.id), { learningPaused: paused, updatedAt: serverTimestamp() });
      state.currentJob.learningPaused = paused; render();
    }
  } catch(e) { toast(e.message || "Something went wrong."); }
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-action]");
  if (el) handleAction(el.dataset.action, el);
});
document.addEventListener("input", e => {
  if (e.target.id === "searchBox") { state.search = e.target.value; const pos = e.target.selectionStart; render(); const box=document.getElementById("searchBox"); box?.focus(); box?.setSelectionRange(pos,pos); }
  if (e.target.id === "sortBox") { state.sort = e.target.value; render(); }
});
document.addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, data = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.id === "chatForm") {
      const question = data.message.trim();
      state.chatMessages.push({ role:"user", text:question });
      state.chatBusy = true; render();
      const answer = await askExploraAI(question);
      state.chatMessages.push({ role:"assistant", text:answer });
      state.chatBusy = false; render();
    }
    if (form.id === "authForm") {
      busy(true);
      if (state.authMode === "create") {
        const result = await createUserWithEmailAndPassword(auth, data.email.trim(), data.password);
        state.profile = await loadProfile(result.user);
      } else {
        const result = await signInWithEmailAndPassword(auth, data.email.trim(), data.password);
        state.profile = await loadProfile(result.user);
        if (state.profile.role !== state.selectedRole) {
          await signOut(auth);
          toast(`This account is ${roleLabel(state.profile.role)}. Choose ${roleLabel(state.profile.role)} and sign in again.`);
        }
      }
      busy(false);
    }
    if (form.id === "newJobForm" || form.id === "jobForm") {
      const payload = {
        title: data.title.trim(), department: data.department || "", deptHeadEmail: (data.deptHeadEmail || "").toLowerCase(),
        location: data.location || "", status: data.status || "Open", jd: data.jd, keywords: parseKeywords(data.keywordsText),
        slots: Number(data.slots || 6), explorationShare: Number(data.explorationShare || 15), evidenceBar: Number(data.evidenceBar || 55),
        ownerUid: state.user.uid, updatedAt: serverTimestamp()
      };
      if (form.id === "newJobForm") {
        const ref = await addDoc(collection(db,"jobs"), { ...payload, learningPaused:false, createdAt: serverTimestamp() });
        state.modal = null; await loadJobs();
        state.currentJob = state.jobs.find(j=>j.id===ref.id); state.tab="upload"; await loadJobData();
        toast("Job created. Upload resumes.");
      } else {
        await updateDoc(doc(db,"jobs",state.currentJob.id), payload);
        state.currentJob = { ...state.currentJob, ...payload }; await loadJobs(); toast("Job saved.");
      }
      render();
    }
    if (form.id === "wishlistForm") {
      await addDoc(collection(db,"wishlistProfiles"),{...data,email:(data.email||"").toLowerCase(),ownerUid:state.user.uid,hrEmail:emailOf(),jobId:state.currentJob.id,jobTitle:state.currentJob.title,deptHeadEmail:state.currentJob.deptHeadEmail||"",addedByEmail:emailOf(),addedByRole:"HR",liked:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      await loadJobData(); toast("Wishlisted. Future application will be flagged."); render();
    }
    if (form.id === "deptWishlistForm") {
      await addDoc(collection(db,"wishlistProfiles"),{...data,hrEmail:data.hrEmail.toLowerCase(),ownerUid:"",jobId:"",deptHeadEmail:emailOf(),addedByEmail:emailOf(),addedByRole:"Department Head",liked:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      await loadDeptInbox(); toast("Wishlisted for HR."); render();
    }
    if (form.id === "deptForm") {
      await addDoc(collection(db,"departmentRequests"), { ...data, toEmail:data.toEmail.toLowerCase(), ownerUid:state.user.uid, jobId:state.currentJob.id, status:"draft", reply:"", createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
      await loadJobData(); toast("Department request saved."); render();
    }
    if (form.id === "sendDeptForm") {
      const c = allocations().all.find(x=>x.id===form.dataset.id);
      await addDoc(collection(db,"profileShares"), {
        fromUid: state.user.uid, fromEmail: emailOf(), toEmail: data.toEmail.trim().toLowerCase(),
        jobId: state.currentJob.id, jobTitle: state.currentJob.title, candidateId: c.id, type: form.dataset.type,
        note: data.note || "", status: "awaiting", verdict:"", feedback:"", score:"",
        candidateSnapshot: { name:c.name, fileName:c.fileName, keywordScore:c.keywordScore, evidenceScore:c.evidenceScore, uncertaintyScore:c.uncertaintyScore, learnedChance:c.learnedChance, reason:c.reason, evidenceQuotes:c.evidenceQuotes, criteria:c.criteria, resumeText:c.resumeText },
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      state.modal = null; await loadJobData(); toast("Profile sent to dept head inbox."); render();
    }
    if (form.id === "outcomeForm") {
      const c = allocations().all.find(x=>x.id===form.dataset.id);
      await addDoc(collection(db,"outcomes"), {
        ownerUid: state.user.uid, createdByEmail: emailOf(), jobId: state.currentJob.id, candidateId:c.id, candidateName:c.name,
        type: form.dataset.type, good: data.good === "true", score: data.score || "", note:data.note || "", source:"HR recorded",
        features:{ keyword:c.keywordScore, evidence:c.evidenceScore, uncertainty:c.uncertaintyScore }, createdAt:serverTimestamp()
      });
      state.modal = null; await loadJobData(); state.tab="learning"; toast("Outcome saved. Explora retrained."); render();
    }
    if (form.classList.contains("verdictForm")) {
      const share = state.shares.find(s=>s.id===form.dataset.id);
      await updateDoc(doc(db,"profileShares",share.id), { status:"feedback", verdict:data.verdict, score:data.score||"", feedback:data.feedback||"", updatedAt:serverTimestamp() });
      const c = share.candidateSnapshot || {};
      await addDoc(collection(db,"outcomes"), {
        ownerUid: share.fromUid, createdByEmail: emailOf(), jobId: share.jobId, candidateId: share.candidateId, candidateName:c.name || "Candidate",
        type: share.type, good: data.verdict === "Test them", score:data.score||"", note:data.feedback||"", source:"Dept head verdict",
        features:{ keyword:c.keywordScore||0, evidence:c.evidenceScore||0, uncertainty:c.uncertaintyScore||0 }, createdAt:serverTimestamp()
      });
      await loadDeptInbox(); toast("Verdict sent to HR."); render();
    }
  } catch(err) { toast(err.message || "Something went wrong."); busy(false); }
});
function render() {
  if (!configured) { appEl.innerHTML = setupScreen(); return; }
  if (!state.user) { appEl.innerHTML = loginScreen(); return; }
  if (state.profile?.role === "dept") { appEl.innerHTML = deptScreen(); return; }
  appEl.innerHTML = state.currentJob ? jobScreen() : jobsScreen();
}
if (configured) {
  onAuthStateChanged(auth, async user => {
    state.user = user;
    if (!user) { state.profile = null; render(); return; }
    try {
      state.profile = await loadProfile(user);
      if (state.profile.role === "dept") await loadDeptInbox();
      else await loadJobs();
    } catch(e) { toast(e.message || "Could not load your workspace."); }
    render();
  });
} else render();
