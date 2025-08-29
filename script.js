// Simple content source
const SAMPLE_TEXT = `Reading quickly is a learnable skill. With practice your eyes move smoothly along lines of text, fixating briefly on clusters of words. This trainer uses your webcam to estimate where you are looking and adapts the text as you go. Stay relaxed and keep your head steady for best accuracy.

Speed comes from smooth eye movements and fewer regressions. As your focus travels across a line, each word you pass will glow to mark progress. When you finish a line, the text shifts up immediately to reveal the next line without interruption so you stay in flow.

Training your gaze can feel unusual at first, but improvement happens quickly. Focus on the center of each word cluster instead of each letter. Let your eyes glide toward the right edge and then comfortably jump to the beginning of the next line.

Consistency matters more than intensity. A few minutes a day builds endurance and pace. The progress bar fills with each word you cover, and goals escalate to keep motivation high.

Calm posture, even lighting, and minimal head movement improve tracking. If the pointer seems off, recalibrate from the toolbar. This text continues so that there are plenty of lines to read, allowing you to get into a rhythm as the lines scroll up at the end of each row.`;

// State
let lines = [];
let currentIdx = 0; // index of the current middle line
let wordsReadTotal = 0;
let goal = 10;
let goalIndex = 0;
const PRESET_GOALS = [10, 25, 50, 75, 100];
let isCalibrated = false;
let isValidated = false;

// Word lock state
let lockedWordIndex = -1; // on the middle line
let lastLockTime = 0;
const LOCK_STICK_MS = 120; // minimum time to stick before considering a jump (was 180)
const LOCK_HYSTERESIS_PX = 18; // require this horizontal margin to jump (was 28)
let lineCompleteAt = null; // dwell before shifting after last word
const LINE_COMPLETE_DWELL_MS = 0; // immediate shift on last word

// DOM
const elTop = document.getElementById('line-top');
const elMid = document.getElementById('line-middle');
const elBot = document.getElementById('line-bottom');
const elGaze = document.getElementById('gaze-cursor');
const elProgress = document.getElementById('progress-bar');
const elProgressCount = document.getElementById('progress-count');
const elProgressGoal = document.getElementById('progress-goal');
const elCelebrate = document.getElementById('celebrate-container');
const elLinesWrapper = document.getElementById('lines-wrapper');
const elSourceSelect = document.getElementById('source-select');
const elLoadSource = document.getElementById('load-source');
// const elBody = document.body; // no longer used to hide the OS cursor

// Calibration overlay
const elCalOverlay = document.getElementById('calibration-overlay');
const elCalArea = document.getElementById('calibration-area');
const elSkipCal = document.getElementById('skip-calibration');
const elStartValidation = document.getElementById('start-validation');
const elContinueAnyway = document.getElementById('continue-anyway');
const elRestartCal = document.getElementById('restart-calibration');
const elCalPhase = document.getElementById('calib-phase');
const elCalProgress = document.getElementById('calib-progress');
const elCalClicks = document.getElementById('calib-clicks');
const elValResult = document.getElementById('validation-result');

function splitIntoLines(text, maxChars) {
	const words = text.replace(/\n+/g, ' ').split(/\s+/);
	const result = [];
	let current = '';
	for (const w of words) {
		if ((current + ' ' + w).trim().length > maxChars) {
			result.push(current.trim());
			current = w;
		} else {
			current = (current + ' ' + w).trim();
		}
	}
	if (current) result.push(current.trim());
	return result;
}

function renderLine(el, text) {
	el.innerHTML = '';
	if (!text) return;
	const words = text.split(/\s+/);
	words.forEach((w, idx) => {
		const span = document.createElement('span');
		span.className = 'word';
		span.dataset.index = String(idx);
		const half = Math.ceil(w.length / 2);
		const a = w.slice(0, half);
		const b = w.slice(half);
		const segA = document.createElement('span');
		segA.className = 'seg-a';
		segA.textContent = a;
		const segB = document.createElement('span');
		segB.className = 'seg-b';
		segB.textContent = b + (idx < words.length - 1 ? ' ' : '');
		span.appendChild(segA);
		span.appendChild(segB);
		el.appendChild(span);
	});
}

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

