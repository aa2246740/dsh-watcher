import { z } from "zod";
import { createHash } from "node:crypto";
// src/insights/engine.mjs
const KEY = "watcherInsights";
const SLOT_MS = 9e5;
const SLOT_CAP = 8640;
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const count = (v) => Number.isSafeInteger(v) && v >= 0;
const elapsed = (start, end) => start === null ? 0 : Math.max(0, end - start);
function emptyStats() {
	return {
		calls: 0,
		reported: 0,
		exactTotals: 0,
		tokens: 0,
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		cacheReports: 0,
		reasoning: 0,
		reasoningReports: 0,
		modelMs: 0,
		timedCalls: 0,
		firstMs: 0,
		firstSamples: 0,
		reasoningMs: 0,
		tools: 0,
		toolErrors: 0,
		toolMs: 0,
		bashMs: 0,
		retries: 0
	};
}
function emptySurface() {
	return {
		system: 0,
		tools: 0,
		memory: 0,
		files: 0,
		results: 0,
		conversation: 0
	};
}
function emptyToolStat(name) {
	return {
		name,
		calls: 0,
		errors: 0,
		toolMs: 0,
		stepTokens: 0,
		resultChars: 0
	};
}
function emptySkillStat(name) {
	return {
		name,
		modelCalls: 0,
		userCalls: 0,
		errors: 0,
		toolMs: 0,
		stepTokens: 0,
		injectedChars: 0,
		lastSeen: 0
	};
}
function initialState(header = {}, inherited = 0) {
	return {
		version: 5,
		surfaceRev: 1,
		sessionId: String(header.id ?? ""),
		skip: inherited,
		seq: -1,
		updatedAt: 0,
		route: {
			provider: "unknown",
			model: "unknown"
		},
		totals: emptyStats(),
		models: [],
		days: [],
		turn: null,
		open: null,
		tools: [],
		previousFailure: null,
		findings: [],
		findingCount: 0,
		contextWindow: null,
		surfaceNodes: [],
		surface: emptySurface(),
		surfacePartial: false,
		lastSurface: null,
		requests: [],
		cwd: typeof header.cwd === "string" && header.cwd ? header.cwd : null,
		preset: typeof header.agentPreset === "string" && header.agentPreset ? header.agentPreset : null,
		prompts: 0,
		stepTokens: null,
		stepCalls: [],
		toolStats: [],
		skillStats: [],
		turns: []
	};
}
function normalizeUsage(value) {
	if (!record(value) || !count(value.inputTokens) || !count(value.outputTokens)) return null;
	if ([
		"cacheReadTokens",
		"cacheWriteTokens",
		"reasoningTokens",
		"totalTokens"
	].some((k) => value[k] !== void 0 && !count(value[k]))) return null;
	const minimum = value.inputTokens + value.outputTokens + (value.cacheReadTokens ?? 0) + (value.cacheWriteTokens ?? 0);
	if (!Number.isSafeInteger(minimum) || value.totalTokens !== void 0 && value.totalTokens < minimum) return null;
	return {
		input: value.inputTokens,
		output: value.outputTokens,
		cacheRead: value.cacheReadTokens ?? 0,
		cacheWrite: value.cacheWriteTokens ?? 0,
		reasoning: value.reasoningTokens ?? null,
		cacheReported: value.cacheReadTokens !== void 0 || value.cacheWriteTokens !== void 0,
		tokens: value.totalTokens ?? minimum,
		exact: value.totalTokens !== void 0
	};
}
function canonical(v) {
	if (Array.isArray(v)) return v.map(canonical);
	if (record(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
	return v;
}
function fingerprint(v) {
	try {
		let text = typeof v === "string" ? v : JSON.stringify(v);
		if (!text || text.length > 65536) return null;
		try {
			text = JSON.stringify(canonical(JSON.parse(text)));
		} catch {}
		return createHash("sha256").update(text).digest("hex");
	} catch {
		return null;
	}
}
function signatureOf(name, args) {
	const hash = fingerprint(args);
	return hash === null ? null : fingerprint([name, hash]);
}
function skillNameOf(args) {
	try {
		const value = typeof args === "string" ? JSON.parse(args) : args;
		return record(value) && typeof value.name === "string" && value.name ? value.name : null;
	} catch {
		return null;
	}
}
function textLengthOf(content) {
	if (!Array.isArray(content)) return 0;
	let total = 0;
	for (const block of content) if (record(block) && typeof block.text === "string") total += block.text.length;
	return total;
}
function cowSurface(s, orig) {
	return s.surface === orig.surface ? s.surface = { ...s.surface } : s.surface;
}
function cowOpen(s, orig) {
	return s.open && s.open === orig.open ? s.open = { ...s.open } : s.open;
}
function cowTurn(s, orig) {
	return s.turn && s.turn === orig.turn ? s.turn = { ...s.turn } : s.turn;
}
function cowTurnStats(s, orig) {
	const t = cowTurn(s, orig);
	if (!t) return null;
	return t.stats === orig.turn?.stats ? t.stats = { ...t.stats } : t.stats;
}
function toolStatRow(s, orig, name) {
	const idx = s.toolStats.findIndex((t) => t.name === name);
	if (s.toolStats === orig.toolStats) s.toolStats = s.toolStats.slice();
	if (idx < 0) {
		const row = emptyToolStat(name);
		s.toolStats.push(row);
		return row;
	}
	if (s.toolStats[idx] === orig.toolStats[idx]) s.toolStats[idx] = { ...s.toolStats[idx] };
	return s.toolStats[idx];
}
function skillStatRow(s, orig, name) {
	const idx = s.skillStats.findIndex((t) => t.name === name);
	if (s.skillStats === orig.skillStats) s.skillStats = s.skillStats.slice();
	if (idx < 0) {
		const row = emptySkillStat(name);
		s.skillStats.push(row);
		return row;
	}
	if (s.skillStats[idx] === orig.skillStats[idx]) s.skillStats[idx] = { ...s.skillStats[idx] };
	return s.skillStats[idx];
}
function flushStepCalls(s, orig, turn, step) {
	const st = s.stepTokens;
	const calls = s.stepCalls;
	s.stepCalls = [];
	if (!st || st.turn !== turn || st.step !== step || !calls.length) return;
	for (const c of calls) {
		toolStatRow(s, orig, c.name).stepTokens += st.tokens;
		if (c.skillName) skillStatRow(s, orig, c.skillName).stepTokens += st.tokens;
	}
}
function modelRow(s, orig, route) {
	const effort = typeof route?.effort === "string" ? route.effort : null;
	const idx = s.models.findIndex((m) => m.provider === route.provider && m.model === route.model && (m.effort ?? null) === effort);
	if (s.models === orig.models) s.models = s.models.slice();
	if (idx < 0) {
		const row = {
			provider: route.provider,
			model: route.model,
			...effort ? { effort } : {},
			...emptyStats()
		};
		s.models.push(row);
		return row;
	}
	if (s.models[idx] === orig.models[idx]) s.models[idx] = { ...s.models[idx] };
	return s.models[idx];
}
const CHARS_PER_TOKEN = 4;
const ROLE_OVERHEAD = 4;
const SURFACE_NODE_CAP = 3e3;
const REQUEST_CAP = 60;
const SURFACE_TYPES = /* @__PURE__ */ new Set([
	"system/message",
	"developer/message",
	"user/message",
	"assistant/message",
	"tool/result"
]);
const BUCKETS = [
	"system",
	"tools",
	"memory",
	"files",
	"results",
	"conversation"
];
function priceMessage(message) {
	let text;
	try {
		text = JSON.stringify(message?.content ?? "");
	} catch {
		return 0;
	}
	if (typeof text !== "string" || text.length === 0 || text === "\"\"" || text === "[]") return 0;
	return Math.ceil(text.length / CHARS_PER_TOKEN) + ROLE_OVERHEAD;
}
function priceTools(header) {
	if (!record(header) || !Array.isArray(header.tools) || header.tools.length === 0) return 0;
	try {
		return Math.ceil(JSON.stringify(header.tools).length / CHARS_PER_TOKEN);
	} catch {
		return 0;
	}
}
function bucketFor(type, message) {
	if (type === "system/message") return "system";
	if (type === "developer/message") return "memory";
	if (type === "tool/result") return "results";
	if (type === "assistant/message") return "conversation";
	if (type === "user/message") {
		const source = record(message?.source) ? message.source : null;
		const kind = typeof source?.kind === "string" ? source.kind : "user";
		if (typeof source?.compactionId === "string") return "conversation";
		if (kind !== "user") return "memory";
		return (Array.isArray(message?.content) ? message.content : []).some((b) => record(b) && (b.type === "file" || b.type === "image")) ? "files" : "conversation";
	}
	return "conversation";
}
function surfaceTotal(buckets) {
	let total = 0;
	for (const k of BUCKETS) total += buckets[k];
	return total;
}
function surfaceTotals$1(s) {
	return {
		...s.surface,
		total: surfaceTotal(s.surface)
	};
}
function surfaceDiff(now, before) {
	const delta = { total: 0 };
	for (const k of BUCKETS) delta[k] = (now[k] ?? 0) - (before?.[k] ?? 0);
	delta.total = (now.total ?? 0) - (before?.total ?? 0);
	return delta;
}
function surfaceMessageOf(event) {
	return event.type === "user/message" ? event.data : event.data.message;
}
function dropNodes(surface, nodes, start, end) {
	for (let i = start; i < end; i++) {
		const n = nodes[i];
		surface[n.bucket] = Math.max(0, surface[n.bucket] - n.tokens);
	}
}
function replacedRange(nodes, op) {
	const from = nodes.findIndex((n) => n.seq === op.startSeq);
	const to = nodes.findIndex((n) => n.seq === op.endSeq);
	if (from >= 0) return to >= from ? [from, to] : null;
	return [0, to];
}
function applySurface(s, orig, event, cap = SURFACE_NODE_CAP) {
	const message = surfaceMessageOf(event);
	const tokens = priceMessage(message);
	const bucket = bucketFor(event.type, message);
	const node = {
		seq: event.seq,
		bucket,
		tokens
	};
	const surface = cowSurface(s, orig);
	const op = event.surfaceOp ?? event.data.surfaceOp;
	const range = record(op) && op.op === "replace" && count(op.startSeq) && count(op.endSeq) ? replacedRange(s.surfaceNodes, op) : void 0;
	if (range) {
		const [from, to] = range;
		if (s.surfaceNodes[from]?.seq !== op.startSeq) s.surfacePartial = true;
		dropNodes(surface, s.surfaceNodes, from, to + 1);
		const next = s.surfaceNodes.slice();
		next.splice(from, Math.max(0, to - from + 1), node);
		surface[bucket] += tokens;
		if (next.length > cap) {
			const overflow = next.length - cap;
			dropNodes(surface, next, 0, overflow);
			s.surfaceNodes = next.slice(overflow);
			s.surfacePartial = true;
		} else s.surfaceNodes = next;
		return;
	}
	if (range === null) s.surfacePartial = true;
	surface[bucket] += tokens;
	const overflow = s.surfaceNodes.length + 1 - cap;
	if (overflow > 0) {
		if (overflow <= s.surfaceNodes.length) {
			dropNodes(surface, s.surfaceNodes, 0, overflow);
			const next = s.surfaceNodes.slice(overflow);
			next.push(node);
			s.surfaceNodes = next;
		} else {
			dropNodes(surface, s.surfaceNodes, 0, s.surfaceNodes.length);
			surface[bucket] = Math.max(0, surface[bucket] - tokens);
			s.surfaceNodes = [];
		}
		s.surfacePartial = true;
	} else {
		const next = s.surfaceNodes.slice();
		next.push(node);
		s.surfaceNodes = next;
	}
}
function books(s, orig, route = s.route) {
	const totals = s.totals === orig.totals ? s.totals = { ...s.totals } : s.totals;
	const turnStats = cowTurnStats(s, orig);
	return [
		totals,
		modelRow(s, orig, route),
		...turnStats ? [turnStats] : []
	];
}
const DAY_SUM_KEYS = [
	"tokens",
	"calls",
	"input",
	"output",
	"cacheRead",
	"cacheWrite",
	"cacheReports",
	"reasoning",
	"reasoningReports",
	"modelMs",
	"firstMs",
	"firstSamples"
];
function creditDay(s, orig, time, route, u, timing) {
	const start = Math.floor(time / SLOT_MS) * SLOT_MS;
	const len = s.days.length;
	const idx = len > 0 && s.days[len - 1].start === start ? len - 1 : s.days.findIndex((d) => d.start === start);
	const effort = typeof route?.effort === "string" ? route.effort : null;
	const row = {
		provider: route.provider,
		model: route.model,
		...effort ? { effort } : {},
		tokens: u.tokens,
		calls: 1,
		input: u.input,
		output: u.output,
		cacheRead: u.cacheRead,
		cacheWrite: u.cacheWrite,
		cacheReports: u.cacheReported ? 1 : 0,
		reasoning: u.reasoning ?? 0,
		reasoningReports: u.reasoning !== null ? 1 : 0,
		modelMs: timing.modelMs,
		firstMs: timing.firstMs,
		firstSamples: timing.firstSamples
	};
	if (idx < 0) {
		const day = {
			start,
			tokens: u.tokens,
			models: [row]
		};
		const inOrder = len === 0 || start >= s.days[len - 1].start;
		const base = inOrder && len >= 8640 ? s.days.slice(len + 1 - SLOT_CAP) : s.days.slice();
		base.push(day);
		if (!inOrder) {
			base.sort((a, b) => a.start - b.start);
			if (base.length > 8640) base.splice(0, base.length - SLOT_CAP);
		}
		s.days = base;
		return;
	}
	if (s.days === orig.days) s.days = s.days.slice();
	const prevDay = s.days[idx];
	const day = prevDay === orig.days[idx] ? {
		...prevDay,
		models: prevDay.models.slice()
	} : prevDay;
	s.days[idx] = day;
	day.tokens += u.tokens;
	const mIdx = day.models.findIndex((m) => m.provider === route.provider && m.model === route.model && (m.effort ?? null) === effort);
	if (mIdx < 0) day.models.push(row);
	else {
		const prev = day.models[mIdx];
		const merged = { ...prev };
		if (prev.input !== void 0) for (const k of DAY_SUM_KEYS) merged[k] = (prev[k] ?? 0) + row[k];
		else merged.tokens = prev.tokens + row.tokens;
		day.models[mIdx] = merged;
	}
}
function begin(s, d, time, uncertain = false) {
	s.open = {
		turn: d.turn,
		step: d.step,
		start: uncertain ? null : time,
		first: null,
		reasoningFirst: null,
		reasoningLast: null,
		lastContentAt: null,
		usage: null,
		route: { ...s.route }
	};
}
function settle(s, orig, time, usage, source, surfaceSnapshot = null) {
	const a = s.open;
	if (!a) return;
	const route = record(source) && typeof source.provider === "string" && typeof source.model === "string" ? {
		provider: source.provider,
		model: source.model,
		...a.route?.effort ? { effort: a.route.effort } : {}
	} : a.route;
	s.route = route;
	const u = usage === void 0 || usage === null ? a.usage : normalizeUsage(usage);
	const modelMs = a.start !== null ? elapsed(a.start, time) : 0;
	const firstSamples = a.start !== null && a.first !== null ? 1 : 0;
	const firstMs = firstSamples ? elapsed(a.start, a.first) : 0;
	const reasoningMs = a.reasoningFirst !== null && a.reasoningLast !== null ? elapsed(a.reasoningFirst, a.reasoningLast) : 0;
	for (const b of books(s, orig, route)) {
		b.calls++;
		if (a.start !== null) {
			b.timedCalls++;
			b.modelMs += modelMs;
		}
		if (firstSamples) {
			b.firstSamples++;
			b.firstMs += firstMs;
		}
		if (reasoningMs) b.reasoningMs += reasoningMs;
		if (u) {
			b.reported++;
			b.exactTotals += Number(u.exact);
			b.tokens += u.tokens;
			for (const k of [
				"input",
				"output",
				"cacheRead",
				"cacheWrite"
			]) b[k] += u[k];
			if (u.cacheReported) b.cacheReports = (b.cacheReports ?? 0) + 1;
			if (u.reasoning !== null) {
				b.reasoningReports++;
				b.reasoning += u.reasoning;
			}
		}
	}
	if (u) {
		creditDay(s, orig, time, route, u, {
			modelMs,
			firstMs,
			firstSamples
		});
		const surface = surfaceSnapshot ?? surfaceTotals$1(s);
		const req = {
			turn: a.turn,
			step: a.step,
			seq: s.seq,
			endedAt: time,
			route: { ...route },
			usage: u,
			firstMs: a.start === null || a.first === null ? null : elapsed(a.start, a.first),
			modelMs: a.start === null ? null : elapsed(a.start, time),
			reasoningMs: a.reasoningFirst === null || a.reasoningLast === null ? null : elapsed(a.reasoningFirst, a.reasoningLast),
			surface,
			delta: surfaceDiff(surface, s.lastSurface)
		};
		const nextRequests = s.requests.length >= REQUEST_CAP ? s.requests.slice(s.requests.length + 1 - REQUEST_CAP) : s.requests.slice();
		nextRequests.push(req);
		s.requests = nextRequests;
		s.lastSurface = surface;
	}
	if (u && s.stepTokens) {
		if (s.stepTokens === orig.stepTokens) s.stepTokens = { ...s.stepTokens };
		s.stepTokens.tokens += u.tokens;
	}
	s.open = null;
}
function applyChunk(open, chunk, time) {
	if (!record(chunk) || typeof chunk.type !== "string") return;
	if (chunk.type === "usage") {
		open.usage = normalizeUsage(chunk.usage);
		return;
	}
	if (![
		"reasoning-delta",
		"text-delta",
		"tool-call-delta"
	].includes(chunk.type)) return;
	if (!(typeof chunk.text === "string" && chunk.text.length) && !(typeof chunk.argumentsDelta === "string" && chunk.argumentsDelta.length) && !chunk.name) return;
	open.first ??= time;
	open.lastContentAt = time;
	if (chunk.type === "reasoning-delta") {
		open.reasoningFirst ??= time;
		open.reasoningLast = time;
	}
}
function applyStream(open, stream) {
	if (!open || !Array.isArray(stream)) return;
	for (const rec of stream) {
		if (!record(rec) || typeof rec.type !== "string") continue;
		if (rec.type === "chunk") {
			applyChunk(open, rec.chunk, rec.time);
			continue;
		}
		const parts = rec.type === "tool-call-chunks" ? rec.args : rec.texts;
		const gaps = rec.dt;
		if (!Array.isArray(parts) || !parts.length || !parts.every((p) => typeof p === "string") || !Array.isArray(gaps) || gaps.length !== parts.length - 1 || !gaps.every(Number.isSafeInteger) || !Number.isSafeInteger(rec.time0)) continue;
		let time = rec.time0;
		for (let i = 0; i < parts.length; i++) {
			if (i > 0) time += gaps[i - 1];
			if (rec.type === "reasoning-chunks") applyChunk(open, {
				type: "reasoning-delta",
				text: parts[i]
			}, time);
			else if (rec.type === "text-chunks") applyChunk(open, {
				type: "text-delta",
				text: parts[i]
			}, time);
			else if (rec.type === "tool-call-chunks") applyChunk(open, {
				type: "tool-call-delta",
				argumentsDelta: parts[i],
				name: rec.name
			}, time);
		}
	}
}
const interesting = /* @__PURE__ */ new Set([
	"request/header",
	"request/context",
	"user/message",
	"system/message",
	"developer/message",
	"turn/start",
	"step/start",
	"assistant/attempt",
	"assistant/message",
	"llm/retry",
	"tool/call",
	"tool/result",
	"step/end",
	"turn/end"
]);
const NO_TURN_GUARD = /* @__PURE__ */ new Set([
	"request/header",
	"request/context",
	"user/message",
	"system/message"
]);
const NO_STEP_GUARD = /* @__PURE__ */ new Set([
	"request/header",
	"request/context",
	"user/message",
	"system/message",
	"developer/message",
	"turn/start",
	"turn/end"
]);
function reduceEvent(state, event, options) {
	const cap = record(options) && count(options.surfaceNodeCap) ? options.surfaceNodeCap : SURFACE_NODE_CAP;
	if (!record(event) || !interesting.has(event.type) || !count(event.seq) || !Number.isFinite(event.time) || !record(event.data)) return state;
	if (event.seq <= state.seq) return state;
	const d = event.data;
	const isSurface = SURFACE_TYPES.has(event.type);
	if (event.seq < state.skip && event.type !== "request/header") {
		if (!isSurface || state.surfacePartial) return state;
		return {
			...state,
			surfacePartial: true
		};
	}
	const passesGuards = (NO_TURN_GUARD.has(event.type) || count(d.turn)) && (NO_STEP_GUARD.has(event.type) || count(d.step)) && (event.type !== "assistant/attempt" && event.type !== "assistant/message" || d.stream === void 0 || Array.isArray(d.stream)) && (event.type !== "assistant/attempt" || !!state.open && state.open.turn === d.turn && state.open.step === d.step);
	if (!passesGuards && !isSurface) return state;
	const s = { ...state };
	if (s.surfaceRev !== 1) s.surfacePartial = true;
	s.seq = event.seq;
	s.updatedAt = event.time;
	const surfaceBefore = isSurface ? surfaceTotals$1(s) : null;
	if (isSurface) applySurface(s, state, event, cap);
	if (!passesGuards) return s;
	if (event.type === "request/header") {
		cowSurface(s, state).tools = priceTools(d.header);
		const config = d.header?.config;
		if (typeof config?.provider === "string" && typeof config.model === "string") {
			const effort = typeof config.reasoningEffort === "string" ? config.reasoningEffort : null;
			s.route = {
				provider: config.provider,
				model: config.model,
				...effort ? { effort } : {}
			};
			if (s.open) cowOpen(s, state).route = { ...s.route };
			if (s.turn) cowTurn(s, state).route = { ...s.route };
		}
	} else if (event.type === "request/context") {
		if (count(d.contextWindow)) s.contextWindow = d.contextWindow;
		const provider = typeof d.provider === "string" ? d.provider : null;
		const model = typeof d.model === "string" ? d.model : null;
		if (provider !== null && model !== null) s.route = {
			provider,
			model,
			...s.route.effort ? { effort: s.route.effort } : {}
		};
	} else if (event.type === "user/message") {
		s.previousFailure = null;
		const kind = d.source?.kind;
		if (kind === "user") s.prompts++;
		else if (kind === "skill-invocation" && typeof d.source?.name === "string" && d.source.name) {
			const skill = skillStatRow(s, state, d.source.name);
			skill.userCalls++;
			skill.lastSeen = event.time;
			skill.injectedChars += textLengthOf(d.content);
		}
	} else if (event.type === "turn/start") {
		if (s.open) settle(s, state, event.time, null, null);
		s.turn = {
			number: d.turn,
			startedAt: event.time,
			endedAt: null,
			steps: 0,
			stats: emptyStats(),
			route: { ...s.route }
		};
		s.previousFailure = null;
		s.tools = [];
		s.stepTokens = null;
		s.stepCalls = [];
	} else if (event.type === "step/start") {
		if (s.open) settle(s, state, event.time, null, null);
		if (s.stepTokens && s.turn && s.stepTokens.turn === s.turn.number) flushStepCalls(s, state, s.stepTokens.turn, s.stepTokens.step);
		begin(s, d, event.time);
		if (s.turn) cowTurn(s, state).steps++;
		s.stepTokens = {
			turn: d.turn,
			step: d.step,
			tokens: 0
		};
	} else if (event.type === "assistant/attempt") applyStream(cowOpen(s, state), d.stream);
	else if (event.type === "assistant/message") {
		if (s.open?.turn === d.turn && s.open.step === d.step) {
			applyStream(cowOpen(s, state), d.stream);
			settle(s, state, event.time, d.usage, d.message?.source, surfaceBefore);
		}
	} else if (event.type === "llm/retry") {
		if (s.open?.turn === d.turn && s.open.step === d.step) {
			settle(s, state, event.time, null, null);
			for (const b of books(s, state)) b.retries++;
			begin(s, d, event.time, true);
		}
	} else if (event.type === "tool/call") {
		const id = d.callId, name = d.name;
		if (typeof id === "string" && typeof name === "string" && !s.tools.some((t) => t.id === id)) {
			const skillName = name === "skill" ? skillNameOf(d.arguments) : null;
			const nextTools = s.tools.slice();
			nextTools.push({
				id,
				name,
				start: event.time,
				seq: event.seq,
				step: d.step,
				route: { ...s.route },
				signature: signatureOf(name, d.arguments),
				...skillName ? { skillName } : {}
			});
			s.tools = nextTools;
			for (const b of books(s, state)) b.tools++;
			const stat = toolStatRow(s, state, name);
			stat.calls++;
			if (s.stepCalls.length < 500) {
				const nextCalls = s.stepCalls.slice();
				nextCalls.push({
					name,
					...skillName ? { skillName } : {}
				});
				s.stepCalls = nextCalls;
			}
			if (skillName) {
				const skill = skillStatRow(s, state, skillName);
				skill.modelCalls++;
				skill.lastSeen = event.time;
			}
		}
	} else if (event.type === "tool/result") {
		const block = d.message?.content?.find?.((b) => b?.type === "tool-result");
		const id = block?.toolCallId ?? d.message?.source?.callId;
		const index = s.tools.findIndex((t) => t.id === id);
		if (index >= 0) {
			const t = s.tools[index];
			const nextTools = s.tools.slice();
			nextTools.splice(index, 1);
			s.tools = nextTools;
			const failed = block?.isError === true || record(d.error);
			const dur = elapsed(t.start, event.time);
			for (const b of books(s, state, t.route)) {
				b.toolMs += dur;
				b.toolErrors += Number(failed);
				if (t.name === "bash") b.bashMs = (b.bashMs ?? 0) + dur;
			}
			const stat = toolStatRow(s, state, t.name);
			const resultChars = block ? textLengthOf(block.content) : 0;
			stat.toolMs += dur;
			stat.errors += Number(failed);
			stat.resultChars += resultChars;
			if (t.skillName) {
				const skill = skillStatRow(s, state, t.skillName);
				skill.toolMs += dur;
				skill.errors += Number(failed);
				skill.injectedChars += resultChars;
			}
			const resultHash = failed && t.signature && block ? fingerprint({
				content: block.content,
				isError: failed,
				code: d.error?.code ?? null
			}) : null;
			const prev = s.previousFailure;
			if (failed && t.signature && resultHash) {
				const same = prev?.signature === t.signature && prev?.resultHash === resultHash && prev?.turn === d.turn;
				const failure = {
					signature: t.signature,
					resultHash,
					turn: d.turn,
					seqs: [...same ? prev.seqs : [], t.seq].slice(-10),
					steps: [...same ? prev.steps : [], t.step].slice(-10)
				};
				s.previousFailure = failure;
				if (failure.seqs.length >= 3) {
					const id = `repeat:${d.turn}:${t.signature.slice(0, 16)}`;
					const finding = {
						id,
						kind: "repeated-failure",
						turn: d.turn,
						seqs: failure.seqs,
						steps: failure.steps,
						title: `第 ${d.turn} 轮 · 同一操作连续失败 ${failure.seqs.length} 次`,
						detail: "参数与错误结果指纹相同；这是重复失败证据，不是确定的空转或质量判决。"
					};
					const old = s.findings.findIndex((f) => f.id === id);
					const nextFindings = s.findings.slice();
					if (old >= 0) nextFindings[old] = finding;
					else {
						s.findingCount++;
						nextFindings.push(finding);
					}
					s.findings = nextFindings.length > 30 ? nextFindings.slice(-30) : nextFindings;
				}
			} else s.previousFailure = null;
		}
	} else if (event.type === "step/end") {
		if (s.open?.turn === d.turn && s.open.step === d.step) settle(s, state, event.time, null, null);
		flushStepCalls(s, state, d.turn, d.step);
	} else if (event.type === "turn/end") {
		if (s.open) settle(s, state, event.time, null, null);
		if (s.stepCalls.length && s.stepTokens && s.stepTokens.turn === d.turn) flushStepCalls(s, state, s.stepTokens.turn, s.stepTokens.step);
		if (s.turn) {
			const turn = cowTurn(s, state);
			turn.endedAt = event.time;
			const row = {
				n: turn.number,
				start: turn.startedAt,
				end: event.time,
				tokens: turn.stats.tokens,
				tools: turn.stats.tools,
				calls: turn.stats.calls
			};
			const nextTurns = s.turns.length >= 500 ? s.turns.slice(s.turns.length + 1 - 500) : s.turns.slice();
			nextTurns.push(row);
			s.turns = nextTurns;
		}
		s.tools = [];
		s.previousFailure = null;
	}
	return s;
}
const wireCache = /* @__PURE__ */ new WeakMap();
function buildView(s) {
	return {
		version: s.version,
		sessionId: s.sessionId,
		seq: s.seq,
		updatedAt: s.updatedAt,
		totals: s.totals,
		models: s.models,
		days: s.days,
		turn: s.turn,
		pending: s.open ? {
			turn: s.open.turn,
			step: s.open.step,
			start: s.open.start,
			reasoningFirst: s.open.reasoningFirst,
			reasoningLast: s.open.reasoningLast,
			lastContentAt: s.open.lastContentAt
		} : null,
		findings: s.findings,
		findingCount: s.findingCount,
		context: {
			window: s.contextWindow,
			surface: {
				...s.surface,
				total: surfaceTotal(s.surface),
				partial: s.surfacePartial || s.surfaceRev !== 1
			},
			projected: surfaceTotal(s.surface)
		},
		requests: s.requests,
		cwd: s.cwd,
		preset: s.preset,
		prompts: s.prompts,
		toolStats: s.toolStats,
		skillStats: s.skillStats,
		turns: s.turns
	};
}
function viewOf(s) {
	let wire = wireCache.get(s);
	if (wire === void 0) {
		wire = buildView(s);
		wireCache.set(s, wire);
	}
	return wire;
}
// src/insights/projection.ts
const number = z.number().finite().nonnegative();
const signed = z.number().finite();
const nullableTime = z.number().finite().nullable();
const stats = z.object({
	calls: number,
	reported: number,
	exactTotals: number,
	tokens: number,
	input: number,
	output: number,
	cacheRead: number,
	cacheWrite: number,
	cacheReports: number.optional(),
	reasoning: number,
	reasoningReports: number,
	modelMs: number,
	timedCalls: number,
	firstMs: number,
	firstSamples: number,
	reasoningMs: number,
	tools: number,
	toolErrors: number,
	toolMs: number,
	bashMs: number.optional(),
	retries: number
});
const route = z.object({
	provider: z.string(),
	model: z.string(),
	effort: z.string().nullable().optional()
});
const finding = z.object({
	id: z.string(),
	kind: z.string(),
	turn: number,
	seqs: z.array(number),
	steps: z.array(number),
	title: z.string(),
	detail: z.string()
});
const turn = z.object({
	number,
	startedAt: z.number().finite(),
	endedAt: nullableTime,
	steps: number,
	stats,
	route: route.optional()
}).nullable();
const pending = z.object({
	turn: number,
	step: number,
	start: nullableTime,
	reasoningFirst: nullableTime,
	reasoningLast: nullableTime,
	lastContentAt: nullableTime
}).nullable();
const optNum = number.optional();
const dayModels = z.array(z.object({
	provider: z.string(),
	model: z.string(),
	effort: z.string().optional(),
	tokens: number,
	calls: optNum,
	input: optNum,
	output: optNum,
	cacheRead: optNum,
	cacheWrite: optNum,
	cacheReports: optNum,
	reasoning: optNum,
	reasoningReports: optNum,
	modelMs: optNum,
	firstMs: optNum,
	firstSamples: optNum
}));
const days = z.array(z.object({
	start: z.number().int().nonnegative(),
	tokens: number,
	models: dayModels
})).max(SLOT_CAP);
const usage = z.object({
	input: number,
	output: number,
	cacheRead: number,
	cacheWrite: number,
	reasoning: number.nullable(),
	cacheReported: z.boolean().optional(),
	tokens: number,
	exact: z.boolean()
}).nullable();
const bucketKeys = z.enum([
	"system",
	"tools",
	"memory",
	"files",
	"results",
	"conversation"
]);
const surface = z.object({
	system: number,
	tools: number,
	memory: number,
	files: number,
	results: number,
	conversation: number
});
const surfaceTotals = surface.extend({ total: number });
const surfaceDelta = z.object({
	system: signed,
	tools: signed,
	memory: signed,
	files: signed,
	results: signed,
	conversation: signed,
	total: signed
});
const requestRow = z.object({
	turn: number,
	step: number,
	seq: z.number().int(),
	endedAt: z.number().finite(),
	route,
	usage,
	firstMs: nullableTime,
	modelMs: nullableTime,
	reasoningMs: nullableTime,
	surface: surfaceTotals,
	delta: surfaceDelta
});
const context = z.object({
	window: number.nullable(),
	surface: surfaceTotals.extend({ partial: z.boolean() }),
	projected: number
});
const toolStat = z.object({
	name: z.string(),
	calls: number,
	errors: number,
	toolMs: number,
	stepTokens: number,
	resultChars: number
});
const skillStat = z.object({
	name: z.string(),
	modelCalls: number,
	userCalls: number,
	errors: number,
	toolMs: number,
	stepTokens: number,
	injectedChars: number,
	lastSeen: number
});
const turnRow = z.object({
	n: number,
	start: z.number().finite(),
	end: z.number().finite(),
	tokens: number,
	tools: number,
	calls: number
});
const viewSchema = z.object({
	version: z.literal(5),
	sessionId: z.string(),
	seq: z.number().int().min(-1),
	updatedAt: z.number().finite(),
	totals: stats,
	models: z.array(stats.extend({
		provider: z.string(),
		model: z.string(),
		effort: z.string().optional()
	})),
	days,
	turn,
	pending,
	findings: z.array(finding).max(30),
	findingCount: number,
	context,
	requests: z.array(requestRow).max(60),
	cwd: z.string().nullable(),
	preset: z.string().nullable(),
	prompts: number,
	toolStats: z.array(toolStat),
	skillStats: z.array(skillStat),
	turns: z.array(turnRow).max(500)
});
const stateSchema = z.object({
	version: z.literal(5),
	surfaceRev: z.literal(1).optional(),
	sessionId: z.string(),
	skip: number,
	seq: z.number().int().min(-1),
	updatedAt: z.number().finite(),
	route,
	totals: stats,
	models: z.array(stats.extend({
		provider: z.string(),
		model: z.string()
	})),
	days,
	turn,
	cwd: z.string().nullable(),
	preset: z.string().nullable(),
	prompts: number,
	stepTokens: z.object({
		turn: number,
		step: number,
		tokens: number
	}).nullable(),
	stepCalls: z.array(z.object({
		name: z.string(),
		skillName: z.string().optional()
	})).max(500),
	toolStats: z.array(toolStat),
	skillStats: z.array(skillStat),
	turns: z.array(turnRow).max(500),
	open: z.object({
		turn: number,
		step: number,
		start: nullableTime,
		first: nullableTime,
		reasoningFirst: nullableTime,
		reasoningLast: nullableTime,
		lastContentAt: nullableTime,
		usage,
		route
	}).nullable(),
	tools: z.array(z.object({
		id: z.string(),
		name: z.string(),
		start: z.number().finite(),
		seq: number,
		step: number,
		route,
		signature: z.string().nullable(),
		skillName: z.string().optional()
	})),
	previousFailure: z.object({
		signature: z.string(),
		resultHash: z.string(),
		turn: number,
		seqs: z.array(number),
		steps: z.array(number)
	}).nullable(),
	findings: z.array(finding).max(30),
	findingCount: number,
	contextWindow: number.nullable(),
	surfaceNodes: z.array(z.object({
		seq: z.number().int(),
		bucket: bucketKeys,
		tokens: number
	})).max(3e3),
	surface,
	surfacePartial: z.boolean(),
	lastSurface: surfaceTotals.nullable(),
	requests: z.array(requestRow).max(60)
});
async function installProjection(ctx) {
	await ctx.sessionProjections.register({
		key: "watcherInsights",
		stateVersion: 5,
		stateSchema,
		init: (header, inherited) => stateSchema.parse(initialState(header, inherited)),
		apply: (state, event) => reduceEvent(state, event),
		wire: {
			viewSchema,
			view: (state) => viewOf(state)
		}
	});
	ctx.inject(["sessions"], (c) => {
		try {
			for (const session of c.sessions.list?.() ?? []) try {
				c.sessionProjections.snapshot(session, [KEY]);
			} catch (error) {
				c.logger?.warn?.(`dsh-watcher: projection warm-up failed for a session: ${String(error)}`);
			}
		} catch (error) {
			c.logger?.warn?.(`dsh-watcher: session warm-up skipped: ${String(error)}`);
		}
	});
}
// src/log.ts
const SECRET = /((?:token|key|secret|password|authorization|bearer)[^\s:=]{0,24}[:=]\s*)[^\s&]+/gi;
const QUERY_SECRET = /([?&](?:token|key|secret|password|auth)=)[^&#\s]+/gi;
function redact(value) {
	return (value instanceof Error ? value.stack || value.message : String(value)).replace(SECRET, "$1[redacted]").replace(QUERY_SECRET, "$1[redacted]");
}
function logInfo(message) {
	console.log(redact(message));
}
// src/dsh-watcher.ts
const name = "dsh-watcher";
const inject = ["sessionProjections", "sessions"];
async function apply(ctx) {
	await installProjection(ctx);
	logInfo("[my-plugins/dsh-watcher] loaded");
}
export { apply, inject, name };
