import type { FastifyInstance } from 'fastify';

const DASHBOARD_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data:",
	"connect-src 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'none'",
	"frame-ancestors 'none'"
].join('; ');

export function registerDashboard(fastify: FastifyInstance): void {
	fastify.get('/dashboard', async (_request, reply) => {
		reply
			.header('content-security-policy', DASHBOARD_CSP)
			.header('x-frame-options', 'DENY')
			.header('x-content-type-options', 'nosniff')
			.header('cache-control', 'no-store')
			.type('text/html')
			.send(DASHBOARD_HTML);
	});
}

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>SiruBOT Data API · 모니터링</title>
<style>
	:root {
		color-scheme: light dark;
		--bg: #faf9fb;
		--surface: #ffffff;
		--surface-2: #f2eff3;
		--border: #dbd8e0;
		--text: #211f26;
		--muted: #65636d;
		--accent: #ee6f8b;
		--accent-text: #d4567a;
		--on-accent: #3a0f1e;
		--ok: #18794e;
		--warn: #ab6400;
		--err: #d13415;
		--shadow: 0 1px 2px rgba(33, 31, 38, 0.06), 0 1px 3px rgba(33, 31, 38, 0.08);
		--r-card: 20px;
		--r-control: 12px;
	}
	@media (prefers-color-scheme: dark) {
		:root {
			--bg: #121113;
			--surface: #1a191b;
			--surface-2: #232225;
			--border: #3c393f;
			--text: #eeeef0;
			--muted: #b5b2bc;
			--accent: #f98aa0;
			--accent-text: #fb9db0;
			--on-accent: #2a0b16;
			--ok: #3dd68c;
			--warn: #ffca16;
			--err: #ff977d;
			--shadow: none;
		}
	}
	* { box-sizing: border-box; margin: 0; padding: 0; }
	body {
		background: var(--bg);
		color: var(--text);
		font-family: "Pretendard JP", "Pretendard", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans KR", Roboto, sans-serif;
		font-size: 15px;
		line-height: 1.5;
		padding: 32px 24px;
		max-width: 1200px;
		margin: 0 auto;
		-webkit-font-smoothing: antialiased;
	}
	header { display: flex; align-items: center; gap: 12px; margin-bottom: 24px; flex-wrap: wrap; }
	h1 { font-size: 24px; font-weight: 700; letter-spacing: -0.01em; margin-right: auto; }
	h1 .accent { color: var(--accent-text); }
	.meta { color: var(--muted); font-size: 13px; }
	.meta .live { color: var(--ok); }
	.meta .dead { color: var(--err); }
	#cards { margin-bottom: 32px; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 12px; }
	.card { background: var(--surface); border-radius: var(--r-card); box-shadow: var(--shadow); padding: 18px 20px; }
	.card .label { color: var(--muted); font-size: 13px; margin-bottom: 4px; }
	.card .value { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
	.card .value small { font-size: 13px; color: var(--muted); font-weight: 400; margin-left: 6px; letter-spacing: 0; }
	section { margin-bottom: 32px; }
	h2 { font-size: 17px; font-weight: 700; margin-bottom: 12px; }
	table { width: 100%; border-collapse: collapse; background: var(--surface); border-radius: var(--r-card); box-shadow: var(--shadow); overflow: hidden; }
	th, td { text-align: left; padding: 12px 16px; font-variant-numeric: tabular-nums; }
	td { border-top: 1px solid var(--surface-2); }
	th { color: var(--muted); font-size: 13px; font-weight: 600; background: var(--surface-2); }
	td.num, th.num { text-align: right; }
	.hit { color: var(--ok); }
	.miss { color: var(--muted); }
	.bad { color: var(--err); }
	.zero { color: var(--muted); }
	.badge { display: inline-flex; align-items: center; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; }
	.badge.ok { background: color-mix(in srgb, var(--ok) 10%, transparent); color: var(--ok); }
	.badge.warn { background: color-mix(in srgb, var(--warn) 12%, transparent); color: var(--warn); }
	.badge.err { background: color-mix(in srgb, var(--err) 12%, transparent); color: var(--err); }
	.empty { color: var(--muted); padding: 18px 20px; background: var(--surface-2); border-radius: var(--r-card); }
	.auth-prompt {
		position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center;
	}
	.auth-prompt .box { background: var(--surface); border-radius: var(--r-card); padding: 24px; width: 340px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24); }
	.auth-prompt input { width: 100%; background: var(--surface-2); border: 0; box-shadow: inset 0 0 0 1px var(--border); color: var(--text); border-radius: var(--r-control); padding: 10px 12px; margin: 12px 0; font: inherit; }
	.auth-prompt input:focus { outline: none; box-shadow: inset 0 0 0 2px var(--accent); }
	.auth-prompt button { width: 100%; background: var(--accent); color: var(--on-accent); border: none; border-radius: var(--r-control); padding: 10px; font: inherit; font-weight: 600; cursor: pointer; }
	.error-msg { color: var(--err); font-size: 13px; min-height: 18px; }
	.bar { height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden; margin-top: 10px; }
	.bar > i { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
	.ghost-btn { background: var(--surface-2); border: 0; color: var(--muted); border-radius: var(--r-control); padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
	.ghost-btn:hover { color: var(--text); }
</style>
</head>
<body>
<header>
	<h1>SiruBOT <span class="accent">Data API</span> 모니터링</h1>
	<div class="meta" id="conn"><span class="dead">연결 끊김</span></div>
	<div class="meta" id="updated">-</div>
	<button id="logout" class="ghost-btn" style="display:none">키 초기화</button>
</header>

<div class="grid" id="cards"></div>

<section>
	<h2>라우트별 트래픽</h2>
	<table id="routes">
		<thead><tr><th>라우트</th><th class="num">요청</th><th class="num">캐시 히트</th><th class="num">적중률</th><th class="num">upstream</th><th class="num">오류</th><th class="num">마지막 지연</th></tr></thead>
		<tbody></tbody>
	</table>
</section>

<section>
	<h2>재생 이벤트</h2>
	<div class="grid" id="playback" style="margin-bottom:12px"></div>
	<div id="pb-errors"></div>
</section>

<section>
	<h2>메모리 정리 (nightly pass)</h2>
	<div class="grid" id="tidy"></div>
</section>

<section>
	<h2>서킷 브레이커</h2>
	<div id="breakers"></div>
</section>

<script>
let authKey = sessionStorage.getItem('dataapi_key') || '';
let lastData = null;

function esc(s) {
	return String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function fmtTime(ts) {
	if (!ts) return '-';
	const d = new Date(ts);
	return d.toLocaleTimeString('ko-KR') + ' <span style="color:var(--muted)">(' + esc(timeAgo(ts)) + ')</span>';
}
function timeAgo(ts) {
	const diff = Math.floor((Date.now() - ts) / 1000);
	const s = Math.abs(diff);
	const suffix = diff < 0 ? ' 후' : ' 전';
	if (s < 60) return s + '초' + suffix;
	if (s < 3600) return Math.floor(s / 60) + '분' + suffix;
	if (s < 86400) return Math.floor(s / 3600) + '시간' + suffix;
	return Math.floor(s / 86400) + '일' + suffix;
}
function hitRateClass(pct) { return pct >= 50 ? 'hit' : (pct > 0 ? 'miss' : 'zero'); }

function render(d) {
	lastData = d;
	const conn = document.getElementById('conn');
	const upstreamTotal = Object.values(d.routes).reduce((a, r) => a + r.upstreamCalls, 0);
	const errTotal = Object.values(d.routes).reduce((a, r) => a + r.upstreamErrors, 0);
	const hits = d.cache.redisHits + d.cache.memoryHits;
	const total = hits + d.cache.misses;
	const hitPct = total ? Math.round(hits / total * 100) : 0;

	const cards = [
		{ label: '상태', value: d.redis ? 'Redis 연결' : '메모리 모드' },
		{ label: '캐시 적중률', value: hitPct + '%', bar: hitPct },
		{ label: '외부 API 호출', value: upstreamTotal.toLocaleString(), small: '오류 ' + errTotal },
		{ label: '처리 중 (in-flight)', value: d.inflight },
		{ label: '운세 번역', value: d.translation.available ? '활성' : '원문만', cls: d.translation.available ? 'ok' : 'warn' },
		{ label: '운세 데이터', value: esc(d.ohaasa.date || '-'), small: d.ohaasa.refreshedAt ? timeAgo(d.ohaasa.refreshedAt) : '' }
	];
	document.getElementById('cards').innerHTML = cards.map((c) =>
		'<div class="card"><div class="label">' + c.label + '</div><div class="value ' + (c.cls || '') + '">' +
		(c.value != null ? c.value : '') + (c.small ? '<small>' + esc(c.small) + '</small>' : '') +
		(c.bar != null ? '<div class="bar"><i style="width:' + c.bar + '%"></i></div>' : '') + '</div></div>'
	).join('');

	const rows = Object.entries(d.routes).map(([name, r]) => {
		const pct = r.requests ? Math.round(r.cacheHits / r.requests * 100) : 0;
		return '<tr><td>' + esc(name) + '</td><td class="num">' + r.requests + '</td>' +
			'<td class="num">' + r.cacheHits + '</td><td class="num ' + hitRateClass(pct) + '">' + pct + '%</td>' +
			'<td class="num">' + r.upstreamCalls + '</td><td class="num ' + (r.upstreamErrors ? 'bad' : 'zero') + '">' + r.upstreamErrors + '</td>' +
			'<td class="num">' + (r.lastMs != null ? r.lastMs + 'ms' : '-') + '</td></tr>';
	}).join('');
	document.querySelector('#routes tbody').innerHTML = rows || '<tr><td colspan="7" class="zero">요청 없음</td></tr>';

	const pb = d.playback.counts || {};
	const pbCards = [
		{ label: '곡 시작', value: pb.track_start || 0 },
		{ label: '곡 종료', value: pb.track_end || 0 },
		{ label: '끊김 (stuck)', value: pb.track_stuck || 0, cls: pb.track_stuck ? 'bad' : '' },
		{ label: '오류 (error)', value: pb.track_error || 0, cls: pb.track_error ? 'bad' : '' },
		{ label: '재생 중단', value: pb.playback_abort || 0, cls: pb.playback_abort ? 'bad' : '' }
	];
	document.getElementById('playback').innerHTML = pbCards.map((c) =>
		'<div class="card"><div class="label">' + c.label + '</div><div class="value ' + (c.cls || '') + '">' + c.value + '</div></div>'
	).join('');

	const errs = (d.playback.recentErrors || []).slice(-8).reverse();
	document.getElementById('pb-errors').innerHTML = errs.length
		? '<table><thead><tr><th>시각</th><th>유형</th><th>대상</th><th>길드</th><th>샤드</th><th class="num">연속</th></tr></thead><tbody>' +
			errs.map((e) => '<tr><td>' + fmtTime(e.at) + '</td><td><span class="badge ' + (e.type === 'playback_abort' ? 'err' : 'warn') + '">' + esc(e.type) + '</span></td>' +
			'<td>' + esc(e.trackTitle || (e.nodeId ? '노드 ' + e.nodeId : '-')) + (e.trackAuthor ? ' <span style="color:var(--muted)">· ' + esc(e.trackAuthor) + '</span>' : '') + '</td>' +
			'<td>' + esc(e.guildId ?? '-') + '</td><td>' + (e.shardId != null ? e.shardId : '-') + '</td><td class="num">' + e.consecutiveErrors + '</td></tr>').join('') + '</tbody></table>'
		: '<div class="empty">재생 오류 없음</div>';

	const t = d.memoryTidy || {};
	const tCards = [
		{ label: '마지막 실행', value: t.lastRunAt ? timeAgo(t.lastRunAt) : '-', small: t.lastRunAt ? new Date(t.lastRunAt).toLocaleString('ko-KR') : '' },
		{ label: '대상 사용자', value: t.lastRunUsers ?? 0 },
		{ label: '정리 성공', value: t.lastRunOk ?? 0, cls: 'hit' },
		{ label: '원본 유지(검증 실패)', value: t.lastRunRejected ?? 0, cls: t.lastRunRejected ? 'miss' : '' },
		{ label: '실패', value: t.lastRunFailed ?? 0, cls: t.lastRunFailed ? 'bad' : '' },
		{ label: '상태', value: t.running ? '실행 중' : (t.nextRunAt ? '다음 ' + timeAgo(t.nextRunAt) : '비활성'), cls: t.running ? 'warn' : '' }
	];
	document.getElementById('tidy').innerHTML = tCards.map((c) =>
		'<div class="card"><div class="label">' + c.label + '</div><div class="value ' + (c.cls || '') + '" style="font-size:15px">' + esc(c.value) +
		(c.small ? '<small>' + esc(c.small) + '</small>' : '') + '</div></div>'
	).join('');

	const breakers = Object.entries(d.breakers || {});
	document.getElementById('breakers').innerHTML = breakers.length
		? '<table><thead><tr><th>프로바이더</th><th>상태</th><th class="num">연속 실패</th></tr></thead><tbody>' +
			breakers.map(([name, b]) => '<tr><td>' + esc(name) + '</td><td><span class="badge ' +
			(b.state === 'closed' ? 'ok' : b.state === 'half-open' ? 'warn' : 'err') + '">' + b.state + '</span></td><td class="num">' + b.failures + '</td></tr>').join('') +
			'</tbody></table>'
		: '<div class="empty">열린 브레이커 없음</div>';

	document.getElementById('updated').textContent = '업데이트 ' + new Date().toLocaleTimeString('ko-KR');
	conn.innerHTML = '<span class="live">● 연결됨</span>';
}

async function poll() {
	try {
		const res = await fetch('/v1/status', { headers: authKey ? { authorization: authKey } : {} });
		if (res.status === 401) {
			showPrompt();
			return;
		}
		if (!res.ok) throw new Error('HTTP ' + res.status);
		render(await res.json());
		hidePrompt();
	} catch (e) {
		document.getElementById('conn').innerHTML = '<span class="dead">● 연결 끊김</span>';
	}
}

function showPrompt() {
	if (document.getElementById('auth-prompt')) return;
	const div = document.createElement('div');
	div.id = 'auth-prompt';
	div.className = 'auth-prompt';
	div.innerHTML = '<div class="box"><b>인증 필요</b><div class="error-msg" id="auth-err"></div>' +
		'<input type="password" id="key-input" placeholder="AUTH_KEY" autofocus><button id="key-save">확인</button></div>';
	document.body.appendChild(div);
	const save = () => {
		const v = document.getElementById('key-input').value.trim();
		fetch('/v1/status', { headers: { authorization: v } }).then((r) => {
			if (r.ok) { authKey = v; sessionStorage.setItem('dataapi_key', v); hidePrompt(); poll(); }
			else document.getElementById('auth-err').textContent = '올바르지 않은 키';
		}).catch(() => (document.getElementById('auth-err').textContent = '서버 연결 실패'));
	};
	document.getElementById('key-save').onclick = save;
	document.getElementById('key-input').onkeydown = (e) => { if (e.key === 'Enter') save(); };
}
function hidePrompt() {
	const el = document.getElementById('auth-prompt');
	if (el) el.remove();
	document.getElementById('logout').style.display = authKey ? '' : 'none';
}

document.getElementById('logout').onclick = () => {
	authKey = '';
	sessionStorage.removeItem('dataapi_key');
	poll();
};

poll();
setInterval(poll, 5000);
setInterval(() => { if (lastData) render(lastData); }, 30000);
</script>
</body>
</html>`;