// Maintain recent gaze to smooth noise
const gazeHistory = [];
const GAZE_HISTORY_MS = 160; // window for smoothing

function getSmoothedGaze(now) {
	const cutoff = now - GAZE_HISTORY_MS;
	while (gazeHistory.length && gazeHistory[0].t < cutoff) gazeHistory.shift();
	if (!gazeHistory.length) return null;
	let sumX = 0, sumY = 0;
	for (const g of gazeHistory) { sumX += g.x; sumY += g.y; }
	return { x: sumX / gazeHistory.length, y: sumY / gazeHistory.length };
}

function wordRectsFor(el) {
	const spans = Array.from(el.querySelectorAll('.word'));
	return spans.map((s, i) => ({ i, rect: s.getBoundingClientRect(), el: s }));
}

function highlightUpToIndex(el, lastIdx) {
	const spans = Array.from(el.querySelectorAll('.word'));
	spans.forEach((s, i) => {
		if (i <= lastIdx) s.classList.add('glow');
		else s.classList.remove('glow');
	});
}

function highlightOnlyIndex(el, idx) {
	const spans = Array.from(el.querySelectorAll('.word'));
	spans.forEach((s, i) => s.classList.toggle('next-cue', i === idx));
}

function celebrateBurst() {
	for (let i = 0; i < 24; i++) {
		const p = document.createElement('div');
		p.className = 'particle';
		p.style.left = Math.random() * 100 + 'vw';
		p.style.top = Math.random() * 30 + 10 + 'vh';
		p.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
		p.style.setProperty('--dy', (-Math.random() * 200 - 60) + 'px');
		elCelebrate.appendChild(p);
		setTimeout(() => p.remove(), 1400);
	}
}

function nextGoal(currentGoal) {
	const idx = PRESET_GOALS.indexOf(currentGoal);
	if (idx >= 0 && idx < PRESET_GOALS.length - 1) return PRESET_GOALS[idx + 1];
	if (idx === PRESET_GOALS.length - 1) return currentGoal + 50;
	// If currentGoal not in presets (unexpected), keep adding 50
	return currentGoal + 50;
}

function updateProgress(increment) {
	wordsReadTotal += increment;
	const progress = clamp((wordsReadTotal / goal) * 100, 0, 100);
	elProgress.style.width = progress + '%';
	elProgressCount.textContent = String(wordsReadTotal);
	elProgressGoal.textContent = '/ ' + String(goal);
	if (wordsReadTotal >= goal) {
		celebrateBurst();
		goal = nextGoal(goal);
		wordsReadTotal = 0; // reset for next cycle
		elProgressGoal.textContent = '/ ' + String(goal);
		elProgress.style.width = '0%';
	}
}

async function loadSource() {
	try {
		if (elSourceSelect.value === 'demo') {
			initContentWithText(SAMPLE_TEXT);
			return;
		}
		if (elSourceSelect.value === 'pride') {
			// Try multiple encodings/aliases for the local file name
			const candidates = [
				'./Pride%20%26%20Prejudice',
				'./Pride & Prejudice',
				'./pride-and-prejudice.txt',
				'./PrideAndPrejudice.txt',
				'./Pride_and_Prejudice.txt'
			];
			let txt = null;
			for (const url of candidates) {
				try {
					const resp = await fetch(url, { cache: 'no-store' });
					if (resp.ok) { txt = await resp.text(); break; }
				} catch (e) { /* try next */ }
			}
			if (!txt) {
				alert('Could not load Pride & Prejudice file. Using demo text instead.');
				initContentWithText(SAMPLE_TEXT);
				return;
			}
			// Prefer to start from the famous opening line; fallback to PREFACE; else full text
			let sliced = sliceFromMarker(txt, /It\s+is\s+a\s+truth\s+universally\s+acknowledged[\s\S]*/i);
			if (sliced === txt) {
				// If opening line not found, try PREFACE
				sliced = sliceFromMarker(txt, /(^|\n)\s*PREFACE\b[\s\S]*/i);
			}
			initContentWithText(sliced);
			return;
		}
	} catch (e) {
		console.error('Failed to load source', e);
		alert('Failed to load selected source. Falling back to demo text.');
		initContentWithText(SAMPLE_TEXT);
	}
}

function initContentWithText(text) {
	lines = splitIntoLines(text, 52);
	currentIdx = 0;
	renderLine(elTop, '');
	renderLine(elMid, lines[0] || '');
	renderLine(elBot, lines[1] || '');
	lastSeenIndex.set(elMid, -1);
	lockedWordIndex = -1;
	// Reset progress counts and goals
	wordsReadTotal = 0;
	goal = PRESET_GOALS[0];
	goalIndex = 0;
	elProgress.style.width = '0%';
	elProgressCount.textContent = '0';
	elProgressGoal.textContent = '/ ' + String(goal);
}

function initContent() { initContentWithText(SAMPLE_TEXT); }

function detectWordIndexFromGaze(el, gaze) {
	const rects = wordRectsFor(el);
	const lineRect = el.getBoundingClientRect();
	if (gaze.y < lineRect.top - 14 || gaze.y > lineRect.bottom + 14) return null;
	let best = null;
	let bestDx = Infinity;
	for (const w of rects) {
		const cx = w.rect.left + w.rect.width / 2;
		const dx = Math.abs(gaze.x - cx);
		if (gaze.y >= w.rect.top - 18 && gaze.y <= w.rect.bottom + 18) {
			if (dx < bestDx) { bestDx = dx; best = w; }
		}
	}
	return best ? best.i : null;
}

function hasReachedLineEnd(el, idx) {
	const total = el.querySelectorAll('.word').length;
	return idx !== null && total > 0 && idx >= total - 1; 
}

const lastSeenIndex = new WeakMap();
lastSeenIndex.set(elMid, -1);

// Calibration data and transform
const CAL_CLICKS_PER_DOT = 5;
const CAL_DOTS = [
	{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }, { x: 0.9, y: 0.2 },
	{ x: 0.1, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.5 },
	{ x: 0.1, y: 0.8 }, { x: 0.5, y: 0.8 }, { x: 0.9, y: 0.8 },
];
let calIndex = 0;
let clickCount = 0;
let samples = []; // {screenX, screenY, gazeX, gazeY}
let correction = null; // affine {a,b,c,d,e,f}

function applyCorrection(g) {
	if (!correction) return g;
	const x = correction.a * g.x + correction.b * g.y + correction.c;
	const y = correction.d * g.x + correction.e * g.y + correction.f;
	if (!isFinite(x) || !isFinite(y)) return g;
	return { x, y };
}

function designMatrixAndTargets(data) {
	const X = []; const yx = []; const yy = [];
	for (const s of data) { X.push([s.gazeX, s.gazeY, 1]); yx.push(s.screenX); yy.push(s.screenY); }
	return { X, yx, yy };
}

function pseudoInverse3x3(X) {
	const Xt = mathTranspose(X);
	let XtX = mathMultiply(Xt, X);
	const lambda = 1e-3;
	XtX = [
		[XtX[0][0] + lambda, XtX[0][1], XtX[0][2]],
		[XtX[1][0], XtX[1][1] + lambda, XtX[1][2]],
		[XtX[2][0], XtX[2][1], XtX[2][2] + lambda],
	];
	const XtXInv = mathInverse3(XtX);
	if (!XtXInv) return null;
	return mathMultiply(XtXInv, Xt);
}

function mathTranspose(A) { const rows = A.length; const cols = A[0].length; const T = Array.from({ length: cols }, () => Array(rows).fill(0)); for (let r=0;r<rows;r++) for (let c=0;c<cols;c++) T[c][r]=A[r][c]; return T; }
function mathMultiply(A, B) { const r=A.length,n=A[0].length,c=B[0].length; const out=Array.from({length:r},()=>Array(c).fill(0)); for(let i=0;i<r;i++){ for(let k=0;k<n;k++){ const aik=A[i][k]; for(let j=0;j<c;j++) out[i][j]+=aik*B[k][j]; } } return out; }
function mathDet3(M){const [[a,b,c],[d,e,f],[g,h,i]]=M; return a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);} 
function mathInverse3(M){const [[a,b,c],[d,e,f],[g,h,i]]=M; const det=mathDet3(M); if(!isFinite(det)||Math.abs(det)<1e-9) return null; return [[(e*i-f*h)/det,(c*h-b*i)/det,(b*f-c*e)/det],[(f*g-d*i)/det,(a*i-c*g)/det,(c*d-a*f)/det],[(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det]];}

function solveLeastSquares(X, y) { const ycol = y.map(v=>[v]); const pinv = pseudoInverse3x3(X); if(!pinv) return null; const betaCol = mathMultiply(pinv, ycol); return [betaCol[0][0], betaCol[1][0], betaCol[2][0]]; }

function computeCorrection() {
	if (samples.length < 6) return null;
	const { X, yx, yy } = designMatrixAndTargets(samples);
	const bx = solveLeastSquares(X, yx);
	const by = solveLeastSquares(X, yy);
	if (!bx || !by || bx.some(n => !isFinite(n)) || by.some(n => !isFinite(n))) return null;
	const [a,b,c] = bx; const [d,e,f] = by; return { a,b,c,d,e,f };
}

function placeActiveDot() {
	elCalArea.innerHTML = '';
	const rect = elCalArea.getBoundingClientRect();
	const d = CAL_DOTS[calIndex];
	const dot = document.createElement('div');
	dot.className = 'calib-dot';
	dot.style.left = (d.x * rect.width - 9) + 'px';
	dot.style.top = (d.y * rect.height - 9) + 'px';
	dot.addEventListener('click', () => {
		clickCount++;
		elCalClicks.textContent = `${clickCount}/${CAL_CLICKS_PER_DOT}`;
		const now = performance.now();
		const g = getSmoothedGaze(now);
		if (g) {
			const screenX = rect.left + d.x * rect.width;
			const screenY = rect.top + d.y * rect.height;
			samples.push({ screenX, screenY, gazeX: g.x, gazeY: g.y });
		}
		if (clickCount >= CAL_CLICKS_PER_DOT) {
			calIndex++;
			clickCount = 0;
			elCalProgress.textContent = `${Math.min(calIndex+1, CAL_DOTS.length)}/${CAL_DOTS.length}`;
			if (calIndex < CAL_DOTS.length) {
				placeActiveDot();
			} else {
				correction = computeCorrection();
				elStartValidation.classList.remove('hidden');
				elCalPhase.textContent = 'Ready to validate';
			}
		}
	});
	elCalArea.appendChild(dot);
	elCalPhase.textContent = 'Train';
	elCalClicks.textContent = `${clickCount}/${CAL_CLICKS_PER_DOT}`;
}

function startCalibration() {
	calIndex = 0; clickCount = 0; samples = []; correction = null; isCalibrated = false; isValidated = false;
	elStartValidation.classList.add('hidden');
	elContinueAnyway.classList.add('hidden');
	elValResult.classList.add('hidden');
	elCalOverlay.classList.remove('hidden');
	elCalProgress.textContent = `1/${CAL_DOTS.length}`;
	placeActiveDot();
}

function validateOnce(callback) {
	const rect = elCalArea.getBoundingClientRect();
	const valPoints = [ {x:0.2,y:0.3},{x:0.8,y:0.3},{x:0.5,y:0.7} ];
	let i = 0; const errs = [];
	function nextPoint() {
		if (i >= valPoints.length) {
			if (!errs.length) { callback(Infinity); return; }
			const mean = errs.reduce((a,b)=>a+b,0)/errs.length;
			callback(mean);
			return;
		}
		elCalArea.innerHTML = '';
		const d = valPoints[i];
		const dot = document.createElement('div');
		dot.className = 'calib-dot';
		dot.style.left = (d.x * rect.width - 9) + 'px';
		dot.style.top = (d.y * rect.height - 9) + 'px';
		dot.style.background = '#22c55e';
		dot.addEventListener('click', () => {
			let g = getSmoothedGaze(performance.now());
			if (!g) { elValResult.classList.remove('hidden'); elValResult.textContent = 'No gaze detected. Hold still and click again.'; return; }
			g = applyCorrection(g);
			const sx = rect.left + d.x * rect.width; const sy = rect.top + d.y * rect.height;
			const err = Math.hypot(g.x - sx, g.y - sy);
			if (isFinite(err)) errs.push(err);
			i++; nextPoint();
		});
		elCalArea.appendChild(dot);
		elCalPhase.textContent = 'Validate';
	}
	nextPoint();
}

function initWebGazer() {
	webgazer.setGazeListener((data, elapsedTime) => { if (!data) return; gazeHistory.push({ x: data.x, y: data.y, t: performance.now() }); }).begin();
	webgazer.showPredictionPoints(false);
	webgazer.showVideoPreview(false);
}

function tick() { gazeLoop(); ensureShiftIfAtLineEnd(); requestAnimationFrame(tick); }

let lastShiftAt = 0;
const SHIFT_COOLDOWN_MS = 350;
let isShifting = false;

function clearFocusCluster() {
	Array.from(elMid.querySelectorAll('.word.focus')).forEach(s => s.classList.remove('focus'));
	Array.from(elBot.querySelectorAll('.word.focus')).forEach(s => s.classList.remove('focus'));
}

function applyFocusCluster(startIdx) {
	clearFocusCluster();
	const midSpans = Array.from(elMid.querySelectorAll('.word'));
	const botSpans = Array.from(elBot.querySelectorAll('.word'));
	const endExclusive = startIdx + 3;
	for (let i = startIdx; i < Math.min(midSpans.length, endExclusive); i++) {
		midSpans[i].classList.add('focus');
	}
	const overflow = endExclusive - midSpans.length;
	if (overflow > 0) {
		for (let j = 0; j < Math.min(overflow, botSpans.length); j++) {
			botSpans[j].classList.add('focus');
		}
	}
}

function morphCursorToWord(idx) {
	// No longer morph a bubble; we use bold focus cluster. Keep minimal indicator when not locked.
	elGaze.classList.remove('word-lock');
}

function morphCursorToRect(r) { /* no-op for focus cluster */ }

function morphCursorToNextOf(lockIdx) {
	applyFocusCluster(lockIdx + 1);
}

function startSmoothShift() {
	if (isShifting) return;
	isShifting = true;
	lastShiftAt = performance.now();
	const lineHeight = elMid.getBoundingClientRect().height;
	// For focus cluster, we don't need to pre-morph a bubble; just animate lines
	elLinesWrapper.style.transform = `translateY(-${lineHeight}px)`;

	const finalize = () => {
		elLinesWrapper.removeEventListener('transitionend', finalize);
		elLinesWrapper.style.transform = 'translateY(0px)';
		currentIdx += 1;
		renderLine(elTop, lines[currentIdx - 1] || '');
		renderLine(elMid, lines[currentIdx] || '');
		renderLine(elBot, lines[currentIdx + 1] || '');
		lastSeenIndex.set(elMid, -1);
		highlightUpToIndex(elMid, -1);
		lockedWordIndex = 0;
		lastLockTime = performance.now();
		applyFocusCluster(lockedWordIndex + 1);
		isShifting = false;
	};
	elLinesWrapper.addEventListener('transitionend', finalize, { once: true });
	setTimeout(() => { if (isShifting) finalize(); }, 320);
}

function gazeLoop() {
	const now = performance.now();
	let smoothed = getSmoothedGaze(now);
	if (!smoothed) return;
	if (correction) { const corrected = applyCorrection(smoothed); smoothed = corrected || smoothed; }

	// We no longer render the visual gaze cursor; hide it
	elGaze.style.display = 'none';

	if (!isValidated && !isCalibrated) return;

	const rMid = elMid.getBoundingClientRect();
	const onMid = smoothed.y >= rMid.top - 20 && smoothed.y <= rMid.bottom + 20;
	if (!onMid || isShifting) return;

	const spans = Array.from(elMid.querySelectorAll('.word'));
	if (!spans.length) return;

	if (lockedWordIndex < 0) { lockedWordIndex = 0; lastLockTime = now; lineCompleteAt = null; morphCursorToNextOf(lockedWordIndex); return; }
	if (now - lastLockTime < LOCK_STICK_MS) { morphCursorToNextOf(lockedWordIndex); return; }

	const curRect = spans[lockedWordIndex].getBoundingClientRect();
	const atLastWord = lockedWordIndex >= spans.length - 1;

	if (!atLastWord) {
		if (smoothed.x >= curRect.right + LOCK_HYSTERESIS_PX) {
			lockedWordIndex = lockedWordIndex + 1;
			lastLockTime = now;
			morphCursorToNextOf(lockedWordIndex);
			const prev = lastSeenIndex.get(elMid) ?? -1;
			if (lockedWordIndex > prev) { highlightUpToIndex(elMid, lockedWordIndex); lastSeenIndex.set(elMid, lockedWordIndex); updateProgress(lockedWordIndex - prev); }
			return;
		} else { morphCursorToNextOf(lockedWordIndex); return; }
	}

	// At last word: start smooth shift immediately
	morphCursorToNextOf(lockedWordIndex);
	startSmoothShift();

	return;
}

// Extra guard: if we're locked on the last word but somehow didn't shift yet, trigger it
function ensureShiftIfAtLineEnd() {
	if (isShifting) return;
	const spans = Array.from(elMid.querySelectorAll('.word'));
	if (!spans.length) return;
	if (lockedWordIndex >= spans.length - 1) startSmoothShift();
}

window.addEventListener('load', () => { initContent(); initWebGazer(); startCalibration(); elGaze.style.display = 'none'; requestAnimationFrame(tick); });

elSkipCal.addEventListener('click', () => { elCalOverlay.classList.add('hidden'); isCalibrated = true; isValidated = true; /* keep OS cursor visible */ });

elRestartCal.addEventListener('click', () => { /* keep OS cursor visible */ startCalibration(); });

elStartValidation.addEventListener('click', () => {
	validateOnce((meanErrPx) => {
		const rect = elCalArea.getBoundingClientRect();
		const diag = Math.hypot(rect.width, rect.height);
		const threshold = Math.max(0.06 * diag, 60);
		const good = isFinite(meanErrPx) && meanErrPx <= threshold;
		elValResult.classList.remove('hidden');
		elValResult.textContent = isFinite(meanErrPx)
			? `Validation mean error: ${Math.round(meanErrPx)} px (threshold ${Math.round(threshold)} px) — ${good ? 'OK' : 'Try again or Continue anyway'}`
			: 'Validation failed: no gaze captured. Try again or Restart.';
		elContinueAnyway.classList.toggle('hidden', !isFinite(meanErrPx) ? false : good);
		if (good) { isCalibrated = true; isValidated = true; elCalOverlay.classList.add('hidden'); /* keep OS cursor visible */ }
	});
});

elContinueAnyway.addEventListener('click', () => { isCalibrated = true; isValidated = true; elCalOverlay.classList.add('hidden'); /* keep OS cursor visible */ });

elLoadSource.addEventListener('click', () => { loadSource(); });

// NOTE: Gaze-only control. We do NOT attach any mousemove listeners or use mouse positions.
// If any previous code referenced the mouse, it has been removed. Pointer events are disabled on the text container via CSS.

// Utility: slice text starting at a marker regex (multiline)
function sliceFromMarker(text, markerRegex) {
	try {
		const m = text.match(markerRegex);
		if (m && typeof m.index === 'number') {
			return text.slice(m.index);
		}
	} catch (e) {
		console.warn('sliceFromMarker failed', e);
	}
	return text;
}
