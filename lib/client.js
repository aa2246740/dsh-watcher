window.__ModuleLoader__.load({
	id: "dsh-watcher",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom = require("react-dom");
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/hub/history.ts
		/**
		* Pull every older RC8 page in order. The Session remains the sole owner of
		* history continuity; this helper only repeats its public, read-only paging
		* verb and fails closed if one request does not advance the visible head.
		*/
		async function loadCompleteHistory({ read, loadOlder, signal, maxPages = 1e3 }) {
			let pages = 0;
			while (pages < maxPages) {
				if (signal.aborted) return {
					kind: "cancelled",
					pages
				};
				const before = read();
				if (!before.hasMore) return {
					kind: "complete",
					pages
				};
				if (before.loadingOlder) return {
					kind: "blocked",
					pages,
					reason: "busy"
				};
				await loadOlder();
				if (signal.aborted) return {
					kind: "cancelled",
					pages
				};
				const after = read();
				if (!after.hasMore) return {
					kind: "complete",
					pages: pages + 1
				};
				if (after.headKey === before.headKey) return {
					kind: "blocked",
					pages,
					reason: "no-progress"
				};
				pages += 1;
			}
			return {
				kind: "blocked",
				pages,
				reason: "page-limit"
			};
		}
		// src/client/history-loader.ts
		/**
		* Build the explicit whole-history loader for one Session: repeat the
		* Session's public, read-only paging verb until the head stops moving, using
		* the same conversation head key the header overlay reports. Nothing starts
		* it automatically — only a user action does.
		*/
		function createCompleteHistoryLoader(uiConversation, sessionId, session) {
			return (signal) => loadCompleteHistory({
				signal,
				loadOlder: () => session.loadOlder(),
				read: () => {
					const sessionSnapshot = session.getSnapshot();
					const chat = uiConversation.binding(sessionId).snapshot.getSnapshot().views.get("chat");
					if (chat === void 0) throw new Error("dsh-watcher: Chat conversation target is unavailable");
					const firstNode = chat.legacy.nodes[0];
					const firstTurn = chat.timeline.turnOrder[0];
					return {
						hasMore: sessionSnapshot.hasMore,
						loadingOlder: sessionSnapshot.loadingOlder,
						headKey: `${firstTurn ?? "none"}:${firstNode?.seq ?? "none"}:${chat.legacy.nodes.length}`
					};
				}
			});
		}
		// src/hub/follow.ts
		/**
		* Follow versus pin state for the work rail.
		*
		* The rail follows the newest recorded occurrence by default. Selecting
		* history or scrolling away pins the viewport; later occurrences and result
		* updates increment `unread` without yanking the reader away from evidence.
		*/
		function createFollow() {
			let follow = true;
			let unread = 0;
			let selectedId = null;
			let lastCursor = null;
			let observedOccurrenceIds = [];
			function snapshot() {
				return {
					follow,
					unread,
					selectedId
				};
			}
			function catchUp() {
				follow = true;
				unread = 0;
				selectedId = null;
			}
			return {
				snapshot,
				/** Counts appended occurrences or a settled live result while pinned. */
				onPicture(picture) {
					const groups = picture.nodes;
					if (groups.length === 0) {
						lastCursor = null;
						observedOccurrenceIds = [];
						catchUp();
						return snapshot();
					}
					const occurrenceIds = groups.flatMap((group) => group.items.map((item) => `${group.id}:${item.id}`));
					const group = groups.at(-1);
					const item = group?.items.at(-1);
					const cursor = group === void 0 ? null : item === void 0 ? group.id : `${group.id}:${item.id}:${item.status}:${item.resultSeq ?? "open"}:${item.resultTime ?? "open"}`;
					if (cursor !== null && cursor !== lastCursor) {
						if (!follow && lastCursor !== null) {
							const previousIds = new Set(observedOccurrenceIds);
							const appended = occurrenceIds.filter((id) => !previousIds.has(id)).length;
							unread += Math.max(1, appended);
						}
						lastCursor = cursor;
						if (follow) selectedId = null;
					}
					observedOccurrenceIds = occurrenceIds;
					return snapshot();
				},
				onSelect(id) {
					follow = false;
					selectedId = id;
					return snapshot();
				},
				onScroll({ atBottom }) {
					if (atBottom) {
						if (unread === 0 && selectedId === null) follow = true;
					} else if (follow) follow = false;
					return snapshot();
				},
				setFollow(next) {
					if (next) catchUp();
					else follow = false;
					return snapshot();
				},
				backToLatest() {
					catchUp();
					return snapshot();
				},
				/** Drop a pinned selection without re-arming follow: closing the inspector keeps the rail where the user left it. */
				clearSelection() {
					selectedId = null;
					return snapshot();
				},
				reset() {
					catchUp();
					lastCursor = null;
					observedOccurrenceIds = [];
					return snapshot();
				}
			};
		}
		// src/client/anchored-position.ts
		/*!
		* Copyright (c) 2026 DeepSeek
		* SPDX-License-Identifier: MIT
		*
		* Below/start placement copied from DeepSeek Harness:
		* - 0.2.1-rc.5 packages/client/ui-primitives/src/useAnchoredPosition.ts
		* - 0.2.2-rc.5 packages/client/ui-primitives/src/overlay-top-margin.ts
		* The permission notice ships in THIRD_PARTY_NOTICES.md.
		*
		* Harness 0.2.1 exported useAnchoredPosition from
		* `@deepseek-ai/dsh-client-ui-primitives`. 0.2.2-rc.5 removed it, so an
		* injected import was `undefined` and the header button threw as soon as it
		* rendered. Watcher owns this copy so one bundle runs on every supported line.
		*/
		/**
		* Keep the portaled Watcher panel anchored below its header trigger.
		*/
		/**
		* Place the panel below the anchor, aligned to its left edge, and clamp it
		* inside the viewport. A zero panel dimension (not yet laid out) skips that
		* axis's clamp, matching the Harness hook.
		* @returns fixed `left` / `top` coordinates for the panel.
		*/
		function placeBelowAnchor(input) {
			const { anchor, panel, viewport, gap, margin, topMargin } = input;
			let left = anchor.left;
			let top = anchor.bottom + gap;
			if (panel.width > 0) left = Math.min(Math.max(left, margin), viewport.width - panel.width - margin);
			if (panel.height > 0) top = Math.min(Math.max(top, topMargin), viewport.height - panel.height - margin);
			return {
				left,
				top
			};
		}
		/**
		* Resolve the top margin an overlay keeps from the viewport edge.
		* Clearance and fullscreen are arguments so the Harness cases can be checked
		* without a document. `frameTopMargin` is what the hook calls.
		* @param min - the overlay's own viewport margin, used as the floor.
		* @param clearance - `--dsh-frame-top-clearance` in px, or NaN when unset.
		* @param fullscreen - whether the frame strip is hidden.
		* @param anchor - viewport rect of the control that opened the overlay.
		* @param gap - distance kept below `anchor`.
		* @returns frame clearance plus 20px (20px in fullscreen), never below `min`.
		* While `anchor.top` is inside the viewport the result does not exceed
		* `anchor.bottom + gap`, so a control in the desktop title bar stays next to its panel.
		*/
		function overlayTopMargin(min, clearance, fullscreen, anchor, gap = 0) {
			if (Number.isNaN(clearance)) return min;
			const cap = anchor !== void 0 && anchor.top >= 0 ? anchor.bottom + gap : Number.POSITIVE_INFINITY;
			return Math.max(min, Math.min((fullscreen ? 0 : clearance) + 20, cap));
		}
		function frameTopMargin(min, anchor, gap = 0) {
			const root = document.documentElement;
			return overlayTopMargin(min, Number.parseFloat(getComputedStyle(root).getPropertyValue("--dsh-frame-top-clearance")), root.hasAttribute("data-fullscreen"), anchor, gap);
		}
		/**
		* 将拖拽缩放后的浮窗约束在当前视口边距内，
		* 保证左边缘、下边缘及左下角缩放手柄始终可见且可交互。
		*/
		function clampOverlayFrame(pos, size, viewport, margin) {
			const availW = Math.max(1, viewport.width - margin * 2);
			const availH = Math.max(1, viewport.height - margin * 2);
			const width = Math.min(Math.max(1, size.width), availW);
			const height = Math.min(Math.max(1, size.height), availH);
			return {
				right: Math.min(Math.max(pos.right, margin), Math.max(margin, viewport.width - width - margin)),
				top: Math.min(Math.max(pos.top, margin), Math.max(margin, viewport.height - height - margin)),
				width,
				height
			};
		}
		/**
		* Track the anchor while open and return the panel's fixed coordinates.
		* Re-runs on scroll (capture phase), resize, and the panel's own size changes.
		* @returns `left` / `top`, or `null` before the first measurement.
		*/
		function useAnchoredPosition(options) {
			const { open, anchorRef, panelRef, gap, margin } = options;
			const [position, setPosition] = (0, react.useState)(null);
			(0, react.useLayoutEffect)(() => {
				if (!open) {
					setPosition(null);
					return;
				}
				const place = () => {
					const rect = anchorRef.current?.getBoundingClientRect();
					if (rect === void 0) return;
					const panel = panelRef.current;
					setPosition(placeBelowAnchor({
						anchor: {
							left: rect.left,
							bottom: rect.bottom
						},
						panel: {
							width: panel?.offsetWidth ?? 0,
							height: panel?.offsetHeight ?? 0
						},
						viewport: {
							width: window.innerWidth,
							height: window.innerHeight
						},
						gap,
						margin,
						topMargin: frameTopMargin(margin, {
							top: rect.top,
							bottom: rect.bottom
						}, gap)
					}));
				};
				place();
				window.addEventListener("scroll", place, true);
				window.addEventListener("resize", place);
				const panel = panelRef.current;
				let observer = null;
				if (typeof ResizeObserver !== "undefined" && panel !== null) {
					observer = new ResizeObserver(place);
					observer.observe(panel);
				}
				return () => {
					observer?.disconnect();
					window.removeEventListener("scroll", place, true);
					window.removeEventListener("resize", place);
				};
			}, [
				open,
				anchorRef,
				panelRef,
				gap,
				margin
			]);
			return position;
		}
		// src/hub/aggregation.ts
		function identityOf(item) {
			if (item.intentKey !== null) return {
				kind: "mutable-target",
				key: `target\u0000${item.intentKey}`
			};
			if (item.toolName === "read" && item.target !== null) return {
				kind: "shared-target",
				key: `target\u0000read\u0000${item.target}`
			};
			if (item.signature !== null) return {
				kind: "exact-call",
				key: `exact\u0000${item.signature}`
			};
			return {
				kind: "single",
				key: `single\u0000${item.id}`
			};
		}
		function emptyStatusCounts() {
			return {
				running: 0,
				waiting: 0,
				success: 0,
				failure: 0,
				returned: 0,
				interrupted: 0,
				unknown: 0
			};
		}
		function countStatuses(items) {
			const counts = emptyStatusCounts();
			for (const item of items) counts[item.status] += 1;
			return counts;
		}
		/**
		* Group one phase for analysis without changing evidence identity or order.
		*
		* - Mutable calls may group by operation + target so changed inputs remain
		*   comparable as iterations.
		* - Reads may group by one exact file target so different line windows stay
		*   comparable.
		* - Search, Glob, Grep, Bash, and every other tool require exact normalized
		*   arguments. Sharing a cwd, broad path, tool name, or translated title is
		*   never enough.
		* - Messages and otherwise unsigned records remain singletons.
		*/
		function clusterWorkItems(items) {
			const accumulators = /* @__PURE__ */ new Map();
			for (const item of items) {
				const identity = identityOf(item);
				const existing = accumulators.get(identity.key);
				if (existing === void 0) accumulators.set(identity.key, {
					basis: identity.kind,
					first: item,
					rest: []
				});
				else existing.rest.push(item);
			}
			const clusters = [];
			for (const accumulator of accumulators.values()) {
				const clusterItems = [accumulator.first, ...accumulator.rest];
				const latest = clusterItems[clusterItems.length - 1];
				if (latest === void 0) continue;
				clusters.push({
					id: `cluster:${accumulator.first.id}`,
					basis: accumulator.basis,
					title: accumulator.first.title,
					items: clusterItems,
					executionCount: clusterItems.length,
					stepCount: new Set(clusterItems.map((item) => item.step)).size,
					retryCount: clusterItems.filter((item) => item.retryOf !== null).length,
					iterationCount: clusterItems.filter((item) => item.iterationIndex > 0).length,
					latestStatus: latest.status,
					statusCounts: countStatuses(clusterItems)
				});
			}
			return clusters;
		}
		function clusterOutcomeSummary(cluster) {
			const counts = cluster.statusCounts;
			return [
				counts.running > 0 ? `${counts.running} 进行中` : null,
				counts.waiting > 0 ? `${counts.waiting} 等待` : null,
				counts.success > 0 ? `${counts.success} 成功` : null,
				counts.failure > 0 ? `${counts.failure} 失败` : null,
				counts.returned > 0 ? `${counts.returned} 已返回` : null,
				counts.interrupted > 0 ? `${counts.interrupted} 已中断` : null,
				counts.unknown > 0 ? `${counts.unknown} 未知` : null
			].filter((part) => part !== null).join(" · ");
		}
		// src/observation/model-trace.ts
		function isRecord$1(value) {
			return typeof value === "object" && value !== null && !Array.isArray(value);
		}
		function finiteNumber(value) {
			return typeof value === "number" && Number.isFinite(value) ? value : null;
		}
		function nonNegativeNumber(value) {
			const number = finiteNumber(value);
			return number !== null && number >= 0 ? number : null;
		}
		function locationOf(value) {
			const data = value.data;
			if (!isRecord$1(data)) return null;
			const turn = finiteNumber(data.turn);
			const step = finiteNumber(data.step);
			const seq = finiteNumber(value.seq);
			const time = finiteNumber(value.time);
			return turn === null || step === null || seq === null || time === null ? null : {
				turn,
				step,
				seq,
				time
			};
		}
		function reasoningTokensOf(value) {
			return isRecord$1(value) ? nonNegativeNumber(value.reasoningTokens) : null;
		}
		function reasoningTextOf(value) {
			if (!isRecord$1(value) || !Array.isArray(value.content)) return null;
			const parts = value.content.flatMap((block) => isRecord$1(block) && block.type === "reasoning" && typeof block.text === "string" ? [block.text] : []);
			return parts.length === 0 ? null : parts.join("\n\n");
		}
		function chunkEventOf(location, chunk) {
			if (!isRecord$1(chunk) || typeof chunk.type !== "string") return null;
			if (chunk.type === "reasoning-delta") return typeof chunk.text === "string" && chunk.text !== "" ? {
				...location,
				kind: "reasoning-delta",
				text: chunk.text
			} : null;
			if (chunk.type === "text-delta") return typeof chunk.text === "string" && chunk.text !== "" ? {
				...location,
				kind: "output-delta"
			} : null;
			if (chunk.type === "tool-call-delta") return typeof chunk.argumentsDelta === "string" && chunk.argumentsDelta !== "" || typeof chunk.name === "string" ? {
				...location,
				kind: "output-delta"
			} : null;
			if (chunk.type === "usage") return {
				...location,
				kind: "usage",
				reasoningTokens: reasoningTokensOf(chunk.usage)
			};
			return null;
		}
		function packedRunEventOf(location, type, parts, gaps, name) {
			const tool = type === "tool-call-chunks";
			if (!Array.isArray(parts) || !parts.length || !parts.every((p) => typeof p === "string") || !Array.isArray(gaps) || gaps.length !== parts.length - 1 || !gaps.every(Number.isSafeInteger)) return null;
			let time = location.time;
			const fragments = [];
			for (let i = 0; i < parts.length; i++) {
				if (i > 0) time += gaps[i - 1];
				if (!Number.isSafeInteger(time)) return null;
				const text = parts[i];
				if (text !== "" || tool && typeof name === "string") fragments.push({
					seq: location.seq + i,
					time,
					text
				});
			}
			const first = fragments[0];
			if (!first) return null;
			const base = {
				...location,
				time: first.time,
				lastSeq: location.seq + parts.length - 1
			};
			return type === "reasoning-chunks" ? {
				...base,
				kind: "reasoning-delta",
				text: fragments.map((f) => f.text).join(""),
				fragments
			} : {
				...base,
				kind: "output-delta"
			};
		}
		function streamEventsOf(base, stream) {
			if (!Array.isArray(stream)) return [];
			const events = [];
			let seq = base.seq;
			for (const record of stream) {
				if (!isRecord$1(record) || typeof record.type !== "string") continue;
				if (record.type === "chunk") {
					const time = finiteNumber(record.time);
					if (time === null) continue;
					const event = chunkEventOf({
						...base,
						seq,
						time
					}, record.chunk);
					if (event !== null) {
						events.push(event);
						seq += 1;
					}
					continue;
				}
				if (record.type !== "reasoning-chunks" && record.type !== "text-chunks" && record.type !== "tool-call-chunks") continue;
				const time0 = finiteNumber(record.time0);
				if (time0 === null) continue;
				const event = packedRunEventOf({
					...base,
					seq,
					time: time0
				}, record.type, record.type === "tool-call-chunks" ? record.args : record.texts, record.dt, record.name);
				if (event !== null) {
					events.push(event);
					seq = (event.lastSeq ?? event.seq) + 1;
				}
			}
			return events;
		}
		function messageEventOf(location, data) {
			return {
				...location,
				kind: "message",
				reasoningText: reasoningTextOf(data.message),
				reasoningTokens: reasoningTokensOf(data.usage)
			};
		}
		/** Expand one Session/Conversation value into the model-stage events it carries. */
		function modelTraceEventsOf(value) {
			if (!isRecord$1(value) || typeof value.type !== "string") return [];
			const location = locationOf(value);
			if (location === null || !isRecord$1(value.data)) return [];
			const data = value.data;
			if (value.type === "step/start") return [{
				...location,
				kind: "step-start"
			}];
			if (value.type === "step/end") return [{
				...location,
				kind: "step-end"
			}];
			if (value.type === "llm/retry") {
				const retry = nonNegativeNumber(data.retry);
				const delayMs = nonNegativeNumber(data.delayMs);
				return retry === null || delayMs === null ? [] : [{
					...location,
					kind: "retry",
					retry,
					delayMs
				}];
			}
			if (value.type === "assistant/attempt") return streamEventsOf(location, data.stream);
			if (value.type === "assistant/message") return [...streamEventsOf(location, data.stream), messageEventOf(location, data)];
			if (value.type === "chunkrow/reasoning-chunks" || value.type === "chunkrow/text-chunks" || value.type === "chunkrow/tool-call-chunks") {
				const event = packedRunEventOf(location, value.type === "chunkrow/reasoning-chunks" ? "reasoning-chunks" : value.type === "chunkrow/text-chunks" ? "text-chunks" : "tool-call-chunks", value.type === "chunkrow/tool-call-chunks" ? data.args : data.texts, data.dt, data.name);
				return event === null ? [] : [event];
			}
			if (value.type === "assistant/live-chunk") {
				const event = chunkEventOf(location, data.chunk);
				return event === null ? [] : [event];
			}
			return [];
		}
		/** Parse only the first model-stage event carried by one value. */
		function modelTraceEventOf(value) {
			return modelTraceEventsOf(value)[0] ?? null;
		}
		function runningAttempt(attempt, startedAt) {
			return {
				kind: "running",
				attempt,
				startedAt,
				firstTokenTime: null,
				firstReasoningTime: null,
				lastReasoningTime: null,
				firstOutputTime: null,
				reasoningText: "",
				fragments: []
			};
		}
		function startModelStepTrace(event) {
			return {
				turn: event.turn,
				step: event.step,
				startSeq: event.seq,
				lastSeq: event.seq,
				startTime: event.time,
				attempts: [runningAttempt(1, event.time)],
				reasoningTokens: null
			};
		}
		function replaceLast(attempts, attempt) {
			if (attempts.length === 1) return [attempt];
			return [
				attempts[0],
				...attempts.slice(1, -1),
				attempt
			];
		}
		function appendAttempt(attempts, attempt) {
			return [...attempts, attempt];
		}
		function sameStep(trace, event) {
			return trace.turn === event.turn && trace.step === event.step;
		}
		/** Fold one normalized event without discarding reasoning from a retried attempt. */
		function updateModelStepTrace(trace, event) {
			if (!sameStep(trace, event) || event.kind === "step-start") return trace;
			const current = {
				...trace,
				lastSeq: Math.max(trace.lastSeq, event.lastSeq ?? event.seq)
			};
			const attempt = trace.attempts.at(-1);
			if (attempt === void 0) return trace;
			if (event.kind === "usage") return event.reasoningTokens === null ? current : {
				...current,
				reasoningTokens: event.reasoningTokens
			};
			if (event.kind === "reasoning-delta") {
				if (attempt.kind !== "running") return current;
				const fragments = event.fragments ?? [{
					seq: event.seq,
					time: event.time,
					text: event.text
				}];
				return {
					...current,
					attempts: replaceLast(trace.attempts, {
						...attempt,
						firstTokenTime: attempt.firstTokenTime ?? event.time,
						firstReasoningTime: attempt.firstReasoningTime ?? event.time,
						lastReasoningTime: fragments.at(-1)?.time ?? event.time,
						reasoningText: attempt.reasoningText + event.text,
						fragments: [...attempt.fragments, ...fragments]
					})
				};
			}
			if (event.kind === "output-delta") {
				if (attempt.kind !== "running") return current;
				return {
					...current,
					attempts: replaceLast(trace.attempts, {
						...attempt,
						firstTokenTime: attempt.firstTokenTime ?? event.time,
						firstOutputTime: attempt.firstOutputTime ?? event.time
					})
				};
			}
			if (event.kind === "retry") {
				if (attempt.kind !== "running") return current;
				const retried = {
					...attempt,
					kind: "retried",
					endedAt: event.time,
					retry: event.retry,
					retryDelayMs: event.delayMs
				};
				return {
					...current,
					attempts: appendAttempt(replaceLast(trace.attempts, retried), runningAttempt(attempt.attempt + 1, null))
				};
			}
			if (event.kind === "message") {
				const reasoningTokens = event.reasoningTokens ?? trace.reasoningTokens;
				if (attempt.kind !== "running") return {
					...current,
					reasoningTokens
				};
				return {
					...current,
					reasoningTokens,
					attempts: replaceLast(trace.attempts, {
						...attempt,
						kind: "complete",
						endedAt: event.time,
						reasoningText: event.reasoningText ?? attempt.reasoningText
					})
				};
			}
			if (attempt.kind !== "running") return current;
			return {
				...current,
				attempts: replaceLast(trace.attempts, {
					...attempt,
					kind: "interrupted",
					endedAt: event.time
				})
			};
		}
		function attemptEnd(attempt, now) {
			return attempt.kind === "running" ? now : attempt.endedAt;
		}
		function firstTokenTime(trace) {
			for (const attempt of trace.attempts) if (attempt.firstTokenTime !== null) return attempt.firstTokenTime;
			return null;
		}
		function visibleReasoningDuration(trace, _now) {
			let sampled = false;
			let total = 0;
			for (const attempt of trace.attempts) {
				if (attempt.firstReasoningTime === null || attempt.lastReasoningTime === null) continue;
				if (attempt.firstOutputTime !== null && attempt.lastReasoningTime > attempt.firstOutputTime) continue;
				sampled = true;
				const end = attempt.lastReasoningTime;
				total += Math.max(0, end - attempt.firstReasoningTime);
			}
			return sampled ? total : null;
		}
		/** Derive additive display segments without calling unobserved latency Thinking. */
		function modelStageMetrics(trace, now) {
			const last = trace.attempts.at(-1);
			const live = last?.kind === "running";
			const end = last === void 0 ? null : attemptEnd(last, now);
			const totalMs = trace.startTime === null || end === null ? null : Math.max(0, end - trace.startTime);
			const firstToken = firstTokenTime(trace);
			const firstResponseMs = trace.startTime === null || firstToken === null ? null : Math.max(0, firstToken - trace.startTime);
			const visibleReasoningMs = visibleReasoningDuration(trace, now);
			const finalReasoning = last?.lastReasoningTime ?? null;
			const outputStart = last?.firstOutputTime ?? null;
			const outputMs = outputStart === null || end === null || live && finalReasoning !== null && last?.firstOutputTime === null ? null : Math.max(0, end - outputStart);
			const attributed = (firstResponseMs ?? 0) + (visibleReasoningMs ?? 0) + (outputMs ?? 0);
			const unattributedMs = totalMs === null ? null : Math.max(0, totalMs - attributed);
			return {
				kind: trace.startTime === null ? "partial" : "measured",
				live,
				totalMs,
				firstResponseMs,
				visibleReasoningMs,
				outputMs,
				unattributedMs
			};
		}
		function hasReasoningEvidence(trace) {
			return trace.attempts.some((attempt) => attempt.reasoningText.trim() !== "" || attempt.fragments.length > 0);
		}
		// src/observation/fold.ts
		const EMPTY_NOW = Object.freeze({
			phase: "other",
			label: "",
			status: "unknown"
		});
		const EMPTY_PICTURE = Object.freeze({
			nodes: [],
			turns: [],
			now: EMPTY_NOW,
			actionCount: 0,
			stepCount: 0,
			turnCount: 0,
			parallelStepCount: 0,
			retryCount: 0,
			iterationCount: 0,
			pendingCount: 0,
			unconfirmedFailureCount: 0,
			running: false,
			partialHistory: false
		});
		function isRecord(value) {
			return typeof value === "object" && value !== null && !Array.isArray(value);
		}
		function recordAt(value, key) {
			if (!isRecord(value)) return null;
			const child = value[key];
			return isRecord(child) ? child : null;
		}
		function stringAt(value, key) {
			return isRecord(value) && typeof value[key] === "string" ? value[key] : null;
		}
		function numberAt(value, key) {
			return isRecord(value) && typeof value[key] === "number" && Number.isFinite(value[key]) ? value[key] : null;
		}
		function parseArgs(raw) {
			if (isRecord(raw)) return raw;
			if (typeof raw !== "string" || raw.trim() === "") return {};
			try {
				const parsed = JSON.parse(raw);
				return isRecord(parsed) ? parsed : {};
			} catch {
				return {};
			}
		}
		function stableValue(value) {
			if (Array.isArray(value)) return value.map(stableValue);
			if (!isRecord(value)) return value;
			return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
		}
		/** Stable exact signature used only for evidence-backed retry detection. */
		function normalizedSignature(toolName, args) {
			return `${toolName}\u0000${JSON.stringify(stableValue(args))}`;
		}
		function safeStringify(value) {
			try {
				return JSON.stringify(value, null, 2);
			} catch {
				return String(value);
			}
		}
		function textFromContent(value, output = []) {
			if (Array.isArray(value)) {
				for (const child of value) textFromContent(child, output);
				return output;
			}
			if (!isRecord(value)) return output;
			if (value.type === "text" && typeof value.text === "string") {
				output.push(value.text);
				return output;
			}
			if (typeof value.output === "string") output.push(value.output);
			if (Array.isArray(value.content)) textFromContent(value.content, output);
			if (isRecord(value.message)) textFromContent(value.message, output);
			return output;
		}
		function resultText(value) {
			return textFromContent(value).filter(Boolean).join("\n");
		}
		function findNumberByKeys(value, keys, depth = 0) {
			if (depth > 8) return null;
			if (Array.isArray(value)) {
				for (const child of value) {
					const found = findNumberByKeys(child, keys, depth + 1);
					if (found !== null) return found;
				}
				return null;
			}
			if (!isRecord(value)) return null;
			for (const [key, child] of Object.entries(value)) if (keys.has(key) && typeof child === "number" && Number.isFinite(child)) return child;
			for (const child of Object.values(value)) {
				const found = findNumberByKeys(child, keys, depth + 1);
				if (found !== null) return found;
			}
			return null;
		}
		function findStringByKeys(value, keys, depth = 0) {
			if (depth > 8) return null;
			if (Array.isArray(value)) {
				for (const child of value) {
					const found = findStringByKeys(child, keys, depth + 1);
					if (found !== null) return found;
				}
				return null;
			}
			if (!isRecord(value)) return null;
			for (const [key, child] of Object.entries(value)) if (keys.has(key) && typeof child === "string") return child;
			for (const child of Object.values(value)) {
				const found = findStringByKeys(child, keys, depth + 1);
				if (found !== null) return found;
			}
			return null;
		}
		function findBooleanByKeys(value, keys, depth = 0) {
			if (depth > 6) return null;
			if (Array.isArray(value)) {
				for (const child of value) {
					const found = findBooleanByKeys(child, keys, depth + 1);
					if (found !== null) return found;
				}
				return null;
			}
			if (!isRecord(value)) return null;
			for (const [key, child] of Object.entries(value)) if (keys.has(key) && typeof child === "boolean") return child;
			for (const child of Object.values(value)) {
				const found = findBooleanByKeys(child, keys, depth + 1);
				if (found !== null) return found;
			}
			return null;
		}
		function exitCodeOf(...values) {
			const keys = /* @__PURE__ */ new Set(["exitCode", "exit_code"]);
			for (const value of values) {
				const found = findNumberByKeys(value, keys);
				if (found !== null) return found;
				const text = resultText(value);
				const marker = text.match(/\[exit code:\s*(-?\d+)\]/i) ?? text.match(/"(?:exitCode|exit_code)"\s*:\s*(-?\d+)/);
				if (marker?.[1] !== void 0) return Number(marker[1]);
			}
			return null;
		}
		function signalOf(...values) {
			const keys = /* @__PURE__ */ new Set(["signal"]);
			for (const value of values) {
				const found = findStringByKeys(value, keys);
				if (found !== null) return found;
			}
			return null;
		}
		function errorFlagOf(value) {
			return findBooleanByKeys(value, /* @__PURE__ */ new Set(["isError"])) === true;
		}
		function domainOutcomeOf(...values) {
			for (const value of values) {
				const boolean = findBooleanByKeys(value, /* @__PURE__ */ new Set(["ok", "success"]));
				if (boolean !== null) return boolean ? "success" : "failure";
				const status = findStringByKeys(value, /* @__PURE__ */ new Set(["status", "outcome"]))?.toLowerCase();
				if (status !== void 0 && status !== null) {
					if (/^(ok|success|succeeded|passed|done|completed)$/.test(status)) return "success";
					if (/^(error|failed|failure|denied|cancelled|canceled)$/.test(status)) return "failure";
				}
			}
			return null;
		}
		function parseJsonCandidate(text) {
			const trimmed = text.trim();
			if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return null;
			try {
				const parsed = JSON.parse(trimmed);
				return typeof parsed === "object" && parsed !== null ? parsed : null;
			} catch {
				return null;
			}
		}
		function baseName(path) {
			return path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;
		}
		function stringArg(args, ...keys) {
			for (const key of keys) {
				const value = args[key];
				if (typeof value === "string" && value.trim() !== "") return value;
			}
			return null;
		}
		function commandOf(args) {
			return stringArg(args, "command", "cmd") ?? "";
		}
		function commandPreview(command) {
			const oneLine = command.replace(/\s+/g, " ").trim();
			if (oneLine.length <= 52) return oneLine;
			return `${oneLine.slice(0, 49)}…`;
		}
		function targetOf(name, args) {
			const direct = stringArg(args, "file_path", "path", "url", "query", "pattern", "name", "plugin");
			if (direct !== null) return direct;
			if (name === "bash") return commandOf(args).match(/(?:^|\s)(\.?\.?\/[\w./-]+|\/[\w./-]+)/)?.[1] ?? null;
			return null;
		}
		function isVerificationCommand(command) {
			return /(?:^|\s)(?:test|typecheck|check|verify|lint|vitest|jest|tsc|build)(?:\s|$)|dshx\s+check/i.test(command);
		}
		function isActivationCommand(command) {
			return /dshx\s+(?:activation-plan|sync-artifact|ship|install|start)|dsh\s+plugin\s+(?:add|remove)/i.test(command);
		}
		function phaseOfTool(name, args, callView) {
			const kind = stringAt(callView, "kind");
			if (/^(skill|todo_write|create_goal|update_goal|get_goal|update_plan)$/.test(name)) return "plan";
			if (/^(read|grep|glob|find|search|web_search|web_fetch|web_open)$/.test(name)) return "investigate";
			if (/^(write|edit|apply_patch|imagegen|image_gen)/.test(name)) return "build";
			if (/^(dshx_activation_plan|dshx_sync_artifact|dshx_ship|dshx_install|dshx_start)/.test(name)) return "activate";
			if (/^(dshx_check|dshx_verify|dshx_which|dshx_status)/.test(name)) return "verify";
			if (name.startsWith("cua_") || name.includes("computer")) return "desktop";
			if (name === "bash") {
				const command = commandOf(args);
				if (isActivationCommand(command)) return "activate";
				if (isVerificationCommand(command)) return "verify";
				if (/\b(?:sed|head|tail|ls|find|rg|grep|git\s+(?:status|diff|log|show))\b/.test(command)) return "investigate";
				return "build";
			}
			if (kind === "read" || kind === "search" || kind === "fetch") return "investigate";
			if (kind === "edit" || kind === "delete" || kind === "move") return "build";
			if (kind === "execute") return "build";
			return "other";
		}
		function titleOfTool(name, args, callView) {
			const target = targetOf(name, args);
			if (name === "read") return `读取 ${target === null ? "文件" : baseName(target)}`;
			if (name === "grep") return `搜索 ${stringArg(args, "pattern") ?? "内容"}`;
			if (name === "glob") return `查找 ${stringArg(args, "pattern") ?? "文件"}`;
			if (name === "write") return `写入 ${target === null ? "文件" : baseName(target)}`;
			if (name === "edit") return `修改 ${target === null ? "文件" : baseName(target)}`;
			if (name === "apply_patch") return "应用代码补丁";
			if (name === "bash") {
				const description = stringArg(args, "description");
				if (description !== null) return description;
				const command = commandOf(args);
				return command === "" ? "运行命令" : `运行 ${commandPreview(command)}`;
			}
			if (name === "skill") return "读取工作说明";
			if (name === "todo_write" || name === "update_plan") return "更新工作计划";
			if (name === "create_goal") return "建立任务目标";
			if (name === "update_goal") return "更新任务目标";
			if (name === "get_goal") return "核对任务目标";
			if (name === "dshx_status" || name === "dshx_which") return "核对 DSHX 环境";
			if (name === "dshx_check") return "检查插件合同";
			if (name === "dshx_activation_plan") return "规划插件激活";
			if (name === "dshx_sync_artifact") return "同步插件产物";
			return stringAt(callView, "title") ?? (name.replaceAll("_", " ") || "未知执行");
		}
		function subtitleOfTool(name, args, target) {
			if (target !== null) return target;
			if (name === "bash") return commandOf(args) || name;
			return stringArg(args, "query", "pattern") ?? name;
		}
		function validReadPresentation(value) {
			if (!isRecord(value) || value.card !== "read" || !Array.isArray(value.lines)) return null;
			const lines = [];
			for (const line of value.lines) {
				if (!isRecord(line) || typeof line.number !== "number" || typeof line.text !== "string") return null;
				lines.push({
					number: line.number,
					text: line.text
				});
			}
			const totalLines = typeof value.totalLines === "number" ? value.totalLines : lines.length;
			return {
				kind: "read",
				label: typeof value.title === "string" ? value.title : typeof value.path === "string" ? value.path : "文件",
				lang: typeof value.lang === "string" ? value.lang : null,
				lines,
				totalLines
			};
		}
		function validReadMeta(value) {
			if (!isRecord(value) || !Array.isArray(value.lines) || typeof value.path !== "string") return null;
			const lines = [];
			for (const line of value.lines) {
				if (!isRecord(line) || typeof line.number !== "number" || typeof line.text !== "string") return null;
				lines.push({
					number: line.number,
					text: line.text
				});
			}
			return {
				kind: "read",
				label: value.path,
				lang: typeof value.lang === "string" ? value.lang : null,
				lines,
				totalLines: typeof value.totalLines === "number" ? value.totalLines : lines.length
			};
		}
		function validDiffs(value) {
			if (!Array.isArray(value)) return null;
			const diffs = [];
			for (const diff of value) {
				if (!isRecord(diff) || typeof diff.path !== "string" || typeof diff.newText !== "string") return null;
				if (diff.oldText !== null && typeof diff.oldText !== "string") return null;
				diffs.push({
					path: diff.path,
					oldText: diff.oldText,
					newText: diff.newText
				});
			}
			return diffs;
		}
		function diffFromArgs(name, args) {
			const path = stringArg(args, "file_path", "path");
			if (path === null) return null;
			if (name === "write" && typeof args.content === "string") return {
				kind: "diff",
				diffs: [{
					path,
					oldText: null,
					newText: args.content
				}]
			};
			if (name === "edit" && typeof args.old_string === "string" && typeof args.new_string === "string") return {
				kind: "diff",
				diffs: [{
					path,
					oldText: args.old_string,
					newText: args.new_string
				}]
			};
			return null;
		}
		function presentationOf(pair, rawText, exitCode, signal) {
			const call = isRecord(pair.callView) ? pair.callView : null;
			const result = isRecord(pair.resultView) ? pair.resultView : null;
			if (result?.card === "terminal" || pair.result === null && call?.card === "terminal" || pair.name === "bash") return {
				kind: "terminal",
				command: typeof result?.title === "string" ? result.title : typeof call?.title === "string" ? call.title : commandOf(pair.args),
				cwd: typeof call?.cwd === "string" ? call.cwd : stringArg(pair.args, "workdir", "cwd"),
				output: typeof result?.output === "string" ? result.output : rawText,
				exitCode,
				signal,
				running: pair.result === null
			};
			const read = validReadPresentation(result) ?? validReadMeta(pair.meta);
			if (read !== null) return read;
			const resultDiffs = result?.card === "diff" ? validDiffs(result.diffs) : null;
			const callDiffs = call?.card === "diff" ? validDiffs(call.diffs) : null;
			const diffs = resultDiffs ?? callDiffs;
			if (diffs !== null) return {
				kind: "diff",
				diffs
			};
			const argDiff = diffFromArgs(pair.name, pair.args);
			if (argDiff !== null) return argDiff;
			if (result !== null && result.card !== "generic") return {
				kind: "json",
				data: result
			};
			if (isRecord(pair.meta) || Array.isArray(pair.meta)) return {
				kind: "json",
				data: pair.meta
			};
			const parsed = parseJsonCandidate(rawText);
			if (parsed !== null) return {
				kind: "json",
				data: parsed
			};
			if (rawText !== "") return {
				kind: "text",
				text: rawText
			};
			return { kind: "empty" };
		}
		function recognizedResultView(value) {
			if (!isRecord(value) || typeof value.card !== "string") return false;
			return (/* @__PURE__ */ new Set([
				"generic",
				"terminal",
				"diff",
				"search",
				"read",
				"web"
			])).has(value.card);
		}
		function statusOfTool(pair, exitCode, signal) {
			if (pair.result === null) return "running";
			if (errorFlagOf(pair.result) || signal !== null || exitCode !== null && exitCode !== 0) return "failure";
			if (exitCode === 0) return "success";
			const domain = domainOutcomeOf(pair.meta, pair.resultView, pair.result);
			if (domain !== null) return domain;
			if (recognizedResultView(pair.resultView)) return "success";
			if (pair.orphan && pair.name === "") return "unknown";
			return "returned";
		}
		function mutableIntent(name) {
			return /^(write|edit|apply_patch|imagegen|image_gen)/.test(name);
		}
		function toolItem(pair) {
			const rawText = pair.result === null ? "" : resultText(pair.result);
			const exitCode = exitCodeOf(pair.resultView, pair.meta, pair.result);
			const signal = signalOf(pair.resultView, pair.meta, pair.result);
			const target = targetOf(pair.name, pair.args);
			const signature = pair.name === "" ? null : normalizedSignature(pair.name, pair.args);
			const intentKey = mutableIntent(pair.name) && target !== null ? `${pair.name}\u0000${target}` : null;
			const status = statusOfTool(pair, exitCode, signal);
			return {
				id: `tool:${pair.callId}`,
				seq: pair.seq,
				resultSeq: pair.resultSeq,
				time: pair.time,
				resultTime: pair.resultTime,
				turn: pair.turn,
				step: pair.step,
				source: "tool",
				phase: phaseOfTool(pair.name, pair.args, pair.callView),
				status,
				title: pair.orphan && pair.name === "" ? `未配对结果 ${pair.callId}` : titleOfTool(pair.name, pair.args, pair.callView),
				subtitle: subtitleOfTool(pair.name, pair.args, target),
				toolName: pair.name || null,
				callId: pair.callId,
				args: pair.args,
				argsRaw: pair.argsRaw || null,
				rawText,
				rawValue: pair.meta ?? pair.result,
				presentation: presentationOf(pair, rawText, exitCode, signal),
				durationMs: pair.resultTime === null ? null : Math.max(0, pair.resultTime - pair.time),
				exitCode,
				signal,
				signature,
				intentKey,
				target,
				retryOf: null,
				retryIndex: 0,
				iterationIndex: 0,
				recoveredBy: null
			};
		}
		function contentText(value) {
			if (!Array.isArray(value)) return "";
			return value.flatMap((block) => isRecord(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : []).join("\n");
		}
		function messageItem(node, coordinates, source, text) {
			const phase = source === "user" ? "request" : source === "steering" ? "steering" : "answer";
			const title = source === "user" ? "用户提出任务" : source === "steering" ? "用户补充要求" : "完成回复";
			const clean = text.replace(/\s+/g, " ").trim();
			return {
				id: `${source}:${node.seq}`,
				seq: node.seq,
				resultSeq: null,
				time: node.time,
				resultTime: null,
				turn: coordinates.turn,
				step: coordinates.step,
				source,
				phase,
				status: "returned",
				title,
				subtitle: clean.length > 76 ? `${clean.slice(0, 73)}…` : clean,
				toolName: null,
				callId: null,
				args: {},
				argsRaw: null,
				rawText: text,
				rawValue: text,
				presentation: text === "" ? { kind: "empty" } : {
					kind: "text",
					text
				},
				durationMs: null,
				exitCode: null,
				signal: null,
				signature: null,
				intentKey: null,
				target: null,
				retryOf: null,
				retryIndex: 0,
				iterationIndex: 0,
				recoveredBy: null
			};
		}
		function imageItems(node, coordinates) {
			const items = [];
			let imageIndex = 0;
			for (const block of node.blocks) {
				if (block.kind !== "image") continue;
				imageIndex++;
				items.push({
					id: `artifact:${node.seq}:${imageIndex}`,
					seq: node.seq + imageIndex / 1e3,
					resultSeq: null,
					time: node.time,
					resultTime: null,
					turn: coordinates.turn,
					step: coordinates.step,
					source: "artifact",
					phase: "build",
					status: "success",
					title: "生成图片",
					subtitle: `图片附件 ${imageIndex}`,
					toolName: null,
					callId: null,
					args: {},
					argsRaw: null,
					rawText: "",
					rawValue: block.attachment,
					presentation: {
						kind: "image",
						attachment: block.attachment
					},
					durationMs: null,
					exitCode: null,
					signal: null,
					signature: null,
					intentKey: null,
					target: null,
					retryOf: null,
					retryIndex: 0,
					iterationIndex: 0,
					recoveredBy: null
				});
			}
			return items;
		}
		function turnStateItem(seq, time, coordinates, status, message) {
			return {
				id: `turn:${seq}`,
				seq,
				resultSeq: null,
				time,
				resultTime: null,
				turn: coordinates.turn,
				step: coordinates.step,
				source: "turn",
				phase: "failure",
				status,
				title: status === "interrupted" ? "本轮已中断" : "本轮失败",
				subtitle: message,
				toolName: null,
				callId: null,
				args: {},
				argsRaw: null,
				rawText: message,
				rawValue: message,
				presentation: {
					kind: "text",
					text: message
				},
				durationMs: null,
				exitCode: null,
				signal: null,
				signature: null,
				intentKey: null,
				target: null,
				retryOf: null,
				retryIndex: 0,
				iterationIndex: 0,
				recoveredBy: null
			};
		}
		function interactionItem(id, seq, time, coordinates, status, subtitle, durationMs, rawValue) {
			return {
				id: `interaction:${id}`,
				seq,
				resultSeq: null,
				time,
				resultTime: durationMs === null ? null : time + durationMs,
				turn: coordinates.turn,
				step: coordinates.step,
				source: "interaction",
				phase: "wait",
				status,
				title: status === "waiting" ? "等待你决定" : "你已作决定",
				subtitle,
				toolName: null,
				callId: null,
				args: {},
				argsRaw: null,
				rawText: safeStringify(rawValue),
				rawValue,
				presentation: isRecord(rawValue) ? {
					kind: "json",
					data: rawValue
				} : {
					kind: "text",
					text: String(rawValue)
				},
				durationMs,
				exitCode: null,
				signal: null,
				signature: null,
				intentKey: null,
				target: null,
				retryOf: null,
				retryIndex: 0,
				iterationIndex: 0,
				recoveredBy: null
			};
		}
		function modelItem(trace) {
			const attempt = trace.attempts.at(-1);
			const running = attempt?.kind === "running";
			const interrupted = attempt?.kind === "interrupted";
			const resultTime = attempt === void 0 || running ? null : attempt.endedAt;
			const time = trace.startTime ?? attempt?.firstTokenTime ?? attempt?.firstReasoningTime ?? resultTime ?? 0;
			return {
				id: `model:${trace.turn}:${trace.step}`,
				seq: trace.startSeq,
				resultSeq: running ? null : trace.lastSeq,
				time,
				resultTime,
				turn: trace.turn,
				step: trace.step,
				source: "model",
				phase: "model",
				status: running ? "running" : interrupted ? "interrupted" : "returned",
				title: running ? "模型正在生成" : "模型响应",
				subtitle: hasReasoningEvidence(trace) ? "包含可见推理记录" : "模型活动记录",
				toolName: null,
				callId: null,
				args: {},
				argsRaw: null,
				rawText: "",
				rawValue: trace,
				presentation: { kind: "empty" },
				durationMs: resultTime === null ? null : Math.max(0, resultTime - time),
				exitCode: null,
				signal: null,
				signature: null,
				intentKey: null,
				target: null,
				retryOf: null,
				retryIndex: 0,
				iterationIndex: 0,
				recoveredBy: null
			};
		}
		function withModelPlaceholders(items, traces) {
			const occupied = new Set(items.map((item) => `${item.turn}:${item.step}`));
			const next = [...items];
			for (const trace of traces) if (!occupied.has(`${trace.turn}:${trace.step}`)) next.push(modelItem(trace));
			return next;
		}
		function coordinatesOfLocation(value) {
			if (!isRecord(value)) return null;
			if (value.kind === "step") {
				const turn = recordAt(value, "turn");
				const step = recordAt(value, "step");
				if (typeof turn?.turn === "number" && typeof step?.step === "number") return {
					turn: turn.turn,
					step: step.step
				};
			}
			if (value.kind === "turn") {
				const turn = recordAt(value, "turn");
				if (typeof turn?.turn === "number") return {
					turn: turn.turn,
					step: 0
				};
			}
			return null;
		}
		function snapshotLocations(snapshot) {
			const locations = /* @__PURE__ */ new Map();
			const trajectory = snapshot.views.get("trajectory");
			if (isRecord(trajectory) && trajectory.eventLocations instanceof Map) for (const [seq, location] of trajectory.eventLocations) {
				if (typeof seq !== "number") continue;
				const coordinates = coordinatesOfLocation(location);
				if (coordinates !== null) locations.set(seq, coordinates);
			}
			for (const turnNumber of snapshot.chat.timeline.turnOrder) {
				const turn = snapshot.chat.timeline.turns.get(turnNumber);
				if (turn === void 0) continue;
				for (const step of turn.steps) for (const key of snapshot.chat.locations.getStep(turnNumber, step.step)) {
					const node = snapshot.chat.nodes.get(key);
					if (node === void 0) continue;
					const coordinates = {
						turn: turnNumber,
						step: step.step
					};
					if (!locations.has(node.anchorSeq)) locations.set(node.anchorSeq, coordinates);
					const root = recordAt(recordAt(node, "data"), "root");
					const resultSeq = root?.kind === "tool-result" ? numberAt(root, "seq") : null;
					if (resultSeq !== null && !locations.has(resultSeq)) locations.set(resultSeq, coordinates);
				}
			}
			return locations;
		}
		function trajectoryNodes(snapshot) {
			const trajectory = snapshot.views.get("trajectory");
			if (isRecord(trajectory) && Array.isArray(trajectory.eventNodes)) return trajectory.eventNodes;
			return snapshot.nodes;
		}
		function pairFromSettled(node) {
			const argsRaw = node.call?.argsRaw ?? "";
			return {
				callId: node.callId,
				seq: node.callTime === null ? node.seq : node.seq - .5,
				resultSeq: node.seq,
				time: node.callTime ?? node.time,
				resultTime: node.time,
				turn: 0,
				step: 0,
				name: node.call?.name ?? "",
				args: parseArgs(argsRaw),
				argsRaw,
				result: {
					content: node.content,
					isError: node.isError,
					error: node.error
				},
				meta: node.meta,
				callView: null,
				resultView: null,
				orphan: node.call === null
			};
		}
		function pairFromRunning(call, index) {
			const argsRaw = call.phase === "start" ? call.argsRaw : "";
			return {
				callId: call.callId,
				seq: Number.MAX_SAFE_INTEGER - 1e3 + index,
				resultSeq: null,
				time: call.time,
				resultTime: null,
				turn: call.turn,
				step: call.step,
				name: call.name,
				args: parseArgs(argsRaw),
				argsRaw,
				result: null,
				meta: null,
				callView: null,
				resultView: null,
				orphan: false
			};
		}
		/** Public RC1 Session/Conversation projection to occurrence-preserving tool pairs. */
		function pairsFromSnapshot(snapshot) {
			const locations = snapshotLocations(snapshot);
			const pairs = [];
			for (const node of trajectoryNodes(snapshot)) {
				if (node.kind !== "tool-result") continue;
				const pair = pairFromSettled(node);
				const coordinates = locations.get(node.seq);
				pair.turn = coordinates?.turn ?? 0;
				pair.step = coordinates?.step ?? 0;
				pairs.push(pair);
			}
			snapshot.runningCalls.forEach((call, index) => pairs.push(pairFromRunning(call, index)));
			pairs.sort((left, right) => left.seq - right.seq || left.time - right.time);
			return pairs;
		}
		function snapshotItems(snapshot) {
			const locations = snapshotLocations(snapshot);
			const items = pairsFromSnapshot(snapshot).map(toolItem);
			for (const node of trajectoryNodes(snapshot)) {
				const coordinates = locations.get(node.seq) ?? {
					turn: "turn" in node ? node.turn : 0,
					step: "step" in node ? node.step : 0
				};
				if (node.kind === "user") {
					if (stringAt(node.source, "kind") !== "user") continue;
					const text = contentText(node.content);
					if (text !== "") items.push(messageItem(node, coordinates, "user", text));
				} else if (node.kind === "steering") {
					const text = contentText(node.content);
					if (text !== "") items.push(messageItem(node, coordinates, "steering", text));
				} else if (node.kind === "assistant") {
					const hasTool = node.blocks.some((block) => block.kind === "tool-call");
					const text = node.blocks.flatMap((block) => block.kind === "text" ? [block.text] : []).join("\n");
					if (!hasTool && text.trim() !== "") items.push(messageItem(node, coordinates, "assistant", text));
					items.push(...imageItems(node, coordinates));
					if (node.interrupted === true) items.push(turnStateItem(node.seq + .9, node.time, coordinates, "interrupted", "Agent 输出在完成前停止"));
				} else if (node.kind === "turn-error") items.push(turnStateItem(node.seq, node.time, coordinates, "failure", node.message));
				else if (node.kind === "turn-max-tokens") items.push(turnStateItem(node.seq, node.time, coordinates, "interrupted", "达到本轮输出上限"));
			}
			const latestTurn = snapshot.chat.timeline.turnOrder.at(-1) ?? 0;
			const latestStep = snapshot.chat.timeline.turns.get(latestTurn)?.steps.at(-1)?.step ?? 0;
			snapshot.pending.forEach((pending, index) => {
				const name = pending.kind === "approval" ? "等待批准" : "等待回答问题";
				items.push(interactionItem(pending.key, Number.MAX_SAFE_INTEGER - 100 + index, Date.now(), {
					turn: latestTurn,
					step: latestStep
				}, "waiting", name, null, pending));
			});
			return withModelPlaceholders(items, snapshot.chat.timeline.turnOrder.flatMap((turn) => snapshot.chat.timeline.turns.get(turn)?.steps.flatMap((step) => {
				const model = step.data.get("dsh-watcher-model-stage");
				return model === void 0 ? [] : [model];
			}) ?? [])).sort((left, right) => left.seq - right.seq || left.time - right.time);
		}
		function withPatterns(items) {
			const next = items.map((item) => ({ ...item }));
			const lastBySignature = /* @__PURE__ */ new Map();
			const lastByIntent = /* @__PURE__ */ new Map();
			for (let index = 0; index < next.length; index++) {
				const item = next[index];
				if (item === void 0) continue;
				if (item.signature !== null) {
					const previousIndex = lastBySignature.get(item.signature);
					const previous = previousIndex === void 0 ? void 0 : next[previousIndex];
					if (previous !== void 0 && (previous.status === "failure" || previous.status === "unknown")) {
						item.retryOf = previous.id;
						item.retryIndex = previous.retryIndex + 1;
					}
					if (item.status === "success" && previous !== void 0 && previous.status === "failure") previous.recoveredBy = item.id;
					lastBySignature.set(item.signature, index);
				}
				if (item.intentKey !== null) {
					const previousIndex = lastByIntent.get(item.intentKey);
					const previous = previousIndex === void 0 ? void 0 : next[previousIndex];
					if (previous !== void 0 && previous.signature !== item.signature) item.iterationIndex = previous.iterationIndex + 1;
					lastByIntent.set(item.intentKey, index);
				}
			}
			return next;
		}
		function phasePriority(phase) {
			return {
				wait: 100,
				steering: 95,
				request: 90,
				failure: 85,
				activate: 80,
				verify: 70,
				build: 60,
				desktop: 55,
				investigate: 50,
				plan: 40,
				answer: 30,
				model: 25,
				other: 0
			}[phase];
		}
		function statusOfItems(items) {
			if (items.some((item) => item.status === "waiting")) return "waiting";
			if (items.some((item) => item.status === "running")) return "running";
			if (items.some((item) => item.status === "interrupted")) return "interrupted";
			if (items.some((item) => item.status === "failure" && item.recoveredBy === null)) return "failure";
			if (items.some((item) => item.status === "success")) return "success";
			if (items.some((item) => item.status === "returned")) return "returned";
			return "unknown";
		}
		function phaseTitle(phase) {
			return {
				request: "理解任务",
				steering: "接收用户补充",
				plan: "规划工作",
				investigate: "检查与理解",
				build: "修改实现",
				verify: "验证结果",
				activate: "激活插件",
				desktop: "操作界面",
				answer: "完成回复",
				model: "模型响应",
				wait: "等待你决定",
				failure: "处理异常",
				other: "执行其他工作"
			}[phase];
		}
		function compactTargets(items) {
			const values = [...new Set(items.map((item) => item.target).filter((value) => value !== null))];
			if (values.length === 0) return "";
			const head = values.slice(0, 2).map(baseName).join(" · ");
			return values.length > 2 ? `${head} · +${values.length - 2}` : head;
		}
		function stepOf(items, timing, model) {
			const first = items[0];
			if (first === void 0) throw new Error("work step requires at least one item");
			const phase = items.reduce((winner, item) => phasePriority(item.phase) > phasePriority(winner) ? item.phase : winner, first.phase);
			const executionCount = items.filter((item) => item.source === "tool").length;
			const parallel = executionCount > 1;
			const retryCount = items.filter((item) => item.retryOf !== null).length;
			const iterationCount = items.filter((item) => item.iterationIndex > 0).length;
			const unconfirmedFailureCount = items.filter((item) => item.status === "failure" && item.recoveredBy === null).length;
			const targets = compactTargets(items);
			const title = items.length === 1 ? first.title : `${phaseTitle(phase)}${parallel ? ` · ${executionCount} 项并行` : ""}`;
			const detail = [targets, executionCount > 0 ? `${executionCount} 次执行` : `${items.length} 条记录`].filter(Boolean).join(" · ");
			return {
				id: `turn:${first.turn}:step:${first.step}:seq:${first.seq}`,
				turn: first.turn,
				step: first.step,
				phase,
				status: statusOfItems(items),
				title,
				subtitle: detail,
				items,
				parallel,
				executionCount,
				retryCount,
				iterationCount,
				unconfirmedFailureCount,
				firstSeq: first.seq,
				lastSeq: items.at(-1)?.seq ?? first.seq,
				...timing,
				model
			};
		}
		function stepsOf(items, timingOf, modelOf) {
			const steps = [];
			let current = [];
			let key = "";
			for (const item of items) {
				const itemKey = `${item.turn}:${item.step}`;
				if (current.length > 0 && itemKey !== key) {
					const first = current[0];
					if (first !== void 0) steps.push(stepOf(current, timingOf?.(first.turn, first.step) ?? {
						startTime: null,
						endTime: null
					}, modelOf?.(first.turn, first.step) ?? null));
					current = [];
				}
				key = itemKey;
				current.push(item);
			}
			if (current.length > 0) {
				const first = current[0];
				if (first !== void 0) steps.push(stepOf(current, timingOf?.(first.turn, first.step) ?? {
					startTime: null,
					endTime: null
				}, modelOf?.(first.turn, first.step) ?? null));
			}
			return steps;
		}
		function groupOf(steps) {
			const first = steps[0];
			if (first === void 0) throw new Error("work group requires at least one step");
			const items = steps.flatMap((step) => step.items);
			const executionCount = steps.reduce((sum, step) => sum + step.executionCount, 0);
			const parallelStepCount = steps.filter((step) => step.parallel).length;
			const retryCount = steps.reduce((sum, step) => sum + step.retryCount, 0);
			const iterationCount = steps.reduce((sum, step) => sum + step.iterationCount, 0);
			const unconfirmedFailureCount = steps.reduce((sum, step) => sum + step.unconfirmedFailureCount, 0);
			const summary = [
				`${steps.length} 个步骤`,
				executionCount > 0 ? `${executionCount} 次执行` : null,
				parallelStepCount > 0 ? `${parallelStepCount} 次并行` : null
			].filter((part) => part !== null).join(" · ");
			return {
				id: `turn:${first.turn}:phase:${first.phase}:seq:${first.firstSeq}`,
				turn: first.turn,
				phase: first.phase,
				status: statusOfItems(items),
				title: phaseTitle(first.phase),
				subtitle: summary,
				steps,
				items,
				executionCount,
				parallelStepCount,
				retryCount,
				iterationCount,
				unconfirmedFailureCount,
				firstSeq: first.firstSeq,
				lastSeq: steps.at(-1)?.lastSeq ?? first.lastSeq,
				startTime: first.startTime,
				endTime: steps.at(-1)?.endTime ?? null
			};
		}
		function groupsOf(steps) {
			const groups = [];
			let current = [];
			let phase = null;
			let turn = null;
			for (const step of steps) {
				if (current.length > 0 && (step.phase !== phase || step.turn !== turn)) {
					groups.push(groupOf(current));
					current = [];
				}
				phase = step.phase;
				turn = step.turn;
				current.push(step);
			}
			if (current.length > 0) groups.push(groupOf(current));
			return groups;
		}
		function turnTimesFromSnapshot(snapshot, turn) {
			const location = snapshot.chat.timeline.turns.get(turn);
			const timing = snapshot.turnTimings.get(turn);
			return {
				startTime: location?.start?.time ?? timing?.startTime ?? null,
				endTime: location?.end?.time ?? timing?.endTime ?? null
			};
		}
		function stepTimesFromSnapshot(snapshot, turn, step) {
			const location = snapshot.chat.timeline.turns.get(turn)?.steps.find((value) => value.step === step);
			return {
				startTime: location?.start?.time ?? null,
				endTime: location?.end?.time ?? null
			};
		}
		function stepModelFromSnapshot(snapshot, turn, step) {
			return snapshot.chat.timeline.turns.get(turn)?.steps.find((value) => value.step === step)?.data.get("dsh-watcher-model-stage") ?? null;
		}
		function pictureOf(sourceItems, options) {
			if (sourceItems.length === 0) return {
				...EMPTY_PICTURE,
				running: options.running,
				partialHistory: options.partialHistory,
				pendingCount: options.pendingCount
			};
			const occupiedSteps = new Set(sourceItems.filter((item) => item.source !== "model").map((item) => `${item.turn}:${item.step}`));
			const items = withPatterns([...sourceItems.filter((item) => item.source !== "model" || !occupiedSteps.has(`${item.turn}:${item.step}`))].sort((left, right) => left.turn - right.turn || left.step - right.step || left.seq - right.seq || left.time - right.time));
			const steps = stepsOf(items, options.stepTimes, options.modelOf);
			const groups = groupsOf(steps);
			const turns = [];
			for (const turnNumber of [...new Set(groups.map((group) => group.turn))]) {
				const turnGroups = groups.filter((group) => group.turn === turnNumber);
				const timing = options.turnTimes?.(turnNumber) ?? {
					startTime: null,
					endTime: null
				};
				turns.push({
					turn: turnNumber,
					status: statusOfItems(turnGroups.flatMap((group) => group.items)),
					groups: turnGroups,
					...timing
				});
			}
			const latest = items.at(-1);
			return {
				nodes: groups,
				turns,
				now: latest === void 0 ? EMPTY_NOW : {
					phase: latest.phase,
					label: latest.status === "running" ? latest.title : options.running ? "等待 Agent 继续" : latest.title,
					status: latest.status === "running" ? "running" : options.running ? "running" : latest.status
				},
				actionCount: items.filter((item) => item.source === "tool").length,
				stepCount: steps.length,
				turnCount: turns.length,
				parallelStepCount: steps.filter((step) => step.parallel).length,
				retryCount: items.filter((item) => item.retryOf !== null).length,
				iterationCount: items.filter((item) => item.iterationIndex > 0).length,
				pendingCount: options.pendingCount,
				unconfirmedFailureCount: items.filter((item) => item.status === "failure" && item.recoveredBy === null).length,
				running: options.running,
				partialHistory: options.partialHistory
			};
		}
		/** Fold the official RC8 snapshot without flattening Turn/Step identity. */
		function foldSnapshot(snapshot, options = {}) {
			if (snapshot.blank) return {
				...EMPTY_PICTURE,
				running: options.running === true || snapshot.running,
				partialHistory: snapshot.hasMore
			};
			return pictureOf(snapshotItems(snapshot), {
				running: options.running === true || snapshot.running,
				partialHistory: snapshot.hasMore,
				pendingCount: snapshot.pending.length,
				turnTimes: (turn) => turnTimesFromSnapshot(snapshot, turn),
				stepTimes: (turn, step) => stepTimesFromSnapshot(snapshot, turn, step),
				modelOf: (turn, step) => stepModelFromSnapshot(snapshot, turn, step)
			});
		}
		function itemsOfPicture(picture) {
			return picture.nodes.flatMap((group) => group.items);
		}
		function turnTimesOfPicture(picture) {
			return new Map(picture.turns.map((turn) => [turn.turn, {
				startTime: turn.startTime,
				endTime: turn.endTime
			}]));
		}
		function stepTimesOfPicture(picture) {
			return new Map(picture.nodes.flatMap((group) => group.steps.map((step) => [`${step.turn}:${step.step}`, {
				startTime: step.startTime,
				endTime: step.endTime
			}])));
		}
		function stepModelsOfPicture(picture) {
			return new Map(picture.nodes.flatMap((group) => group.steps.flatMap((step) => step.model === null ? [] : [[`${step.turn}:${step.step}`, step.model]])));
		}
		/**
		* Retain every occurrence already observed in this mounted page while the
		* official RC8 window advances. Latest evidence wins by stable occurrence id,
		* so running → result updates one row instead of duplicating or removing it.
		*/
		function mergeObservedPictures(previous, current) {
			if (previous.nodes.length === 0) return current;
			if (current.nodes.length === 0) return {
				...previous,
				running: current.running,
				partialHistory: current.partialHistory,
				pendingCount: current.pendingCount
			};
			const items = /* @__PURE__ */ new Map();
			for (const item of itemsOfPicture(previous)) items.set(item.id, item);
			for (const item of itemsOfPicture(current)) items.set(item.id, item);
			const turns = turnTimesOfPicture(previous);
			for (const [turn, timing] of turnTimesOfPicture(current)) {
				const prior = turns.get(turn);
				turns.set(turn, {
					startTime: timing.startTime ?? prior?.startTime ?? null,
					endTime: timing.endTime ?? prior?.endTime ?? null
				});
			}
			const steps = stepTimesOfPicture(previous);
			for (const [key, timing] of stepTimesOfPicture(current)) {
				const prior = steps.get(key);
				steps.set(key, {
					startTime: timing.startTime ?? prior?.startTime ?? null,
					endTime: timing.endTime ?? prior?.endTime ?? null
				});
			}
			const models = stepModelsOfPicture(previous);
			for (const [key, model] of stepModelsOfPicture(current)) models.set(key, model);
			return pictureOf([...items.values()], {
				running: current.running,
				partialHistory: current.partialHistory,
				pendingCount: current.pendingCount,
				turnTimes: (turn) => turns.get(turn) ?? {
					startTime: null,
					endTime: null
				},
				stepTimes: (turn, step) => steps.get(`${turn}:${step}`) ?? {
					startTime: null,
					endTime: null
				},
				modelOf: (turn, step) => models.get(`${turn}:${step}`) ?? null
			});
		}
		// \0dshx-css-module:./src/client/Watcher.module.css.mjs
		const css$2 = ".FTO7Tq_root{--watcher-panel-max-height:min(680px, calc(100vh - 112px));--watcher-motion-fast:.14s;--watcher-motion-panel:.18s;--watcher-motion-inspector:.2s;--watcher-motion-content-out:.12s;--watcher-ease-out:cubic-bezier(.2, .8, .2, 1);--watcher-ease-glide:cubic-bezier(.22, .61, .36, 1);position:relative}.FTO7Tq_trigger{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);width:32px;height:32px;color:var(--dsw-alias-label-primary);cursor:pointer;transition:background-color var(--watcher-motion-fast) ease, border-color var(--watcher-motion-fast) ease, color var(--watcher-motion-fast) ease, transform .1s ease;background:0 0;border-radius:999px;justify-content:center;align-items:center;padding:0;display:inline-flex}.FTO7Tq_trigger:hover:not(:disabled),.FTO7Tq_trigger:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_trigger:active{transform:scale(.96)}.FTO7Tq_trigger:focus-visible{outline:2px solid var(--dsw-static-deepseek-450);outline-offset:2px}.FTO7Tq_trigger[data-open]{border-color:var(--dsw-alias-button-ghost-active-border);background:var(--dsw-alias-button-ghost-active-fill);color:var(--dsw-static-deepseek-450)}.FTO7Tq_trigger[data-live]{color:var(--dsw-static-deepseek-450)}.FTO7Tq_trigger[data-alert]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_trigger[data-waiting]{opacity:.55;cursor:default;color:var(--dsw-alias-label-tertiary)}.FTO7Tq_trigger[data-waiting]:hover,.FTO7Tq_trigger[data-waiting]:active{background:0 0;transform:none}.FTO7Tq_eye,.FTO7Tq_eyeBlink,.FTO7Tq_eyePupil{transform-box:fill-box;transform-origin:50%;display:block}.FTO7Tq_trigger[data-live] .FTO7Tq_eyePupil{animation:FTO7Tq_watcher-eye-scan 2.8s var(--watcher-ease-out) infinite}.FTO7Tq_trigger[data-live] .FTO7Tq_eyeBlink{animation:5.2s ease-in-out infinite FTO7Tq_watcher-eye-blink}@keyframes FTO7Tq_watcher-eye-scan{0%,12%,92%,to{transform:translate(0)}30%{transform:translate(1.35px)}54%{transform:translate(-1.2px)}74%{transform:translate(.8px)}}@keyframes FTO7Tq_watcher-eye-blink{0%,42%,44.5%,to{transform:scaleY(1)}43.2%{transform:scaleY(.12)}}.FTO7Tq_menu{z-index:1100;--watcher-panel-max-height:min(680px, calc(100vh - 24px));--watcher-motion-fast:.14s;--watcher-motion-panel:.18s;--watcher-motion-inspector:.2s;--watcher-motion-content-out:.12s;--watcher-ease-out:cubic-bezier(.2, .8, .2, 1);--watcher-ease-glide:cubic-bezier(.22, .61, .36, 1);box-sizing:border-box;max-width:calc(100vw - 24px);max-height:var(--watcher-panel-max-height);border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-menu);box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);transform-origin:100% 0;animation:FTO7Tq_watcher-panel-enter var(--watcher-motion-panel) var(--watcher-ease-out);isolation:isolate;border-radius:12px;align-items:stretch;font-size:13px;line-height:20px;display:flex;position:fixed;top:auto;left:auto;right:auto;overflow:hidden}.FTO7Tq_menu[data-sized]{max-width:calc(100vw - 24px);max-height:calc(100vh - 24px)}.FTO7Tq_menu[data-sized] .FTO7Tq_workPicture{flex:auto;width:auto;min-height:0;max-height:none}.FTO7Tq_menu[data-sized] .FTO7Tq_inspector{max-height:none}.FTO7Tq_sidebarHost{box-sizing:border-box;--watcher-panel-max-height:min(680px, calc(100vh - 24px));--watcher-motion-fast:.14s;--watcher-motion-panel:.18s;--watcher-motion-inspector:.2s;--watcher-motion-content-out:.12s;--watcher-ease-out:cubic-bezier(.2, .8, .2, 1);--watcher-ease-glide:cubic-bezier(.22, .61, .36, 1);height:100%;min-height:0;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);flex-direction:column;font-size:13px;line-height:20px;display:flex;overflow:hidden}.FTO7Tq_sidebarHost[data-watcher-sidebar=waiting]{color:var(--dsw-alias-label-tertiary);justify-content:center;align-items:center}.FTO7Tq_sidebarHost .FTO7Tq_workPicture{flex:auto;width:100%;min-width:0;min-height:0;max-height:none}.FTO7Tq_resizeEdgeLeft,.FTO7Tq_resizeEdgeBottom,.FTO7Tq_resizeGripLeft{z-index:5;touch-action:none;position:absolute}.FTO7Tq_resizeEdgeLeft{cursor:ew-resize;width:8px;top:0;bottom:0;left:0}.FTO7Tq_resizeEdgeBottom{cursor:ns-resize;height:8px;bottom:0;left:0;right:0}.FTO7Tq_resizeGripLeft{cursor:nesw-resize;border-left:2px solid var(--dsw-alias-border-l2);border-bottom:2px solid var(--dsw-alias-border-l2);opacity:.55;border-bottom-left-radius:4px;width:14px;height:14px;transition:opacity .12s;bottom:3px;left:3px}.FTO7Tq_resizeGripLeft:hover{opacity:1;border-color:var(--dsw-alias-label-secondary)}@keyframes FTO7Tq_watcher-panel-enter{0%{opacity:0;transform:translateY(-5px)scale(.992)}to{opacity:1;transform:translateY(0)scale(1)}}.FTO7Tq_workPicture{width:min(460px,100vw - 32px);min-width:0;min-height:290px;max-height:var(--watcher-panel-max-height);overscroll-behavior:contain;background:var(--dsw-specific-menu);flex-direction:column;flex:none;display:flex;overflow:hidden auto}.FTO7Tq_pictureHeader{border-bottom:1px solid var(--dsw-alias-border-l2);flex:none;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 14px 14px 16px;display:flex}.FTO7Tq_nowBlock{min-width:0}.FTO7Tq_eyebrow{min-width:0;color:var(--dsw-static-deepseek-450);align-items:center;gap:5px;font-size:12px;font-weight:500;line-height:18px;display:flex;overflow:hidden}.FTO7Tq_eyebrow span{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}.FTO7Tq_eyebrow[data-alert]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_now{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font-size:17px;font-weight:600;line-height:24px;overflow:hidden}.FTO7Tq_summary{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;flex-wrap:wrap;align-items:center;margin-top:4px;font-size:12px;line-height:18px;display:flex}.FTO7Tq_summary span+span:before{content:\"·\";color:var(--dsw-alias-label-dimmed);margin:0 6px}.FTO7Tq_summary [data-partial]{color:var(--dsw-alias-state-warn-primary)}.FTO7Tq_loadAllInlineBtn{background:var(--dsw-specific-menu);color:var(--dsw-static-deepseek-450);cursor:pointer;border:1px solid #4d6bfe66;border-radius:4px;align-items:center;margin-left:6px;padding:1px 7px;font-size:11px;font-weight:500;line-height:16px;transition:all .12s;display:inline-flex}.FTO7Tq_loadAllInlineBtn:hover{background:var(--dsw-static-deepseek-450);color:#fff}.FTO7Tq_sessionTimingBar{border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);flex:none}.FTO7Tq_sessionTiming{flex:none;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;padding:6px 8px;display:grid}.FTO7Tq_sessionTimingMetric{min-width:0;padding:0 8px}.FTO7Tq_sessionTimingMetric+.FTO7Tq_sessionTimingMetric{border-left:1px solid var(--dsw-alias-border-l2)}.FTO7Tq_sessionTimingMetric dt,.FTO7Tq_sessionTimingMetric dd{text-overflow:ellipsis;white-space:nowrap;margin:0;overflow:hidden}.FTO7Tq_sessionTimingMetric dt{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:16px}.FTO7Tq_sessionTimingMetric dd{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;font-size:13px;font-weight:600;line-height:18px}.FTO7Tq_sessionTimingNote{color:var(--dsw-alias-state-warn-primary);margin:0;padding:0 16px 6px;font-size:12px;line-height:16px}.FTO7Tq_viewToolbar{border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-menu);flex-wrap:wrap;flex:none;justify-content:space-between;align-items:center;gap:6px 14px;min-height:42px;padding:6px 14px;display:flex}.FTO7Tq_viewControl{align-items:center;gap:6px;min-width:0;display:flex}.FTO7Tq_viewToolbarLabel{color:var(--dsw-alias-label-tertiary);white-space:nowrap;font-size:12px;line-height:18px}.FTO7Tq_viewMode{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:7px;flex:none;grid-template-columns:repeat(2,minmax(42px,1fr));padding:2px;display:inline-grid}.FTO7Tq_viewMode button{min-height:26px;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;background:0 0;border:0;border-radius:5px;padding:2px 9px;font-size:12px;line-height:18px}.FTO7Tq_viewMode button:hover{color:var(--dsw-alias-label-primary)}.FTO7Tq_viewMode button[data-active]{background:var(--dsw-specific-menu);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600}.FTO7Tq_historyNotice{border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);flex:none;align-items:center;gap:10px;min-height:48px;padding:7px 14px 8px 16px;display:flex}.FTO7Tq_historyNoticeCopy{flex-direction:column;flex:1;min-width:0;display:flex}.FTO7Tq_historyNoticeCopy strong{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;line-height:18px;overflow:hidden}.FTO7Tq_historyNoticeCopy span{color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:16px;overflow:hidden}.FTO7Tq_historyNotice button{border:1px solid var(--dsw-alias-button-ghost-active-border);background:var(--dsw-specific-menu);min-height:28px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;border-radius:7px;flex:none;padding:3px 9px;font-size:12px;line-height:18px}.FTO7Tq_historyNotice button:hover:not(:disabled){background:var(--dsw-alias-button-ghost-active-hover)}.FTO7Tq_historyNotice button:disabled{color:var(--dsw-alias-label-tertiary);cursor:progress}.FTO7Tq_follow{white-space:nowrap;flex:none;margin-top:2px}.FTO7Tq_unread{border:1px solid var(--dsw-alias-button-ghost-active-border);background:var(--dsw-alias-button-ghost-active-fill);width:calc(100% - 28px);min-height:34px;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;border-radius:8px;justify-content:center;align-items:center;gap:6px;margin:10px 14px 0;font-size:12px;display:inline-flex}.FTO7Tq_unread:hover{background:var(--dsw-alias-button-ghost-active-hover)}.FTO7Tq_unread:focus-visible,.FTO7Tq_turnToggle:focus-visible,.FTO7Tq_phaseToggle:focus-visible,.FTO7Tq_stepToggle:focus-visible,.FTO7Tq_analysisClusterToggle:focus-visible,.FTO7Tq_modelStageToggle:focus-visible,.FTO7Tq_reasoningToggle:focus-visible,.FTO7Tq_groupedModelToggle:focus-visible,.FTO7Tq_viewMode button:focus-visible,.FTO7Tq_historyNotice button:focus-visible,.FTO7Tq_overviewOccurrence:focus-visible,.FTO7Tq_inspectorBack:focus-visible,.FTO7Tq_tab:focus-visible,.FTO7Tq_copyRaw:focus-visible{outline:2px solid var(--dsw-static-deepseek-450);outline-offset:-2px}.FTO7Tq_railViewport{overscroll-behavior:contain;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);flex:120px;min-height:120px;overflow:auto}.FTO7Tq_turns{padding:8px 10px 18px}.FTO7Tq_turn+.FTO7Tq_turn{border-top:1px solid var(--dsw-alias-border-l2);margin-top:12px;padding-top:12px}.FTO7Tq_turnHeader{padding:0 2px 2px}.FTO7Tq_turnHeader h2{margin:0}.FTO7Tq_turnToggle{box-sizing:border-box;width:100%;min-height:50px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:8px;grid-template-columns:14px minmax(0,1fr) auto;align-items:center;gap:7px;padding:6px 8px;display:grid}.FTO7Tq_turnToggle:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_turnChevron{color:var(--dsw-alias-label-tertiary);transition:transform var(--watcher-motion-fast) var(--watcher-ease-out);transform:rotate(0)}.FTO7Tq_turnToggle[aria-expanded=true] .FTO7Tq_turnChevron{transform:rotate(90deg)}.FTO7Tq_turnCopy{flex-direction:column;min-width:0;display:flex}.FTO7Tq_turnTitleLine{align-items:center;gap:6px;min-width:0;display:flex}.FTO7Tq_turnTitle{color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:600;line-height:20px}.FTO7Tq_turnSummary,.FTO7Tq_turnDuration{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:12px;font-weight:400;line-height:18px}.FTO7Tq_turnSummary{text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.FTO7Tq_turnPerformance{white-space:nowrap;flex-direction:column;align-items:flex-end;min-width:62px;display:flex}.FTO7Tq_turnDuration{white-space:nowrap}.FTO7Tq_turnSpeed{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:12px;font-weight:500;line-height:18px}.FTO7Tq_turnBody[hidden]{display:none}.FTO7Tq_groupRail{padding-left:18px;position:relative}.FTO7Tq_railLine{background:var(--dsw-alias-border-l2);pointer-events:none;width:1px;position:absolute;top:18px;bottom:18px;left:23px}.FTO7Tq_phase{z-index:1;box-sizing:border-box;width:100%;padding:3px 0 11px;position:relative}.FTO7Tq_phase+.FTO7Tq_phase{margin-top:4px}.FTO7Tq_phaseHeader{position:relative}.FTO7Tq_phaseToggle{box-sizing:border-box;width:100%;min-height:42px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:7px;grid-template-columns:10px 12px minmax(0,1fr);align-items:center;gap:6px;padding:3px 8px 3px 0;display:grid;position:relative}.FTO7Tq_phaseToggle:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_phase[data-now]>.FTO7Tq_phaseHeader .FTO7Tq_phaseToggle{background:var(--dsw-alias-bg-layer-2);border-radius:7px}.FTO7Tq_phaseChevron,.FTO7Tq_stepChevron,.FTO7Tq_analysisClusterChevron{color:var(--dsw-alias-label-tertiary);transition:transform var(--watcher-motion-fast) var(--watcher-ease-out);transform:rotate(0)}.FTO7Tq_phaseToggle[aria-expanded=true] .FTO7Tq_phaseChevron,.FTO7Tq_stepToggle[aria-expanded=true] .FTO7Tq_stepChevron,.FTO7Tq_analysisClusterToggle[aria-expanded=true] .FTO7Tq_analysisClusterChevron{transform:rotate(90deg)}.FTO7Tq_phaseMarker{box-sizing:border-box;background:var(--dsw-alias-label-tertiary);width:10px;height:10px;box-shadow:0 0 0 4px var(--dsw-specific-menu);border-radius:50%;display:block;position:relative}.FTO7Tq_phaseMarker[data-state=active],.FTO7Tq_phaseMarker[data-state=current]{background:var(--dsw-static-deepseek-450)}.FTO7Tq_phaseMarker[data-state=waiting]{background:var(--dsw-alias-state-warn-primary)}.FTO7Tq_phaseMarker[data-state=failure],.FTO7Tq_phaseMarker[data-state=interrupted]{background:var(--dsw-alias-state-error-primary)}.FTO7Tq_phaseMarker[data-state=partial]{border:1px dashed var(--dsw-alias-label-tertiary);background:var(--dsw-specific-menu)}.FTO7Tq_neutralDot{border:1px solid var(--dsw-alias-label-tertiary);background:var(--dsw-alias-label-tertiary);border-radius:50%;flex:none;width:10px;height:10px;display:inline-block;position:relative}.FTO7Tq_neutralDot[data-status=unknown]{background:var(--dsw-specific-menu);border-style:dashed}.FTO7Tq_phaseCopy{flex-direction:column;min-width:0;display:flex}.FTO7Tq_phaseTitleLine{align-items:center;gap:6px;min-width:0;display:flex}.FTO7Tq_phaseTitle{min-width:0;color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-size:15px;font-weight:550;line-height:21px;overflow:hidden}.FTO7Tq_phaseMeta{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap;margin-top:1px;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_groupBadges{flex:none;align-items:center;gap:4px;display:inline-flex}.FTO7Tq_groupBadges span,.FTO7Tq_overviewTag,.FTO7Tq_patternLabel,.FTO7Tq_parallelLabel{border:1px solid var(--dsw-alias-border-l2);min-height:18px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;border-radius:999px;align-items:center;padding:0 5px;font-size:11px;font-weight:500;line-height:16px;display:inline-flex}.FTO7Tq_groupBadges [data-kind=retry]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_groupBadges [data-kind=parallel]{color:var(--dsw-static-deepseek-450)}.FTO7Tq_parallelLabel{color:var(--dsw-static-deepseek-450);font-family:var(--dsw-font-family)}.FTO7Tq_overviewTag[data-state=active],.FTO7Tq_overviewTag[data-state=current]{color:var(--dsw-static-deepseek-450)}.FTO7Tq_overviewTag[data-state=waiting]{color:var(--dsw-alias-state-warn-primary)}.FTO7Tq_overviewTag[data-state=failure],.FTO7Tq_overviewTag[data-state=interrupted]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_overviewTag[data-state=partial]{color:var(--dsw-alias-label-tertiary)}.FTO7Tq_stepTimeline{border-left:1px solid var(--dsw-alias-border-l2);margin:1px 8px 0 28px;padding-left:11px;position:relative}.FTO7Tq_overviewStep{min-width:0;position:relative}.FTO7Tq_overviewStep+.FTO7Tq_overviewStep{margin-top:10px;padding-top:8px}.FTO7Tq_overviewStep:before{background:var(--dsw-alias-border-l2);content:\"\";width:8px;height:1px;position:absolute;top:13px;left:-12px}.FTO7Tq_overviewStepHeader{min-height:29px}.FTO7Tq_stepToggle{box-sizing:border-box;width:100%;min-height:29px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:6px;grid-template-columns:12px minmax(0,1fr) auto;align-items:center;gap:5px;padding:2px 4px 2px 0;display:grid}.FTO7Tq_stepToggle:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_overviewStepLabel,.FTO7Tq_overviewStepSignals{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:12px;line-height:18px}.FTO7Tq_overviewStepLabel{min-width:0;font-family:var(--dsw-font-mono);text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.FTO7Tq_overviewStepSignals{white-space:nowrap;align-items:center;gap:6px;display:inline-flex}.FTO7Tq_overviewOccurrences{position:relative}.FTO7Tq_overviewStep[data-parallel] .FTO7Tq_overviewOccurrences{border-left:1px solid var(--dsw-static-deepseek-450);padding-left:5px}.FTO7Tq_modelStage{border-left:2px solid var(--dsw-static-deepseek-450);background:var(--dsw-alias-bg-layer-2);border-radius:0 7px 7px 0;min-width:0;margin:2px 2px 7px;overflow:hidden}.FTO7Tq_modelStage[data-live]{box-shadow:inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border)}.FTO7Tq_modelStageToggle{box-sizing:border-box;width:100%;min-height:42px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;grid-template-columns:12px 8px minmax(0,1fr);align-items:center;gap:7px;padding:5px 9px 5px 7px;display:grid}.FTO7Tq_modelStageToggle:hover,.FTO7Tq_reasoningToggle:hover,.FTO7Tq_groupedModelToggle:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_modelStageChevron,.FTO7Tq_reasoningChevron,.FTO7Tq_groupedModelChevron{color:var(--dsw-alias-label-tertiary);transition:transform var(--watcher-motion-fast) var(--watcher-ease-out)}.FTO7Tq_modelStageToggle[aria-expanded=true] .FTO7Tq_modelStageChevron,.FTO7Tq_reasoningToggle[aria-expanded=true] .FTO7Tq_reasoningChevron,.FTO7Tq_groupedModelToggle[aria-expanded=true] .FTO7Tq_groupedModelChevron{transform:rotate(90deg)}.FTO7Tq_modelStageGlyph{background:var(--dsw-static-deepseek-450);width:7px;height:7px;box-shadow:0 0 0 3px var(--dsw-alias-button-ghost-active-fill);border-radius:999px}.FTO7Tq_modelStageCopy{grid-template-columns:auto minmax(0,1fr);align-items:baseline;gap:8px;min-width:0;display:grid}.FTO7Tq_modelStageTitle{color:var(--dsw-alias-label-primary);white-space:nowrap;font-size:13px;font-weight:600;line-height:20px}.FTO7Tq_modelStageSummary{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_modelStageHead{align-items:stretch;min-width:0;display:flex}.FTO7Tq_modelStageHead .FTO7Tq_modelStageToggle{flex:auto;width:auto;min-width:0}.FTO7Tq_requestChip{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;transition:background-color var(--watcher-motion-fast) ease, border-color var(--watcher-motion-fast) ease, color var(--watcher-motion-fast) ease;border-radius:999px;flex:none;align-self:center;align-items:center;gap:3px;margin-right:8px;padding:2px 7px 2px 8px;font-size:11px;line-height:18px;display:inline-flex}button.FTO7Tq_requestChip{border-color:var(--dsw-alias-button-ghost-active-border);background:var(--dsw-alias-button-ghost-active-fill);color:var(--dsw-static-deepseek-450)}button.FTO7Tq_requestChip:hover{border-color:var(--dsw-static-deepseek-450);background:var(--dsw-alias-button-ghost-active-hover);color:var(--dsw-static-deepseek-450)}button.FTO7Tq_requestChip:focus-visible{outline:2px solid var(--dsw-static-deepseek-450);outline-offset:1px;background:var(--dsw-alias-button-ghost-active-hover)}.FTO7Tq_requestChipChevron{opacity:.75;transition:transform var(--watcher-motion-fast) ease, opacity var(--watcher-motion-fast) ease;flex:none}button.FTO7Tq_requestChip:hover .FTO7Tq_requestChipChevron,button.FTO7Tq_requestChip:focus-visible .FTO7Tq_requestChipChevron{opacity:1;transform:translate(1px)}.FTO7Tq_requestChip[data-live]{cursor:default;color:var(--dsw-static-deepseek-450);border-color:var(--dsw-alias-button-ghost-active-border)}.FTO7Tq_modelStageBody{padding:0 8px 8px}.FTO7Tq_modelStageBody[hidden]{display:none}.FTO7Tq_reqSection{border-bottom:1px solid var(--dsw-alias-border-l2);padding:10px 16px}.FTO7Tq_reqSection:last-child{border-bottom:0}.FTO7Tq_reqSection .FTO7Tq_sectionHeading{justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px;display:flex}.FTO7Tq_reqSection .FTO7Tq_sectionHeading h3{color:var(--dsw-alias-label-primary);margin:0;font-size:12px;font-weight:600}.FTO7Tq_reqSection .FTO7Tq_sectionHeading span{color:var(--dsw-alias-label-tertiary);font-size:10px}.FTO7Tq_reqMetrics{grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px 12px;margin:0;display:grid}.FTO7Tq_reqMetric dt{color:var(--dsw-alias-label-tertiary);font-size:10px}.FTO7Tq_reqMetric dd{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);margin:0;font-size:12px;font-weight:600}.FTO7Tq_reqBar{background:var(--dsw-alias-interactive-fill);border-radius:999px;height:8px;display:flex;overflow:hidden}.FTO7Tq_reqBar i{min-width:2px;display:block}.FTO7Tq_reqLegend{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:11px;display:flex}.FTO7Tq_reqLegendItem{align-items:center;gap:5px;display:inline-flex}.FTO7Tq_reqLegendItem i{border-radius:2px;flex:none;width:7px;height:7px}.FTO7Tq_reqDeltas{font-variant-numeric:tabular-nums;gap:3px;font-size:11px;display:grid}.FTO7Tq_reqDelta{align-items:center;gap:6px;display:flex}.FTO7Tq_reqDelta>i{border-radius:2px;flex:none;width:7px;height:7px}.FTO7Tq_reqDeltaLabel{color:var(--dsw-alias-label-secondary)}.FTO7Tq_reqDeltaValue{color:var(--dsw-alias-label-primary);margin-left:auto;font-weight:600}.FTO7Tq_reqDeltaValue[data-negative]{color:var(--dsw-alias-state-success-primary,#22c55e)}.FTO7Tq_reqDelta[data-total]{border-top:1px dashed var(--dsw-alias-border-l2);margin-top:4px;padding-top:4px}.FTO7Tq_reqNote{color:var(--dsw-alias-label-secondary);background:#f59e0b14;border:1px solid #f59e0b38;border-radius:5px;margin:6px 0 0;padding:5px 8px;font-size:11px;line-height:17px}.FTO7Tq_modelStageNote{color:var(--dsw-alias-label-tertiary);margin:8px 0 0;font-size:12px;line-height:18px}.FTO7Tq_reasoningAttempts{border-top:1px solid var(--dsw-alias-border-l2);margin-top:8px;padding-top:1px}.FTO7Tq_reasoningDisclosure,.FTO7Tq_reasoningInline{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:6px;min-width:0;margin-top:5px;overflow:hidden}.FTO7Tq_reasoningInlineHeader{flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 8px;padding:6px 10px;display:flex}.FTO7Tq_reasoningInlineMeta{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:12px;line-height:18px}.FTO7Tq_reasoningToggle{box-sizing:border-box;width:100%;min-height:34px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;grid-template-columns:12px minmax(0,1fr);align-items:center;gap:6px;padding:5px 8px;display:grid}.FTO7Tq_reasoningLabel{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:550;line-height:20px}.FTO7Tq_reasoningMeta{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;text-align:left;white-space:normal;grid-column:2;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_reasoningBody{box-sizing:border-box;border-top:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-markdown-code-block);max-height:320px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);margin:0;padding:10px 12px;font-size:13px;line-height:1.6;overflow:auto}.FTO7Tq_reasoningBody>*{margin-top:0;margin-bottom:8px}.FTO7Tq_reasoningBody>:last-child{margin-bottom:0}.FTO7Tq_reasoningBody .md-code-block{max-width:100%}.FTO7Tq_groupedModelStages{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:7px;margin-bottom:9px;position:relative;overflow:hidden}.FTO7Tq_groupedModelStages:before{background:var(--dsw-alias-border-l2);content:\"\";width:8px;height:1px;position:absolute;top:20px;left:-12px}.FTO7Tq_groupedModelToggle{box-sizing:border-box;width:100%;min-height:44px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:0;grid-template-columns:12px minmax(0,1fr);align-items:center;gap:7px;padding:5px 9px;display:grid}.FTO7Tq_groupedModelToggle>span{justify-content:space-between;align-items:baseline;gap:10px;min-width:0;display:flex}.FTO7Tq_groupedModelToggle strong{color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}.FTO7Tq_groupedModelToggle small{color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_groupedModelList{border-top:1px solid var(--dsw-alias-border-l2);padding:0 7px 8px 22px}.FTO7Tq_groupedModelStep{min-width:0;padding-top:8px}.FTO7Tq_groupedModelStep+.FTO7Tq_groupedModelStep{border-top:1px solid var(--dsw-alias-border-l2)}.FTO7Tq_groupedModelStepLabel{color:var(--dsw-alias-label-tertiary);font-family:var(--dsw-font-mono);margin:0 2px 4px;font-size:12px;line-height:18px;display:block}.FTO7Tq_analysisClusters{border-left:1px solid var(--dsw-alias-border-l2);margin:1px 8px 0 28px;padding-left:11px;position:relative}.FTO7Tq_analysisCluster,.FTO7Tq_analysisSingleton{min-width:0;position:relative}.FTO7Tq_analysisCluster+.FTO7Tq_analysisCluster,.FTO7Tq_analysisCluster+.FTO7Tq_analysisSingleton,.FTO7Tq_analysisSingleton+.FTO7Tq_analysisCluster,.FTO7Tq_analysisSingleton+.FTO7Tq_analysisSingleton{margin-top:6px}.FTO7Tq_analysisCluster:before,.FTO7Tq_analysisSingleton:before{background:var(--dsw-alias-border-l2);content:\"\";width:8px;height:1px;position:absolute;top:20px;left:-12px}.FTO7Tq_analysisClusterToggle{box-sizing:border-box;width:100%;min-height:46px;color:inherit;font:inherit;text-align:left;cursor:pointer;background:0 0;border:1px solid #0000;border-radius:7px;grid-template-columns:12px 10px minmax(0,1fr) auto;align-items:center;gap:7px;padding:5px 6px 5px 4px;display:grid}.FTO7Tq_analysisClusterToggle:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_analysisCluster[data-open]>.FTO7Tq_analysisClusterToggle{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}.FTO7Tq_analysisClusterDotSlot{width:10px;height:10px;display:block;position:relative}.FTO7Tq_analysisClusterDot{inset:0;position:absolute!important}.FTO7Tq_analysisClusterCopy{flex-direction:column;min-width:0;display:flex}.FTO7Tq_analysisClusterTitle{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:550;line-height:20px;overflow:hidden}.FTO7Tq_analysisClusterMeta{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_analysisClusterCount{min-width:28px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap;font-size:12px;font-weight:600;line-height:18px}.FTO7Tq_analysisClusterItems{border-left:1px solid var(--dsw-alias-border-l2);margin:3px 0 8px 17px;padding-left:5px}.FTO7Tq_overviewOccurrence{box-sizing:border-box;width:100%;min-height:45px;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background-color var(--watcher-motion-fast) var(--watcher-ease-out), border-color var(--watcher-motion-fast) var(--watcher-ease-out), box-shadow var(--watcher-motion-fast) var(--watcher-ease-out);animation:FTO7Tq_watcher-live-append var(--watcher-motion-fast) var(--watcher-ease-out);background:0 0;border:1px solid #0000;border-radius:7px;grid-template-columns:22px 10px minmax(0,1fr) auto 12px;align-items:center;gap:7px;padding:5px 5px 5px 7px;display:grid;position:relative}.FTO7Tq_overviewOccurrence+.FTO7Tq_overviewOccurrence{margin-top:2px}.FTO7Tq_overviewOccurrence:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_overviewOccurrence[data-current]:not([data-selected]){background:var(--dsw-alias-bg-layer-2)}.FTO7Tq_overviewOccurrence[data-selected]{border-color:var(--dsw-alias-button-ghost-active-border);background:var(--dsw-alias-button-ghost-active-fill);box-shadow:inset 2px 0 0 var(--dsw-static-deepseek-450)}.FTO7Tq_overviewOccurrenceIndex{color:var(--dsw-alias-label-dimmed);font-family:var(--dsw-font-mono);font-variant-numeric:tabular-nums;text-align:right;font-size:11px;line-height:18px}.FTO7Tq_overviewOccurrenceDotSlot{width:10px;height:10px;display:block;position:relative}.FTO7Tq_overviewOccurrenceDot{inset:0;position:absolute!important}.FTO7Tq_overviewOccurrenceCopy{flex-direction:column;min-width:0;display:flex}.FTO7Tq_overviewOccurrenceTitle{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-size:14px;font-weight:550;line-height:20px;overflow:hidden}.FTO7Tq_overviewOccurrenceMeta{color:var(--dsw-alias-label-tertiary);font-family:var(--dsw-font-mono);text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_overviewOccurrenceDuration{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px;line-height:18px}.FTO7Tq_overviewOccurrenceChevron{color:var(--dsw-alias-label-dimmed);opacity:0;transition:opacity var(--watcher-motion-fast) ease, transform var(--watcher-motion-fast) ease;transform:translate(-2px)}.FTO7Tq_overviewOccurrence:hover .FTO7Tq_overviewOccurrenceChevron,.FTO7Tq_overviewOccurrence[data-selected] .FTO7Tq_overviewOccurrenceChevron,.FTO7Tq_overviewOccurrence:focus-visible .FTO7Tq_overviewOccurrenceChevron{opacity:1;transform:translate(0)}@keyframes FTO7Tq_watcher-live-append{0%{opacity:.5;transform:translateY(-2px)}to{opacity:1;transform:translateY(0)}}.FTO7Tq_empty{min-height:250px;color:var(--dsw-alias-label-tertiary);text-align:center;flex-direction:column;flex:1;justify-content:center;align-items:center;padding:28px;display:flex}.FTO7Tq_emptyEye{color:var(--dsw-alias-label-secondary);margin-bottom:12px;display:inline-flex}.FTO7Tq_empty strong{color:var(--dsw-alias-label-secondary);font-size:14px;font-weight:600;line-height:21px}.FTO7Tq_empty>span:last-child{margin-top:4px;font-size:12px;line-height:18px}.FTO7Tq_inspector{width:420px;min-width:0;max-height:var(--watcher-panel-max-height);border-right:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);flex-direction:column;flex:none;display:flex}@media (width>=861px){.FTO7Tq_inspector{animation:FTO7Tq_watcher-inspector-enter var(--watcher-motion-inspector) var(--watcher-ease-glide);overflow:hidden}.FTO7Tq_inspector>*{box-sizing:border-box;width:420px;animation:FTO7Tq_watcher-inspector-content-in var(--watcher-motion-content-out) var(--watcher-ease-glide) var(--watcher-motion-inspector) both}.FTO7Tq_inspector[data-closing]{pointer-events:none;animation:FTO7Tq_watcher-inspector-exit var(--watcher-motion-inspector) var(--watcher-ease-glide) var(--watcher-motion-content-out) forwards}.FTO7Tq_inspector[data-closing]>*{animation:FTO7Tq_watcher-inspector-content-out var(--watcher-motion-content-out) ease-in forwards}}@keyframes FTO7Tq_watcher-inspector-enter{0%{width:0}}@keyframes FTO7Tq_watcher-inspector-content-in{0%{opacity:0;transform:translate(16px)}}@keyframes FTO7Tq_watcher-inspector-content-out{to{opacity:0;transform:translate(16px)}}@keyframes FTO7Tq_watcher-inspector-exit{to{width:0}}.FTO7Tq_inspectorHeader{border-bottom:1px solid var(--dsw-alias-border-l2);flex:none;padding:14px 16px 12px}.FTO7Tq_inspectorTopBar{justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;display:flex}.FTO7Tq_inspectorBack{min-height:28px;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;background:0 0;border:0;border-radius:6px;align-items:center;gap:5px;margin:-4px 0 8px -6px;padding:0 7px 0 5px;font-size:12px;display:inline-flex}.FTO7Tq_inspectorBack:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_inspectorTopBar .FTO7Tq_inspectorBack{margin:0 0 0 -6px}.FTO7Tq_inspectorStepper{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:7px;flex:none;align-items:center;gap:2px;padding:2px;display:inline-flex}.FTO7Tq_stepperBtn{min-height:24px;color:var(--dsw-alias-label-secondary);font:inherit;white-space:nowrap;cursor:pointer;transition:background-color var(--watcher-motion-fast) ease, color var(--watcher-motion-fast) ease;background:0 0;border:0;border-radius:5px;padding:0 7px;font-size:12px;line-height:18px}.FTO7Tq_stepperBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.FTO7Tq_stepperBtn:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}.FTO7Tq_stepperBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450);outline-offset:-2px}.FTO7Tq_stepperCount{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;padding:0 5px;font-size:12px;line-height:18px}.FTO7Tq_inspectorBreadcrumb{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;overflow:hidden}.FTO7Tq_statusLine,.FTO7Tq_detailStatus{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;align-items:center;gap:7px;margin-top:6px;font-size:12px;line-height:18px;display:flex}.FTO7Tq_statusLine[data-status=failure],.FTO7Tq_statusLine[data-status=interrupted],.FTO7Tq_detailStatus[data-status=failure],.FTO7Tq_detailStatus[data-status=interrupted]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_statusLine[data-status=running],.FTO7Tq_detailStatus[data-status=running]{color:var(--dsw-static-deepseek-450)}.FTO7Tq_statusLine[data-status=waiting],.FTO7Tq_detailStatus[data-status=waiting]{color:var(--dsw-alias-state-warn-primary)}.FTO7Tq_location{min-width:0;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;flex-wrap:wrap;align-items:center;margin-left:auto;display:inline-flex}.FTO7Tq_location span+span:before{content:\"·\";color:var(--dsw-alias-label-dimmed);margin:0 5px}.FTO7Tq_location [data-error]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_inspectorTitle{overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);margin:4px 0 0;font-size:16px;font-weight:600;line-height:23px}.FTO7Tq_inspectorSummary{color:var(--dsw-alias-label-tertiary);margin:3px 0 0;font-size:12px;line-height:18px}.FTO7Tq_inspectorSubtitle{overflow-wrap:anywhere;color:var(--dsw-alias-label-tertiary);font-family:var(--dsw-font-mono);margin:3px 0 0;font-size:12px;line-height:18px}.FTO7Tq_groupSignals{flex-wrap:wrap;gap:4px 6px;margin-top:8px;display:flex}.FTO7Tq_groupSignals span{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:12px}.FTO7Tq_groupSignals span+span:before{content:\"·\";color:var(--dsw-alias-label-dimmed);margin-right:6px}.FTO7Tq_groupSignals [data-retry]{color:var(--dsw-alias-state-warn-primary)}.FTO7Tq_groupSignals [data-error]{color:var(--dsw-alias-state-error-primary)}.FTO7Tq_inspectorBody{overscroll-behavior:contain;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);flex:1;min-height:0;overflow:auto}.FTO7Tq_detailSection{padding:8px 16px 16px}.FTO7Tq_patternLabel{color:var(--dsw-alias-state-warn-primary)}.FTO7Tq_tabs{border-bottom:1px solid var(--dsw-alias-border-l2);align-items:end;gap:4px;margin-top:0;display:flex}.FTO7Tq_tab{min-width:56px;min-height:36px;color:var(--dsw-alias-label-tertiary);font:inherit;cursor:pointer;background:0 0;border:0;padding:0 10px;font-size:13px;position:relative}.FTO7Tq_tab:hover{color:var(--dsw-alias-label-primary)}.FTO7Tq_tab[data-active]{color:var(--dsw-alias-label-primary);font-weight:600}.FTO7Tq_tab[data-active]:after{content:\"\";background:var(--dsw-static-deepseek-450);border-radius:2px 2px 0 0;height:2px;position:absolute;bottom:-1px;left:9px;right:9px}.FTO7Tq_tabPanel{--dsl-terminal-font:400 13px/22px var(--dsw-font-mono);min-height:116px;padding-top:12px}.FTO7Tq_tabPanel>*{margin-top:0;margin-bottom:0}.FTO7Tq_jsonSurface{font-size:13px;overflow:auto}.FTO7Tq_jsonSurface [role=tree]{font-size:13px;line-height:20px}.FTO7Tq_rawPanel pre{box-sizing:border-box;width:100%;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-mono);tab-size:2;margin:0;font-size:13px;line-height:20px;overflow:auto}.FTO7Tq_documentResult{min-width:0;color:var(--dsw-alias-label-primary);padding:2px 2px 8px}.FTO7Tq_documentResult .md-code-block{max-width:100%}.FTO7Tq_documentResult blockquote{color:var(--dsw-alias-label-secondary)}.FTO7Tq_documentResult table{font-variant-numeric:tabular-nums}.FTO7Tq_rawPanel{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-markdown-code-block);border-radius:8px;overflow:hidden}.FTO7Tq_rawToolbar{border-bottom:1px solid var(--dsw-alias-border-l2);min-height:38px;color:var(--dsw-alias-label-tertiary);justify-content:space-between;align-items:center;gap:12px;padding:0 10px 0 12px;font-size:12px;display:flex}.FTO7Tq_copyRaw{min-height:28px;color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;background:0 0;border:0;border-radius:6px;align-items:center;gap:5px;padding:0 6px;font-size:12px;display:inline-flex}.FTO7Tq_copyRaw:hover{background:var(--dsw-alias-interactive-bg-hover)}.FTO7Tq_rawPanel pre{white-space:pre;max-height:320px;padding:12px}.FTO7Tq_artifactResult,.FTO7Tq_detailEmpty{border:1px solid var(--dsw-alias-border-l2);min-height:116px;color:var(--dsw-alias-label-tertiary);text-align:center;border-radius:8px;flex-direction:column;justify-content:center;align-items:center;padding:18px;font-size:13px;display:flex}.FTO7Tq_artifactResult strong{color:var(--dsw-alias-label-secondary);margin-top:6px;font-size:14px}.FTO7Tq_artifactResult>span{margin-top:2px;font-size:12px}.FTO7Tq_artifactResult .FTO7Tq_jsonSurface{text-align:left;width:100%;margin-top:12px}.FTO7Tq_artifactGlyph{color:var(--dsw-static-deepseek-450);font-size:24px;line-height:28px}.FTO7Tq_inspectorFooter{border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);flex:none;padding:9px 16px;font-size:12px;line-height:18px}@media (prefers-reduced-motion:reduce){.FTO7Tq_inspector,.FTO7Tq_inspector>*{animation:none}.FTO7Tq_inspector[data-closing],.FTO7Tq_inspector[data-closing]>*{animation-duration:.01ms;animation-delay:0s}.FTO7Tq_menu,.FTO7Tq_trigger[data-live] .FTO7Tq_eyePupil,.FTO7Tq_trigger[data-live] .FTO7Tq_eyeBlink{animation:none}.FTO7Tq_trigger,.FTO7Tq_overviewOccurrence,.FTO7Tq_turnChevron,.FTO7Tq_phaseChevron,.FTO7Tq_stepChevron,.FTO7Tq_analysisClusterChevron,.FTO7Tq_modelStageChevron,.FTO7Tq_reasoningChevron,.FTO7Tq_groupedModelChevron,.FTO7Tq_requestChip,.FTO7Tq_requestChipChevron,.FTO7Tq_stepperBtn,.FTO7Tq_overviewOccurrenceChevron{transition-duration:.01ms}.FTO7Tq_overviewOccurrence{animation:none}.FTO7Tq_root [data-state=ongoing] rect,.FTO7Tq_menu [data-state=ongoing] rect{opacity:.55;animation:none!important}}@media (width<=860px){.FTO7Tq_menu{flex-direction:column-reverse;width:min(460px,100vw - 24px);max-height:calc(100vh - 88px)}.FTO7Tq_workPicture{width:auto;min-height:0;max-height:none}.FTO7Tq_menu:not(:has(.FTO7Tq_inspector)){height:min(680px,100vh - 88px)}.FTO7Tq_menu:not(:has(.FTO7Tq_inspector)) .FTO7Tq_workPicture{flex:auto}.FTO7Tq_inspector{border-right:0;width:auto;max-height:none}.FTO7Tq_menu:has(.FTO7Tq_inspector){height:min(680px,100vh - 88px)}.FTO7Tq_menu:has(.FTO7Tq_inspector) .FTO7Tq_workPicture{display:none}.FTO7Tq_menu:has(.FTO7Tq_inspector) .FTO7Tq_inspector{flex:auto;min-height:0;max-height:none}.FTO7Tq_inspectorBack svg{transform:rotate(180deg)}.FTO7Tq_inspectorHeader{padding-top:14px}.FTO7Tq_menu[data-sized]:not([data-drilldown]){flex-direction:row}.FTO7Tq_menu[data-sized]:not([data-drilldown]):has(.FTO7Tq_inspector) .FTO7Tq_workPicture{display:flex}.FTO7Tq_menu[data-sized]:not([data-drilldown]) .FTO7Tq_inspector{border-right:1px solid var(--dsw-alias-border-l2);flex:none;width:420px}.FTO7Tq_menu[data-sized]:not([data-drilldown]) .FTO7Tq_inspector>*{box-sizing:border-box;width:420px}.FTO7Tq_menu[data-sized]:not([data-drilldown]) .FTO7Tq_inspector[data-closing]{pointer-events:none;animation:.01ms linear forwards FTO7Tq_watcher-inspector-content-out}.FTO7Tq_menu[data-sized]:not([data-drilldown]) .FTO7Tq_inspectorBack svg{transform:none}}@media (width<=520px){.FTO7Tq_menu{width:calc(100vw - 24px)}.FTO7Tq_pictureHeader{padding:14px 12px}.FTO7Tq_now{font-size:16px}.FTO7Tq_turns{padding-inline:6px}.FTO7Tq_groupBadges span:nth-child(n+2){display:none}.FTO7Tq_inspectorHeader,.FTO7Tq_detailSection,.FTO7Tq_reqSection{padding-inline:12px}.FTO7Tq_modelStageCopy{grid-template-columns:1fr;gap:0}.FTO7Tq_modelStageSummary{white-space:normal}.FTO7Tq_reasoningToggle{grid-template-columns:12px minmax(0,1fr)}.FTO7Tq_reasoningMeta{text-align:left;white-space:normal;grid-column:2}.FTO7Tq_groupedModelToggle>span{gap:0;display:grid}.FTO7Tq_groupedModelToggle small{white-space:normal}.FTO7Tq_groupedModelList{padding-left:12px}}.FTO7Tq_menu[data-drilldown]:has(.FTO7Tq_inspector) .FTO7Tq_workPicture,.FTO7Tq_sidebarHost:has(.FTO7Tq_inspector) .FTO7Tq_workPicture{display:none}.FTO7Tq_menu[data-drilldown] .FTO7Tq_inspector,.FTO7Tq_sidebarHost .FTO7Tq_inspector{border-right:0;flex:auto;width:100%;min-height:0;max-height:none;animation:none}.FTO7Tq_menu[data-drilldown] .FTO7Tq_inspector>*,.FTO7Tq_sidebarHost .FTO7Tq_inspector>*{width:100%;max-width:100%;animation:none}.FTO7Tq_menu[data-drilldown] .FTO7Tq_inspector[data-closing],.FTO7Tq_sidebarHost .FTO7Tq_inspector[data-closing]{pointer-events:none;animation:.01ms linear forwards FTO7Tq_watcher-inspector-content-out}.FTO7Tq_menu[data-drilldown] .FTO7Tq_inspectorBack svg,.FTO7Tq_sidebarHost .FTO7Tq_inspectorBack svg{transform:rotate(180deg)}";
		const tagId$2 = "dsh-watcher/Watcher.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId$2) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-watcher";
			tag.dataset.pluginCss = tagId$2;
			tag.textContent = css$2;
			document.head.appendChild(tag);
		}
		var Watcher_module_css_default = {
			"analysisCluster": "FTO7Tq_analysisCluster",
			"analysisClusterChevron": "FTO7Tq_analysisClusterChevron",
			"analysisClusterCopy": "FTO7Tq_analysisClusterCopy",
			"analysisClusterCount": "FTO7Tq_analysisClusterCount",
			"analysisClusterDot": "FTO7Tq_analysisClusterDot",
			"analysisClusterDotSlot": "FTO7Tq_analysisClusterDotSlot",
			"analysisClusterItems": "FTO7Tq_analysisClusterItems",
			"analysisClusterMeta": "FTO7Tq_analysisClusterMeta",
			"analysisClusters": "FTO7Tq_analysisClusters",
			"analysisClusterTitle": "FTO7Tq_analysisClusterTitle",
			"analysisClusterToggle": "FTO7Tq_analysisClusterToggle",
			"analysisSingleton": "FTO7Tq_analysisSingleton",
			"artifactGlyph": "FTO7Tq_artifactGlyph",
			"artifactResult": "FTO7Tq_artifactResult",
			"copyRaw": "FTO7Tq_copyRaw",
			"detailEmpty": "FTO7Tq_detailEmpty",
			"detailSection": "FTO7Tq_detailSection",
			"detailStatus": "FTO7Tq_detailStatus",
			"documentResult": "FTO7Tq_documentResult",
			"empty": "FTO7Tq_empty",
			"emptyEye": "FTO7Tq_emptyEye",
			"eye": "FTO7Tq_eye",
			"eyeBlink": "FTO7Tq_eyeBlink",
			"eyebrow": "FTO7Tq_eyebrow",
			"eyePupil": "FTO7Tq_eyePupil",
			"follow": "FTO7Tq_follow",
			"groupBadges": "FTO7Tq_groupBadges",
			"groupedModelChevron": "FTO7Tq_groupedModelChevron",
			"groupedModelList": "FTO7Tq_groupedModelList",
			"groupedModelStages": "FTO7Tq_groupedModelStages",
			"groupedModelStep": "FTO7Tq_groupedModelStep",
			"groupedModelStepLabel": "FTO7Tq_groupedModelStepLabel",
			"groupedModelToggle": "FTO7Tq_groupedModelToggle",
			"groupRail": "FTO7Tq_groupRail",
			"groupSignals": "FTO7Tq_groupSignals",
			"historyNotice": "FTO7Tq_historyNotice",
			"historyNoticeCopy": "FTO7Tq_historyNoticeCopy",
			"inspector": "FTO7Tq_inspector",
			"inspectorBack": "FTO7Tq_inspectorBack",
			"inspectorBody": "FTO7Tq_inspectorBody",
			"inspectorBreadcrumb": "FTO7Tq_inspectorBreadcrumb",
			"inspectorFooter": "FTO7Tq_inspectorFooter",
			"inspectorHeader": "FTO7Tq_inspectorHeader",
			"inspectorStepper": "FTO7Tq_inspectorStepper",
			"inspectorSubtitle": "FTO7Tq_inspectorSubtitle",
			"inspectorSummary": "FTO7Tq_inspectorSummary",
			"inspectorTitle": "FTO7Tq_inspectorTitle",
			"inspectorTopBar": "FTO7Tq_inspectorTopBar",
			"jsonSurface": "FTO7Tq_jsonSurface",
			"loadAllInlineBtn": "FTO7Tq_loadAllInlineBtn",
			"location": "FTO7Tq_location",
			"menu": "FTO7Tq_menu",
			"modelStage": "FTO7Tq_modelStage",
			"modelStageBody": "FTO7Tq_modelStageBody",
			"modelStageChevron": "FTO7Tq_modelStageChevron",
			"modelStageCopy": "FTO7Tq_modelStageCopy",
			"modelStageGlyph": "FTO7Tq_modelStageGlyph",
			"modelStageHead": "FTO7Tq_modelStageHead",
			"modelStageNote": "FTO7Tq_modelStageNote",
			"modelStageSummary": "FTO7Tq_modelStageSummary",
			"modelStageTitle": "FTO7Tq_modelStageTitle",
			"modelStageToggle": "FTO7Tq_modelStageToggle",
			"neutralDot": "FTO7Tq_neutralDot",
			"now": "FTO7Tq_now",
			"nowBlock": "FTO7Tq_nowBlock",
			"overviewOccurrence": "FTO7Tq_overviewOccurrence",
			"overviewOccurrenceChevron": "FTO7Tq_overviewOccurrenceChevron",
			"overviewOccurrenceCopy": "FTO7Tq_overviewOccurrenceCopy",
			"overviewOccurrenceDot": "FTO7Tq_overviewOccurrenceDot",
			"overviewOccurrenceDotSlot": "FTO7Tq_overviewOccurrenceDotSlot",
			"overviewOccurrenceDuration": "FTO7Tq_overviewOccurrenceDuration",
			"overviewOccurrenceIndex": "FTO7Tq_overviewOccurrenceIndex",
			"overviewOccurrenceMeta": "FTO7Tq_overviewOccurrenceMeta",
			"overviewOccurrences": "FTO7Tq_overviewOccurrences",
			"overviewOccurrenceTitle": "FTO7Tq_overviewOccurrenceTitle",
			"overviewStep": "FTO7Tq_overviewStep",
			"overviewStepHeader": "FTO7Tq_overviewStepHeader",
			"overviewStepLabel": "FTO7Tq_overviewStepLabel",
			"overviewStepSignals": "FTO7Tq_overviewStepSignals",
			"overviewTag": "FTO7Tq_overviewTag",
			"parallelLabel": "FTO7Tq_parallelLabel",
			"patternLabel": "FTO7Tq_patternLabel",
			"phase": "FTO7Tq_phase",
			"phaseChevron": "FTO7Tq_phaseChevron",
			"phaseCopy": "FTO7Tq_phaseCopy",
			"phaseHeader": "FTO7Tq_phaseHeader",
			"phaseMarker": "FTO7Tq_phaseMarker",
			"phaseMeta": "FTO7Tq_phaseMeta",
			"phaseTitle": "FTO7Tq_phaseTitle",
			"phaseTitleLine": "FTO7Tq_phaseTitleLine",
			"phaseToggle": "FTO7Tq_phaseToggle",
			"pictureHeader": "FTO7Tq_pictureHeader",
			"railLine": "FTO7Tq_railLine",
			"railViewport": "FTO7Tq_railViewport",
			"rawPanel": "FTO7Tq_rawPanel",
			"rawToolbar": "FTO7Tq_rawToolbar",
			"reasoningAttempts": "FTO7Tq_reasoningAttempts",
			"reasoningBody": "FTO7Tq_reasoningBody",
			"reasoningChevron": "FTO7Tq_reasoningChevron",
			"reasoningDisclosure": "FTO7Tq_reasoningDisclosure",
			"reasoningInline": "FTO7Tq_reasoningInline",
			"reasoningInlineHeader": "FTO7Tq_reasoningInlineHeader",
			"reasoningInlineMeta": "FTO7Tq_reasoningInlineMeta",
			"reasoningLabel": "FTO7Tq_reasoningLabel",
			"reasoningMeta": "FTO7Tq_reasoningMeta",
			"reasoningToggle": "FTO7Tq_reasoningToggle",
			"reqBar": "FTO7Tq_reqBar",
			"reqDelta": "FTO7Tq_reqDelta",
			"reqDeltaLabel": "FTO7Tq_reqDeltaLabel",
			"reqDeltas": "FTO7Tq_reqDeltas",
			"reqDeltaValue": "FTO7Tq_reqDeltaValue",
			"reqLegend": "FTO7Tq_reqLegend",
			"reqLegendItem": "FTO7Tq_reqLegendItem",
			"reqMetric": "FTO7Tq_reqMetric",
			"reqMetrics": "FTO7Tq_reqMetrics",
			"reqNote": "FTO7Tq_reqNote",
			"reqSection": "FTO7Tq_reqSection",
			"requestChip": "FTO7Tq_requestChip",
			"requestChipChevron": "FTO7Tq_requestChipChevron",
			"resizeEdgeBottom": "FTO7Tq_resizeEdgeBottom",
			"resizeEdgeLeft": "FTO7Tq_resizeEdgeLeft",
			"resizeGripLeft": "FTO7Tq_resizeGripLeft",
			"root": "FTO7Tq_root",
			"sectionHeading": "FTO7Tq_sectionHeading",
			"sessionTiming": "FTO7Tq_sessionTiming",
			"sessionTimingBar": "FTO7Tq_sessionTimingBar",
			"sessionTimingMetric": "FTO7Tq_sessionTimingMetric",
			"sessionTimingNote": "FTO7Tq_sessionTimingNote",
			"sidebarHost": "FTO7Tq_sidebarHost",
			"statusLine": "FTO7Tq_statusLine",
			"stepChevron": "FTO7Tq_stepChevron",
			"stepperBtn": "FTO7Tq_stepperBtn",
			"stepperCount": "FTO7Tq_stepperCount",
			"stepTimeline": "FTO7Tq_stepTimeline",
			"stepToggle": "FTO7Tq_stepToggle",
			"summary": "FTO7Tq_summary",
			"tab": "FTO7Tq_tab",
			"tabPanel": "FTO7Tq_tabPanel",
			"tabs": "FTO7Tq_tabs",
			"trigger": "FTO7Tq_trigger",
			"turn": "FTO7Tq_turn",
			"turnBody": "FTO7Tq_turnBody",
			"turnChevron": "FTO7Tq_turnChevron",
			"turnCopy": "FTO7Tq_turnCopy",
			"turnDuration": "FTO7Tq_turnDuration",
			"turnHeader": "FTO7Tq_turnHeader",
			"turnPerformance": "FTO7Tq_turnPerformance",
			"turns": "FTO7Tq_turns",
			"turnSpeed": "FTO7Tq_turnSpeed",
			"turnSummary": "FTO7Tq_turnSummary",
			"turnTitle": "FTO7Tq_turnTitle",
			"turnTitleLine": "FTO7Tq_turnTitleLine",
			"turnToggle": "FTO7Tq_turnToggle",
			"unread": "FTO7Tq_unread",
			"viewControl": "FTO7Tq_viewControl",
			"viewMode": "FTO7Tq_viewMode",
			"viewToolbar": "FTO7Tq_viewToolbar",
			"viewToolbarLabel": "FTO7Tq_viewToolbarLabel",
			"watcher-eye-blink": "FTO7Tq_watcher-eye-blink",
			"watcher-eye-scan": "FTO7Tq_watcher-eye-scan",
			"watcher-inspector-content-in": "FTO7Tq_watcher-inspector-content-in",
			"watcher-inspector-content-out": "FTO7Tq_watcher-inspector-content-out",
			"watcher-inspector-enter": "FTO7Tq_watcher-inspector-enter",
			"watcher-inspector-exit": "FTO7Tq_watcher-inspector-exit",
			"watcher-live-append": "FTO7Tq_watcher-live-append",
			"watcher-panel-enter": "FTO7Tq_watcher-panel-enter",
			"workPicture": "FTO7Tq_workPicture"
		};
		// src/insights/presentation.mjs
		/** Browser-safe analysis. No agent commands or model calls. */
		/** @type {{silenceSeconds:number, reasoningSeconds:number}} */
		const DEFAULT_LIMITS = Object.freeze({
			silenceSeconds: 30,
			reasoningSeconds: 90
		});
		function limitsOf(raw) {
			const safe = (v, fallback) => Number.isFinite(v) && v >= 5 && v <= 3600 ? Math.round(v) : fallback;
			return {
				silenceSeconds: safe(raw?.silenceSeconds, 30),
				reasoningSeconds: safe(raw?.reasoningSeconds, 90)
			};
		}
		/** @param {any} view @param {number} now @param {{running?:boolean,waiting?:boolean,limits?:{silenceSeconds:number,reasoningSeconds:number}}} options */
		function alertsOf(view, now, { running = false, waiting = false, limits = DEFAULT_LIMITS } = {}) {
			if (!view) return [];
			const alerts = (view.findings ?? []).filter((f) => f.turn === view.turn?.number).slice(-3);
			const p = view.pending;
			if (!running || waiting || !p) return alerts;
			const last = p.lastContentAt ?? p.start;
			if (last !== null && now >= last && now - last >= limits.silenceSeconds * 1e3) alerts.push({
				id: "silence",
				kind: "silence",
				turn: p.turn,
				steps: [p.step],
				seqs: [],
				title: `${Math.floor((now - last) / 1e3)} 秒未收到模型内容`,
				detail: "可能是首响应等待、连接或服务端停顿；这不是内部思考时长，也不能据此确定空转。"
			});
			if (p.reasoningFirst !== null && p.reasoningLast !== null && p.reasoningLast - p.reasoningFirst >= limits.reasoningSeconds * 1e3) alerts.push({
				id: "reasoning-span",
				kind: "reasoning-span",
				turn: p.turn,
				steps: [p.step],
				seqs: [],
				title: `本次可见推理采样跨度 ${Math.round((p.reasoningLast - p.reasoningFirst) / 1e3)} 秒`,
				detail: "只按已收到片段的首末时间计算，可能包含片段间等待。时长偏长不是任务质量结论。"
			});
			return alerts;
		}
		/** Cross-session per-tool aggregation; stepTokens counts the producing step's usage per call. */
		function mergeTools(views) {
			const map = /* @__PURE__ */ new Map();
			for (const view of views) for (const t of view.toolStats ?? []) {
				if (!t || typeof t.name !== "string") continue;
				let row = map.get(t.name);
				if (!row) {
					row = {
						name: t.name,
						calls: 0,
						errors: 0,
						toolMs: 0,
						stepTokens: 0,
						resultChars: 0,
						sessions: 0
					};
					map.set(t.name, row);
				}
				row.sessions++;
				for (const k of [
					"calls",
					"errors",
					"toolMs",
					"stepTokens",
					"resultChars"
				]) if (Number.isFinite(t[k])) row[k] += t[k];
			}
			return [...map.values()].sort((a, b) => b.stepTokens - a.stepTokens || b.calls - a.calls);
		}
		/** Cross-session per-skill aggregation over model `skill` tool calls and `/name` user invocations. */
		function mergeSkills(views) {
			const map = /* @__PURE__ */ new Map();
			for (const view of views) for (const t of view.skillStats ?? []) {
				if (!t || typeof t.name !== "string") continue;
				let row = map.get(t.name);
				if (!row) {
					row = {
						name: t.name,
						modelCalls: 0,
						userCalls: 0,
						errors: 0,
						toolMs: 0,
						stepTokens: 0,
						injectedChars: 0,
						lastSeen: 0,
						sessions: 0
					};
					map.set(t.name, row);
				}
				row.sessions++;
				for (const k of [
					"modelCalls",
					"userCalls",
					"errors",
					"toolMs",
					"stepTokens",
					"injectedChars"
				]) if (Number.isFinite(t[k])) row[k] += t[k];
				if (Number.isFinite(t.lastSeen) && t.lastSeen > row.lastSeen) row.lastSeen = t.lastSeen;
			}
			return [...map.values()].sort((a, b) => b.stepTokens - a.stepTokens || b.modelCalls + b.userCalls - (a.modelCalls + a.userCalls));
		}
		/** Display label for one workspace path; basename across / and \ separators. */
		function workspaceLabel(cwd) {
			if (typeof cwd !== "string" || !cwd) return "未记录目录";
			const parts = cwd.split(/[\\/]/).filter(Boolean);
			return parts.length ? parts[parts.length - 1] : cwd;
		}
		/** Per-workspace aggregation. rows carry {cwd, value}; models retained per workspace for cost estimation. */
		function mergeWorkspaces(rows) {
			const map = /* @__PURE__ */ new Map();
			for (const r of rows ?? []) {
				const view = r?.value;
				if (!view) continue;
				const key = (typeof r.cwd === "string" && r.cwd ? r.cwd : typeof view.cwd === "string" && view.cwd ? view.cwd : null) ?? "";
				let w = map.get(key);
				if (!w) {
					w = {
						cwd: key,
						label: workspaceLabel(key),
						sessions: 0,
						prompts: 0,
						tokens: 0,
						input: 0,
						output: 0,
						cacheRead: 0,
						cacheWrite: 0,
						modelMs: 0,
						toolMs: 0,
						tools: 0,
						errors: 0,
						modelMap: /* @__PURE__ */ new Map()
					};
					map.set(key, w);
				}
				w.sessions++;
				w.prompts += view.prompts ?? 0;
				w.tokens += view.totals?.tokens ?? 0;
				w.input += view.totals?.input ?? 0;
				w.output += view.totals?.output ?? 0;
				w.cacheRead += view.totals?.cacheRead ?? 0;
				w.cacheWrite += view.totals?.cacheWrite ?? 0;
				w.modelMs += view.totals?.modelMs ?? 0;
				w.toolMs += view.totals?.toolMs ?? 0;
				w.tools += view.totals?.tools ?? 0;
				w.errors += (view.totals?.toolErrors ?? 0) + (view.totals?.retries ?? 0);
				for (const m of view.models ?? []) {
					if (typeof m.model !== "string") continue;
					let mr = w.modelMap.get(m.model);
					if (!mr) {
						mr = {
							model: m.model,
							tokens: 0,
							input: 0,
							output: 0,
							cacheRead: 0,
							cacheWrite: 0
						};
						w.modelMap.set(m.model, mr);
					}
					for (const k of [
						"tokens",
						"input",
						"output",
						"cacheRead",
						"cacheWrite"
					]) if (Number.isFinite(m[k])) mr[k] += m[k];
				}
			}
			return [...map.values()].map(({ modelMap, ...w }) => ({
				...w,
				modelRows: [...modelMap.values()].sort((a, b) => b.tokens - a.tokens)
			})).sort((a, b) => b.tokens - a.tokens);
		}
		/**
		* RC1 follow() can promote a cold Session after its first yielded snapshot.
		* Do NOT use follow() to scan sessions, even with early abort.
		* list() provides attached projections and cold hints without Agent activation.
		* @param {any} remote
		* @param {{signal?:AbortSignal,limit?:number,onProgress?:(value:any)=>void}} options
		*/
		async function scanSessions(remote, { signal, limit = 30, onProgress = () => {} } = {}) {
			const res = await remote.session.list({}, signal);
			signal?.throwIfAborted();
			const rawItems = res?.value?.items ?? res?.items ?? res;
			if (!Array.isArray(rawItems)) throw new TypeError("Session list response has no items array");
			const unique = [...new Map(rawItems.filter((x) => typeof x.sessionId === "string" && !x.blank).map((x) => [x.sessionId, x])).values()];
			const picked = unique.slice(0, Math.min(500, Math.max(1, limit)));
			const result = {
				rows: picked.map((row) => {
					const rawCandidate = row.projections?.values?.watcherInsights;
					const candidate = rawCandidate?.val ?? rawCandidate;
					let value = null, error = null;
					if (row.origin === "subagent") error = "直接子代理暂未纳入；避免重复计算继承前缀";
					else if ([
						1,
						2,
						3,
						4,
						5
					].includes(candidate?.version) && candidate.sessionId === row.sessionId && candidate.totals && Array.isArray(candidate.models) && Array.isArray(candidate.findings)) value = candidate;
					else error = "尚无 Watcher 统计缓存；在加载插件后运行或打开此会话，再刷新统计";
					return {
						sessionId: row.sessionId,
						value,
						error,
						updatedAt: Number(row.updatedAt) || 0,
						cwd: typeof row.cwd === "string" ? row.cwd : null
					};
				}),
				total: unique.length,
				selected: picked.length
			};
			onProgress(result);
			return result;
		}
		// src/insights/calendar.mjs
		/** Browser-local calendar. The fold runs in the host, so engine.mjs must not import this. */
		function dayKey(ms) {
			const d = new Date(ms);
			return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
		}
		/** Inclusive local dates ending on the day of nowMs. Steps with setDate, not 86400000. */
		function calendarDayKeys(nowMs, count) {
			const n = Math.max(1, Math.floor(count) || 1);
			const cursor = new Date(nowMs);
			cursor.setHours(0, 0, 0, 0);
			cursor.setDate(cursor.getDate() - (n - 1));
			const keys = [];
			for (let i = 0; i < n; i++) {
				keys.push(dayKey(cursor.getTime()));
				cursor.setDate(cursor.getDate() + 1);
			}
			return keys;
		}
		/** Inclusive local days from earliestMs through nowMs, capped. */
		function calendarSpanDays(earliestMs, nowMs, cap = 365) {
			const cursor = new Date(earliestMs);
			cursor.setHours(0, 0, 0, 0);
			const end = new Date(nowMs);
			end.setHours(0, 0, 0, 0);
			const limit = Math.max(1, Math.floor(cap) || 1);
			let n = 1;
			while (cursor < end && n < limit) {
				cursor.setDate(cursor.getDate() + 1);
				n++;
			}
			return n;
		}
		function yesterdayKey(nowMs) {
			return calendarDayKeys(nowMs, 2)[0];
		}
		/** Local midnight of the first day in a window of `days` calendar days ending today. */
		function rangeCutoff(nowMs, days) {
			const n = Math.max(1, Math.floor(days) || 1);
			const cursor = new Date(nowMs);
			cursor.setHours(0, 0, 0, 0);
			cursor.setDate(cursor.getDate() - (n - 1));
			return cursor.getTime();
		}
		/** New books carry an absolute slot start. Old caches carry a host-local key and no start. */
		function bookDayKey(book) {
			if (book && Number.isFinite(book.start)) return dayKey(book.start);
			if (book && typeof book.key === "string") return book.key;
			return null;
		}
		// src/insights/i18n.mjs
		/** Browser-safe zh + en copy for Watcher cost UI. No network. */
		const messages = Object.freeze({
			zh: Object.freeze({
				estimatedCost: "估算费用",
				estimateNotBill: "估算，非账单",
				unknown: "未知",
				someUnpriced: "含未标价模型",
				priceOverrideTitle: "估算费用价格表（本地、不联网）",
				priceOverrideHelp: "当前生效的价格表。改任意行后保存；只有改动过的行会存本机。缺行显示「未知」，不会当成 $0。",
				priceOverridePlaceholder: "{\n  \"currency\": \"USD\",\n  \"unit\": \"per_1m_tokens\",\n  \"models\": {}\n}",
				priceOverrideSave: "保存",
				priceOverrideSaved: "已保存 ✓",
				priceOverrideReset: "恢复默认",
				priceOverrideInvalid: "不是合法 JSON 对象。",
				priceOverridePath: "默认表：仓库 pricing/models.yaml（欢迎 PR）。"
			}),
			en: Object.freeze({
				estimatedCost: "Estimated cost",
				estimateNotBill: "Estimate, not a bill",
				unknown: "Unknown",
				someUnpriced: "Some models unpriced",
				priceOverrideTitle: "Estimated-cost price table (local, no network)",
				priceOverrideHelp: "Currently effective table. Edit any row and save; only changed rows are stored on this Host. Missing rates stay Unknown, never $0.",
				priceOverridePlaceholder: "{\n  \"currency\": \"USD\",\n  \"unit\": \"per_1m_tokens\",\n  \"models\": {}\n}",
				priceOverrideSave: "Save",
				priceOverrideSaved: "Saved ✓",
				priceOverrideReset: "Reset to defaults",
				priceOverrideInvalid: "Must be a JSON object.",
				priceOverridePath: "Defaults: repo pricing/models.yaml (PRs welcome)."
			})
		});
		function costCopy(locale) {
			return messages[locale === "en" ? "en" : "zh"];
		}
		// src/insights/pricing.mjs
		/** Browser-safe static pricing. No network, no live list-price fetch. */
		const PRICING_STORAGE_KEY = "dsh-watcher:pricing-override:v1";
		const PRICING_UNIT = "per_1m_tokens";
		const PER_MILLION = 1e6;
		const UNLABELED = /* @__PURE__ */ new Set([
			"",
			"unknown",
			"未标注",
			"其他模型",
			"全部模型"
		]);
		/**
		* Bundled defaults. `pricing/models.yaml` is the documented source; tests
		* require that file to parse to this table.
		*/
		const DEFAULT_PRICING_TABLE = Object.freeze({
			currency: "USD",
			unit: PRICING_UNIT,
			models: Object.freeze({
				"deepseek-flash": Object.freeze({
					aliases: Object.freeze([
						"deepseek-v4-flash",
						"deepseek-v4-flash-vision-exp",
						"deepseek-v4.1-flash",
						"deepseek-v4-1-flash",
						"deepseek-chat",
						"deepseek-reasoner",
						"openrouter/deepseek/deepseek-chat",
						"openrouter/deepseek/deepseek-reasoner",
						"openrouter/deepseek/deepseek-v4-flash",
						"openrouter/deepseek/deepseek-v4.1-flash",
						"deepseek-flash",
						"DeepSeek V4 Flash",
						"DeepSeek-V4-Flash",
						"DeepSeek V4.1 Flash",
						"DeepSeek-V4.1-Flash",
						"deepseek/deepseek-flash",
						"openrouter/deepseek/deepseek-flash",
						"deepseek/deepseek-v4-flash",
						"deepseek/deepseek-v4.1-flash",
						"deepseek/deepseek-chat",
						"deepseek/deepseek-reasoner"
					]),
					currency: "USD",
					input: .15,
					output: .6,
					cache: .003
				}),
				"deepseek-v4-pro": Object.freeze({
					aliases: Object.freeze([
						"deepseek-pro",
						"openrouter/deepseek/deepseek-v4-pro",
						"deepseek-v4-pro",
						"DeepSeek V4 Pro",
						"DeepSeek-V4-Pro",
						"deepseek/deepseek-v4-pro",
						"deepseek/deepseek-pro",
						"openrouter/deepseek/deepseek-pro"
					]),
					currency: "USD",
					input: .66,
					output: 1.98,
					cache: .022
				}),
				"minimax-m2.7": Object.freeze({
					aliases: Object.freeze([
						"MiniMax-M2.7",
						"minimax-m2.7",
						"openrouter/minimax/minimax-m2.7",
						"MiniMax M2.7",
						"minimax/minimax-m2.7"
					]),
					currency: "USD",
					input: .3,
					output: 1.2,
					cache: .06,
					cacheWrite: .375
				}),
				"minimax-m2.7-highspeed": Object.freeze({
					aliases: Object.freeze([
						"MiniMax-M2.7-highspeed",
						"minimax-m2.7-highspeed",
						"openrouter/minimax/minimax-m2.7-highspeed",
						"MiniMax M2.7 highspeed",
						"minimax/minimax-m2.7-highspeed"
					]),
					currency: "USD",
					input: .6,
					output: 2.4,
					cache: .06,
					cacheWrite: .375
				}),
				"claude-sonnet-5": Object.freeze({
					aliases: Object.freeze([
						"claude-sonnet-5",
						"anthropic/claude-sonnet-5",
						"Claude Sonnet 5",
						"Claude-Sonnet-5",
						"Anthropic: Claude Sonnet 5",
						"openrouter/anthropic/claude-sonnet-5"
					]),
					currency: "USD",
					input: 2,
					output: 10,
					cache: .2,
					cacheWrite: 2.5
				}),
				"claude-opus-5": Object.freeze({
					aliases: Object.freeze([
						"claude-opus-5",
						"anthropic/claude-opus-5",
						"Claude-Opus-5",
						"Anthropic: Claude Opus 5",
						"Claude Opus 5",
						"openrouter/anthropic/claude-opus-5"
					]),
					currency: "USD",
					input: 5,
					output: 25,
					cache: .5,
					cacheWrite: 6.25
				}),
				"claude-haiku-4.5": Object.freeze({
					aliases: Object.freeze([
						"claude-haiku-4-5",
						"claude-haiku-4.5",
						"anthropic/claude-haiku-4.5",
						"Claude-Haiku-4.5",
						"Anthropic: Claude Haiku 4.5",
						"Claude Haiku 4.5",
						"openrouter/anthropic/claude-haiku-4.5"
					]),
					currency: "USD",
					input: 1,
					output: 5,
					cache: .1,
					cacheWrite: 1.25
				}),
				"claude-sonnet-4.5": Object.freeze({
					aliases: Object.freeze([
						"claude-sonnet-4-5",
						"anthropic/claude-sonnet-4.5",
						"anthropic/claude-sonnet-4.6",
						"claude-sonnet-4.6",
						"claude-sonnet-4-6",
						"claude-sonnet-4.5",
						"Anthropic: Claude Sonnet 4.5",
						"Claude Sonnet 4.5",
						"Claude-Sonnet-4.5",
						"Claude Sonnet 4.6",
						"Claude-Sonnet-4.6",
						"openrouter/anthropic/claude-sonnet-4.5",
						"openrouter/anthropic/claude-sonnet-4.6"
					]),
					currency: "USD",
					input: 3,
					output: 15,
					cache: .3,
					cacheWrite: 3.75
				}),
				"gpt-5": Object.freeze({
					aliases: Object.freeze([
						"GPT-5",
						"gpt-5",
						"OpenAI: GPT-5",
						"openai/gpt-5",
						"openrouter/openai/gpt-5"
					]),
					currency: "USD",
					input: 1.25,
					output: 10,
					cache: .125
				}),
				"gpt-5-mini": Object.freeze({
					aliases: Object.freeze([
						"GPT-5 Mini",
						"GPT-5-mini",
						"gpt-5-mini",
						"OpenAI: GPT-5 Mini",
						"GPT-5-Mini",
						"openai/gpt-5-mini",
						"openrouter/openai/gpt-5-mini"
					]),
					currency: "USD",
					input: .25,
					output: 2,
					cache: .025
				}),
				"gpt-5-nano": Object.freeze({
					aliases: Object.freeze([
						"GPT-5 Nano",
						"GPT-5-nano",
						"gpt-5-nano",
						"OpenAI: GPT-5 Nano",
						"GPT-5-Nano",
						"openai/gpt-5-nano",
						"openrouter/openai/gpt-5-nano"
					]),
					currency: "USD",
					input: .05,
					output: .4,
					cache: .005
				}),
				"gpt-5.1": Object.freeze({
					aliases: Object.freeze([
						"GPT-5.1",
						"gpt-5.1",
						"OpenAI: GPT-5.1",
						"openai/gpt-5.1",
						"openrouter/openai/gpt-5.1"
					]),
					currency: "USD",
					input: 1.25,
					output: 10,
					cache: .125
				}),
				"gpt-4.1": Object.freeze({
					aliases: Object.freeze([
						"GPT-4.1",
						"gpt-4.1",
						"OpenAI: GPT-4.1",
						"openai/gpt-4.1",
						"openrouter/openai/gpt-4.1"
					]),
					currency: "USD",
					input: 2,
					output: 8,
					cache: .5
				}),
				"gpt-4.1-mini": Object.freeze({
					aliases: Object.freeze([
						"gpt-4.1-mini",
						"OpenAI: GPT-4.1 Mini",
						"GPT-4.1 Mini",
						"GPT-4.1-Mini",
						"openai/gpt-4.1-mini",
						"openrouter/openai/gpt-4.1-mini"
					]),
					currency: "USD",
					input: .4,
					output: 1.6,
					cache: .1
				}),
				"gpt-4.1-nano": Object.freeze({
					aliases: Object.freeze([
						"gpt-4.1-nano",
						"OpenAI: GPT-4.1 Nano",
						"GPT-4.1 Nano",
						"GPT-4.1-Nano",
						"openai/gpt-4.1-nano",
						"openrouter/openai/gpt-4.1-nano"
					]),
					currency: "USD",
					input: .1,
					output: .4,
					cache: .025
				}),
				"gpt-4o": Object.freeze({
					aliases: Object.freeze([
						"GPT-4o",
						"gpt-4o",
						"OpenAI: GPT-4o",
						"openai/gpt-4o",
						"openrouter/openai/gpt-4o"
					]),
					currency: "USD",
					input: 2.5,
					output: 10,
					cache: 1.25
				}),
				"gpt-4o-mini": Object.freeze({
					aliases: Object.freeze([
						"GPT-4o-mini",
						"GPT-4o mini",
						"gpt-4o-mini",
						"OpenAI: GPT-4o-mini",
						"openai/gpt-4o-mini",
						"openrouter/openai/gpt-4o-mini"
					]),
					currency: "USD",
					input: .15,
					output: .6,
					cache: .075
				}),
				"o3": Object.freeze({
					aliases: Object.freeze([
						"o3",
						"OpenAI: o3",
						"openai/o3",
						"openrouter/openai/o3"
					]),
					currency: "USD",
					input: 2,
					output: 8,
					cache: .5
				}),
				"o4-mini": Object.freeze({
					aliases: Object.freeze([
						"o4-mini",
						"OpenAI: o4 Mini",
						"o4 Mini",
						"o4-Mini",
						"openai/o4-mini",
						"openrouter/openai/o4-mini"
					]),
					currency: "USD",
					input: 1.1,
					output: 4.4,
					cache: .275
				}),
				"o3-mini": Object.freeze({
					aliases: Object.freeze([
						"o3-mini",
						"OpenAI: o3 Mini",
						"o3 Mini",
						"o3-Mini",
						"openai/o3-mini",
						"openrouter/openai/o3-mini"
					]),
					currency: "USD",
					input: 1.1,
					output: 4.4,
					cache: .55
				}),
				"claude-opus-4.6": Object.freeze({
					aliases: Object.freeze([
						"claude-opus-4.6",
						"Anthropic: Claude Opus 4.6",
						"Claude Opus 4.6",
						"Claude-Opus-4.6",
						"anthropic/claude-opus-4.6",
						"openrouter/anthropic/claude-opus-4.6"
					]),
					currency: "USD",
					input: 5,
					output: 25,
					cache: .5,
					cacheWrite: 6.25
				}),
				"claude-opus-4.5": Object.freeze({
					aliases: Object.freeze([
						"claude-opus-4.5",
						"Anthropic: Claude Opus 4.5",
						"Claude Opus 4.5",
						"Claude-Opus-4.5",
						"anthropic/claude-opus-4.5",
						"openrouter/anthropic/claude-opus-4.5"
					]),
					currency: "USD",
					input: 5,
					output: 25,
					cache: .5,
					cacheWrite: 6.25
				}),
				"claude-sonnet-4": Object.freeze({
					aliases: Object.freeze([
						"claude-sonnet-4",
						"Anthropic: Claude Sonnet 4",
						"Claude Sonnet 4",
						"Claude-Sonnet-4",
						"anthropic/claude-sonnet-4",
						"openrouter/anthropic/claude-sonnet-4"
					]),
					currency: "USD",
					input: 3,
					output: 15,
					cache: .3,
					cacheWrite: 3.75
				}),
				"gemini-2.5-pro": Object.freeze({
					aliases: Object.freeze([
						"Gemini 2.5 Pro",
						"gemini-2.5-pro",
						"Google: Gemini 2.5 Pro",
						"Gemini-2.5-Pro",
						"google/gemini-2.5-pro",
						"openrouter/google/gemini-2.5-pro"
					]),
					currency: "USD",
					input: 1.25,
					output: 10,
					cache: .125,
					cacheWrite: .375
				}),
				"gemini-2.5-flash": Object.freeze({
					aliases: Object.freeze([
						"gemini-2.5-flash",
						"Gemini 2.5 Flash",
						"Google: Gemini 2.5 Flash",
						"Gemini-2.5-Flash",
						"google/gemini-2.5-flash",
						"openrouter/google/gemini-2.5-flash"
					]),
					currency: "USD",
					input: .3,
					output: 2.5,
					cache: .03,
					cacheWrite: .083333
				}),
				"gemini-2.5-flash-lite": Object.freeze({
					aliases: Object.freeze([
						"gemini-2.5-flash-lite",
						"Google: Gemini 2.5 Flash Lite",
						"Gemini 2.5 Flash Lite",
						"Gemini-2.5-Flash-Lite",
						"google/gemini-2.5-flash-lite",
						"openrouter/google/gemini-2.5-flash-lite"
					]),
					currency: "USD",
					input: .1,
					output: .4,
					cache: .01,
					cacheWrite: .083333
				}),
				"gemini-3-flash-preview": Object.freeze({
					aliases: Object.freeze([
						"gemini-3-flash-preview",
						"Google: Gemini 3 Flash Preview",
						"Gemini 3 Flash Preview",
						"Gemini-3-Flash-Preview",
						"google/gemini-3-flash-preview",
						"openrouter/google/gemini-3-flash-preview"
					]),
					currency: "USD",
					input: .5,
					output: 3,
					cache: .05,
					cacheWrite: .083333
				}),
				"gemini-3.1-flash-lite": Object.freeze({
					aliases: Object.freeze([
						"gemini-3.1-flash-lite",
						"Google: Gemini 3.1 Flash Lite",
						"Gemini 3.1 Flash Lite",
						"Gemini-3.1-Flash-Lite",
						"google/gemini-3.1-flash-lite",
						"openrouter/google/gemini-3.1-flash-lite"
					]),
					currency: "USD",
					input: .25,
					output: 1.5,
					cache: .025,
					cacheWrite: .083333
				}),
				"grok-4.6": Object.freeze({
					aliases: Object.freeze([
						"grok-4.6",
						"Grok 4.6",
						"Grok-4.6",
						"SpaceXAI: Grok 4.6",
						"x-ai/grok-4.6",
						"openrouter/x-ai/grok-4.6",
						"xai/grok-4.6"
					]),
					currency: "USD",
					input: 2,
					output: 6,
					cache: .5
				}),
				"grok-4.5": Object.freeze({
					aliases: Object.freeze([
						"grok-4.5",
						"SpaceXAI: Grok 4.5",
						"Grok 4.5",
						"Grok-4.5",
						"x-ai/grok-4.5",
						"openrouter/x-ai/grok-4.5",
						"xai/grok-4.5"
					]),
					currency: "USD",
					input: 2,
					output: 6,
					cache: .3
				}),
				"grok-4.3": Object.freeze({
					aliases: Object.freeze([
						"grok-4.3",
						"SpaceXAI: Grok 4.3",
						"Grok 4.3",
						"Grok-4.3",
						"x-ai/grok-4.3",
						"openrouter/x-ai/grok-4.3",
						"xai/grok-4.3"
					]),
					currency: "USD",
					input: 1.25,
					output: 2.5,
					cache: .2
				}),
				"grok-4.20": Object.freeze({
					aliases: Object.freeze([
						"grok-4.20",
						"SpaceXAI: Grok 4.20",
						"Grok 4.20",
						"Grok-4.20",
						"x-ai/grok-4.20",
						"openrouter/x-ai/grok-4.20",
						"xai/grok-4.20"
					]),
					currency: "USD",
					input: 1.25,
					output: 2.5,
					cache: .2
				}),
				"deepseek-r1": Object.freeze({
					aliases: Object.freeze([
						"deepseek-r1",
						"DeepSeek: R1",
						"R1",
						"deepseek/deepseek-r1",
						"openrouter/deepseek/deepseek-r1"
					]),
					currency: "USD",
					input: .7,
					output: 2.5
				}),
				"minimax-m3": Object.freeze({
					aliases: Object.freeze([
						"minimax-m3",
						"MiniMax: MiniMax M3",
						"MiniMax M3",
						"MiniMax-M3",
						"minimax/minimax-m3",
						"openrouter/minimax/minimax-m3"
					]),
					currency: "USD",
					input: .3,
					output: 1.2,
					cache: .06
				}),
				"minimax-m2.5": Object.freeze({
					aliases: Object.freeze([
						"minimax-m2.5",
						"MiniMax: MiniMax M2.5",
						"MiniMax M2.5",
						"MiniMax-M2.5",
						"minimax/minimax-m2.5",
						"openrouter/minimax/minimax-m2.5"
					]),
					currency: "USD",
					input: .27,
					output: 1.08,
					cache: .027
				}),
				"minimax-m2.1": Object.freeze({
					aliases: Object.freeze([
						"minimax-m2.1",
						"MiniMax: MiniMax M2.1",
						"MiniMax M2.1",
						"MiniMax-M2.1",
						"minimax/minimax-m2.1",
						"openrouter/minimax/minimax-m2.1"
					]),
					currency: "USD",
					input: .3,
					output: 1.2,
					cache: .03
				}),
				"glm-5": Object.freeze({
					aliases: Object.freeze([
						"glm-5",
						"GLM-5",
						"GLM 5",
						"Z.ai: GLM 5",
						"z-ai/glm-5",
						"openrouter/z-ai/glm-5",
						"zhipu/glm-5",
						"zai/glm-5",
						"glm/glm-5"
					]),
					currency: "USD",
					input: .6,
					output: 1.92,
					cache: .12
				}),
				"glm-5.3": Object.freeze({
					aliases: Object.freeze([
						"glm-5.3",
						"Z.ai: GLM 5.3",
						"GLM 5.3",
						"GLM-5.3",
						"z-ai/glm-5.3",
						"openrouter/z-ai/glm-5.3",
						"zhipu/glm-5.3",
						"zai/glm-5.3",
						"glm/glm-5.3"
					]),
					currency: "USD",
					input: .91,
					output: 2.86,
					cache: .169
				}),
				"glm-5.2": Object.freeze({
					aliases: Object.freeze([
						"glm-5.2",
						"Z.ai: GLM 5.2",
						"GLM 5.2",
						"GLM-5.2",
						"z-ai/glm-5.2",
						"openrouter/z-ai/glm-5.2",
						"zhipu/glm-5.2",
						"zai/glm-5.2",
						"glm/glm-5.2"
					]),
					currency: "USD",
					input: .5544,
					output: 1.7424,
					cache: .10296
				}),
				"glm-4.7": Object.freeze({
					aliases: Object.freeze([
						"glm-4.7",
						"Z.ai: GLM 4.7",
						"GLM 4.7",
						"GLM-4.7",
						"z-ai/glm-4.7",
						"openrouter/z-ai/glm-4.7",
						"zhipu/glm-4.7",
						"zai/glm-4.7",
						"glm/glm-4.7"
					]),
					currency: "USD",
					input: .4,
					output: 1.75,
					cache: .08
				}),
				"glm-4.6": Object.freeze({
					aliases: Object.freeze([
						"glm-4.6",
						"Z.ai: GLM 4.6",
						"GLM 4.6",
						"GLM-4.6",
						"z-ai/glm-4.6",
						"openrouter/z-ai/glm-4.6",
						"zhipu/glm-4.6",
						"zai/glm-4.6",
						"glm/glm-4.6"
					]),
					currency: "USD",
					input: .43,
					output: 1.75,
					cache: .08
				}),
				"glm-4.5": Object.freeze({
					aliases: Object.freeze([
						"glm-4.5",
						"Z.ai: GLM 4.5",
						"GLM 4.5",
						"GLM-4.5",
						"z-ai/glm-4.5",
						"openrouter/z-ai/glm-4.5",
						"zhipu/glm-4.5",
						"zai/glm-4.5",
						"glm/glm-4.5"
					]),
					currency: "USD",
					input: .6,
					output: 2.2,
					cache: .11
				}),
				"glm-4.7-flash": Object.freeze({
					aliases: Object.freeze([
						"glm-4.7-flash",
						"Z.ai: GLM 4.7 Flash",
						"GLM 4.7 Flash",
						"GLM-4.7-Flash",
						"z-ai/glm-4.7-flash",
						"openrouter/z-ai/glm-4.7-flash",
						"zhipu/glm-4.7-flash",
						"zai/glm-4.7-flash",
						"glm/glm-4.7-flash"
					]),
					currency: "USD",
					input: .0605,
					output: .4
				}),
				"glm-5.3-flash": Object.freeze({
					aliases: Object.freeze([
						"glm-5.3-flash",
						"Z.ai: GLM 5.3 Flash",
						"GLM 5.3 Flash",
						"GLM-5.3-Flash",
						"z-ai/glm-5.3-flash",
						"openrouter/z-ai/glm-5.3-flash",
						"zhipu/glm-5.3-flash",
						"zai/glm-5.3-flash",
						"glm/glm-5.3-flash"
					]),
					currency: "USD",
					input: .09,
					output: .3,
					cache: .018
				}),
				"qwen3.8-flash": Object.freeze({
					aliases: Object.freeze([
						"qwen3.8-flash",
						"Qwen3.8 Flash",
						"Qwen3.8-Flash",
						"Qwen: Qwen3.8 Flash",
						"qwen/qwen3.8-flash",
						"openrouter/qwen/qwen3.8-flash"
					]),
					currency: "USD",
					input: .15,
					output: .47,
					cache: .016,
					cacheWrite: .2
				}),
				"qwen3.7-flash": Object.freeze({
					aliases: Object.freeze([
						"qwen3.7-flash",
						"Qwen: Qwen3.7 Flash",
						"Qwen3.7 Flash",
						"Qwen3.7-Flash",
						"qwen/qwen3.7-flash",
						"openrouter/qwen/qwen3.7-flash"
					]),
					currency: "USD",
					input: .03,
					output: .13,
					cache: .006,
					cacheWrite: .038
				}),
				"qwen3-coder-flash": Object.freeze({
					aliases: Object.freeze([
						"qwen3-coder-flash",
						"Qwen: Qwen3 Coder Flash",
						"Qwen3 Coder Flash",
						"Qwen3-Coder-Flash",
						"qwen/qwen3-coder-flash",
						"openrouter/qwen/qwen3-coder-flash"
					]),
					currency: "USD",
					input: .195,
					output: .975,
					cache: .039,
					cacheWrite: .24375
				}),
				"qwen3-coder-next": Object.freeze({
					aliases: Object.freeze([
						"qwen3-coder-next",
						"Qwen: Qwen3 Coder Next",
						"Qwen3 Coder Next",
						"Qwen3-Coder-Next",
						"qwen/qwen3-coder-next",
						"openrouter/qwen/qwen3-coder-next"
					]),
					currency: "USD",
					input: .12,
					output: .8,
					cache: .07
				}),
				"qwen3-235b-a22b-2507": Object.freeze({
					aliases: Object.freeze([
						"qwen3-235b-a22b-2507",
						"Qwen: Qwen3 235B A22B Instruct 2507",
						"Qwen3 235B A22B Instruct 2507",
						"Qwen3-235B-A22B-Instruct-2507",
						"qwen/qwen3-235b-a22b-2507",
						"openrouter/qwen/qwen3-235b-a22b-2507"
					]),
					currency: "USD",
					input: .0875,
					output: .35,
					cache: .0175
				}),
				"qwen3-next-80b-a3b-instruct": Object.freeze({
					aliases: Object.freeze([
						"qwen3-next-80b-a3b-instruct",
						"Qwen: Qwen3 Next 80B A3B Instruct",
						"Qwen3 Next 80B A3B Instruct",
						"Qwen3-Next-80B-A3B-Instruct",
						"qwen/qwen3-next-80b-a3b-instruct",
						"openrouter/qwen/qwen3-next-80b-a3b-instruct"
					]),
					currency: "USD",
					input: .09,
					output: 1.1
				})
			})
		});
		function defaultPricing() {
			return cloneTable(DEFAULT_PRICING_TABLE);
		}
		function cloneTable(table) {
			const models = {};
			for (const [id, row] of Object.entries(table?.models ?? {})) models[id] = {
				aliases: [...row.aliases ?? []],
				currency: row.currency ?? table.currency ?? "USD",
				input: row.input,
				output: row.output,
				cache: row.cache,
				cacheWrite: row.cacheWrite
			};
			return {
				currency: table?.currency ?? "USD",
				unit: table?.unit ?? "per_1m_tokens",
				models
			};
		}
		function tokensOf(value) {
			const n = typeof value === "number" ? value : Number(value);
			return Number.isFinite(n) && n > 0 ? n : 0;
		}
		/** Finite rate ≥ 0, including an explicit $0/1M. Missing / NaN / negative → undefined (unknown, not $0). */
		function rateOf(value) {
			if (value === void 0 || value === null || value === "") return void 0;
			const n = typeof value === "number" ? value : Number(value);
			return Number.isFinite(n) && n >= 0 ? n : void 0;
		}
		function normalizeModelId(id) {
			return String(id ?? "").trim().toLowerCase();
		}
		function parseScalar(raw) {
			const s = String(raw ?? "").trim();
			if (!s) return "";
			if (s.startsWith("\"") && s.endsWith("\"") || s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1);
			if (s === "true") return true;
			if (s === "false") return false;
			if (s === "null" || s === "~") return null;
			if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
			return s;
		}
		/**
		* Minimal YAML subset: comments, maps, string/number scalars, and `- item` lists.
		* Enough for `pricing/models.yaml` and simple overlays.
		*/
		function parsePricingYaml(text) {
			const lines = String(text ?? "").replace(/\t/g, "  ").split(/\r?\n/);
			const root = {};
			const stack = [{
				indent: -1,
				parent: null,
				key: null,
				value: root
			}];
			for (const raw of lines) {
				const trimmed = raw.trim();
				if (!trimmed || trimmed.startsWith("#")) continue;
				const indent = raw.match(/^ */)[0].length;
				const body = raw.slice(indent);
				while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
				const frame = stack[stack.length - 1];
				if (body.startsWith("- ")) {
					const item = parseScalar(body.slice(2).replace(/\s+#.*$/, "").trim());
					if (frame.parent == null || frame.key == null) continue;
					if (!Array.isArray(frame.parent[frame.key])) {
						frame.parent[frame.key] = [];
						frame.value = frame.parent[frame.key];
					}
					frame.parent[frame.key].push(item);
					continue;
				}
				const colon = body.indexOf(":");
				if (colon < 0) continue;
				const key = body.slice(0, colon).trim();
				const rest = body.slice(colon + 1).replace(/\s+#.*$/, "").trim();
				const parent = frame.value && typeof frame.value === "object" && !Array.isArray(frame.value) ? frame.value : root;
				if (rest === "") {
					const next = {};
					parent[key] = next;
					stack.push({
						indent,
						parent,
						key,
						value: next
					});
					continue;
				}
				parent[key] = parseScalar(rest);
			}
			return root;
		}
		function buildRateIndex(table) {
			const map = /* @__PURE__ */ new Map();
			for (const [id, row] of Object.entries(table?.models ?? {})) {
				const rates = {
					id,
					currency: row.currency ?? table.currency ?? "USD",
					input: rateOf(row.input),
					output: rateOf(row.output),
					cache: rateOf(row.cache),
					cacheWrite: rateOf(row.cacheWrite)
				};
				for (const key of [id, ...row.aliases ?? []]) {
					const normalized = normalizeModelId(key);
					if (normalized && !UNLABELED.has(normalized)) map.set(normalized, rates);
				}
			}
			return map;
		}
		function lookupRates(model, table) {
			const index = table?._index instanceof Map ? table._index : buildRateIndex(table);
			const raw = normalizeModelId(model);
			if (!raw || UNLABELED.has(raw)) return null;
			if (index.has(raw)) return index.get(raw);
			const slash = raw.includes("/") ? raw.slice(raw.lastIndexOf("/") + 1) : "";
			if (slash && !UNLABELED.has(slash) && index.has(slash)) return index.get(slash);
			return null;
		}
		function mergePricing(base, overlay) {
			const next = cloneTable(base ?? defaultPricing());
			if (overlay == null) return indexTable(next);
			if (typeof overlay !== "object" || Array.isArray(overlay)) return indexTable(next);
			const incoming = overlay.models && typeof overlay.models === "object" && !Array.isArray(overlay.models) ? overlay.models : overlay;
			if (typeof overlay.currency === "string" && overlay.currency.trim()) next.currency = overlay.currency.trim();
			if (typeof overlay.unit === "string" && overlay.unit.trim()) next.unit = overlay.unit.trim();
			for (const [id, row] of Object.entries(incoming ?? {})) {
				if (!id || !row || typeof row !== "object" || Array.isArray(row)) continue;
				const prev = next.models[id] ?? {
					aliases: [],
					currency: next.currency
				};
				const aliases = [.../* @__PURE__ */ new Set([...prev.aliases ?? [], ...(row.aliases ?? []).filter((a) => typeof a === "string")])];
				next.models[id] = {
					aliases,
					currency: typeof row.currency === "string" && row.currency.trim() ? row.currency.trim() : prev.currency,
					input: row.input !== void 0 ? rateOf(row.input) : prev.input,
					output: row.output !== void 0 ? rateOf(row.output) : prev.output,
					cache: row.cache !== void 0 ? rateOf(row.cache) : prev.cache,
					cacheWrite: row.cacheWrite !== void 0 ? rateOf(row.cacheWrite) : prev.cacheWrite
				};
			}
			return indexTable(next);
		}
		function indexTable(table) {
			table._index = buildRateIndex(table);
			return table;
		}
		function bucketCost(tokens, rate) {
			if (tokens <= 0) return {
				tokens: 0,
				usd: 0,
				unknown: false
			};
			if (rate === void 0) return {
				tokens,
				usd: null,
				unknown: true
			};
			return {
				tokens,
				usd: tokens / PER_MILLION * rate,
				unknown: false
			};
		}
		/**
		* Price one model usage row.
		* $0 only when every token count is actually 0. Missing model or missing
		* bucket rate is Unknown — never coerced to $0.
		*/
		function estimateModelUsage(usage, table) {
			const input = tokensOf(usage?.input);
			const output = tokensOf(usage?.output);
			const cacheRead = tokensOf(usage?.cacheRead ?? usage?.cache);
			const cacheWrite = tokensOf(usage?.cacheWrite);
			const reported = tokensOf(usage?.tokens);
			const bucketSum = input + output + cacheRead + cacheWrite;
			const totalTokens = Math.max(reported, bucketSum);
			if (totalTokens === 0) return {
				status: "zero",
				usd: 0,
				unknown: false,
				totalTokens: 0,
				parts: []
			};
			const rates = lookupRates(usage?.model ?? usage?.modelId, table);
			if (!rates) return {
				status: "unknown",
				usd: null,
				unknown: true,
				totalTokens,
				reason: "missing-model",
				parts: []
			};
			if (bucketSum === 0 && reported > 0) return {
				status: "unknown",
				usd: null,
				unknown: true,
				totalTokens,
				reason: "unsplit-tokens",
				parts: []
			};
			const parts = {
				input: bucketCost(input, rates.input),
				output: bucketCost(output, rates.output),
				cache: bucketCost(cacheRead, rates.cache),
				cacheWrite: bucketCost(cacheWrite, rates.cacheWrite)
			};
			let usd = 0;
			let unknown = false;
			for (const part of Object.values(parts)) {
				if (part.tokens <= 0) continue;
				if (part.unknown) unknown = true;
				else usd += part.usd;
			}
			if (reported > bucketSum) {
				unknown = true;
				parts.unallocated = {
					tokens: reported - bucketSum,
					usd: null,
					unknown: true
				};
			}
			if (unknown && usd === 0) return {
				status: "unknown",
				usd: null,
				unknown: true,
				totalTokens,
				reason: "missing-rate",
				parts
			};
			if (unknown) return {
				status: "partial",
				usd,
				unknown: true,
				totalTokens,
				parts
			};
			return {
				status: "priced",
				usd,
				unknown: false,
				totalTokens,
				parts
			};
		}
		function estimateUsageRows(rows, table) {
			const list = Array.isArray(rows) ? rows : [];
			if (list.length === 0) return {
				status: "zero",
				usd: 0,
				unknown: false,
				totalTokens: 0,
				rows: []
			};
			let usd = 0;
			let unknown = false;
			let totalTokens = 0;
			let anyPositive = false;
			const estimated = list.map((row) => {
				const result = estimateModelUsage(row, table);
				totalTokens += result.totalTokens ?? 0;
				if (result.status !== "zero") anyPositive = true;
				if (result.unknown) unknown = true;
				if (result.usd != null) usd += result.usd;
				return result;
			});
			if (!anyPositive) return {
				status: "zero",
				usd: 0,
				unknown: false,
				totalTokens: 0,
				rows: estimated
			};
			if (unknown && usd === 0) return {
				status: "unknown",
				usd: null,
				unknown: true,
				totalTokens,
				rows: estimated
			};
			if (unknown) return {
				status: "partial",
				usd,
				unknown: true,
				totalTokens,
				rows: estimated
			};
			return {
				status: "priced",
				usd,
				unknown: false,
				totalTokens,
				rows: estimated
			};
		}
		function estimateFromInsights(view, stats, scope, selectedModel, currentRoute, table) {
			if (selectedModel) return estimateModelUsage(selectedModel, table);
			if (scope === "turn") return estimateModelUsage({
				...stats,
				model: view?.turn?.route?.model ?? currentRoute?.model
			}, table);
			if (Array.isArray(view?.models) && view.models.length > 0) return estimateUsageRows(view.models, table);
			return estimateModelUsage({
				...stats,
				model: currentRoute?.model
			}, table);
		}
		function formatUsd(amount) {
			if (!Number.isFinite(amount)) return null;
			if (amount === 0) return "$0.00";
			const abs = Math.abs(amount);
			if (abs < 1e-4) return `$${amount.toFixed(6)}`.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
			if (abs < .01) return `$${amount.toFixed(4)}`;
			if (abs < 1) return `$${amount.toFixed(3)}`;
			return `$${amount.toFixed(2)}`;
		}
		function formatEstimate(result, locale = "zh") {
			const copy = costCopy(locale);
			if (!result || result.status === "unknown") return copy.unknown;
			if (result.status === "zero") return formatUsd(0);
			const money = formatUsd(result.usd);
			if (money == null) return copy.unknown;
			return money;
		}
		/** Quiet footnote for partial rows. Never embed this in the bold main number. */
		function formatEstimateNote(result, locale = "zh") {
			const copy = costCopy(locale);
			return result?.status === "partial" ? copy.someUnpriced : "";
		}
		function parseOverride(raw) {
			if (raw == null || raw === "") return null;
			if (typeof raw === "object" && !Array.isArray(raw)) return raw;
			const text = String(raw).trim();
			if (!text) return null;
			if (text.startsWith("{") || text.startsWith("[")) {
				const parsed = JSON.parse(text);
				if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) throw new TypeError("override must be a JSON object");
				return parsed;
			}
			return parsePricingYaml(text);
		}
		function readStoredOverride(storage) {
			try {
				const raw = storage?.getItem?.(PRICING_STORAGE_KEY);
				return raw ? parseOverride(raw) : null;
			} catch {
				return null;
			}
		}
		function sameAliasSet$1(a, b) {
			const left = [...new Set((a ?? []).map((x) => String(x)))].sort();
			const right = [...new Set((b ?? []).map((x) => String(x)))].sort();
			if (left.length !== right.length) return false;
			return left.every((value, i) => value === right[i]);
		}
		function serializeModelRow(row) {
			const out = {};
			if (Array.isArray(row?.aliases) && row.aliases.length) out.aliases = [...row.aliases];
			if (typeof row?.currency === "string" && row.currency.trim()) out.currency = row.currency.trim();
			if (row?.input !== void 0) out.input = row.input;
			if (row?.output !== void 0) out.output = row.output;
			if (row?.cache !== void 0) out.cache = row.cache;
			if (row?.cacheWrite !== void 0) out.cacheWrite = row.cacheWrite;
			return out;
		}
		/** Stable pretty JSON of the effective table (no `_index`). Model keys sorted. */
		function serializeEffectivePricing(table) {
			const models = {};
			for (const id of Object.keys(table?.models ?? {}).sort()) models[id] = serializeModelRow(table.models[id]);
			return JSON.stringify({
				currency: table?.currency ?? "USD",
				unit: table?.unit ?? "per_1m_tokens",
				models
			}, null, 2);
		}
		function effectivePricingText(storage) {
			return serializeEffectivePricing(mergePricing(defaultPricing(), readStoredOverride(storage)));
		}
		/**
		* Overlay of only models/fields that differ from `base`.
		* Missing edited models are ignored (defaults stay). Empty → null.
		*/
		function diffPricing(base, edited) {
			if (edited == null || typeof edited !== "object" || Array.isArray(edited)) return null;
			const baseTable = base?.models && typeof base.models === "object" ? base : {
				models: {},
				currency: "USD",
				unit: PRICING_UNIT
			};
			const incoming = edited.models && typeof edited.models === "object" && !Array.isArray(edited.models) ? edited.models : edited;
			const overlay = {};
			if (typeof edited.currency === "string" && edited.currency.trim() && edited.currency.trim() !== (baseTable.currency ?? "USD")) overlay.currency = edited.currency.trim();
			if (typeof edited.unit === "string" && edited.unit.trim() && edited.unit.trim() !== (baseTable.unit ?? "per_1m_tokens")) overlay.unit = edited.unit.trim();
			const models = {};
			for (const [id, row] of Object.entries(incoming ?? {})) {
				if (!id || !row || typeof row !== "object" || Array.isArray(row)) continue;
				const prev = baseTable.models?.[id];
				const next = {};
				if (Array.isArray(row.aliases) && !sameAliasSet$1(row.aliases, prev?.aliases)) next.aliases = [...row.aliases];
				if (typeof row.currency === "string" && row.currency.trim() && row.currency.trim() !== (prev?.currency ?? baseTable.currency ?? "USD")) next.currency = row.currency.trim();
				for (const field of [
					"input",
					"output",
					"cache",
					"cacheWrite"
				]) {
					if (row[field] === void 0) continue;
					const value = rateOf(row[field]);
					if (value !== rateOf(prev?.[field])) next[field] = value;
				}
				if (Object.keys(next).length) models[id] = next;
			}
			if (Object.keys(models).length) overlay.models = models;
			return Object.keys(overlay).length ? overlay : null;
		}
		function persistPricingEditor(raw, storage) {
			const parsed = raw == null || String(raw).trim() === "" ? null : parseOverride(raw);
			if (parsed != null && (typeof parsed !== "object" || Array.isArray(parsed))) throw new TypeError("override must be a JSON object");
			const overlay = parsed == null ? null : diffPricing(defaultPricing(), parsed);
			if (!overlay) storage?.removeItem?.(PRICING_STORAGE_KEY);
			else storage?.setItem?.(PRICING_STORAGE_KEY, JSON.stringify(overlay));
			return serializeEffectivePricing(mergePricing(defaultPricing(), overlay));
		}
		function clearPricingEditor(storage) {
			storage?.removeItem?.(PRICING_STORAGE_KEY);
			return serializeEffectivePricing(defaultPricing());
		}
		// src/client/insights-analytics.ts
		const PALETTE = [
			"#3b82f6",
			"#8b5cf6",
			"#f59e0b",
			"#10b981",
			"#ec4899",
			"#6366f1"
		];
		const WEEKDAYS = [
			"周日",
			"周一",
			"周二",
			"周三",
			"周四",
			"周五",
			"周六"
		];
		const MODEL_COLLATOR = new Intl.Collator("zh-CN", {
			numeric: true,
			sensitivity: "base"
		});
		const DONUT_CIRCUMFERENCE = 2 * Math.PI * 38;
		/** 以 (provider, model) 元组作为内部唯一主键，避免名称含斜杠时发生冲突合并。 */
		function modelRouteKey(provider, model) {
			return `${typeof provider === "string" ? provider : ""}\u0000${typeof model === "string" ? model : ""}`;
		}
		const UNATTRIBUTED_KEY = modelRouteKey("", "");
		function routeLabel(route) {
			return `${route?.provider || "未标注提供方"}/${route?.model || "未标注模型"}`;
		}
		function displayLabelForKey(key) {
			const sep = key.indexOf("\0");
			if (sep < 0) return key || routeLabel(void 0);
			return routeLabel({
				provider: key.slice(0, sep),
				model: key.slice(sep + 1)
			});
		}
		const fmt = (n) => new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(n);
		function fmtCompact(n) {
			if (!Number.isFinite(n) || n <= 0) return "0";
			if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`;
			if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`;
			return fmt(n);
		}
		function fmtDuration(ms) {
			if (!Number.isFinite(ms) || ms <= 0) return "0 秒";
			if (ms < 1e3) return `${Math.round(ms)} ms`;
			if (ms < 6e4) return `${(ms / 1e3).toFixed(1)} 秒`;
			if (ms < 36e5) {
				const totalSec = Math.round(ms / 1e3);
				const min = Math.floor(totalSec / 60);
				const sec = totalSec % 60;
				return sec > 0 ? `${min} 分 ${sec} 秒` : `${min} 分`;
			}
			return `${(ms / 36e5).toFixed(1)} 小时`;
		}
		function dayLabel(key) {
			const [, m, d] = key.split("-");
			return `${Number(m)}/${Number(d)}`;
		}
		function shortSessionId(id) {
			if (!id) return "";
			return id.length > 12 ? `${id.slice(0, 6)}…${id.slice(-3)}` : id;
		}
		function sessionDisplayTitle(row) {
			return {
				title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : typeof row.value?.title === "string" && row.value.title.trim() ? row.value.title.trim() : null,
				shortId: shortSessionId(row.sessionId)
			};
		}
		/** 厂商未上报缓存（cacheReports <= 0）时返回 null，严禁伪造为 0%。 */
		function calcCacheHitPct(input, cacheRead, cacheReports) {
			if (!Number.isFinite(cacheReports) || cacheReports <= 0) return null;
			const totalIn = (Number.isFinite(input) ? input : 0) + (Number.isFinite(cacheRead) ? cacheRead : 0);
			if (totalIn <= 0) return 0;
			return Math.round(Math.max(0, cacheRead) / totalIn * 100);
		}
		/** 运行可靠度摘要：0 报错但有重试时必须显式警告，不吞重试。 */
		function summarizeReliability(totalErrors, totalRetries) {
			const errors = Number.isFinite(totalErrors) && totalErrors > 0 ? Math.round(totalErrors) : 0;
			const retries = Number.isFinite(totalRetries) && totalRetries > 0 ? Math.round(totalRetries) : 0;
			if (errors > 0) return {
				status: "error",
				label: `${errors} 次工具报错 · ${retries} 次重试`,
				totalErrors: errors,
				totalRetries: retries
			};
			if (retries > 0) return {
				status: "warn",
				label: `0 次工具报错 · ${retries} 次重试`,
				totalErrors: 0,
				totalRetries: retries
			};
			return {
				status: "ok",
				label: "0 次工具报错 · 0 次重试",
				totalErrors: 0,
				totalRetries: 0
			};
		}
		/** 合并多条估算费用结果，保持与 pricing.mjs 一致的 zero / priced / partial / unknown 语义并透传近似标记。 */
		function combineEstimates(items) {
			if (items.length === 0) return {
				status: "zero",
				usd: 0,
				unknown: false,
				totalTokens: 0,
				approximate: false
			};
			let usd = 0;
			let unknown = false;
			let totalTokens = 0;
			let anyPositive = false;
			let approximate = false;
			for (const item of items) {
				totalTokens += item.totalTokens ?? 0;
				if (item.status !== "zero") anyPositive = true;
				if (item.unknown) unknown = true;
				if (item.approximate) approximate = true;
				if (item.usd !== null && Number.isFinite(item.usd)) usd += item.usd;
			}
			if (!anyPositive) return {
				status: "zero",
				usd: 0,
				unknown: false,
				totalTokens: 0,
				approximate: false
			};
			if (unknown && usd === 0) return {
				status: "unknown",
				usd: null,
				unknown: true,
				totalTokens,
				approximate: false
			};
			if (unknown) return {
				status: "partial",
				usd,
				unknown: true,
				totalTokens,
				approximate
			};
			return {
				status: "priced",
				usd,
				unknown: false,
				totalTokens,
				approximate
			};
		}
		function finiteNonNeg(v) {
			return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0;
		}
		function readCacheReports(stats) {
			if (typeof stats?.cacheReports === "number" && Number.isFinite(stats.cacheReports)) return Math.max(0, stats.cacheReports);
			return (stats?.cacheRead ?? 0) > 0 || (stats?.cacheWrite ?? 0) > 0 ? 1 : 0;
		}
		function hasExactBucketBreakdown(m) {
			return typeof m?.input === "number" && Number.isFinite(m.input) && typeof m?.output === "number" && Number.isFinite(m.output) && typeof m?.cacheRead === "number" && Number.isFinite(m.cacheRead) && typeof m?.cacheWrite === "number" && Number.isFinite(m.cacheWrite);
		}
		function dayBookTimestamp(dayBook) {
			if (typeof dayBook?.start === "number" && Number.isFinite(dayBook.start) && dayBook.start > 0) return dayBook.start;
			const key = bookDayKey(dayBook);
			if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
			const ms = (/* @__PURE__ */ new Date(`${key}T00:00:00`)).getTime();
			return Number.isFinite(ms) && ms > 0 ? ms : null;
		}
		/** 汇总单会话所有 days 中已携带精确分项的新桶总量，供旧桶扣减已知新桶及「全部」范围筛选缓存/推理上报分项。 */
		function collectSessionExactBucketTotals(dayBooks) {
			const map = /* @__PURE__ */ new Map();
			if (!Array.isArray(dayBooks)) return map;
			for (const d of dayBooks) {
				const rawModels = Array.isArray(d?.models) ? d.models : [];
				for (const m of rawModels) {
					if (!m || typeof m !== "object" || !hasExactBucketBreakdown(m)) continue;
					const key = modelRouteKey(typeof m.provider === "string" ? m.provider : "", typeof m.model === "string" ? m.model : "");
					let row = map.get(key);
					if (!row) {
						row = {
							tokens: 0,
							calls: 0,
							input: 0,
							output: 0,
							cacheRead: 0,
							cacheWrite: 0,
							reportedCacheInput: 0,
							reportedCacheHitRead: 0,
							cacheReports: 0,
							reasoning: 0,
							reportedReasoning: 0,
							reportedReasoningOutput: 0,
							reasoningReports: 0,
							modelMs: 0,
							firstMs: 0,
							firstSamples: 0
						};
						map.set(key, row);
					}
					const mInput = finiteNonNeg(m.input);
					const mOutput = finiteNonNeg(m.output);
					const mCacheRead = finiteNonNeg(m.cacheRead);
					const mCacheReports = readCacheReports(m);
					const mReasoning = finiteNonNeg(m.reasoning);
					const mReasoningReports = finiteNonNeg(m.reasoningReports);
					row.tokens += finiteNonNeg(m.tokens);
					row.calls += finiteNonNeg(m.calls);
					row.input += mInput;
					row.output += mOutput;
					row.cacheRead += mCacheRead;
					row.cacheWrite += finiteNonNeg(m.cacheWrite);
					if (mCacheReports > 0) {
						row.reportedCacheInput += mInput;
						row.reportedCacheHitRead += mCacheRead;
						row.cacheReports += mCacheReports;
					}
					row.reasoning += mReasoning;
					if (mReasoningReports > 0 || mReasoning > 0) {
						row.reportedReasoning += mReasoning;
						row.reportedReasoningOutput += mOutput;
						row.reasoningReports += mReasoningReports;
					}
					row.modelMs += finiteNonNeg(m.modelMs);
					row.firstMs += finiteNonNeg(m.firstMs);
					row.firstSamples += finiteNonNeg(m.firstSamples);
				}
			}
			return map;
		}
		function buildSessionModelMap(models) {
			const map = /* @__PURE__ */ new Map();
			for (const m of models ?? []) {
				const provider = typeof m?.provider === "string" ? m.provider : "";
				const model = typeof m?.model === "string" ? m.model : "";
				const key = modelRouteKey(provider, model);
				let row = map.get(key);
				if (!row) {
					row = {
						key,
						label: routeLabel({
							provider,
							model
						}),
						provider,
						model,
						calls: 0,
						tokens: 0,
						input: 0,
						output: 0,
						cacheRead: 0,
						cacheWrite: 0,
						cacheReports: 0,
						reasoning: 0,
						reasoningReports: 0,
						modelMs: 0,
						firstMs: 0,
						firstSamples: 0
					};
					map.set(key, row);
				}
				row.calls += finiteNonNeg(m?.calls);
				row.tokens += finiteNonNeg(m?.tokens);
				row.input += finiteNonNeg(m?.input);
				row.output += finiteNonNeg(m?.output);
				row.cacheRead += finiteNonNeg(m?.cacheRead);
				row.cacheWrite += finiteNonNeg(m?.cacheWrite);
				row.cacheReports += readCacheReports(m);
				row.reasoning += finiteNonNeg(m?.reasoning);
				row.reasoningReports += finiteNonNeg(m?.reasoningReports);
				row.modelMs += finiteNonNeg(m?.modelMs);
				row.firstMs += finiteNonNeg(m?.firstMs);
				row.firstSamples += finiteNonNeg(m?.firstSamples);
			}
			return map;
		}
		function legacySlice(provider, model, tokens) {
			return {
				key: modelRouteKey(provider, model),
				label: routeLabel({
					provider,
					model
				}),
				provider,
				model,
				tokens,
				hasBreakdown: false,
				calls: 0,
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				cacheReports: 0,
				reasoning: 0,
				reasoningReports: 0,
				modelMs: 0,
				firstMs: 0,
				firstSamples: 0
			};
		}
		function fullToExactSlice(m) {
			return {
				key: m.key,
				label: m.label,
				provider: m.provider,
				model: m.model,
				tokens: m.tokens,
				hasBreakdown: true,
				calls: m.calls,
				input: m.input,
				output: m.output,
				cacheRead: m.cacheRead,
				cacheWrite: m.cacheWrite,
				cacheReports: m.cacheReports,
				reasoning: m.reasoning,
				reasoningReports: m.reasoningReports,
				modelMs: m.modelMs,
				firstMs: m.firstMs,
				firstSamples: m.firstSamples
			};
		}
		function splitTokensBySessionModels(tokens, sessionModels) {
			if (tokens <= 0) return [];
			const list = [...sessionModels.values()].filter((m) => m.tokens > 0);
			if (list.length === 0) return [legacySlice("", "", tokens)];
			const sum = list.reduce((s, m) => s + m.tokens, 0) || 1;
			return list.map((m) => legacySlice(m.provider, m.model, tokens * (m.tokens / sum)));
		}
		function extractDayBucketModels(dayBook, sessionModels) {
			const rawModels = Array.isArray(dayBook?.models) ? dayBook.models : [];
			const slices = [];
			let modelsSum = 0;
			for (const m of rawModels) {
				if (!m || typeof m !== "object") continue;
				const t = typeof m.tokens === "number" && Number.isFinite(m.tokens) && m.tokens >= 0 ? m.tokens : -1;
				if (t < 0) continue;
				const provider = typeof m.provider === "string" ? m.provider : "";
				const model = typeof m.model === "string" ? m.model : "";
				modelsSum += t;
				if (hasExactBucketBreakdown(m)) slices.push({
					key: modelRouteKey(provider, model),
					label: routeLabel({
						provider,
						model
					}),
					provider,
					model,
					tokens: t,
					hasBreakdown: true,
					calls: finiteNonNeg(m.calls),
					input: finiteNonNeg(m.input),
					output: finiteNonNeg(m.output),
					cacheRead: finiteNonNeg(m.cacheRead),
					cacheWrite: finiteNonNeg(m.cacheWrite),
					cacheReports: readCacheReports(m),
					reasoning: finiteNonNeg(m.reasoning),
					reasoningReports: finiteNonNeg(m.reasoningReports),
					modelMs: finiteNonNeg(m.modelMs),
					firstMs: finiteNonNeg(m.firstMs),
					firstSamples: finiteNonNeg(m.firstSamples)
				});
				else slices.push(legacySlice(provider, model, t));
			}
			const reportedDayTokens = typeof dayBook?.tokens === "number" && Number.isFinite(dayBook.tokens) && dayBook.tokens > 0 ? dayBook.tokens : 0;
			if (slices.length === 0) return splitTokensBySessionModels(reportedDayTokens, sessionModels);
			if (reportedDayTokens > modelsSum) slices.push(legacySlice("", "", reportedDayTokens - modelsSum));
			return slices;
		}
		function addDaySlices(dayMap, dateKey, slices, seenDays, createMissing) {
			let bucket = dayMap.get(dateKey);
			if (!bucket) {
				if (!createMissing) return;
				bucket = {
					tokens: 0,
					sessions: 0,
					models: /* @__PURE__ */ new Map()
				};
				dayMap.set(dateKey, bucket);
			}
			if (!seenDays.has(dateKey)) {
				seenDays.add(dateKey);
				bucket.sessions += 1;
			}
			for (const s of slices) {
				if (s.tokens <= 0) continue;
				bucket.tokens += s.tokens;
				bucket.models.set(s.key, (bucket.models.get(s.key) ?? 0) + s.tokens);
			}
		}
		function priceExactUsage(model, tokens, input, output, cacheRead, cacheWrite, pricing) {
			return {
				...estimateModelUsage({
					model,
					tokens,
					input,
					output,
					cacheRead,
					cacheWrite
				}, pricing),
				approximate: false
			};
		}
		/**
		* 将单个会话在所选窗口内的模型桶累计转为精确或诚实近似的贡献项：
		* 1) 新版 v5 桶携带完整分项用量与 cacheReports，直接按桶实算，零跨日污染；
		* 2) 旧版历史桶先从全会话分项扣除全部已知新桶用量得到旧桶余量池，再按余量池分配，避免新旧混算重复计费；
		* 3) 缓存命中率仅累计有上报依据的精确桶或全量覆盖的旧桶余量池，绝不混入跨窗摊分或未上报分项。
		*/
		function resolveWindowContribution(acc, full, knownExact, pricing) {
			const estimates = [];
			let calls = 0;
			let tokens = 0;
			let input = 0;
			let output = 0;
			let cacheRead = 0;
			let cacheWrite = 0;
			let cacheInput = 0;
			let cacheHitRead = 0;
			let cacheReports = 0;
			let reasoning = 0;
			let reasoningOutput = 0;
			let reasoningReports = 0;
			let modelMs = 0;
			let firstMs = 0;
			let firstSamples = 0;
			if (acc.hasExact) {
				calls += acc.exactCalls;
				tokens += acc.exactTokens;
				input += acc.exactInput;
				output += acc.exactOutput;
				cacheRead += acc.exactCacheRead;
				cacheWrite += acc.exactCacheWrite;
				cacheInput += acc.exactCacheInput;
				cacheHitRead += acc.exactCacheHitRead;
				cacheReports += acc.exactCacheReports;
				reasoning += acc.exactReasoning;
				reasoningOutput += acc.exactReasoningOutput;
				reasoningReports += acc.exactReasoningReports;
				modelMs += acc.exactModelMs;
				firstMs += acc.exactFirstMs;
				firstSamples += acc.exactFirstSamples;
				estimates.push(priceExactUsage(acc.model, acc.exactTokens, acc.exactInput, acc.exactOutput, acc.exactCacheRead, acc.exactCacheWrite, pricing));
			}
			if (acc.hasLegacy) {
				tokens += acc.legacyTokens;
				const remTokens = full ? Math.max(0, full.tokens - (knownExact?.tokens ?? 0)) : 0;
				if (acc.legacyTokens === 0) {
					if (full && full.tokens === 0 && !acc.hasExact) {
						calls += full.calls;
						cacheReports += full.cacheReports;
						reasoningReports += full.reasoningReports;
						modelMs += full.modelMs;
						firstMs += full.firstMs;
						firstSamples += full.firstSamples;
					}
					estimates.push({
						status: "zero",
						usd: 0,
						unknown: false,
						totalTokens: 0,
						approximate: false
					});
				} else if (full && remTokens > 0) {
					const remCalls = Math.max(0, full.calls - (knownExact?.calls ?? 0));
					const remInput = Math.max(0, full.input - (knownExact?.input ?? 0));
					const remOutput = Math.max(0, full.output - (knownExact?.output ?? 0));
					const remCacheRead = Math.max(0, full.cacheRead - (knownExact?.cacheRead ?? 0));
					const remCacheWrite = Math.max(0, full.cacheWrite - (knownExact?.cacheWrite ?? 0));
					const remCacheReports = Math.max(0, full.cacheReports - (knownExact?.cacheReports ?? 0));
					const remReasoning = Math.max(0, full.reasoning - (knownExact?.reasoning ?? 0));
					const remReasoningReports = Math.max(0, full.reasoningReports - (knownExact?.reasoningReports ?? 0));
					const remModelMs = Math.max(0, full.modelMs - (knownExact?.modelMs ?? 0));
					const remFirstMs = Math.max(0, full.firstMs - (knownExact?.firstMs ?? 0));
					const remFirstSamples = Math.max(0, full.firstSamples - (knownExact?.firstSamples ?? 0));
					const coversAllLegacy = acc.legacyTokens >= remTokens;
					const ratio = coversAllLegacy ? 1 : Math.max(0, Math.min(1, acc.legacyTokens / remTokens));
					const legInput = remInput * ratio;
					const legOutput = remOutput * ratio;
					const legCacheRead = remCacheRead * ratio;
					const legCacheWrite = remCacheWrite * ratio;
					const remBucketSum = remInput + remOutput + remCacheRead + remCacheWrite;
					const scaledBucketSum = legInput + legOutput + legCacheRead + legCacheWrite;
					const pricingTokens = remBucketSum > 0 && remTokens <= remBucketSum ? scaledBucketSum : acc.legacyTokens;
					const rawCost = estimateModelUsage({
						model: full.model,
						tokens: pricingTokens,
						input: legInput,
						output: legOutput,
						cacheRead: legCacheRead,
						cacheWrite: legCacheWrite
					}, pricing);
					const approximate = !coversAllLegacy && (rawCost.status === "priced" || rawCost.status === "partial");
					estimates.push({
						...rawCost,
						approximate
					});
					calls += remCalls * ratio;
					input += legInput;
					output += legOutput;
					cacheRead += legCacheRead;
					cacheWrite += legCacheWrite;
					if (coversAllLegacy) {
						if (remCacheReports > 0) {
							cacheInput += remInput;
							cacheHitRead += remCacheRead;
							cacheReports += remCacheReports;
						}
						if (remReasoningReports > 0 || remReasoning > 0) {
							reasoning += remReasoning;
							reasoningOutput += remOutput;
							reasoningReports += remReasoningReports;
						}
					}
					modelMs += remModelMs * ratio;
					firstMs += remFirstMs * ratio;
					firstSamples += remFirstSamples * ratio;
				} else {
					const rawCost = estimateModelUsage({
						model: acc.model,
						tokens: acc.legacyTokens
					}, pricing);
					estimates.push({
						...rawCost,
						approximate: false
					});
				}
			}
			const cost = combineEstimates(estimates);
			return {
				key: acc.key,
				label: acc.label,
				provider: acc.provider,
				pricingModel: full?.model ?? acc.model,
				calls,
				tokens,
				input,
				output,
				cacheRead,
				cacheWrite,
				cacheInput,
				cacheHitRead,
				cacheReports,
				reasoning,
				reasoningOutput,
				reasoningReports,
				modelMs,
				firstMs,
				firstSamples,
				cost
			};
		}
		function collectSessionDaySeries(row, sessionModels, dayMap, allowedKeys, fallbackKey, createMissing) {
			const val = row.value;
			const seenDays = /* @__PURE__ */ new Set();
			const modelAccs = /* @__PURE__ */ new Map();
			let matched = false;
			let windowTokens = 0;
			const recordSlices = (dateKey, slices, markMatched) => {
				if (markMatched) matched = true;
				if (dayMap.has(dateKey) || createMissing) addDaySlices(dayMap, dateKey, slices, seenDays, createMissing);
				for (const s of slices) {
					windowTokens += s.tokens;
					let acc = modelAccs.get(s.key);
					if (!acc) {
						acc = {
							key: s.key,
							label: s.label,
							provider: s.provider,
							model: s.model,
							hasExact: false,
							exactTokens: 0,
							exactCalls: 0,
							exactInput: 0,
							exactOutput: 0,
							exactCacheRead: 0,
							exactCacheWrite: 0,
							exactCacheInput: 0,
							exactCacheHitRead: 0,
							exactCacheReports: 0,
							exactReasoning: 0,
							exactReasoningOutput: 0,
							exactReasoningReports: 0,
							exactModelMs: 0,
							exactFirstMs: 0,
							exactFirstSamples: 0,
							hasLegacy: false,
							legacyTokens: 0
						};
						modelAccs.set(s.key, acc);
					}
					if (s.hasBreakdown) {
						acc.hasExact = true;
						acc.exactTokens += s.tokens;
						acc.exactCalls += s.calls;
						acc.exactInput += s.input;
						acc.exactOutput += s.output;
						acc.exactCacheRead += s.cacheRead;
						acc.exactCacheWrite += s.cacheWrite;
						if (s.cacheReports > 0) {
							acc.exactCacheInput += s.input;
							acc.exactCacheHitRead += s.cacheRead;
							acc.exactCacheReports += s.cacheReports;
						}
						if (s.reasoningReports > 0 || s.reasoning > 0) {
							acc.exactReasoning += s.reasoning;
							acc.exactReasoningOutput += s.output;
							acc.exactReasoningReports += s.reasoningReports;
						}
						acc.exactModelMs += s.modelMs;
						acc.exactFirstMs += s.firstMs;
						acc.exactFirstSamples += s.firstSamples;
					} else {
						acc.hasLegacy = true;
						acc.legacyTokens += s.tokens;
					}
				}
			};
			const dayBooks = val?.days;
			if (Array.isArray(dayBooks) && dayBooks.length > 0) {
				for (const d of dayBooks) {
					const slotKey = bookDayKey(d);
					if (!slotKey) continue;
					if (allowedKeys && !allowedKeys.has(slotKey)) continue;
					recordSlices(slotKey, extractDayBucketModels(d, sessionModels), true);
				}
				return {
					matched,
					modelAccs,
					windowTokens
				};
			}
			const turns = Array.isArray(val?.turns) ? val.turns : [];
			if (turns.length > 0) {
				for (const t of turns) {
					if (!Number.isFinite(t?.start)) continue;
					const k = dayKey(t.start);
					if (allowedKeys && !allowedKeys.has(k)) continue;
					recordSlices(k, splitTokensBySessionModels(finiteNonNeg(t.tokens), sessionModels), true);
				}
				return {
					matched,
					modelAccs,
					windowTokens
				};
			}
			const k = row.updatedAt && row.updatedAt > 0 ? dayKey(row.updatedAt) : fallbackKey;
			if (!k || allowedKeys && !allowedKeys.has(k)) return {
				matched: false,
				modelAccs,
				windowTokens: 0
			};
			const totalTok = finiteNonNeg(val?.totals?.tokens);
			const slices = [...sessionModels.values()].map(fullToExactSlice);
			const modelsSum = slices.reduce((sum, s) => sum + s.tokens, 0);
			if (totalTok > modelsSum) slices.push(legacySlice("", "", totalTok - modelsSum));
			recordSlices(k, slices, true);
			return {
				matched: true,
				modelAccs,
				windowTokens
			};
		}
		/** 生成环形图分片（支持按美元费用或按 Token 两种口径），严格区分已标价零费用与缺价模型。 */
		function buildDonutData(models, metric, colorOf) {
			const unpricedCount = models.filter((m) => m.tokens > 0 && (m.cost.status === "unknown" || m.cost.status === "partial")).length;
			const pricedZeroCount = models.filter((m) => m.tokens > 0 && m.cost.status === "priced" && m.costUsd === 0).length;
			const hasUnpriced = unpricedCount > 0;
			const totalTokens = models.reduce((sum, m) => sum + m.tokens, 0);
			const ranked = metric === "cost" ? models.filter((m) => m.costUsd !== null && m.costUsd > 0).map((m) => ({
				key: m.key,
				model: m.model,
				value: m.costUsd,
				tokens: m.tokens,
				usd: m.costUsd
			})).sort((a, b) => b.value - a.value || b.tokens - a.tokens) : models.filter((m) => m.tokens > 0).map((m) => ({
				key: m.key,
				model: m.model,
				value: m.tokens,
				tokens: m.tokens,
				usd: m.costUsd
			})).sort((a, b) => b.value - a.value);
			const top = ranked.slice(0, 4);
			const rest = ranked.slice(4);
			const restValue = rest.reduce((s, r) => s + r.value, 0);
			const restTokens = rest.reduce((s, r) => s + r.tokens, 0);
			const grouped = [...top];
			if (restValue > 0) grouped.push({
				key: "__other__",
				model: "其他模型",
				value: restValue,
				tokens: restTokens,
				usd: metric === "cost" ? restValue : null
			});
			grouped.sort((a, b) => b.value - a.value);
			const total = grouped.reduce((s, item) => s + item.value, 0);
			if (total <= 0) return {
				metric,
				total: 0,
				totalTokens,
				segments: [],
				hasUnpriced,
				unpricedCount,
				pricedZeroCount
			};
			let accumulated = 0;
			return {
				metric,
				total,
				totalTokens,
				segments: grouped.map((item, idx) => {
					const pctRatio = item.value / total;
					const strokeLength = idx === grouped.length - 1 ? Math.max(0, DONUT_CIRCUMFERENCE - accumulated) : pctRatio * DONUT_CIRCUMFERENCE;
					const gapLength = Math.max(0, DONUT_CIRCUMFERENCE - strokeLength);
					const offset = -accumulated;
					accumulated += strokeLength;
					return {
						key: item.key,
						model: item.model,
						value: item.value,
						tokens: item.tokens,
						usd: item.usd,
						pct: Math.round(pctRatio * 100),
						color: item.key === "__other__" ? PALETTE[idx % PALETTE.length] : colorOf(item.key),
						dasharray: `${strokeLength} ${gapLength}`,
						dashoffset: offset
					};
				}),
				hasUnpriced,
				unpricedCount,
				pricedZeroCount
			};
		}
		function numericValueOf(row, key) {
			switch (key) {
				case "calls": return row.calls;
				case "tokens": return row.tokens;
				case "cost": return row.costUsd;
				case "costShare": return row.costSharePct;
				case "avgFirstMs": return row.avgFirstMs;
				case "cacheHitPct": return row.cacheHitPct;
				case "reasoningPct": return row.reasoningPct;
			}
		}
		/** 模型对比表排序：缺失值（null）在升序和降序下均固定排在末尾。 */
		function sortModelRows(rows, sortKey, sortDir) {
			const sign = sortDir === "asc" ? 1 : -1;
			return [...rows].sort((a, b) => {
				if (sortKey === "model") {
					const cmp = MODEL_COLLATOR.compare(a.model, b.model);
					return cmp !== 0 ? cmp * sign : b.tokens - a.tokens;
				}
				const va = numericValueOf(a, sortKey);
				const vb = numericValueOf(b, sortKey);
				if (va === null && vb === null) return b.tokens - a.tokens || MODEL_COLLATOR.compare(a.model, b.model);
				if (va === null) return 1;
				if (vb === null) return -1;
				if (va !== vb) return (va - vb) * sign;
				return b.tokens - a.tokens || MODEL_COLLATOR.compare(a.model, b.model);
			});
		}
		/** 重点对话账单排序：支持估算费用、Token、耗时、故障数四个维度。 */
		function sortSessionRows(rows, sortKey) {
			return [...rows].sort((a, b) => {
				if (sortKey === "cost") {
					const ca = a.windowCostUsd;
					const cb = b.windowCostUsd;
					if (ca === null && cb === null) return b.windowTokens - a.windowTokens;
					if (ca === null) return 1;
					if (cb === null) return -1;
					return cb - ca || b.windowTokens - a.windowTokens;
				}
				if (sortKey === "tokens") return b.windowTokens - a.windowTokens || b.totalMs - a.totalMs;
				if (sortKey === "time") return b.totalMs - a.totalMs || b.windowTokens - a.windowTokens;
				const scoreA = a.toolErrors * 100 + a.retries;
				return b.toolErrors * 100 + b.retries - scoreA || b.windowTokens - a.windowTokens;
			});
		}
		function computeStackedLineChart(daySeries, modelsList, width = 560, height = 180) {
			const padding = {
				top: 20,
				right: 20,
				bottom: 30,
				left: 48
			};
			const plotW = Math.max(10, width - padding.left - padding.right);
			const plotH = Math.max(10, height - padding.top - padding.bottom);
			const bottomY = padding.top + plotH;
			const maxVal = Math.max(1, ...daySeries.map((d) => d.total));
			const yMax = Math.ceil(maxVal * 1.15);
			const yCoord = (val) => bottomY - val / yMax * plotH;
			const effectiveModels = modelsList.length > 0 ? modelsList.map((m) => ({
				key: m.key ?? m.model,
				model: m.model,
				color: m.color,
				tokens: m.tokens,
				pct: m.pct
			})) : [{
				key: "__all__",
				model: "全部模型",
				color: "#5686fe",
				tokens: maxVal,
				pct: 100
			}];
			const stackLevels = daySeries.map((d, dayIdx) => {
				const x = padding.left + dayIdx / Math.max(1, daySeries.length - 1) * plotW;
				let acc = 0;
				const modelStacks = effectiveModels.map((m) => {
					const seg = d.segments.find((s) => s.key === m.key || s.key === void 0 && s.model === m.model);
					const tokens = seg ? seg.tokens : 0;
					const bTokens = acc;
					acc += tokens;
					const tTokens = acc;
					return {
						key: m.key,
						model: m.model,
						color: m.color,
						tokens,
						bottomY: yCoord(bTokens),
						topY: yCoord(tTokens)
					};
				});
				return {
					index: dayIdx,
					x,
					total: d.total,
					data: d,
					modelStacks
				};
			});
			const buildSplineCurve = (pts, withMove) => {
				if (pts.length === 0) return "";
				let d = withMove ? `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}` : "";
				for (let i = 0; i < pts.length - 1; i++) {
					const p0 = pts[Math.max(0, i - 1)];
					const p1 = pts[i];
					const p2 = pts[i + 1];
					const p3 = pts[Math.min(pts.length - 1, i + 2)];
					const cp1x = p1.x + (p2.x - p0.x) / 6;
					const cp1y = Math.min(bottomY, Math.max(padding.top, p1.y + (p2.y - p0.y) / 6));
					const cp2x = p2.x - (p3.x - p1.x) / 6;
					const cp2y = Math.min(bottomY, Math.max(padding.top, p2.y - (p3.y - p1.y) / 6));
					d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
				}
				return d;
			};
			return {
				layers: effectiveModels.map((m, mIdx) => {
					const topPts = stackLevels.map((sl) => ({
						x: sl.x,
						y: sl.modelStacks[mIdx].topY
					}));
					const bottomPts = stackLevels.map((sl) => ({
						x: sl.x,
						y: sl.modelStacks[mIdx].bottomY
					}));
					const lineD = buildSplineCurve(topPts, true);
					const revBottom = [...bottomPts].reverse();
					const bottomSeg = buildSplineCurve(revBottom, false);
					const areaD = revBottom.length > 0 ? `${lineD} L ${revBottom[0].x.toFixed(1)} ${revBottom[0].y.toFixed(1)}${bottomSeg} Z` : "";
					return {
						key: m.key,
						model: m.model,
						color: m.color,
						lineD,
						areaD,
						topPts
					};
				}),
				stackLevels,
				yMax,
				bottomY,
				padding,
				plotW,
				plotH,
				width,
				height
			};
		}
		function buildHeatmap(rows, now, todayStr, colorOf) {
			const todayDate = new Date(now);
			todayDate.setHours(23, 59, 59, 999);
			const todayDayOfWeek = (todayDate.getDay() + 6) % 7;
			const currentWeekSunday = new Date(todayDate);
			currentWeekSunday.setDate(todayDate.getDate() + (6 - todayDayOfWeek));
			const numWeeks = 26;
			const heatmapStart = new Date(currentWeekSunday);
			heatmapStart.setDate(currentWeekSunday.getDate() - 181);
			heatmapStart.setHours(0, 0, 0, 0);
			const heatmapAllowedKeys = /* @__PURE__ */ new Set();
			for (let i = 0; i < 182; i++) {
				const cur = new Date(heatmapStart);
				cur.setDate(heatmapStart.getDate() + i);
				if (cur.getTime() <= todayDate.getTime()) heatmapAllowedKeys.add(dayKey(cur.getTime()));
			}
			const heatmapDayMap = /* @__PURE__ */ new Map();
			let totalHeatmapSessions = 0;
			for (const r of rows) {
				if (!r.value) continue;
				if (collectSessionDaySeries(r, buildSessionModelMap(r.value.models ?? []), heatmapDayMap, heatmapAllowedKeys, null, true).matched) totalHeatmapSessions += 1;
			}
			const nonZeroTokenDays = [...heatmapDayMap.values()].map((d) => d.tokens).filter((t) => t > 0).sort((a, b) => a - b);
			const q1 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * .25)] || 1;
			const q2 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * .5)] || q1;
			const q3 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * .75)] || q2;
			const maxHeatmapDayTokens = nonZeroTokenDays.length > 0 ? nonZeroTokenDays[nonZeroTokenDays.length - 1] : 0;
			const getLevel = (tokens) => {
				if (!tokens || tokens <= 0) return 0;
				if (tokens <= q1) return 1;
				if (tokens <= q2) return 2;
				if (tokens <= q3) return 3;
				return 4;
			};
			const heatmapWeeks = [];
			const heatmapMonthLabels = [];
			for (let w = 0; w < numWeeks; w++) {
				const daysInWeek = [];
				let monthStart = null;
				for (let d = 0; d < 7; d++) {
					const cur = new Date(heatmapStart);
					cur.setDate(heatmapStart.getDate() + w * 7 + d);
					const dateStr = dayKey(cur.getTime());
					const month = cur.getMonth();
					const isFuture = cur.getTime() > todayDate.getTime();
					const isToday = dateStr === todayStr;
					if (cur.getDate() === 1) monthStart = month;
					const data = heatmapDayMap.get(dateStr);
					const tokens = data?.tokens ?? 0;
					const models = data ? [...data.models.entries()].filter(([, t]) => t > 0).map(([k, t]) => ({
						key: k,
						model: displayLabelForKey(k),
						tokens: t,
						color: colorOf(k),
						pct: tokens > 0 ? Math.round(t / tokens * 100) : 0
					})).sort((a, b) => b.tokens - a.tokens) : [];
					daysInWeek.push({
						date: dateStr,
						dayOfWeek: d,
						weekday: WEEKDAYS[cur.getDay()],
						month,
						isFuture,
						isToday,
						tokens,
						sessions: data?.sessions ?? 0,
						models,
						level: isFuture ? 0 : getLevel(tokens)
					});
				}
				if (monthStart !== null) heatmapMonthLabels.push({
					colIndex: w,
					label: `${monthStart + 1}月`
				});
				heatmapWeeks.push({
					weekIndex: w,
					days: daysInWeek
				});
			}
			return {
				heatmapWeeks,
				heatmapMonthLabels,
				heatmapStats: {
					activeDays: nonZeroTokenDays.length,
					totalHeatmapTokens: nonZeroTokenDays.reduce((acc, v) => acc + v, 0),
					totalHeatmapSessions,
					maxHeatmapDayTokens
				}
			};
		}
		function computeInsightsAnalytics(sessions, range, pricing, now = Date.now()) {
			const allRows = Array.isArray(sessions?.rows) ? sessions.rows : [];
			const selectedCount = typeof sessions?.selected === "number" ? sessions.selected : allRows.length;
			const listed = typeof sessions?.total === "number" ? sessions.total : allRows.length;
			const truncationNotice = listed > selectedCount ? `当前共 ${listed} 个会话，本页汇总最近 ${selectedCount} 个` : null;
			const earliest = allRows.reduce((min, r) => {
				if (!r.value) return min;
				const candidates = [];
				if (Number.isFinite(r.updatedAt) && r.updatedAt > 0) candidates.push(r.updatedAt);
				for (const d of r.value.days ?? []) {
					const ts = dayBookTimestamp(d);
					if (ts !== null) candidates.push(ts);
				}
				for (const t of r.value.turns ?? []) if (Number.isFinite(t?.start) && t.start > 0) candidates.push(t.start);
				return candidates.length > 0 ? Math.min(min, ...candidates) : min;
			}, now);
			const days = range === "all" ? calendarSpanDays(earliest, now, 365) : range === "1" ? 1 : Number(range);
			const keys = calendarDayKeys(now, days);
			const keySet = range === "all" ? null : new Set(keys);
			const cutoff = range === "all" ? 0 : rangeCutoff(now, days);
			const byDay = new Map(keys.map((k) => [k, {
				tokens: 0,
				sessions: 0,
				models: /* @__PURE__ */ new Map()
			}]));
			const globalModelAcc = /* @__PURE__ */ new Map();
			const validRows = [];
			const validViews = [];
			const scopedSessions = [];
			const sessionEstimates = [];
			let totalTokens = 0;
			let totalModelMs = 0;
			let totalToolMs = 0;
			let totalBashMs = 0;
			let totalTools = 0;
			let totalPrompts = 0;
			let totalErrors = 0;
			let totalRetries = 0;
			let totalCacheInput = 0;
			let totalCacheRead = 0;
			let totalCacheHitRead = 0;
			let totalCacheReports = 0;
			for (const row of allRows) {
				const val = row.value;
				if (!val) continue;
				const sessionModels = buildSessionModelMap(val.models ?? []);
				const sessionExactTotals = collectSessionExactBucketTotals(val.days);
				const collected = collectSessionDaySeries(row, sessionModels, byDay, keySet, range === "all" ? keys[keys.length - 1] : null, false);
				let active = false;
				let sessionWindowTokens = 0;
				const contributions = [];
				if (range === "all") {
					active = true;
					const totalsTokens = finiteNonNeg(val.totals?.tokens);
					sessionWindowTokens = totalsTokens;
					if (sessionModels.size > 0) {
						let modelsSum = 0;
						for (const full of sessionModels.values()) {
							modelsSum += full.tokens;
							const knownExact = sessionExactTotals.get(full.key);
							const remInput = Math.max(0, full.input - (knownExact?.input ?? 0));
							const remOutput = Math.max(0, full.output - (knownExact?.output ?? 0));
							const remCacheRead = Math.max(0, full.cacheRead - (knownExact?.cacheRead ?? 0));
							const remCacheReports = Math.max(0, full.cacheReports - (knownExact?.cacheReports ?? 0));
							const remReasoning = Math.max(0, full.reasoning - (knownExact?.reasoning ?? 0));
							const remReasoningReports = Math.max(0, full.reasoningReports - (knownExact?.reasoningReports ?? 0));
							const allCacheInput = (knownExact?.reportedCacheInput ?? 0) + (remCacheReports > 0 ? remInput : 0);
							const allCacheHitRead = (knownExact?.reportedCacheHitRead ?? 0) + (remCacheReports > 0 ? remCacheRead : 0);
							const allCacheReports = (knownExact?.cacheReports ?? 0) + remCacheReports;
							const allReasoning = (knownExact?.reportedReasoning ?? 0) + (remReasoningReports > 0 || remReasoning > 0 ? remReasoning : 0);
							const allReasoningOutput = (knownExact?.reportedReasoningOutput ?? 0) + (remReasoningReports > 0 || remReasoning > 0 ? remOutput : 0);
							const allReasoningReports = (knownExact?.reasoningReports ?? 0) + remReasoningReports;
							contributions.push({
								key: full.key,
								label: full.label,
								provider: full.provider,
								pricingModel: full.model,
								calls: full.calls,
								tokens: full.tokens,
								input: full.input,
								output: full.output,
								cacheRead: full.cacheRead,
								cacheWrite: full.cacheWrite,
								cacheInput: allCacheInput,
								cacheHitRead: allCacheHitRead,
								cacheReports: allCacheReports,
								reasoning: allReasoning,
								reasoningOutput: allReasoningOutput,
								reasoningReports: allReasoningReports,
								modelMs: full.modelMs,
								firstMs: full.firstMs,
								firstSamples: full.firstSamples,
								cost: priceExactUsage(full.model, full.tokens, full.input, full.output, full.cacheRead, full.cacheWrite, pricing)
							});
						}
						if (totalsTokens > modelsSum) {
							const remainder = totalsTokens - modelsSum;
							const remCost = estimateModelUsage({
								model: "",
								tokens: remainder
							}, pricing);
							contributions.push({
								key: UNATTRIBUTED_KEY,
								label: routeLabel(void 0),
								provider: "",
								pricingModel: "",
								calls: 0,
								tokens: remainder,
								input: 0,
								output: 0,
								cacheRead: 0,
								cacheWrite: 0,
								cacheInput: 0,
								cacheHitRead: 0,
								cacheReports: 0,
								reasoning: 0,
								reasoningOutput: 0,
								reasoningReports: 0,
								modelMs: 0,
								firstMs: 0,
								firstSamples: 0,
								cost: {
									...remCost,
									approximate: false
								}
							});
						} else if (modelsSum > totalsTokens) sessionWindowTokens = modelsSum;
					} else if (totalsTokens > 0) {
						const totalsInput = finiteNonNeg(val.totals?.input);
						const totalsOutput = finiteNonNeg(val.totals?.output);
						const totalsCacheRead = finiteNonNeg(val.totals?.cacheRead);
						const totalsCacheWrite = finiteNonNeg(val.totals?.cacheWrite);
						const totalsCacheReports = readCacheReports(val.totals);
						const totalsReasoning = finiteNonNeg(val.totals?.reasoning);
						const totalsReasoningReports = finiteNonNeg(val.totals?.reasoningReports);
						const totalsCost = priceExactUsage("", totalsTokens, totalsInput, totalsOutput, totalsCacheRead, totalsCacheWrite, pricing);
						contributions.push({
							key: UNATTRIBUTED_KEY,
							label: routeLabel(void 0),
							provider: "",
							pricingModel: "",
							calls: finiteNonNeg(val.totals?.calls),
							tokens: totalsTokens,
							input: totalsInput,
							output: totalsOutput,
							cacheRead: totalsCacheRead,
							cacheWrite: totalsCacheWrite,
							cacheInput: totalsCacheReports > 0 ? totalsInput : 0,
							cacheHitRead: totalsCacheReports > 0 ? totalsCacheRead : 0,
							cacheReports: totalsCacheReports,
							reasoning: totalsReasoning,
							reasoningOutput: totalsReasoningReports > 0 || totalsReasoning > 0 ? totalsOutput : 0,
							reasoningReports: totalsReasoningReports,
							modelMs: finiteNonNeg(val.totals?.modelMs),
							firstMs: finiteNonNeg(val.totals?.firstMs),
							firstSamples: finiteNonNeg(val.totals?.firstSamples),
							cost: totalsCost
						});
					}
				} else if (collected.matched) {
					active = true;
					sessionWindowTokens = collected.windowTokens;
					for (const acc of collected.modelAccs.values()) contributions.push(resolveWindowContribution(acc, sessionModels.get(acc.key), sessionExactTotals.get(acc.key), pricing));
				}
				if (!active) continue;
				validRows.push(row);
				validViews.push(val);
				totalTokens += sessionWindowTokens;
				totalPrompts += finiteNonNeg(val.prompts);
				totalModelMs += finiteNonNeg(val.totals?.modelMs);
				totalToolMs += finiteNonNeg(val.totals?.toolMs);
				totalBashMs += finiteNonNeg(val.totals?.bashMs);
				totalTools += finiteNonNeg(val.totals?.tools);
				totalErrors += finiteNonNeg(val.totals?.toolErrors);
				totalRetries += finiteNonNeg(val.totals?.retries);
				let sessionWindowCacheInput = 0;
				let sessionWindowCacheHitRead = 0;
				let sessionWindowCacheReports = 0;
				let topContribution = null;
				for (const c of contributions) {
					totalCacheInput += c.cacheInput;
					totalCacheRead += c.cacheRead;
					totalCacheHitRead += c.cacheHitRead;
					totalCacheReports += c.cacheReports;
					sessionWindowCacheInput += c.cacheInput;
					sessionWindowCacheHitRead += c.cacheHitRead;
					sessionWindowCacheReports += c.cacheReports;
					if (topContribution === null || c.tokens > topContribution.tokens || c.tokens === topContribution.tokens && c.calls > topContribution.calls) topContribution = c;
					let acc = globalModelAcc.get(c.key);
					if (!acc) {
						acc = {
							key: c.key,
							model: c.label,
							provider: c.provider,
							pricingModel: c.pricingModel,
							calls: 0,
							tokens: 0,
							input: 0,
							output: 0,
							cacheRead: 0,
							cacheWrite: 0,
							cacheInput: 0,
							cacheHitRead: 0,
							cacheReports: 0,
							reasoning: 0,
							reasoningOutput: 0,
							reasoningReports: 0,
							modelMs: 0,
							firstMs: 0,
							firstSamples: 0,
							estimates: []
						};
						globalModelAcc.set(c.key, acc);
					}
					acc.calls += c.calls;
					acc.tokens += c.tokens;
					acc.input += c.input;
					acc.output += c.output;
					acc.cacheRead += c.cacheRead;
					acc.cacheWrite += c.cacheWrite;
					acc.cacheInput += c.cacheInput;
					acc.cacheHitRead += c.cacheHitRead;
					acc.cacheReports += c.cacheReports;
					acc.reasoning += c.reasoning;
					acc.reasoningOutput += c.reasoningOutput;
					acc.reasoningReports += c.reasoningReports;
					acc.modelMs += c.modelMs;
					acc.firstMs += c.firstMs;
					acc.firstSamples += c.firstSamples;
					acc.estimates.push(c.cost);
				}
				const sessionCost = combineEstimates(contributions.map((c) => c.cost));
				sessionEstimates.push(sessionCost);
				const { title, shortId } = sessionDisplayTitle(row);
				const sModelMs = finiteNonNeg(val.totals?.modelMs);
				const sToolMs = finiteNonNeg(val.totals?.toolMs);
				scopedSessions.push({
					row,
					sessionId: row.sessionId,
					title,
					shortId,
					cwd: row.cwd ?? val.cwd ?? null,
					primaryModel: topContribution?.label ?? (val.models?.[0] ? routeLabel(val.models[0]) : routeLabel(void 0)),
					windowTokens: sessionWindowTokens,
					windowCost: sessionCost,
					windowCostUsd: sessionCost.status === "unknown" ? null : sessionCost.usd,
					modelMs: sModelMs,
					toolMs: sToolMs,
					totalMs: sModelMs + sToolMs,
					tools: finiteNonNeg(val.totals?.tools),
					toolErrors: finiteNonNeg(val.totals?.toolErrors),
					retries: finiteNonNeg(val.totals?.retries),
					firstMs: finiteNonNeg(val.totals?.firstMs),
					firstSamples: finiteNonNeg(val.totals?.firstSamples),
					cacheHitPct: calcCacheHitPct(sessionWindowCacheInput, sessionWindowCacheHitRead, sessionWindowCacheReports)
				});
			}
			const estimatedCost = combineEstimates(sessionEstimates);
			const preliminaryModels = [...globalModelAcc.values()].map((acc) => {
				const cost = combineEstimates(acc.estimates);
				const costUsd = cost.status === "unknown" ? null : cost.usd;
				const genTokens = acc.reasoning + acc.reasoningOutput;
				const reasoningPct = acc.reasoning > 0 && genTokens > 0 ? Math.round(acc.reasoning / genTokens * 100) : acc.reasoningReports > 0 && genTokens > 0 ? 0 : null;
				return {
					key: acc.key,
					model: acc.model,
					provider: acc.provider,
					pricingModel: acc.pricingModel,
					calls: acc.calls > 0 ? Math.max(1, Math.round(acc.calls)) : 0,
					tokens: acc.tokens,
					input: acc.input,
					output: acc.output,
					cacheRead: acc.cacheRead,
					cacheWrite: acc.cacheWrite,
					cacheReports: acc.cacheReports,
					reasoning: acc.reasoning,
					reasoningReports: acc.reasoningReports,
					modelMs: acc.modelMs,
					firstMs: acc.firstMs,
					firstSamples: acc.firstSamples,
					cost,
					costUsd,
					avgFirstMs: acc.firstSamples > 0 ? acc.firstMs / acc.firstSamples : null,
					cacheHitPct: calcCacheHitPct(acc.cacheInput, acc.cacheHitRead, acc.cacheReports),
					reasoningPct
				};
			});
			const pricedTotalUsd = preliminaryModels.reduce((s, m) => s + (m.costUsd ?? 0), 0);
			const modelRows = preliminaryModels.map((m) => ({
				...m,
				costSharePct: m.costUsd !== null && pricedTotalUsd > 0 ? m.costUsd / pricedTotalUsd * 100 : null
			}));
			const colorRank = [...modelRows].sort((a, b) => (b.costUsd ?? -1) - (a.costUsd ?? -1) || b.tokens - a.tokens);
			const colorMap = /* @__PURE__ */ new Map();
			colorRank.forEach((m, idx) => colorMap.set(m.key, PALETTE[idx % PALETTE.length]));
			const colorOf = (key) => {
				const existing = colorMap.get(key);
				if (existing) return existing;
				const nextColor = PALETTE[colorMap.size % PALETTE.length];
				colorMap.set(key, nextColor);
				return nextColor;
			};
			const costDonut = buildDonutData(modelRows, "cost", colorOf);
			const tokenDonut = buildDonutData(modelRows, "tokens", colorOf);
			const todayStr = dayKey(now);
			const yesterdayStr = yesterdayKey(now);
			const daySeries = keys.map((key) => {
				const bucket = byDay.get(key) ?? {
					tokens: 0,
					sessions: 0,
					models: /* @__PURE__ */ new Map()
				};
				const segments = [...bucket.models.entries()].filter(([, tokens]) => tokens > 0).map(([modelKey, tokens]) => ({
					key: modelKey,
					model: displayLabelForKey(modelKey),
					tokens,
					color: colorOf(modelKey)
				})).sort((a, b) => b.tokens - a.tokens);
				const dayTotal = segments.reduce((s, x) => s + x.tokens, 0);
				const segsWithPct = segments.map((seg) => ({
					...seg,
					pct: dayTotal > 0 ? Math.round(seg.tokens / dayTotal * 100) : 0
				}));
				const dObj = /* @__PURE__ */ new Date(`${key}T00:00:00`);
				const weekdayStr = WEEKDAYS[dObj.getDay()];
				const isToday = key === todayStr;
				const isYesterday = key === yesterdayStr;
				return {
					key,
					label: range === "7" ? isToday ? "今天" : isYesterday ? "昨天" : weekdayStr : key.endsWith("01") || key.endsWith("05") || key.endsWith("10") || key.endsWith("15") || key.endsWith("20") || key.endsWith("25") ? dayLabel(key) : "",
					weekday: weekdayStr,
					isToday,
					isYesterday,
					total: dayTotal,
					sessions: bucket.sessions,
					segments: segsWithPct
				};
			});
			const dayMax = Math.max(1, ...daySeries.map((d) => d.total));
			const chartTokensTotal = daySeries.reduce((sum, d) => sum + d.total, 0);
			const omittedTokens = range === "all" ? Math.max(0, Math.round(totalTokens - chartTokensTotal)) : 0;
			const chartCoverage = {
				truncated: range === "all" && omittedTokens > 0,
				coveredDays: keys.length,
				startKey: keys[0] ?? todayStr,
				endKey: keys[keys.length - 1] ?? todayStr,
				omittedTokens
			};
			const activeModelMap = /* @__PURE__ */ new Map();
			for (const d of daySeries) for (const s of d.segments) activeModelMap.set(s.key, (activeModelMap.get(s.key) ?? 0) + s.tokens);
			const activeRangeTotal = [...activeModelMap.values()].reduce((a, b) => a + b, 0);
			const activeRangeModels = [...activeModelMap.entries()].map(([modelKey, tokens]) => ({
				key: modelKey,
				model: displayLabelForKey(modelKey),
				tokens,
				color: colorOf(modelKey),
				pct: activeRangeTotal > 0 ? Math.round(tokens / activeRangeTotal * 100) : 0
			})).sort((a, b) => b.tokens - a.tokens);
			const heatmap = buildHeatmap(allRows, now, todayStr, colorOf);
			const errorSessions = scopedSessions.filter((s) => s.toolErrors > 0 || s.retries > 0).sort((a, b) => b.toolErrors * 100 + b.retries - (a.toolErrors * 100 + a.retries) || b.windowTokens - a.windowTokens).slice(0, 12);
			const toolRowsAll = mergeTools(validViews);
			const skillRowsAll = mergeSkills(validViews);
			const workspaceAll = mergeWorkspaces(validRows);
			const toolRank = toolRowsAll.slice(0, 8);
			const skillRank = skillRowsAll.slice(0, 8);
			const workspaceRank = workspaceAll.slice(0, 8);
			const toolTokensSum = toolRowsAll.reduce((s, t) => s + (t.stepTokens ?? 0), 0) || 1;
			const skillTokensSum = skillRowsAll.reduce((s, t) => s + (t.stepTokens ?? 0), 0) || 1;
			const workspaceTokensSum = workspaceAll.reduce((s, w) => s + (w.tokens ?? 0), 0) || 1;
			const workspaceCosts = new Map(workspaceRank.map((w) => [w.cwd, combineEstimates((w.modelRows ?? []).map((mr) => estimateModelUsage(mr, pricing)))]));
			const highlights = [];
			for (const t of toolRowsAll) if ((t.errors ?? 0) > 0) highlights.push(`「${t.name}」报错 ${t.errors} 次`);
			const ghostSkill = skillRowsAll.find((s) => (s.userCalls ?? 0) === 0 && (s.modelCalls ?? 0) > 0);
			if (ghostSkill) highlights.push(`「${ghostSkill.name}」仅由模型调用，尚未手动唤起`);
			let bigInjectAvg = 0;
			let bigInjectName = "";
			for (const s of skillRowsAll) {
				const calls = (s.modelCalls ?? 0) + (s.userCalls ?? 0);
				if (calls > 0 && (s.injectedChars ?? 0) / calls > bigInjectAvg) {
					bigInjectAvg = (s.injectedChars ?? 0) / calls;
					bigInjectName = s.name;
				}
			}
			if (bigInjectAvg >= 1024) highlights.push(`「${bigInjectName}」每次注入约 ${fmtCompact(Math.round(bigInjectAvg))} 字`);
			const topWorkspace = workspaceAll[0] ?? null;
			const topWorkspacePct = topWorkspace ? Math.round(topWorkspace.tokens / workspaceTokensSum * 100) : 0;
			if (topWorkspace) highlights.push(`最费项目「${topWorkspace.label}」占 ${topWorkspacePct}%`);
			const shapeBuckets = new Array(6).fill(0);
			let scopedTurns = 0;
			for (const v of validViews) for (const t of v.turns ?? []) {
				if (!Number.isFinite(t?.start) || t.start < cutoff || t.start > now + 6e4) continue;
				scopedTurns++;
				const n = t.tools ?? 0;
				shapeBuckets[n < 1 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : n <= 20 ? 4 : 5]++;
			}
			const shapeMax = Math.max(1, ...shapeBuckets);
			return {
				validCount: validRows.length,
				listed,
				selectedCount,
				truncationNotice,
				totalTokens,
				estimatedCost,
				totalModelMs,
				totalToolMs,
				totalBashMs,
				totalFileMs: Math.max(0, totalToolMs - totalBashMs),
				totalTools,
				totalPrompts,
				totalCacheRead,
				totalCacheReports,
				cacheHitPct: calcCacheHitPct(totalCacheInput, totalCacheHitRead, totalCacheReports),
				reliability: summarizeReliability(totalErrors, totalRetries),
				modelRows,
				costDonut,
				tokenDonut,
				daySeries,
				dayMax,
				chartCoverage,
				activeRangeModels,
				heatmapWeeks: heatmap.heatmapWeeks,
				heatmapMonthLabels: heatmap.heatmapMonthLabels,
				heatmapStats: heatmap.heatmapStats,
				errorSessions,
				scopedSessions,
				maxSessionTokens: Math.max(1, ...scopedSessions.map((s) => s.windowTokens)),
				toolRank,
				skillRank,
				workspaceRank,
				workspaceCosts,
				toolTokensSum,
				skillTokensSum,
				workspaceTokensSum,
				highlights,
				topWorkspace,
				topWorkspacePct,
				workspaceCount: workspaceAll.length,
				scopedTurns,
				shapeBuckets,
				shapeMax
			};
		}
		// \0dshx-css-module:./src/client/Insights.module.css.mjs
		const css$1 = ".Wx-MHq_hudBox{box-sizing:border-box;overscroll-behavior:contain;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-menu);width:100%;min-height:0;max-height:clamp(136px,38vh,280px);font-family:var(--dsw-font-family);flex:0 auto;overflow-y:auto}.Wx-MHq_hudTop{background:var(--dsw-alias-bg-layer-2);border-bottom:1px solid var(--dsw-alias-border-l2);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 10px;min-width:0;padding:6px 12px;display:flex}.Wx-MHq_hudTop:last-child{border-bottom:none}.Wx-MHq_hudTopLeft{flex-wrap:wrap;flex:180px;align-items:center;gap:8px;min-width:0;display:flex}.Wx-MHq_hudTopRight{flex-wrap:wrap;flex:0 auto;align-items:center;gap:8px;min-width:0;display:flex}.Wx-MHq_scopeGroup{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:5px;flex-shrink:0;gap:1px;padding:1px;display:inline-flex}.Wx-MHq_scopeBtn{min-height:24px;color:var(--dsw-alias-label-tertiary);cursor:pointer;white-space:nowrap;background:0 0;border:0;border-radius:3px;padding:2px 7px;font-size:11px;font-weight:500;line-height:14px;transition:background-color .12s,color .12s}.Wx-MHq_scopeBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:-2px}.Wx-MHq_scopeBtn[data-active]{background:var(--dsw-specific-menu);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv1);font-weight:600}.Wx-MHq_currentModelTag{background:var(--dsw-alias-interactive-bg-hover);border-radius:4px;flex:0 auto;align-items:center;gap:5px;min-width:0;max-width:100%;padding:1px 6px;font-size:11px;display:inline-flex}.Wx-MHq_modelTagText{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;min-width:0;font-weight:600;overflow:hidden}.Wx-MHq_effortTag{color:var(--dsw-static-deepseek-450,#5686fe);white-space:nowrap;background:#5686fe1f;border-radius:3px;flex-shrink:0;padding:0 5px;font-size:10px;font-weight:600;line-height:14px}.Wx-MHq_tokenStat,.Wx-MHq_costStat{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:11px}.Wx-MHq_tokenStat strong,.Wx-MHq_costStat strong{color:var(--dsw-alias-label-primary);font-weight:600}.Wx-MHq_detailsToggleBtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);min-height:24px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;border-radius:4px;align-items:center;gap:3px;padding:2px 7px;font-size:11px;font-weight:500;line-height:15px;transition:background-color .12s,color .12s,border-color .12s;display:inline-flex}.Wx-MHq_detailsToggleBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:1px}.Wx-MHq_detailsToggleBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.Wx-MHq_collapseChevron{font-size:10px;transition:transform .12s;display:inline-block;transform:rotate(-90deg)}.Wx-MHq_hudBox[data-expanded] .Wx-MHq_collapseChevron{transform:rotate(0)}.Wx-MHq_ctxRow{border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex-wrap:wrap;align-items:center;gap:4px 8px;min-width:0;padding:5px 12px;font-size:11px;display:flex}.Wx-MHq_ctxRow:last-child{border-bottom:none}.Wx-MHq_ctxLabel{color:var(--dsw-alias-label-tertiary);flex:none;font-weight:600}.Wx-MHq_ctxGauge{background:var(--dsw-alias-interactive-fill);border-radius:999px;flex:0 72px;min-width:44px;height:5px;overflow:hidden}.Wx-MHq_ctxGauge i{background:var(--dsw-static-deepseek-450,#5686fe);border-radius:999px;height:100%;transition:width .16s ease-out;display:block}.Wx-MHq_ctxGauge i[data-hot]{background:var(--dsw-alias-state-error-primary,#e5484d)}.Wx-MHq_ctxNums{color:var(--dsw-alias-label-primary);white-space:nowrap;flex:0 auto;font-weight:600}.Wx-MHq_ctxNums em{color:var(--dsw-alias-label-tertiary);font-style:normal;font-weight:400}.Wx-MHq_ctxCache{background:var(--dsw-alias-interactive-fill);color:var(--dsw-alias-label-primary);white-space:nowrap;border-radius:999px;flex:none;padding:0 6px;line-height:17px}.Wx-MHq_ctxPartial{color:var(--dsw-alias-label-tertiary);white-space:nowrap;flex:0 auto;font-size:10px}.Wx-MHq_hudDetails{border-top:1px solid var(--dsw-alias-border-l2)}.Wx-MHq_modelTabBar{background:var(--dsw-alias-bg-layer-1);border-bottom:1px solid var(--dsw-alias-border-l2);gap:4px;padding:6px 12px;display:flex;overflow-x:auto}.Wx-MHq_modelTabBtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-menu);color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;border-radius:4px;padding:2px 8px;font-size:11px;transition:background-color .12s,color .12s,border-color .12s}.Wx-MHq_modelTabBtn[data-active]{background:var(--dsw-static-deepseek-450,#5686fe);color:#fff;border-color:var(--dsw-static-deepseek-450,#5686fe);font-weight:600}.Wx-MHq_hudBody{padding:10px 12px}.Wx-MHq_compBlock{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:7px;margin-top:10px;padding:8px 10px}.Wx-MHq_compHead{flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 8px;display:flex}.Wx-MHq_compTitle{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}.Wx-MHq_compNote{color:var(--dsw-alias-label-tertiary);font-size:10px}.Wx-MHq_compBar{background:var(--dsw-alias-interactive-fill);border-radius:999px;height:8px;margin:7px 0 6px;display:flex;overflow:hidden}.Wx-MHq_compBar i{min-width:2px;display:block}.Wx-MHq_compLegend{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);flex-wrap:wrap;gap:4px 12px;font-size:11px;display:flex}.Wx-MHq_compItem{align-items:center;gap:5px;display:inline-flex}.Wx-MHq_compItem i{border-radius:2px;flex:none;width:7px;height:7px}.Wx-MHq_compItem strong{color:var(--dsw-alias-label-primary);font-weight:600}.Wx-MHq_compHint{color:var(--dsw-alias-label-secondary);background:#f59e0b14;border:1px solid #f59e0b38;border-radius:5px;margin-top:7px;padding:5px 8px;font-size:11px}.Wx-MHq_alertSection{background:var(--dsw-specific-menu);flex-direction:column;gap:5px;padding:6px 10px;display:flex}.Wx-MHq_alertCard{border-radius:6px;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;display:flex}.Wx-MHq_alertCardDanger{background:#e5484d14;border:1px solid #e5484d40}.Wx-MHq_alertCardWarn{background:#f59e0b14;border:1px solid #f59e0b40}.Wx-MHq_alertLeft{flex-wrap:wrap;flex:160px;align-items:flex-start;gap:4px 8px;min-width:0;display:flex}.Wx-MHq_alertTag{color:#fff;white-space:nowrap;border-radius:3px;flex:none;padding:1px 6px;font-size:10px;font-weight:600}.Wx-MHq_tagDanger{background:var(--dsw-alias-state-error-primary,#e5484d)}.Wx-MHq_tagWarn{background:#d97706}.Wx-MHq_alertTexts{flex-direction:column;min-width:0;display:flex}.Wx-MHq_alertMainText{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}.Wx-MHq_alertSubText{color:var(--dsw-alias-label-secondary);font-size:11px}.Wx-MHq_alertActionBtn{min-height:24px;color:var(--dsw-static-deepseek-450,#5686fe);cursor:pointer;white-space:nowrap;background:0 0;border:none;padding:2px 6px;font-size:11px;font-weight:600}.Wx-MHq_alertActionBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:1px;border-radius:4px}.Wx-MHq_settingsContainer{width:100%;min-width:0;max-width:100%;color:var(--dsw-alias-label-primary);box-sizing:border-box;font-family:var(--dsw-font-family);flex-direction:column;gap:12px;padding:0 0 24px;display:flex;overflow-x:hidden}.Wx-MHq_cockpitHeader{flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:10px;display:flex}.Wx-MHq_cockpitTitleArea{min-width:0}.Wx-MHq_cockpitMainTitle{color:var(--dsw-alias-label-primary);letter-spacing:-.3px;margin:0;font-size:17px;font-weight:700}.Wx-MHq_cockpitSubTitle{color:var(--dsw-alias-label-tertiary);margin:3px 0 0;font-size:12px}.Wx-MHq_headerRightControls{flex-wrap:wrap;align-items:center;gap:8px;display:flex}.Wx-MHq_rangeSwitchGroup{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:2px;display:flex}.Wx-MHq_rangeBtn{color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;background:0 0;border:none;border-radius:4px;padding:3px 10px;font-size:11px;font-weight:600;transition:background-color .12s,color .12s}.Wx-MHq_rangeBtn[data-active]{background:var(--dsw-specific-menu);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv1)}.Wx-MHq_settingsScanBtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap;border-radius:6px;padding:4px 10px;font-size:11px;font-weight:500}.Wx-MHq_settingsScanBtn:disabled{opacity:.55;cursor:default}.Wx-MHq_truncationBanner{color:var(--dsw-alias-label-primary);background:#f59e0b14;border:1px solid #f59e0b59;border-radius:6px;padding:7px 11px;font-size:12px;line-height:1.4}.Wx-MHq_tabList{border-bottom:1px solid var(--dsw-alias-border-l2);scrollbar-width:thin;flex-wrap:nowrap;align-items:stretch;gap:4px;display:flex;overflow-x:auto}.Wx-MHq_tabBtn{color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;background:0 0;border:none;flex:none;padding:8px 12px 9px;font-size:12px;font-weight:600;line-height:18px;transition:color .12s;position:relative}.Wx-MHq_tabBtn:hover{color:var(--dsw-alias-label-primary)}.Wx-MHq_tabBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:-2px;border-radius:4px}.Wx-MHq_tabBtn[aria-selected=true]{color:var(--dsw-alias-label-primary)}.Wx-MHq_tabBtn[aria-selected=true]:after{content:\"\";border-bottom:2px solid var(--dsw-static-deepseek-450,#5686fe);height:0;position:absolute;bottom:0;left:8px;right:8px}.Wx-MHq_tabPanel{min-width:0}.Wx-MHq_tabPanel[hidden]{display:none}.Wx-MHq_tabStack{flex-direction:column;gap:12px;min-width:0;display:flex}.Wx-MHq_heroStatsRow{border-bottom:1px solid var(--dsw-alias-border-l2);flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:10px 16px;padding-bottom:10px;display:flex}.Wx-MHq_heroPair{flex-wrap:wrap;align-items:flex-start;gap:32px;min-width:0;display:flex}.Wx-MHq_heroMetric{flex-direction:column;align-items:flex-start;gap:2px;min-width:0;display:flex}.Wx-MHq_heroCaption{color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:600;line-height:1.2}.Wx-MHq_heroValue{letter-spacing:-.5px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;font-size:26px;font-weight:800;line-height:1.15}.Wx-MHq_heroFootnote{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:1.3}.Wx-MHq_heroMetaCol{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;flex-wrap:wrap;gap:8px 14px;font-size:12px;display:flex}.Wx-MHq_heroMetaCol strong{color:var(--dsw-alias-label-primary)}.Wx-MHq_heroSummaryBlock{flex-direction:column;gap:4px;display:flex}.Wx-MHq_heroSummary{color:var(--dsw-alias-label-secondary);margin:0;font-size:12px;line-height:1.5}.Wx-MHq_heroSummary strong{color:var(--dsw-alias-label-primary)}.Wx-MHq_scopeBoundaryNote{color:var(--dsw-alias-label-tertiary);margin:0;font-size:11px;line-height:1.45}.Wx-MHq_srOnly{clip:rect(0, 0, 0, 0);white-space:nowrap;border:0;width:1px;height:1px;margin:-1px;padding:0;position:absolute;overflow:hidden}.Wx-MHq_vizSplitGrid{box-sizing:border-box;grid-template-columns:1fr;gap:12px;width:100%;display:grid}.Wx-MHq_vizPanel{background:var(--dsw-specific-menu);border:1px solid var(--dsw-alias-border-l2);box-shadow:var(--dsw-shadow-lv1);box-sizing:border-box;border-radius:10px;flex-direction:column;gap:10px;width:100%;min-width:0;padding:12px 14px;display:flex;overflow:hidden}.Wx-MHq_vizHead{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;font-size:12px;display:flex}.Wx-MHq_vizTitle{color:var(--dsw-alias-label-primary);margin:0;font-size:13px;font-weight:700}.Wx-MHq_vizSub{color:var(--dsw-alias-label-tertiary);font-size:11px}.Wx-MHq_tableTitleGroup{flex-direction:column;gap:2px;min-width:0;display:flex}.Wx-MHq_tableScrollRegion{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:7px;width:100%;overflow-x:auto}.Wx-MHq_tableScrollRegion:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:2px}.Wx-MHq_modelTable{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;min-width:560px;font-size:11px}.Wx-MHq_modelTable th,.Wx-MHq_modelTable td{border-bottom:1px solid var(--dsw-alias-border-l2);text-align:left;white-space:nowrap;padding:7px 10px}.Wx-MHq_modelTable thead th{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:0;font-weight:600}.Wx-MHq_modelTable tbody tr:last-child td{border-bottom:none}.Wx-MHq_modelTable tbody tr:hover td{background:var(--dsw-alias-bg-layer-2)}.Wx-MHq_thSortBtn{width:100%;color:inherit;font:inherit;cursor:pointer;background:0 0;border:none;justify-content:flex-start;align-items:center;gap:4px;padding:7px 10px;display:inline-flex}.Wx-MHq_thSortBtn:hover{color:var(--dsw-alias-label-primary)}.Wx-MHq_thSortBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:-2px}.Wx-MHq_thSortBtnRight{justify-content:flex-end}.Wx-MHq_sortArrow{color:var(--dsw-alias-label-tertiary);opacity:.6;font-size:10px}.Wx-MHq_sortArrowActive{color:var(--dsw-static-deepseek-450,#5686fe);opacity:1}.Wx-MHq_numCol{text-align:right;font-variant-numeric:tabular-nums}.Wx-MHq_centerCol{text-align:center}.Wx-MHq_actionCol{text-align:right}.Wx-MHq_modelNameCell{text-overflow:ellipsis;max-width:210px;color:var(--dsw-alias-label-primary);font-weight:600;overflow:hidden}.Wx-MHq_partialMark{color:#d97706;margin-left:2px;font-style:normal;font-weight:700}.Wx-MHq_mutedCell{color:var(--dsw-alias-label-tertiary)}.Wx-MHq_emptyCell{text-align:center;color:var(--dsw-alias-label-tertiary);padding:16px}.Wx-MHq_reliabilityBar{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 12px;font-size:12px;display:flex}.Wx-MHq_reliabilityLeft{flex-wrap:wrap;align-items:center;gap:8px 14px;min-width:0;display:flex}.Wx-MHq_reliabilityPill{font-variant-numeric:tabular-nums;border-radius:999px;align-items:center;padding:3px 9px;font-size:11px;font-weight:600;display:inline-flex}.Wx-MHq_reliabilityOk{color:var(--dsw-static-green-500,#10b981);background:#10b9811f;border:1px solid #10b98152}.Wx-MHq_reliabilityWarn{color:#d97706;background:#f59e0b1f;border:1px solid #f59e0b59}.Wx-MHq_reliabilityError{color:var(--dsw-alias-state-error-primary,#e5484d);background:#e5484d1f;border:1px solid #e5484d59}.Wx-MHq_toolMetricItem{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:12px}.Wx-MHq_toolMetricItem strong{color:var(--dsw-alias-label-primary)}.Wx-MHq_toolMetricMeta{color:var(--dsw-alias-label-tertiary);font-size:11px}.Wx-MHq_faultToggleBtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;white-space:nowrap;border-radius:5px;padding:4px 10px;font-size:11px;font-weight:600}.Wx-MHq_faultToggleBtn:hover{border-color:var(--dsw-alias-border-l3)}.Wx-MHq_faultList{border-top:1px solid var(--dsw-alias-border-l2);flex-direction:column;gap:6px;padding-top:8px;display:flex}.Wx-MHq_faultRow{background:var(--dsw-alias-bg-layer-2);font-variant-numeric:tabular-nums;border-radius:6px;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 10px;padding:6px 10px;font-size:11px;display:flex}.Wx-MHq_faultIdentity{flex:200px;align-items:center;gap:8px;min-width:0;display:flex}.Wx-MHq_faultTitle{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-weight:600;overflow:hidden}.Wx-MHq_sessionIdCode{color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px}.Wx-MHq_faultModel{color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.Wx-MHq_faultRight{flex-shrink:0;align-items:center;gap:10px;display:flex}.Wx-MHq_copyIdBtn{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);min-height:24px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;border-radius:4px;padding:2px 8px;font-size:10px}.Wx-MHq_copyIdBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:1px}.Wx-MHq_copyIdBtn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}.Wx-MHq_unpricedBanner{color:var(--dsw-alias-label-secondary);background:#f59e0b14;border:1px solid #f59e0b47;border-radius:6px;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:6px 10px;font-size:11px;display:flex}.Wx-MHq_inlineLinkBtn{color:var(--dsw-static-deepseek-450,#5686fe);cursor:pointer;background:0 0;border:none;padding:0 4px;font-size:11px;font-weight:600;text-decoration:underline}.Wx-MHq_donutWrap{box-sizing:border-box;flex-direction:row;align-items:center;gap:20px;width:100%;display:flex}@media (width<=480px){.Wx-MHq_donutWrap{flex-direction:column;align-items:center}}.Wx-MHq_donutSvgBox{flex-shrink:0;width:136px;height:136px;position:relative}.Wx-MHq_donutSvg{width:100%;height:100%}.Wx-MHq_donutCenterText{text-align:center;pointer-events:none;flex-direction:column;justify-content:center;align-items:center;width:68px;display:flex;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}.Wx-MHq_donutCenterNum{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;font-size:17px;font-weight:800;line-height:1.1}.Wx-MHq_donutCenterSub{color:var(--dsw-alias-label-tertiary);white-space:nowrap;margin-top:2px;font-size:10px;font-weight:500;line-height:1}.Wx-MHq_donutLegendList{flex-direction:column;flex:1;gap:3px;width:100%;min-width:0;display:flex}.Wx-MHq_donutLegendRow{width:100%;min-height:24px;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:4px;justify-content:space-between;align-items:center;min-width:0;padding:3px 6px;font-family:inherit;font-size:11px;transition:background-color .12s;display:flex}.Wx-MHq_donutLegendRow:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:-2px}.Wx-MHq_donutLegendRow:hover,.Wx-MHq_donutLegendRowActive{background:var(--dsw-alias-bg-layer-2)}.Wx-MHq_dlLeft{flex:1;align-items:center;gap:6px;min-width:0;margin-right:8px;display:flex}.Wx-MHq_dlDot{border-radius:2px;flex-shrink:0;width:8px;height:8px}.Wx-MHq_dlName{text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);min-width:0;overflow:hidden}.Wx-MHq_dlRight{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);white-space:nowrap;flex-shrink:0;font-weight:600}.Wx-MHq_donutInspectBar{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;align-items:center;gap:8px;min-width:0;padding:6px 10px;font-size:11px;display:flex}.Wx-MHq_donutInspectName{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;font-weight:600;overflow:hidden}.Wx-MHq_donutInspectTag{color:var(--dsw-static-deepseek-450,#5686fe);background:#5686fe1f;border-radius:3px;flex-shrink:0;padding:1px 5px;font-size:9px;font-weight:600;line-height:1.2}.Wx-MHq_donutInspectVal{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);white-space:nowrap;flex-shrink:0;font-size:11px;font-weight:600}.Wx-MHq_viewSwitchGroup{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:5px;gap:2px;padding:2px;display:flex}.Wx-MHq_viewSwitchBtn{color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;background:0 0;border:none;border-radius:3px;padding:2px 7px;font-size:10px;font-weight:600}.Wx-MHq_viewSwitchBtn[data-active]{background:var(--dsw-specific-menu);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv1)}.Wx-MHq_chartLegend{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;flex-wrap:wrap;align-items:center;gap:8px;padding:5px 8px;display:flex}.Wx-MHq_chartLegendItem{color:var(--dsw-alias-label-secondary);align-items:center;gap:5px;min-width:0;font-size:11px;display:flex}.Wx-MHq_chartLegendDot{border-radius:50%;flex-shrink:0;width:7px;height:7px}.Wx-MHq_chartLegendName{text-overflow:ellipsis;white-space:nowrap;max-width:140px;color:var(--dsw-alias-label-primary);font-weight:500;overflow:hidden}.Wx-MHq_chartLegendVal{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);font-size:10px;font-weight:600}.Wx-MHq_chartInteractiveWrap{width:100%;position:relative}.Wx-MHq_dayStack{align-items:stretch;gap:3px;min-width:0;height:160px;display:flex}.Wx-MHq_dayStackWeek{justify-content:center;gap:12px}.Wx-MHq_dayStackWeek .Wx-MHq_dayCol{max-width:48px}.Wx-MHq_dayCol{flex-direction:column;flex:1 1 0;align-items:stretch;gap:4px;min-width:0;display:flex}.Wx-MHq_dayBarTopLabel{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);text-align:center;white-space:nowrap;text-overflow:ellipsis;min-height:14px;font-size:9px;font-weight:600;line-height:14px;overflow:hidden}.Wx-MHq_dayColFill{background:var(--dsw-alias-bg-layer-2);border-radius:4px;flex-direction:column-reverse;flex:1;justify-content:flex-start;min-height:0;transition:filter .12s;display:flex;overflow:hidden}.Wx-MHq_dayColFill:hover,.Wx-MHq_dayColFillActive{filter:brightness(1.15);box-shadow:0 0 0 1.5px var(--dsw-static-deepseek-450,#5686fe)}.Wx-MHq_daySeg{flex:none;width:100%;min-height:0}.Wx-MHq_dayEmptyDot{background:var(--dsw-alias-border-l2);border-radius:2px;width:100%;height:3px;margin-top:auto}.Wx-MHq_dayLabel{color:var(--dsw-alias-label-tertiary);text-align:center;white-space:nowrap;font-size:10px;line-height:1;overflow:hidden}.Wx-MHq_dayLabelToday{color:var(--dsw-static-deepseek-450,#5686fe);font-weight:700}.Wx-MHq_lineChartWrap{aspect-ratio:560/180;user-select:none;width:100%;min-width:0;position:relative}.Wx-MHq_lineChartSvg{width:100%;height:100%;display:block;overflow:visible}.Wx-MHq_lineGrid{stroke:var(--dsw-alias-border-l2);stroke-dasharray:2 3}.Wx-MHq_lineAxisText{fill:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;font-size:10px}.Wx-MHq_lineCursor{stroke:var(--dsw-static-deepseek-450,#5686fe);stroke-dasharray:3 3;stroke-width:1.5px;pointer-events:none}.Wx-MHq_chartFoot{color:var(--dsw-alias-label-tertiary);border-top:1px solid var(--dsw-alias-border-l2);padding-top:6px;font-size:10px}.Wx-MHq_chartTooltipBox{z-index:50;pointer-events:none;background:var(--dsw-specific-menu);border:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2));backdrop-filter:blur(8px);border-radius:8px;min-width:150px;max-width:260px;padding:8px 10px;position:absolute;box-shadow:0 6px 20px #00000047}.Wx-MHq_chartTooltipBox.Wx-MHq_chartTooltipPortal{z-index:1200;visibility:hidden;position:fixed;top:0;left:0}.Wx-MHq_chartTooltipDate{color:var(--dsw-alias-label-primary);justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;font-size:11px;font-weight:700;display:flex}.Wx-MHq_chartTooltipDateBadge{color:var(--dsw-static-deepseek-450,#5686fe);background:#5686fe26;border-radius:3px;flex-shrink:0;padding:1px 5px;font-size:9px;font-weight:600}.Wx-MHq_chartTooltipTotal{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;align-items:baseline;gap:5px;margin-bottom:4px;font-size:13px;font-weight:800;display:flex}.Wx-MHq_chartTooltipUnit{font-size:11px;font-weight:500}.Wx-MHq_chartTooltipEmpty{color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:500}.Wx-MHq_chartTooltipSessions{color:var(--dsw-alias-label-tertiary);font-size:10px;font-weight:500}.Wx-MHq_chartTooltipDivider{background:var(--dsw-alias-border-l2);height:1px;margin:5px 0}.Wx-MHq_chartTooltipModelList{flex-direction:column;gap:3px;display:flex}.Wx-MHq_chartTooltipModelRow{justify-content:space-between;align-items:center;gap:8px;font-size:10px;display:flex}.Wx-MHq_chartTooltipModelLeft{flex:1;align-items:center;gap:5px;min-width:0;display:flex}.Wx-MHq_chartTooltipModelDot{border-radius:50%;flex-shrink:0;width:6px;height:6px}.Wx-MHq_chartTooltipModelName{text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);overflow:hidden}.Wx-MHq_chartTooltipModelRight{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);white-space:nowrap;flex-shrink:0;font-weight:600}.Wx-MHq_heatmapPanel{background:var(--dsw-specific-menu);border:1px solid var(--dsw-alias-border-l2);box-shadow:var(--dsw-shadow-lv1);box-sizing:border-box;border-radius:10px;flex-direction:column;gap:10px;width:100%;min-width:0;padding:14px 16px;display:flex}.Wx-MHq_heatmapHead{flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;display:flex}.Wx-MHq_heatmapTitleGroup{flex-direction:column;gap:2px;display:flex}.Wx-MHq_heatmapTitle{color:var(--dsw-alias-label-primary);margin:0;font-size:13px;font-weight:700}.Wx-MHq_heatmapSub{color:var(--dsw-alias-label-secondary);font-size:11px}.Wx-MHq_heatmapStatsRow{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;gap:14px;font-size:11px;display:flex}.Wx-MHq_heatmapStatsRow strong{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;font-weight:700}.Wx-MHq_heatmapScrollArea{box-sizing:border-box;width:100%;padding:8px 4px 12px;overflow:auto visible}.Wx-MHq_heatmapContainer{flex-direction:column;gap:6px;width:max-content;display:flex;position:relative}.Wx-MHq_heatmapMonthsRow{height:16px;margin-left:32px;display:block;position:relative}.Wx-MHq_heatmapMonthLabel{color:var(--dsw-alias-label-tertiary);white-space:nowrap;font-size:10px;font-weight:600;position:absolute}.Wx-MHq_heatmapGrid{gap:8px;display:flex}.Wx-MHq_heatmapWeekdaysCol{width:24px;height:109px;color:var(--dsw-alias-label-tertiary);user-select:none;flex-direction:column;flex-shrink:0;justify-content:space-between;font-size:9px;display:flex}.Wx-MHq_heatmapWeeksRow{gap:3px;display:flex}.Wx-MHq_heatmapWeekCol{flex-direction:column;gap:3px;display:flex}.Wx-MHq_heatmapCell{box-sizing:border-box;cursor:pointer;border-radius:2px;width:13px;height:13px;transition:outline .1s,filter .1s;position:relative}.Wx-MHq_heatmapCellToday{outline:1.5px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:1px;z-index:5}.Wx-MHq_heatmapCell[data-level=\"0\"],.Wx-MHq_heatmapLegendCell[data-level=\"0\"]{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2)}.Wx-MHq_heatmapCell[data-level=\"1\"],.Wx-MHq_heatmapLegendCell[data-level=\"1\"]{background:#5686fe38;border:1px solid #5686fe59}.Wx-MHq_heatmapCell[data-level=\"2\"],.Wx-MHq_heatmapLegendCell[data-level=\"2\"]{background:#5686fe73;border:1px solid #5686fe99}.Wx-MHq_heatmapCell[data-level=\"3\"],.Wx-MHq_heatmapLegendCell[data-level=\"3\"]{background:#5686feb8;border:1px solid #5686fee0}.Wx-MHq_heatmapCell[data-level=\"4\"],.Wx-MHq_heatmapLegendCell[data-level=\"4\"]{background:var(--dsw-static-deepseek-450,#5686fe);border:1px solid #9bb8ff}.Wx-MHq_heatmapCell[data-future=true]{border:1px dashed var(--dsw-alias-border-l2);opacity:.32;cursor:default;background:0 0}.Wx-MHq_heatmapCell:hover:not([data-future=true]),.Wx-MHq_heatmapCellActive{outline:2px solid var(--dsw-alias-label-primary);outline-offset:1px;filter:brightness(1.18);z-index:10}.Wx-MHq_heatmapLiveHud{color:var(--dsw-alias-label-primary);background:#5686fe1f;border:1px solid #5686fe47;border-radius:6px;flex-wrap:wrap;align-items:center;gap:8px;padding:3px 8px;font-size:11px;display:flex}.Wx-MHq_heatmapLiveDate{color:var(--dsw-static-deepseek-450,#5686fe);font-weight:700}.Wx-MHq_heatmapLiveTokens{font-variant-numeric:tabular-nums;font-weight:700}.Wx-MHq_heatmapLiveModel{color:var(--dsw-alias-label-secondary);font-size:10px}.Wx-MHq_heatmapFoot{color:var(--dsw-alias-label-tertiary);border-top:1px solid var(--dsw-alias-border-l2);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;font-size:10px;display:flex}.Wx-MHq_heatmapLegend{color:var(--dsw-alias-label-tertiary);align-items:center;gap:4px;font-size:10px;display:flex}.Wx-MHq_heatmapLegendCell{box-sizing:border-box;border-radius:2px;width:10px;height:10px}.Wx-MHq_rankHighlights{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);border-radius:6px;padding:6px 10px;font-size:11px;line-height:1.5}.Wx-MHq_rankBoard{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;width:100%;display:grid}@media (width<=960px){.Wx-MHq_rankBoard{grid-template-columns:1fr}}.Wx-MHq_rankCol{flex-direction:column;gap:8px;min-width:0;display:flex}.Wx-MHq_rankColHead{flex-direction:column;gap:2px;display:flex}.Wx-MHq_rankColTitle{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:700}.Wx-MHq_rankColSub{color:var(--dsw-alias-label-tertiary);font-size:10px}.Wx-MHq_rankList{flex-direction:column;gap:8px;display:flex}.Wx-MHq_rankItem{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;flex-direction:column;gap:6px;min-width:0;padding:8px 10px;display:flex}.Wx-MHq_rankItemTop{justify-content:space-between;align-items:center;gap:8px;min-width:0;display:flex}.Wx-MHq_rankItemLeft{flex:1;align-items:center;gap:6px;min-width:0;display:flex}.Wx-MHq_rankBadge{color:var(--dsw-alias-label-secondary);background:var(--dsw-specific-menu);border:1px solid var(--dsw-alias-border-l2);font-variant-numeric:tabular-nums;border-radius:3px;flex-shrink:0;padding:1px 5px;font-size:10px;font-weight:700;line-height:1.2}.Wx-MHq_rankBadgeGold{color:#d97706;background:#f59e0b1f;border-color:#f59e0b66}.Wx-MHq_rankName{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;overflow:hidden}.Wx-MHq_rankValMain{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0;font-size:12px;font-weight:700}.Wx-MHq_rankPct{color:var(--dsw-alias-label-tertiary);margin-left:4px;font-size:10px;font-style:normal;font-weight:500}.Wx-MHq_rankTrack{background:var(--dsw-specific-menu);border-radius:3px;width:100%;height:6px;overflow:hidden}.Wx-MHq_rankBar{border-radius:3px;height:100%;transition:width .2s}.Wx-MHq_rankSubText{color:var(--dsw-alias-label-tertiary);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 8px;font-size:10px;line-height:1.3;display:flex}.Wx-MHq_rankSubText strong{color:var(--dsw-alias-label-primary)}.Wx-MHq_rankWarn{color:var(--dsw-alias-state-error-primary,#e5484d);font-style:normal;font-weight:600}.Wx-MHq_drilldownEmpty{text-align:center;color:var(--dsw-alias-label-tertiary);padding:16px;font-size:12px}.Wx-MHq_shapeList{flex-direction:column;gap:8px;width:100%;display:flex}.Wx-MHq_shapeRow{grid-template-columns:92px 1fr 56px;align-items:center;gap:10px;font-size:11px;display:grid}.Wx-MHq_shapeLabel{color:var(--dsw-alias-label-secondary);white-space:nowrap}.Wx-MHq_shapeTrack{background:var(--dsw-alias-bg-layer-2);border-radius:5px;height:10px;overflow:hidden}.Wx-MHq_shapeFill{background:var(--dsw-static-deepseek-450,#5686fe);border-radius:5px;height:100%;transition:width .2s}.Wx-MHq_shapeCount{text-align:right;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);font-weight:700}.Wx-MHq_tableSortGroup{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;flex-shrink:0;gap:2px;padding:2px;display:flex}.Wx-MHq_sortBtn{color:var(--dsw-alias-label-tertiary);cursor:pointer;white-space:nowrap;background:0 0;border:none;border-radius:4px;padding:2px 8px;font-size:10px;line-height:16px}.Wx-MHq_sortBtn:hover{color:var(--dsw-alias-label-primary)}.Wx-MHq_sortBtn[data-active]{background:var(--dsw-specific-menu);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv1);font-weight:600}.Wx-MHq_sessionTableBox{box-sizing:border-box;flex-direction:column;gap:4px;width:100%;display:flex;overflow-x:auto}.Wx-MHq_sessionTableHeader{color:var(--dsw-alias-label-tertiary);border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-sizing:border-box;border-radius:6px;grid-template-columns:minmax(140px,1.5fr) minmax(110px,1.1fr) 72px 84px 68px 66px 64px;align-items:center;gap:6px;min-width:640px;padding:6px 10px;font-size:10px;font-weight:600;display:grid}.Wx-MHq_sessionItemRow{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:6px;min-width:640px;overflow:hidden}.Wx-MHq_sessionItemRow:hover{border-color:var(--dsw-alias-border-l3)}.Wx-MHq_sessionItemHeadWrap{align-items:center;gap:4px;padding-right:8px;display:flex}.Wx-MHq_sessionItemHead{min-width:0;color:inherit;text-align:left;cursor:pointer;font-variant-numeric:tabular-nums;box-sizing:border-box;background:0 0;border:0;flex:auto;grid-template-columns:minmax(140px,1.5fr) minmax(110px,1.1fr) 72px 84px 68px 66px 14px;align-items:center;gap:6px;padding:8px 6px 8px 10px;font-size:11px;display:grid}.Wx-MHq_sessionCopyCell{flex:none;align-items:center;display:flex}.Wx-MHq_sessionIdCell{align-items:center;gap:4px;min-width:0;display:flex;overflow:hidden}.Wx-MHq_tableRankNum{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;flex-shrink:0;font-size:10px}.Wx-MHq_sessionTitleText{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;min-width:0;font-weight:600;overflow:hidden}.Wx-MHq_sessionIdSub{color:var(--dsw-alias-label-tertiary);flex-shrink:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px}.Wx-MHq_sessionIdTag{color:var(--dsw-alias-label-primary);flex-shrink:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;font-weight:600}.Wx-MHq_sessionCwd{color:var(--dsw-alias-label-tertiary);text-overflow:ellipsis;white-space:nowrap;flex-shrink:0;max-width:90px;font-size:10px;font-style:normal;overflow:hidden}.Wx-MHq_sessionModelCell{text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);overflow:hidden}.Wx-MHq_sessionTokenCell{flex-direction:column;align-items:flex-end;gap:2px;min-width:0;display:flex}.Wx-MHq_sessionTokenBar{background:var(--dsw-static-deepseek-450,#5686fe);border-radius:1px;max-width:100%;height:2px}.Wx-MHq_statusOk{color:var(--dsw-static-green-500,#10b981)}.Wx-MHq_statusWarn{color:#d97706;font-weight:600}.Wx-MHq_statusBad{color:var(--dsw-alias-state-error-primary,#e5484d);font-weight:600}.Wx-MHq_arrowIcon{color:var(--dsw-alias-label-tertiary);text-align:center;transition:transform .12s}.Wx-MHq_sessionItemOpen .Wx-MHq_arrowIcon{transform:rotate(90deg)}.Wx-MHq_sessionItemDrawer{background:var(--dsw-specific-menu);border-top:1px dashed var(--dsw-alias-border-l2);padding:10px 12px;font-size:11px}.Wx-MHq_drawerTitle{color:var(--dsw-alias-label-primary);margin-bottom:6px;font-weight:600}.Wx-MHq_drawerBarTrack{background:var(--dsw-alias-bg-layer-2);border-radius:4px;gap:1px;height:7px;margin-bottom:6px;display:flex;overflow:hidden}.Wx-MHq_drawerSliceModel{background:var(--dsw-static-deepseek-450,#5686fe);height:100%}.Wx-MHq_drawerSliceTool{background:var(--dsw-static-green-500,#10b981);height:100%}.Wx-MHq_drawerMetaRow{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;justify-content:space-between;gap:6px;font-size:10px;display:flex}.Wx-MHq_emptyScan{text-align:center;color:var(--dsw-alias-label-tertiary);padding:20px;font-size:12px}.Wx-MHq_alertConfigForm{flex-direction:column;gap:10px;display:flex}.Wx-MHq_alertConfigField{flex-wrap:wrap;align-items:center;gap:8px 10px;font-size:12px;display:flex}.Wx-MHq_alertConfigLabel{min-width:185px;color:var(--dsw-alias-label-primary);font-weight:500}.Wx-MHq_alertConfigHint{color:var(--dsw-alias-label-tertiary);font-size:11px}.Wx-MHq_alertConfigActions{align-items:center;gap:8px;padding-top:2px;display:flex}.Wx-MHq_settingsMiniInput{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);width:72px;color:var(--dsw-alias-label-primary);text-align:right;font-variant-numeric:tabular-nums;border-radius:5px;padding:4px 8px;font-size:12px}.Wx-MHq_settingsMiniSaveBtn{background:var(--dsw-static-deepseek-450,#5686fe);color:#fff;cursor:pointer;white-space:nowrap;border:none;border-radius:5px;padding:4px 12px;font-size:11px;font-weight:600}.Wx-MHq_settingsResetBtn{color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l2);cursor:pointer;white-space:nowrap;background:0 0;border-radius:5px;padding:4px 10px;font-size:11px}.Wx-MHq_settingsResetBtn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}.Wx-MHq_dirtyBadge{color:#d97706;white-space:nowrap;background:#f59e0b1f;border:1px solid #f59e0b59;border-radius:4px;padding:2px 6px;font-size:10px;font-weight:600}.Wx-MHq_pricingToolbar{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 12px;display:flex}.Wx-MHq_pricingFieldGroup{flex:220px;align-items:center;gap:8px;min-width:0;display:flex}.Wx-MHq_pricingLabel{color:var(--dsw-alias-label-secondary);white-space:nowrap;font-size:11px;font-weight:600}.Wx-MHq_pricingSearchInput{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);min-width:120px;color:var(--dsw-alias-label-primary);border-radius:5px;flex:160px;padding:4px 8px;font-size:11px}.Wx-MHq_pricingCheckLabel{color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;align-items:center;gap:6px;font-size:11px;display:inline-flex}.Wx-MHq_pricingAddRow{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;display:flex}.Wx-MHq_priceInlineError{color:var(--dsw-alias-state-error-primary,#e5484d);font-size:11px}.Wx-MHq_pricingTableScroll{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:7px;width:100%;max-height:360px;overflow:auto}.Wx-MHq_pricingTable{border-collapse:collapse;width:100%;min-width:540px;font-size:11px}.Wx-MHq_pricingTable th,.Wx-MHq_pricingTable td{border-bottom:1px solid var(--dsw-alias-border-l2);text-align:left;white-space:nowrap;padding:6px 8px}.Wx-MHq_pricingTable thead th{z-index:2;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-weight:600;position:sticky;top:0}.Wx-MHq_pricingTable tbody tr:last-child td{border-bottom:none}.Wx-MHq_pricingRowModified td{background:#5686fe0f}.Wx-MHq_pricingModelCell{max-width:190px}.Wx-MHq_pricingModelNameRow{align-items:center;gap:6px;min-width:0;display:flex}.Wx-MHq_pricingModelId{color:var(--dsw-alias-label-primary);text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;font-weight:600;overflow:hidden}.Wx-MHq_pricingBadgeMod,.Wx-MHq_pricingBadgeNew{border-radius:3px;flex-shrink:0;padding:1px 4px;font-size:9px;font-weight:600}.Wx-MHq_pricingBadgeMod{color:var(--dsw-static-deepseek-450,#5686fe);background:#5686fe24}.Wx-MHq_pricingBadgeNew{color:var(--dsw-static-green-500,#10b981);background:#10b98124}.Wx-MHq_pricingRateInput{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-specific-menu);width:68px;color:var(--dsw-alias-label-primary);text-align:right;font-variant-numeric:tabular-nums;border-radius:4px;padding:3px 6px;font-size:11px}.Wx-MHq_pricingRateInvalid{border-color:var(--dsw-alias-state-error-primary,#e5484d);background:#e5484d0f}.Wx-MHq_pricingRowBtn{border:1px solid var(--dsw-alias-border-l2);min-height:24px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border-radius:4px;padding:2px 8px;font-size:10px}.Wx-MHq_pricingRowBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#5686fe);outline-offset:1px}.Wx-MHq_pricingRowBtn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}.Wx-MHq_pricingRowDefault{color:var(--dsw-alias-label-tertiary);font-size:10px}.Wx-MHq_settingsDrawer{border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2);border-radius:8px;padding:8px 12px;font-size:11px}.Wx-MHq_settingsSummary{cursor:pointer;color:var(--dsw-alias-label-secondary);font-weight:600}.Wx-MHq_settingsDrawerContent{flex-direction:column;gap:8px;padding-top:10px;display:flex}.Wx-MHq_priceOverrideHelp{color:var(--dsw-alias-label-secondary);margin:0;font-size:11px;line-height:1.45}.Wx-MHq_priceOverrideInput{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);width:100%;min-height:140px;color:var(--dsw-alias-label-primary);resize:vertical;border-radius:6px;padding:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px}.Wx-MHq_priceOverrideError{color:var(--dsw-alias-state-error-primary,#e5484d);margin:0;font-size:11px}.Wx-MHq_priceOverrideActions{flex-wrap:wrap;align-items:center;gap:8px;display:flex}";
		const tagId$1 = "dsh-watcher/Insights.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId$1) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-watcher";
			tag.dataset.pluginCss = tagId$1;
			tag.textContent = css$1;
			document.head.appendChild(tag);
		}
		var Insights_module_css_default = {
			"actionCol": "Wx-MHq_actionCol",
			"alertActionBtn": "Wx-MHq_alertActionBtn",
			"alertCard": "Wx-MHq_alertCard",
			"alertCardDanger": "Wx-MHq_alertCardDanger",
			"alertCardWarn": "Wx-MHq_alertCardWarn",
			"alertConfigActions": "Wx-MHq_alertConfigActions",
			"alertConfigField": "Wx-MHq_alertConfigField",
			"alertConfigForm": "Wx-MHq_alertConfigForm",
			"alertConfigHint": "Wx-MHq_alertConfigHint",
			"alertConfigLabel": "Wx-MHq_alertConfigLabel",
			"alertLeft": "Wx-MHq_alertLeft",
			"alertMainText": "Wx-MHq_alertMainText",
			"alertSection": "Wx-MHq_alertSection",
			"alertSubText": "Wx-MHq_alertSubText",
			"alertTag": "Wx-MHq_alertTag",
			"alertTexts": "Wx-MHq_alertTexts",
			"arrowIcon": "Wx-MHq_arrowIcon",
			"centerCol": "Wx-MHq_centerCol",
			"chartFoot": "Wx-MHq_chartFoot",
			"chartInteractiveWrap": "Wx-MHq_chartInteractiveWrap",
			"chartLegend": "Wx-MHq_chartLegend",
			"chartLegendDot": "Wx-MHq_chartLegendDot",
			"chartLegendItem": "Wx-MHq_chartLegendItem",
			"chartLegendName": "Wx-MHq_chartLegendName",
			"chartLegendVal": "Wx-MHq_chartLegendVal",
			"chartTooltipBox": "Wx-MHq_chartTooltipBox",
			"chartTooltipDate": "Wx-MHq_chartTooltipDate",
			"chartTooltipDateBadge": "Wx-MHq_chartTooltipDateBadge",
			"chartTooltipDivider": "Wx-MHq_chartTooltipDivider",
			"chartTooltipEmpty": "Wx-MHq_chartTooltipEmpty",
			"chartTooltipModelDot": "Wx-MHq_chartTooltipModelDot",
			"chartTooltipModelLeft": "Wx-MHq_chartTooltipModelLeft",
			"chartTooltipModelList": "Wx-MHq_chartTooltipModelList",
			"chartTooltipModelName": "Wx-MHq_chartTooltipModelName",
			"chartTooltipModelRight": "Wx-MHq_chartTooltipModelRight",
			"chartTooltipModelRow": "Wx-MHq_chartTooltipModelRow",
			"chartTooltipPortal": "Wx-MHq_chartTooltipPortal",
			"chartTooltipSessions": "Wx-MHq_chartTooltipSessions",
			"chartTooltipTotal": "Wx-MHq_chartTooltipTotal",
			"chartTooltipUnit": "Wx-MHq_chartTooltipUnit",
			"cockpitHeader": "Wx-MHq_cockpitHeader",
			"cockpitMainTitle": "Wx-MHq_cockpitMainTitle",
			"cockpitSubTitle": "Wx-MHq_cockpitSubTitle",
			"cockpitTitleArea": "Wx-MHq_cockpitTitleArea",
			"collapseChevron": "Wx-MHq_collapseChevron",
			"compBar": "Wx-MHq_compBar",
			"compBlock": "Wx-MHq_compBlock",
			"compHead": "Wx-MHq_compHead",
			"compHint": "Wx-MHq_compHint",
			"compItem": "Wx-MHq_compItem",
			"compLegend": "Wx-MHq_compLegend",
			"compNote": "Wx-MHq_compNote",
			"compTitle": "Wx-MHq_compTitle",
			"copyIdBtn": "Wx-MHq_copyIdBtn",
			"costStat": "Wx-MHq_costStat",
			"ctxCache": "Wx-MHq_ctxCache",
			"ctxGauge": "Wx-MHq_ctxGauge",
			"ctxLabel": "Wx-MHq_ctxLabel",
			"ctxNums": "Wx-MHq_ctxNums",
			"ctxPartial": "Wx-MHq_ctxPartial",
			"ctxRow": "Wx-MHq_ctxRow",
			"currentModelTag": "Wx-MHq_currentModelTag",
			"dayBarTopLabel": "Wx-MHq_dayBarTopLabel",
			"dayCol": "Wx-MHq_dayCol",
			"dayColFill": "Wx-MHq_dayColFill",
			"dayColFillActive": "Wx-MHq_dayColFillActive",
			"dayEmptyDot": "Wx-MHq_dayEmptyDot",
			"dayLabel": "Wx-MHq_dayLabel",
			"dayLabelToday": "Wx-MHq_dayLabelToday",
			"daySeg": "Wx-MHq_daySeg",
			"dayStack": "Wx-MHq_dayStack",
			"dayStackWeek": "Wx-MHq_dayStackWeek",
			"detailsToggleBtn": "Wx-MHq_detailsToggleBtn",
			"dirtyBadge": "Wx-MHq_dirtyBadge",
			"dlDot": "Wx-MHq_dlDot",
			"dlLeft": "Wx-MHq_dlLeft",
			"dlName": "Wx-MHq_dlName",
			"dlRight": "Wx-MHq_dlRight",
			"donutCenterNum": "Wx-MHq_donutCenterNum",
			"donutCenterSub": "Wx-MHq_donutCenterSub",
			"donutCenterText": "Wx-MHq_donutCenterText",
			"donutInspectBar": "Wx-MHq_donutInspectBar",
			"donutInspectName": "Wx-MHq_donutInspectName",
			"donutInspectTag": "Wx-MHq_donutInspectTag",
			"donutInspectVal": "Wx-MHq_donutInspectVal",
			"donutLegendList": "Wx-MHq_donutLegendList",
			"donutLegendRow": "Wx-MHq_donutLegendRow",
			"donutLegendRowActive": "Wx-MHq_donutLegendRowActive",
			"donutSvg": "Wx-MHq_donutSvg",
			"donutSvgBox": "Wx-MHq_donutSvgBox",
			"donutWrap": "Wx-MHq_donutWrap",
			"drawerBarTrack": "Wx-MHq_drawerBarTrack",
			"drawerMetaRow": "Wx-MHq_drawerMetaRow",
			"drawerSliceModel": "Wx-MHq_drawerSliceModel",
			"drawerSliceTool": "Wx-MHq_drawerSliceTool",
			"drawerTitle": "Wx-MHq_drawerTitle",
			"drilldownEmpty": "Wx-MHq_drilldownEmpty",
			"effortTag": "Wx-MHq_effortTag",
			"emptyCell": "Wx-MHq_emptyCell",
			"emptyScan": "Wx-MHq_emptyScan",
			"faultIdentity": "Wx-MHq_faultIdentity",
			"faultList": "Wx-MHq_faultList",
			"faultModel": "Wx-MHq_faultModel",
			"faultRight": "Wx-MHq_faultRight",
			"faultRow": "Wx-MHq_faultRow",
			"faultTitle": "Wx-MHq_faultTitle",
			"faultToggleBtn": "Wx-MHq_faultToggleBtn",
			"headerRightControls": "Wx-MHq_headerRightControls",
			"heatmapCell": "Wx-MHq_heatmapCell",
			"heatmapCellActive": "Wx-MHq_heatmapCellActive",
			"heatmapCellToday": "Wx-MHq_heatmapCellToday",
			"heatmapContainer": "Wx-MHq_heatmapContainer",
			"heatmapFoot": "Wx-MHq_heatmapFoot",
			"heatmapGrid": "Wx-MHq_heatmapGrid",
			"heatmapHead": "Wx-MHq_heatmapHead",
			"heatmapLegend": "Wx-MHq_heatmapLegend",
			"heatmapLegendCell": "Wx-MHq_heatmapLegendCell",
			"heatmapLiveDate": "Wx-MHq_heatmapLiveDate",
			"heatmapLiveHud": "Wx-MHq_heatmapLiveHud",
			"heatmapLiveModel": "Wx-MHq_heatmapLiveModel",
			"heatmapLiveTokens": "Wx-MHq_heatmapLiveTokens",
			"heatmapMonthLabel": "Wx-MHq_heatmapMonthLabel",
			"heatmapMonthsRow": "Wx-MHq_heatmapMonthsRow",
			"heatmapPanel": "Wx-MHq_heatmapPanel",
			"heatmapScrollArea": "Wx-MHq_heatmapScrollArea",
			"heatmapStatsRow": "Wx-MHq_heatmapStatsRow",
			"heatmapSub": "Wx-MHq_heatmapSub",
			"heatmapTitle": "Wx-MHq_heatmapTitle",
			"heatmapTitleGroup": "Wx-MHq_heatmapTitleGroup",
			"heatmapWeekCol": "Wx-MHq_heatmapWeekCol",
			"heatmapWeekdaysCol": "Wx-MHq_heatmapWeekdaysCol",
			"heatmapWeeksRow": "Wx-MHq_heatmapWeeksRow",
			"heroCaption": "Wx-MHq_heroCaption",
			"heroFootnote": "Wx-MHq_heroFootnote",
			"heroMetaCol": "Wx-MHq_heroMetaCol",
			"heroMetric": "Wx-MHq_heroMetric",
			"heroPair": "Wx-MHq_heroPair",
			"heroStatsRow": "Wx-MHq_heroStatsRow",
			"heroSummary": "Wx-MHq_heroSummary",
			"heroSummaryBlock": "Wx-MHq_heroSummaryBlock",
			"heroValue": "Wx-MHq_heroValue",
			"hudBody": "Wx-MHq_hudBody",
			"hudBox": "Wx-MHq_hudBox",
			"hudDetails": "Wx-MHq_hudDetails",
			"hudTop": "Wx-MHq_hudTop",
			"hudTopLeft": "Wx-MHq_hudTopLeft",
			"hudTopRight": "Wx-MHq_hudTopRight",
			"inlineLinkBtn": "Wx-MHq_inlineLinkBtn",
			"lineAxisText": "Wx-MHq_lineAxisText",
			"lineChartSvg": "Wx-MHq_lineChartSvg",
			"lineChartWrap": "Wx-MHq_lineChartWrap",
			"lineCursor": "Wx-MHq_lineCursor",
			"lineGrid": "Wx-MHq_lineGrid",
			"modelNameCell": "Wx-MHq_modelNameCell",
			"modelTabBar": "Wx-MHq_modelTabBar",
			"modelTabBtn": "Wx-MHq_modelTabBtn",
			"modelTable": "Wx-MHq_modelTable",
			"modelTagText": "Wx-MHq_modelTagText",
			"mutedCell": "Wx-MHq_mutedCell",
			"numCol": "Wx-MHq_numCol",
			"partialMark": "Wx-MHq_partialMark",
			"priceInlineError": "Wx-MHq_priceInlineError",
			"priceOverrideActions": "Wx-MHq_priceOverrideActions",
			"priceOverrideError": "Wx-MHq_priceOverrideError",
			"priceOverrideHelp": "Wx-MHq_priceOverrideHelp",
			"priceOverrideInput": "Wx-MHq_priceOverrideInput",
			"pricingAddRow": "Wx-MHq_pricingAddRow",
			"pricingBadgeMod": "Wx-MHq_pricingBadgeMod",
			"pricingBadgeNew": "Wx-MHq_pricingBadgeNew",
			"pricingCheckLabel": "Wx-MHq_pricingCheckLabel",
			"pricingFieldGroup": "Wx-MHq_pricingFieldGroup",
			"pricingLabel": "Wx-MHq_pricingLabel",
			"pricingModelCell": "Wx-MHq_pricingModelCell",
			"pricingModelId": "Wx-MHq_pricingModelId",
			"pricingModelNameRow": "Wx-MHq_pricingModelNameRow",
			"pricingRateInput": "Wx-MHq_pricingRateInput",
			"pricingRateInvalid": "Wx-MHq_pricingRateInvalid",
			"pricingRowBtn": "Wx-MHq_pricingRowBtn",
			"pricingRowDefault": "Wx-MHq_pricingRowDefault",
			"pricingRowModified": "Wx-MHq_pricingRowModified",
			"pricingSearchInput": "Wx-MHq_pricingSearchInput",
			"pricingTable": "Wx-MHq_pricingTable",
			"pricingTableScroll": "Wx-MHq_pricingTableScroll",
			"pricingToolbar": "Wx-MHq_pricingToolbar",
			"rangeBtn": "Wx-MHq_rangeBtn",
			"rangeSwitchGroup": "Wx-MHq_rangeSwitchGroup",
			"rankBadge": "Wx-MHq_rankBadge",
			"rankBadgeGold": "Wx-MHq_rankBadgeGold",
			"rankBar": "Wx-MHq_rankBar",
			"rankBoard": "Wx-MHq_rankBoard",
			"rankCol": "Wx-MHq_rankCol",
			"rankColHead": "Wx-MHq_rankColHead",
			"rankColSub": "Wx-MHq_rankColSub",
			"rankColTitle": "Wx-MHq_rankColTitle",
			"rankHighlights": "Wx-MHq_rankHighlights",
			"rankItem": "Wx-MHq_rankItem",
			"rankItemLeft": "Wx-MHq_rankItemLeft",
			"rankItemTop": "Wx-MHq_rankItemTop",
			"rankList": "Wx-MHq_rankList",
			"rankName": "Wx-MHq_rankName",
			"rankPct": "Wx-MHq_rankPct",
			"rankSubText": "Wx-MHq_rankSubText",
			"rankTrack": "Wx-MHq_rankTrack",
			"rankValMain": "Wx-MHq_rankValMain",
			"rankWarn": "Wx-MHq_rankWarn",
			"reliabilityBar": "Wx-MHq_reliabilityBar",
			"reliabilityError": "Wx-MHq_reliabilityError",
			"reliabilityLeft": "Wx-MHq_reliabilityLeft",
			"reliabilityOk": "Wx-MHq_reliabilityOk",
			"reliabilityPill": "Wx-MHq_reliabilityPill",
			"reliabilityWarn": "Wx-MHq_reliabilityWarn",
			"scopeBoundaryNote": "Wx-MHq_scopeBoundaryNote",
			"scopeBtn": "Wx-MHq_scopeBtn",
			"scopeGroup": "Wx-MHq_scopeGroup",
			"sessionCopyCell": "Wx-MHq_sessionCopyCell",
			"sessionCwd": "Wx-MHq_sessionCwd",
			"sessionIdCell": "Wx-MHq_sessionIdCell",
			"sessionIdCode": "Wx-MHq_sessionIdCode",
			"sessionIdSub": "Wx-MHq_sessionIdSub",
			"sessionIdTag": "Wx-MHq_sessionIdTag",
			"sessionItemDrawer": "Wx-MHq_sessionItemDrawer",
			"sessionItemHead": "Wx-MHq_sessionItemHead",
			"sessionItemHeadWrap": "Wx-MHq_sessionItemHeadWrap",
			"sessionItemOpen": "Wx-MHq_sessionItemOpen",
			"sessionItemRow": "Wx-MHq_sessionItemRow",
			"sessionModelCell": "Wx-MHq_sessionModelCell",
			"sessionTableBox": "Wx-MHq_sessionTableBox",
			"sessionTableHeader": "Wx-MHq_sessionTableHeader",
			"sessionTitleText": "Wx-MHq_sessionTitleText",
			"sessionTokenBar": "Wx-MHq_sessionTokenBar",
			"sessionTokenCell": "Wx-MHq_sessionTokenCell",
			"settingsContainer": "Wx-MHq_settingsContainer",
			"settingsDrawer": "Wx-MHq_settingsDrawer",
			"settingsDrawerContent": "Wx-MHq_settingsDrawerContent",
			"settingsMiniInput": "Wx-MHq_settingsMiniInput",
			"settingsMiniSaveBtn": "Wx-MHq_settingsMiniSaveBtn",
			"settingsResetBtn": "Wx-MHq_settingsResetBtn",
			"settingsScanBtn": "Wx-MHq_settingsScanBtn",
			"settingsSummary": "Wx-MHq_settingsSummary",
			"shapeCount": "Wx-MHq_shapeCount",
			"shapeFill": "Wx-MHq_shapeFill",
			"shapeLabel": "Wx-MHq_shapeLabel",
			"shapeList": "Wx-MHq_shapeList",
			"shapeRow": "Wx-MHq_shapeRow",
			"shapeTrack": "Wx-MHq_shapeTrack",
			"sortArrow": "Wx-MHq_sortArrow",
			"sortArrowActive": "Wx-MHq_sortArrowActive",
			"sortBtn": "Wx-MHq_sortBtn",
			"srOnly": "Wx-MHq_srOnly",
			"statusBad": "Wx-MHq_statusBad",
			"statusOk": "Wx-MHq_statusOk",
			"statusWarn": "Wx-MHq_statusWarn",
			"tabBtn": "Wx-MHq_tabBtn",
			"tableRankNum": "Wx-MHq_tableRankNum",
			"tableScrollRegion": "Wx-MHq_tableScrollRegion",
			"tableSortGroup": "Wx-MHq_tableSortGroup",
			"tableTitleGroup": "Wx-MHq_tableTitleGroup",
			"tabList": "Wx-MHq_tabList",
			"tabPanel": "Wx-MHq_tabPanel",
			"tabStack": "Wx-MHq_tabStack",
			"tagDanger": "Wx-MHq_tagDanger",
			"tagWarn": "Wx-MHq_tagWarn",
			"thSortBtn": "Wx-MHq_thSortBtn",
			"thSortBtnRight": "Wx-MHq_thSortBtnRight",
			"tokenStat": "Wx-MHq_tokenStat",
			"toolMetricItem": "Wx-MHq_toolMetricItem",
			"toolMetricMeta": "Wx-MHq_toolMetricMeta",
			"truncationBanner": "Wx-MHq_truncationBanner",
			"unpricedBanner": "Wx-MHq_unpricedBanner",
			"viewSwitchBtn": "Wx-MHq_viewSwitchBtn",
			"viewSwitchGroup": "Wx-MHq_viewSwitchGroup",
			"vizHead": "Wx-MHq_vizHead",
			"vizPanel": "Wx-MHq_vizPanel",
			"vizSplitGrid": "Wx-MHq_vizSplitGrid",
			"vizSub": "Wx-MHq_vizSub",
			"vizTitle": "Wx-MHq_vizTitle"
		};
		// src/client/PricingEditor.tsx
		const RATE_FIELDS = [
			{
				key: "input",
				label: "输入"
			},
			{
				key: "output",
				label: "输出"
			},
			{
				key: "cache",
				label: "缓存读"
			},
			{
				key: "cacheWrite",
				label: "缓存写"
			}
		];
		function formatRateInput(value) {
			const r = rateOf(value);
			return r === void 0 ? "" : String(r);
		}
		function parseDraftRate(raw) {
			const trimmed = raw.trim();
			if (!trimmed) return {
				valid: true,
				value: void 0
			};
			const n = Number(trimmed);
			if (!Number.isFinite(n) || n < 0) return {
				valid: false,
				value: void 0
			};
			return {
				valid: true,
				value: n
			};
		}
		function rowsFromEffectiveJson(jsonText, defaultModels) {
			let parsed;
			try {
				parsed = JSON.parse(jsonText);
			} catch {
				parsed = { models: defaultModels };
			}
			const models = parsed?.models && typeof parsed.models === "object" ? parsed.models : defaultModels;
			return Object.keys(models).sort((a, b) => {
				const aCustom = !(a in defaultModels);
				if (aCustom !== !(b in defaultModels)) return aCustom ? -1 : 1;
				return a.localeCompare(b);
			}).map((id) => {
				const row = models[id] ?? {};
				return {
					id,
					aliases: Array.isArray(row.aliases) ? row.aliases.filter((x) => typeof x === "string") : [],
					currency: typeof row.currency === "string" && row.currency.trim() ? row.currency.trim() : "USD",
					input: formatRateInput(row.input),
					output: formatRateInput(row.output),
					cache: formatRateInput(row.cache),
					cacheWrite: formatRateInput(row.cacheWrite),
					isCustom: !(id in defaultModels)
				};
			});
		}
		function sameAliasSet(a, b) {
			const left = [...new Set(a.map((x) => x.trim()).filter(Boolean))].sort();
			const right = [...new Set(b.map((x) => x.trim()).filter(Boolean))].sort();
			if (left.length !== right.length) return false;
			return left.every((value, i) => value === right[i]);
		}
		function defaultCurrencyOf(row) {
			return typeof row?.currency === "string" && row.currency.trim() ? row.currency.trim() : "USD";
		}
		function defaultAliasesOf(row) {
			return Array.isArray(row?.aliases) ? row.aliases.filter((x) => typeof x === "string") : [];
		}
		function isRowModified(row, defaultModels) {
			if (row.isCustom) return true;
			const base = defaultModels[row.id];
			if (!base) return true;
			if ((row.currency || "USD") !== defaultCurrencyOf(base)) return true;
			if (!sameAliasSet(row.aliases, defaultAliasesOf(base))) return true;
			return RATE_FIELDS.some(({ key }) => {
				const draft = parseDraftRate(row[key]);
				if (!draft.valid) return true;
				const baseRate = rateOf(base[key]);
				if (draft.value === void 0 && baseRate !== void 0) return false;
				return draft.value !== baseRate;
			});
		}
		function safeLocalStorage$2() {
			try {
				return globalThis.localStorage;
			} catch {
				return;
			}
		}
		function copyText(text) {
			if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
			return Promise.resolve(false);
		}
		function PricingEditor() {
			const uid = (0, react.useId)();
			const copy = costCopy("zh");
			const defaultTable = (0, react.useMemo)(() => defaultPricing(), []);
			const defaultModels = defaultTable.models;
			const [rawJson, setRawJson] = (0, react.useState)(() => effectivePricingText(safeLocalStorage$2()));
			const [rows, setRows] = (0, react.useState)(() => rowsFromEffectiveJson(effectivePricingText(safeLocalStorage$2()), defaultModels));
			const [query, setQuery] = (0, react.useState)("");
			const [onlyCustom, setOnlyCustom] = (0, react.useState)(false);
			const [newModelId, setNewModelId] = (0, react.useState)("");
			const [newModelError, setNewModelError] = (0, react.useState)("");
			const [tableError, setTableError] = (0, react.useState)("");
			const [tableSaved, setTableSaved] = (0, react.useState)(false);
			const [dirty, setDirty] = (0, react.useState)(false);
			const [jsonError, setJsonError] = (0, react.useState)("");
			const [jsonSaved, setJsonSaved] = (0, react.useState)(false);
			const [jsonCopied, setJsonCopied] = (0, react.useState)(false);
			const modifiedCount = (0, react.useMemo)(() => rows.filter((r) => isRowModified(r, defaultModels)).length, [rows, defaultModels]);
			const visibleRows = (0, react.useMemo)(() => {
				const q = query.trim().toLowerCase();
				return rows.filter((row) => {
					if (onlyCustom && !isRowModified(row, defaultModels)) return false;
					if (!q) return true;
					if (row.id.toLowerCase().includes(q)) return true;
					return row.aliases.some((a) => a.toLowerCase().includes(q));
				});
			}, [
				rows,
				query,
				onlyCustom,
				defaultModels
			]);
			const updateCell = (id, field, value) => {
				setRows((prev) => prev.map((row) => row.id === id ? {
					...row,
					[field]: value
				} : row));
				setDirty(true);
				setTableError("");
			};
			const resetRow = (id) => {
				const base = defaultModels[id];
				if (!base) setRows((prev) => prev.filter((row) => row.id !== id));
				else setRows((prev) => prev.map((row) => row.id === id ? {
					...row,
					aliases: defaultAliasesOf(base),
					currency: defaultCurrencyOf(base),
					input: formatRateInput(base.input),
					output: formatRateInput(base.output),
					cache: formatRateInput(base.cache),
					cacheWrite: formatRateInput(base.cacheWrite)
				} : row));
				setDirty(true);
				setTableError("");
			};
			const addCustomModel = () => {
				const id = newModelId.trim();
				if (!id) {
					setNewModelError("请输入模型 ID。");
					return;
				}
				if (rows.some((r) => r.id.toLowerCase() === id.toLowerCase())) {
					setNewModelError(`模型「${id}」已存在于列表中。`);
					return;
				}
				const created = {
					id,
					aliases: [],
					currency: "USD",
					input: "",
					output: "",
					cache: "",
					cacheWrite: "",
					isCustom: true
				};
				setRows((prev) => [created, ...prev]);
				setNewModelId("");
				setNewModelError("");
				setQuery("");
				setDirty(true);
			};
			const syncAfterPersist = (nextText) => {
				setRawJson(nextText);
				setRows(rowsFromEffectiveJson(nextText, defaultModels));
				setDirty(false);
				setTableError("");
				setJsonError("");
				window.dispatchEvent(new CustomEvent("watcher-pricing-settings"));
			};
			const handleTableSave = () => {
				const modelsPayload = {};
				for (const row of rows) {
					const parsedFields = {};
					let hasAnyRate = false;
					for (const { key, label } of RATE_FIELDS) {
						const res = parseDraftRate(row[key]);
						if (!res.valid) {
							setTableError(`模型「${row.id}」的${label}单价无效，请输入非负数字或留空。`);
							return;
						}
						if (res.value !== void 0) {
							parsedFields[key] = res.value;
							hasAnyRate = true;
						}
					}
					if (row.isCustom && !hasAnyRate) {
						setTableError(`自定义模型「${row.id}」请至少填写一项单价，或删除该行。`);
						return;
					}
					const entry = {
						currency: row.currency || "USD",
						...parsedFields
					};
					if (row.aliases.length > 0) entry.aliases = row.aliases;
					modelsPayload[row.id] = entry;
				}
				try {
					const nextText = persistPricingEditor(JSON.stringify({
						currency: defaultTable.currency ?? "USD",
						unit: defaultTable.unit ?? "per_1m_tokens",
						models: modelsPayload
					}, null, 2), safeLocalStorage$2());
					syncAfterPersist(nextText);
					setTableSaved(true);
					setTimeout(() => setTableSaved(false), 2e3);
				} catch {
					setTableError("保存价格表失败，请检查输入的数值格式。");
				}
			};
			const handleResetAll = () => {
				const nextText = clearPricingEditor(safeLocalStorage$2());
				syncAfterPersist(nextText);
			};
			const handleJsonSave = () => {
				try {
					const nextText = persistPricingEditor(rawJson, safeLocalStorage$2());
					syncAfterPersist(nextText);
					setJsonSaved(true);
					setTimeout(() => setJsonSaved(false), 2e3);
				} catch {
					setJsonError(copy.priceOverrideInvalid);
				}
			};
			const handleCopyJson = () => {
				copyText(rawJson).then((ok) => {
					if (!ok) return;
					setJsonCopied(true);
					setTimeout(() => setJsonCopied(false), 2e3);
				});
			};
			const searchId = `${uid}-pricing-search`;
			const onlyCustomId = `${uid}-pricing-custom-only`;
			const newModelInputId = `${uid}-pricing-new-model`;
			const rawJsonId = `${uid}-pricing-raw-json`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				"aria-label": copy.priceOverrideTitle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.vizHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tableTitleGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.vizTitle,
								children: copy.priceOverrideTitle
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.vizSub,
								children: "单位：USD / 1M Token。仅将改动项存本机；缺行或未填项按未知处理，不会按 $0 计费。"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.priceOverrideActions,
							children: [
								dirty ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Insights_module_css_default.dirtyBadge,
									children: "有未保存修改"
								}) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.settingsMiniSaveBtn,
									onClick: handleTableSave,
									children: tableSaved ? "已保存" : copy.priceOverrideSave
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.settingsResetBtn,
									onClick: handleResetAll,
									children: copy.priceOverrideReset
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.pricingToolbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.pricingFieldGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								htmlFor: searchId,
								className: Insights_module_css_default.pricingLabel,
								children: "搜索模型"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: searchId,
								type: "search",
								className: Insights_module_css_default.pricingSearchInput,
								placeholder: "按模型名或别名过滤",
								value: query,
								onChange: (e) => setQuery(e.target.value)
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							htmlFor: onlyCustomId,
							className: Insights_module_css_default.pricingCheckLabel,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: onlyCustomId,
								type: "checkbox",
								checked: onlyCustom,
								onChange: (e) => setOnlyCustom(e.target.checked)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								"仅看已自定义 (",
								modifiedCount,
								")"
							] })]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.pricingAddRow,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								htmlFor: newModelInputId,
								className: Insights_module_css_default.pricingLabel,
								children: "新增自定义模型"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: newModelInputId,
								type: "text",
								className: Insights_module_css_default.pricingSearchInput,
								placeholder: "输入模型 ID，如 provider/model-name",
								value: newModelId,
								onChange: (e) => {
									setNewModelId(e.target.value);
									setNewModelError("");
								},
								onKeyDown: (e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										addCustomModel();
									}
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.settingsResetBtn,
								onClick: addCustomModel,
								children: "添加行"
							}),
							newModelError ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.priceInlineError,
								children: newModelError
							}) : null
						]
					}),
					tableError ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Insights_module_css_default.priceOverrideError,
						role: "alert",
						children: tableError
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.pricingTableScroll,
						role: "region",
						"aria-label": "模型单价编辑表",
						tabIndex: 0,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: Insights_module_css_default.pricingTable,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									children: "模型 ID"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									className: Insights_module_css_default.numCol,
									children: "输入 ($/1M)"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									className: Insights_module_css_default.numCol,
									children: "输出 ($/1M)"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									className: Insights_module_css_default.numCol,
									children: "缓存读 ($/1M)"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									className: Insights_module_css_default.numCol,
									children: "缓存写 ($/1M)"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
									scope: "col",
									className: Insights_module_css_default.actionCol,
									children: "操作"
								})
							] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tbody", { children: [visibleRows.map((row) => {
								const modified = isRowModified(row, defaultModels);
								const base = defaultModels[row.id];
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", {
									className: modified ? Insights_module_css_default.pricingRowModified : void 0,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.pricingModelCell,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: Insights_module_css_default.pricingModelNameRow,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.pricingModelId,
													title: row.id,
													children: row.id
												}), row.isCustom ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.pricingBadgeNew,
													children: "新增"
												}) : modified ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.pricingBadgeMod,
													children: "已改"
												}) : null]
											})
										}),
										RATE_FIELDS.map(({ key, label }) => {
											const draft = parseDraftRate(row[key]);
											const baseHint = base && rateOf(base[key]) !== void 0 ? String(rateOf(base[key])) : "—";
											return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
												className: Insights_module_css_default.numCol,
												children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
													type: "text",
													inputMode: "decimal",
													className: `${Insights_module_css_default.pricingRateInput} ${!draft.valid ? Insights_module_css_default.pricingRateInvalid : ""}`,
													value: row[key],
													placeholder: baseHint,
													"aria-label": `${row.id} ${label}单价`,
													onChange: (e) => updateCell(row.id, key, e.target.value)
												})
											}, key);
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.actionCol,
											children: row.isCustom ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: Insights_module_css_default.pricingRowBtn,
												onClick: () => resetRow(row.id),
												children: "删除"
											}) : modified ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: Insights_module_css_default.pricingRowBtn,
												onClick: () => resetRow(row.id),
												children: "还原"
											}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.pricingRowDefault,
												children: "默认"
											})
										})
									]
								}, row.id);
							}), visibleRows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
								colSpan: 6,
								className: Insights_module_css_default.emptyCell,
								children: onlyCustom ? "当前暂无自定义价格项。" : "未匹配到对应模型。"
							}) }) : null] })]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: Insights_module_css_default.settingsDrawer,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", {
							className: Insights_module_css_default.settingsSummary,
							children: "导入 / 导出原始 JSON"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.settingsDrawerContent,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									className: Insights_module_css_default.priceOverrideHelp,
									children: [
										copy.priceOverrideHelp,
										" ",
										copy.priceOverridePath
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									htmlFor: rawJsonId,
									className: Insights_module_css_default.srOnly,
									children: "价格表原始 JSON"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									id: rawJsonId,
									className: Insights_module_css_default.priceOverrideInput,
									rows: 8,
									spellCheck: false,
									placeholder: copy.priceOverridePlaceholder,
									value: rawJson,
									onChange: (e) => {
										setRawJson(e.target.value);
										setJsonError("");
									}
								}),
								jsonError ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: Insights_module_css_default.priceOverrideError,
									role: "alert",
									children: jsonError
								}) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.priceOverrideActions,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: Insights_module_css_default.settingsMiniSaveBtn,
											onClick: handleJsonSave,
											children: jsonSaved ? "已保存" : "应用并保存 JSON"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: Insights_module_css_default.settingsResetBtn,
											onClick: handleCopyJson,
											children: jsonCopied ? "已复制" : "复制 JSON"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: Insights_module_css_default.settingsResetBtn,
											onClick: handleResetAll,
											children: copy.priceOverrideReset
										})
									]
								})
							]
						})]
					})
				]
			});
		}
		// \0dshx-css-module:./src/client/TimingPanel.module.css.mjs
		const css = ".RFjrEG_panelBox{box-sizing:border-box;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e2e8f0);width:100%;min-width:0;color:var(--dsw-alias-label-primary,#17181c);font-family:var(--dsw-font-family,system-ui, -apple-system, sans-serif);border-radius:8px;padding:10px 12px}.RFjrEG_headerRow{justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;display:flex}.RFjrEG_title{color:var(--dsw-alias-label-primary,#17181c);white-space:nowrap;font-size:12px;font-weight:600;line-height:18px}.RFjrEG_scopeBadge{color:var(--dsw-alias-label-tertiary,#747a86);white-space:nowrap;font-size:12px;line-height:18px}.RFjrEG_emptyState{color:var(--dsw-alias-label-tertiary,#747a86);padding:10px 0;font-size:12px;line-height:18px}.RFjrEG_rows{flex-direction:column;gap:2px;display:flex}.RFjrEG_rowItem{min-width:0}.RFjrEG_rowBtn{box-sizing:border-box;width:100%;min-height:28px;color:inherit;font:inherit;text-align:left;cursor:pointer;opacity:1;background:0 0;border:1px solid #0000;border-radius:6px;grid-template-columns:minmax(74px,84px) minmax(40px,1fr) auto;align-items:center;gap:8px;margin:0;padding:4px 6px;transition:background-color .12s,border-color .12s;display:grid}.RFjrEG_rowBtn:hover,.RFjrEG_rowBtn[data-active]{background:var(--dsw-alias-interactive-bg-hover,#0f172a0a)}.RFjrEG_rowBtn[aria-pressed=true]{border-color:var(--dsw-alias-border-l2,#e2e8f0)}.RFjrEG_rowBtn:focus-visible{outline:2px solid var(--dsw-static-deepseek-450,#4d6bfe);outline-offset:1px;background:var(--dsw-alias-interactive-bg-hover,#0f172a0a)}.RFjrEG_rowLabel{color:var(--dsw-alias-label-primary,#17181c);white-space:nowrap;font-size:12px;font-weight:500;line-height:18px}.RFjrEG_barTrack{background:#e9edf5;border-radius:4px;width:100%;height:8px;display:block;overflow:hidden}.RFjrEG_barFill{background:#4d6bfe;border-radius:4px;min-width:2px;height:8px;transition:background-color .12s;display:block}.RFjrEG_rowBtn:hover .RFjrEG_barFill,.RFjrEG_rowBtn:focus-visible .RFjrEG_barFill,.RFjrEG_rowBtn[data-active] .RFjrEG_barFill{background:#304fc4;height:8px}.RFjrEG_rowValue{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#17181c);text-align:right;white-space:nowrap;font-size:12px;font-weight:600;line-height:18px}.RFjrEG_detailBox{box-sizing:border-box;border-top:1px solid var(--dsw-alias-border-l2,#e2e8f0);overscroll-behavior:contain;height:48px;color:var(--dsw-alias-label-secondary,#5f636d);flex-wrap:wrap;align-content:flex-start;align-items:baseline;gap:2px 8px;margin-top:8px;padding-top:8px;font-size:12px;line-height:1.5;display:flex;overflow-y:auto}.RFjrEG_detailLabel{color:var(--dsw-alias-label-primary,#17181c);white-space:nowrap;font-weight:600}.RFjrEG_detailText{min-width:0;color:var(--dsw-alias-label-secondary,#5f636d)}.RFjrEG_detailHint{color:var(--dsw-alias-label-tertiary,#747a86)}.RFjrEG_footerRow{border-top:1px solid var(--dsw-alias-border-l2,#e2e8f0);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px 10px;margin-top:8px;padding-top:8px;font-size:12px;line-height:1.4;display:flex}.RFjrEG_overlapNote{color:var(--dsw-alias-label-tertiary,#747a86)}.RFjrEG_statusText{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}.RFjrEG_statusOk{color:var(--dsw-alias-state-success-primary,var(--dsw-static-green-500,#15803d))}.RFjrEG_statusWarn{color:var(--dsw-alias-state-warn-primary,#b45309)}.RFjrEG_statusError{color:var(--dsw-alias-state-error-primary,#b91c1c)}@media (prefers-reduced-motion:reduce){.RFjrEG_rowBtn,.RFjrEG_barFill{transition:none}}";
		const tagId = "dsh-watcher/TimingPanel.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-watcher";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var TimingPanel_module_css_default = {
			"barFill": "RFjrEG_barFill",
			"barTrack": "RFjrEG_barTrack",
			"detailBox": "RFjrEG_detailBox",
			"detailHint": "RFjrEG_detailHint",
			"detailLabel": "RFjrEG_detailLabel",
			"detailText": "RFjrEG_detailText",
			"emptyState": "RFjrEG_emptyState",
			"footerRow": "RFjrEG_footerRow",
			"headerRow": "RFjrEG_headerRow",
			"overlapNote": "RFjrEG_overlapNote",
			"panelBox": "RFjrEG_panelBox",
			"rowBtn": "RFjrEG_rowBtn",
			"rowItem": "RFjrEG_rowItem",
			"rowLabel": "RFjrEG_rowLabel",
			"rows": "RFjrEG_rows",
			"rowValue": "RFjrEG_rowValue",
			"scopeBadge": "RFjrEG_scopeBadge",
			"statusError": "RFjrEG_statusError",
			"statusOk": "RFjrEG_statusOk",
			"statusText": "RFjrEG_statusText",
			"statusWarn": "RFjrEG_statusWarn",
			"title": "RFjrEG_title"
		};
		// src/client/TimingPanel.tsx
		const numberFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
		const fmtNum = (n) => numberFormat.format(n);
		/** 将毫秒值安全归整为非负有限数。 */
		function safeMs(value) {
			return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
		}
		/** 将计数值安全归整为非负整数。 */
		function safeCount(value) {
			return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
		}
		/** 格式化独立耗时读数，避免 59.95 秒四舍五入显示为 60.0 秒。 */
		function formatDuration$1(ms) {
			const safe = safeMs(ms);
			if (safe < 1e3) return `${Math.round(safe)} ms`;
			const tenths = Math.round(safe / 100) / 10;
			if (tenths < 60) return `${tenths.toFixed(1)} 秒`;
			const totalSeconds = Math.round(safe / 1e3);
			const minutes = Math.floor(totalSeconds / 60);
			const seconds = totalSeconds % 60;
			if (minutes >= 60) {
				const hours = Math.floor(minutes / 60);
				const remainMinutes = minutes % 60;
				return remainMinutes > 0 ? `${hours} 小时 ${remainMinutes} 分` : `${hours} 小时`;
			}
			return `${minutes} 分 ${seconds} 秒`;
		}
		/** 按当前可见项的最大耗时构造独立对比行，各项互不叠加求和。 */
		function buildMetricRows(stats) {
			const firstMs = safeMs(stats.firstMs);
			const reasoningMs = safeMs(stats.reasoningMs);
			const modelMs = safeMs(stats.modelMs);
			const toolMs = safeMs(stats.toolMs);
			const bashMs = safeMs(stats.bashMs);
			const otherToolsMs = Math.max(0, toolMs - bashMs);
			const firstSamples = safeCount(stats.firstSamples);
			const calls = safeCount(stats.calls);
			const timedCalls = safeCount(stats.timedCalls);
			const retries = safeCount(stats.retries);
			const reasoningTokens = safeCount(stats.reasoning);
			const reasoningReported = safeCount(stats.reasoningReports) > 0 || reasoningTokens > 0;
			const firstDetail = firstSamples > 1 ? `共 ${fmtNum(firstSamples)} 次采样，均值 ${formatDuration$1(firstMs / firstSamples)}；包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。` : firstSamples === 1 ? "共 1 次采样；包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。" : "包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。";
			const reasoningDetail = reasoningReported ? `可见推理流累计耗时；厂商上报推理 ${fmtNum(reasoningTokens)} Token。` : "可见推理流累计耗时；推理 Token 未上报。";
			const modelDetail = retries > 0 ? `已结算模型请求累计耗时；共 ${fmtNum(calls)} 次调用，计时 ${fmtNum(timedCalls)} 次，含 ${fmtNum(retries)} 次重试。` : `已结算模型请求累计耗时；共 ${fmtNum(calls)} 次调用，计时 ${fmtNum(timedCalls)} 次。`;
			const rawRows = [
				{
					key: "first",
					label: "首响应等待",
					ms: firstMs,
					detail: firstDetail
				},
				{
					key: "reasoning",
					label: "可见推理",
					ms: reasoningMs,
					detail: reasoningDetail
				},
				{
					key: "model",
					label: "模型总请求",
					ms: modelMs,
					detail: modelDetail
				},
				{
					key: "bash",
					label: "终端 Bash",
					ms: bashMs,
					detail: "终端命令累计耗时；并行工具调用之间可重叠，不反映单次命令均值或退出状态。"
				},
				{
					key: "otherTools",
					label: "其他工具",
					ms: otherToolsMs,
					detail: "非 Bash 工具累计耗时；并行工具调用之间可重叠，不按全部工具总数计算均值。"
				}
			].filter((row) => row.ms > 0);
			const maxMs = rawRows.reduce((max, row) => Math.max(max, row.ms), 0);
			return rawRows.map((row) => ({
				...row,
				widthPct: maxMs > 0 ? Number((row.ms / maxMs * 100).toFixed(2)) : 0
			}));
		}
		/** 客观汇总工具报错与模型重试状态，绝不吞掉零报错下的重试次数。 */
		function buildStatus(stats) {
			const toolErrors = safeCount(stats.toolErrors);
			const retries = safeCount(stats.retries);
			if (toolErrors > 0 && retries > 0) return {
				text: `${fmtNum(toolErrors)} 次工具报错 · ${fmtNum(retries)} 次重试`,
				tone: "error"
			};
			if (toolErrors > 0) return {
				text: `${fmtNum(toolErrors)} 次工具报错 · 0 重试`,
				tone: "error"
			};
			if (retries > 0) return {
				text: `0 报错 · ${fmtNum(retries)} 次重试`,
				tone: "warn"
			};
			return {
				text: "0 报错 · 0 重试",
				tone: "ok"
			};
		}
		function TimingPanel({ stats, scope }) {
			const detailId = (0, react.useId)();
			const [selectedKey, setSelectedKey] = (0, react.useState)(null);
			const [hoveredKey, setHoveredKey] = (0, react.useState)(null);
			const [focusedKey, setFocusedKey] = (0, react.useState)(null);
			const rows = buildMetricRows(stats);
			const status = buildStatus(stats);
			const scopeLabel = scope === "turn" ? "本轮" : "全会话";
			const candidateKey = hoveredKey ?? focusedKey ?? selectedKey;
			const activeRow = candidateKey === null ? null : rows.find((row) => row.key === candidateKey) ?? null;
			const handleRowClick = (key) => {
				const next = selectedKey === key ? null : key;
				setSelectedKey(next);
				if (next === null) setFocusedKey((prev) => prev === key ? null : prev);
			};
			const statusClass = status.tone === "error" ? TimingPanel_module_css_default.statusError : status.tone === "warn" ? TimingPanel_module_css_default.statusWarn : TimingPanel_module_css_default.statusOk;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: TimingPanel_module_css_default.panelBox,
				role: "region",
				"aria-label": `${scopeLabel}耗时对比`,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: TimingPanel_module_css_default.headerRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.title,
							children: "耗时对比"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.scopeBadge,
							children: scopeLabel
						})]
					}),
					rows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: TimingPanel_module_css_default.emptyState,
						children: "暂无耗时记录"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: TimingPanel_module_css_default.rows,
						role: "list",
						"aria-label": "独立耗时对比项",
						children: rows.map((row) => {
							const isPinned = selectedKey === row.key;
							const isActive = activeRow?.key === row.key;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: TimingPanel_module_css_default.rowItem,
								role: "listitem",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: TimingPanel_module_css_default.rowBtn,
									"data-metric": row.key,
									"data-active": isActive ? "" : void 0,
									"aria-pressed": isPinned,
									"aria-describedby": isActive ? detailId : void 0,
									onClick: () => handleRowClick(row.key),
									onMouseEnter: () => setHoveredKey(row.key),
									onMouseLeave: () => setHoveredKey((prev) => prev === row.key ? null : prev),
									onFocus: () => setFocusedKey(row.key),
									onBlur: () => setFocusedKey((prev) => prev === row.key ? null : prev),
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: TimingPanel_module_css_default.rowLabel,
											children: row.label
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: TimingPanel_module_css_default.barTrack,
											"aria-hidden": "true",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: TimingPanel_module_css_default.barFill,
												style: { width: `${row.widthPct}%` }
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: TimingPanel_module_css_default.rowValue,
											children: formatDuration$1(row.ms)
										})
									]
								})
							}, row.key);
						})
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						id: detailId,
						className: TimingPanel_module_css_default.detailBox,
						"aria-live": "polite",
						children: activeRow ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.detailLabel,
							children: activeRow.label
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.detailText,
							children: activeRow.detail
						})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.detailHint,
							children: "点击、聚焦或悬停任一行查看计时口径说明。"
						})
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: TimingPanel_module_css_default.footerRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: TimingPanel_module_css_default.overlapNote,
							children: "各项耗时可并行重叠，不直接相加"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `${TimingPanel_module_css_default.statusText} ${statusClass}`,
							"data-status": status.tone,
							children: status.text
						})]
					})
				]
			});
		}
		// src/log.ts
		const SECRET = /((?:token|key|secret|password|authorization|bearer)[^\s:=]{0,24}[:=]\s*)[^\s&]+/gi;
		const QUERY_SECRET = /([?&](?:token|key|secret|password|auth)=)[^&#\s]+/gi;
		function redact(value) {
			return (value instanceof Error ? value.stack || value.message : String(value)).replace(SECRET, "$1[redacted]").replace(QUERY_SECRET, "$1[redacted]");
		}
		function logDebug(message) {
			console.debug(redact(message));
		}
		function logError(error) {
			console.error(redact(error));
		}
		// src/client/Insights.tsx
		function estimateMetaNote(result) {
			return [formatEstimateNote(result, "zh"), result?.approximate ? "含历史桶按 Token 比例近似估算" : ""].filter(Boolean).join(" · ");
		}
		const STORAGE = "dsh-watcher:insights-display:v1";
		const HUD_EXPANDED_KEY = "dsh-watcher:hud-expanded";
		const COST_COPY = costCopy("zh");
		const SORT_BTN_ARIA = { "aria-description": "可点击排序" };
		const SETTINGS_TABS = [
			{
				key: "overview",
				label: "概览与趋势"
			},
			{
				key: "details",
				label: "消耗明细"
			},
			{
				key: "config",
				label: "配置与价格表"
			}
		];
		const RANGE_OPTIONS = [
			{
				key: "1",
				label: "今天"
			},
			{
				key: "7",
				label: "近 7 天"
			},
			{
				key: "30",
				label: "近 30 天"
			},
			{
				key: "180",
				label: "近 6 个月"
			},
			{
				key: "all",
				label: "全部"
			}
		];
		function safeLocalStorage$1() {
			try {
				return globalThis.localStorage;
			} catch {
				return;
			}
		}
		function readLimits() {
			try {
				return limitsOf(JSON.parse(safeLocalStorage$1()?.getItem(STORAGE) ?? "{}"));
			} catch {
				return { ...DEFAULT_LIMITS };
			}
		}
		function useLimits() {
			const [limits, setLimits] = (0, react.useState)(readLimits);
			(0, react.useEffect)(() => {
				const update = () => setLimits(readLimits());
				window.addEventListener("watcher-insights-settings", update);
				return () => window.removeEventListener("watcher-insights-settings", update);
			}, []);
			return limits;
		}
		function usePricingTable() {
			const [table, setTable] = (0, react.useState)(() => mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage$1())));
			(0, react.useEffect)(() => {
				const update = () => setTable(mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage$1())));
				window.addEventListener("watcher-pricing-settings", update);
				return () => window.removeEventListener("watcher-pricing-settings", update);
			}, []);
			return table;
		}
		const SURFACE_BUCKETS$1 = [
			{
				key: "system",
				label: "系统",
				color: "#8b5cf6"
			},
			{
				key: "tools",
				label: "工具",
				color: "#0ea5e9"
			},
			{
				key: "memory",
				label: "记忆",
				color: "#f59e0b"
			},
			{
				key: "files",
				label: "文件",
				color: "#22c55e"
			},
			{
				key: "results",
				label: "工具结果",
				color: "#ec4899"
			},
			{
				key: "conversation",
				label: "对话",
				color: "#6366f1"
			}
		];
		function SurfaceBar({ surface }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: Insights_module_css_default.compBar,
				role: "img",
				"aria-label": "提示词构成",
				children: SURFACE_BUCKETS$1.filter((b) => surface[b.key] > 0).map((b) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
					style: {
						flexGrow: surface[b.key],
						background: b.color
					},
					title: `${b.label} ~${fmtCompact(surface[b.key])}`
				}, b.key))
			});
		}
		function effortLabel(effort) {
			if (!effort) return "";
			return {
				high: "高",
				medium: "中",
				low: "低"
			}[effort.toLowerCase()] ?? effort;
		}
		const TOOLTIP_MARGIN = 8;
		const TOOLTIP_GAP = 12;
		/** 图表悬浮卡片：通过 Portal 挂载到 body，按视口坐标定位避免被面板裁剪。 */
		function ChartTooltip({ anchor, children }) {
			const cardRef = (0, react.useRef)(null);
			(0, react.useLayoutEffect)(() => {
				const card = cardRef.current;
				if (card === null || anchor === null) return;
				const place = () => {
					const rect = anchor.el.getBoundingClientRect();
					const width = card.offsetWidth;
					const height = card.offsetHeight;
					const viewportWidth = document.documentElement.clientWidth;
					const viewportHeight = document.documentElement.clientHeight;
					const pointX = rect.left + rect.width * anchor.ratioX;
					const pointY = rect.top + rect.height * anchor.ratioY;
					const left = Math.min(Math.max(pointX - width / 2, TOOLTIP_MARGIN), Math.max(TOOLTIP_MARGIN, viewportWidth - width - TOOLTIP_MARGIN));
					const above = pointY - height - TOOLTIP_GAP;
					const below = pointY + TOOLTIP_GAP;
					const fitsAbove = above >= TOOLTIP_MARGIN;
					const fitsBelow = below + height <= viewportHeight - TOOLTIP_MARGIN;
					const preferred = anchor.side === "above" ? above : below;
					const flipped = anchor.side === "above" ? below : above;
					const chosen = anchor.side === "above" ? fitsAbove ? preferred : flipped : fitsBelow ? preferred : flipped;
					const top = Math.min(Math.max(chosen, TOOLTIP_MARGIN), Math.max(TOOLTIP_MARGIN, viewportHeight - height - TOOLTIP_MARGIN));
					card.style.left = `${Math.round(left)}px`;
					card.style.top = `${Math.round(top)}px`;
					card.style.visibility = "visible";
				};
				place();
				window.addEventListener("scroll", place, true);
				window.addEventListener("resize", place);
				return () => {
					window.removeEventListener("scroll", place, true);
					window.removeEventListener("resize", place);
				};
			}, [anchor]);
			if (anchor === null) return null;
			return (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				ref: cardRef,
				className: `${Insights_module_css_default.chartTooltipBox} ${Insights_module_css_default.chartTooltipPortal}`,
				children
			}), document.body);
		}
		function DayTooltipContent({ dateKey, badge, total, sessions, segments, emptyLabel }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Insights_module_css_default.chartTooltipDate,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: dateKey }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Insights_module_css_default.chartTooltipDateBadge,
						children: badge
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Insights_module_css_default.chartTooltipTotal,
					children: total > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						fmtCompact(total),
						" ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Insights_module_css_default.chartTooltipUnit,
							children: "Token"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: Insights_module_css_default.chartTooltipSessions,
							children: [
								"· ",
								sessions,
								" 个会话"
							]
						})
					] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Insights_module_css_default.chartTooltipEmpty,
						children: emptyLabel ?? "当日无记录"
					})
				}),
				segments.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { className: Insights_module_css_default.chartTooltipDivider }) : null,
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Insights_module_css_default.chartTooltipModelList,
					children: segments.map((seg) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.chartTooltipModelRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.chartTooltipModelLeft,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
								className: Insights_module_css_default.chartTooltipModelDot,
								style: { background: seg.color }
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.chartTooltipModelName,
								title: seg.model,
								children: seg.model
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: Insights_module_css_default.chartTooltipModelRight,
							children: [
								fmtCompact(seg.tokens),
								" (",
								seg.pct,
								"%)"
							]
						})]
					}, seg.key ?? seg.model))
				})
			] });
		}
		function CopyIdButton({ sessionId }) {
			const [copied, setCopied] = (0, react.useState)(false);
			const handleCopy = () => {
				if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) navigator.clipboard.writeText(sessionId).then(() => {
					setCopied(true);
					setTimeout(() => setCopied(false), 1800);
				}).catch(() => {});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: Insights_module_css_default.copyIdBtn,
				onClick: handleCopy,
				"aria-label": `复制会话 ID ${sessionId}`,
				children: copied ? "已复制" : "复制 ID"
			});
		}
		/** 界面 1b：会话内嵌遥测 HUD（默认紧凑 2 行常驻条，可展开耗时与提示词构成明细）。 */
		function SessionInsights({ value, reading, now, running, waiting, onEvidence }) {
			const limits = useLimits();
			const pricing = usePricingTable();
			const [scope, setScope] = (0, react.useState)("turn");
			const [modelFilter, setModelFilter] = (0, react.useState)("all");
			const [detailsOpen, setDetailsOpen] = (0, react.useState)(() => {
				try {
					return globalThis.localStorage?.getItem(HUD_EXPANDED_KEY) === "1";
				} catch {
					return false;
				}
			});
			if (!value) return null;
			const toggleDetails = () => {
				setDetailsOpen((open) => {
					const next = !open;
					try {
						globalThis.localStorage?.setItem(HUD_EXPANDED_KEY, next ? "1" : "0");
					} catch {}
					return next;
				});
			};
			const isMultiModel = (value.models?.length ?? 0) > 1;
			const selectedModel = scope === "session" && modelFilter !== "all" && value.models[modelFilter] ? value.models[modelFilter] : void 0;
			const stats = scope === "turn" && value.turn ? value.turn.stats : selectedModel ?? value.totals;
			const alerts = alertsOf(value, now, {
				running,
				waiting,
				limits
			});
			const currentRoute = value.turn?.route ?? (value.models && value.models.length > 0 ? value.models[0] : void 0);
			const displayRoute = scope === "session" && selectedModel ? selectedModel : currentRoute;
			const totalIn = (stats.input ?? 0) + (stats.cacheRead ?? 0);
			const cachePct = totalIn > 0 ? Math.round((stats.cacheRead ?? 0) / totalIn * 100) : 0;
			const cacheKnown = (stats.cacheReports ?? 0) > 0;
			const estimate = estimateFromInsights(value, stats, scope, selectedModel, currentRoute, pricing);
			const costText = formatEstimate(estimate, "zh");
			const costNote = formatEstimateNote(estimate, "zh");
			const costTitle = [
				`${COST_COPY.estimatedCost}: ${costText}`,
				costNote,
				COST_COPY.estimateNotBill
			].filter(Boolean).join(" · ");
			const ctx = value.context ?? void 0;
			const surface = ctx?.surface;
			const level = reading ?? (ctx === void 0 ? null : {
				tokens: ctx.projected,
				window: ctx.window,
				exact: false,
				source: "estimate",
				partial: ctx.surface.partial
			});
			const ctxPct = level?.window ? Math.min(100, Math.round(level.tokens / level.window * 100)) : null;
			const hostSurface = level?.source === "host";
			const levelMark = level?.exact === true ? "●" : "○";
			const levelTitle = level === null ? "" : level.source === "host" ? level.exact ? "上下文水面：宿主上下文指示的同一数值，最近一发请求的厂商上报提示词 ●" : "上下文水面：宿主上下文指示的同一数值，厂商上报的最近一发提示词加上之后增减部分（如压缩）的估算 ○" : `上下文水面：按内容长度估算 ○，宿主上下文指示不可读时使用${level.partial ? "；部分历史未载入，数值可能不准" : ""}`;
			const surfaceTotal = Math.max(1, surface?.total ?? 0);
			const compHint = (() => {
				if (surface === void 0) return null;
				if (surface.partial) return "部分历史未载入，构成可能不准";
				const share = (k) => surface[k] / surfaceTotal;
				if (share("memory") > .25 && surface.memory > 2e4) return `记忆类内容占 ${Math.round(share("memory") * 100)}% — MEMORY.md / AGENTS.md 偏大，可考虑精简`;
				if (share("tools") > .3 && surface.tools > 2e4) return `工具清单占 ${Math.round(share("tools") * 100)}% — 启用插件或工具较多时会推高每发成本`;
				if (share("results") > .4 && surface.results > 3e4) return `工具结果占 ${Math.round(share("results") * 100)}% — 长输出可落盘后再引用`;
				return null;
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.hudBox,
				"aria-label": "会话遥测概览",
				"data-expanded": detailsOpen ? "" : void 0,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.hudTop,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.hudTopLeft,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.scopeGroup,
								role: "group",
								"aria-label": "统计范围切换",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.scopeBtn,
									"aria-pressed": scope === "turn",
									"data-active": scope === "turn" ? "" : void 0,
									onClick: () => {
										setScope("turn");
										setModelFilter("all");
									},
									children: "本轮"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.scopeBtn,
									"aria-pressed": scope === "session",
									"data-active": scope === "session" ? "" : void 0,
									onClick: () => setScope("session"),
									children: "全会话"
								})]
							}), displayRoute?.model ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.currentModelTag,
								title: routeLabel(displayRoute),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
									className: Insights_module_css_default.modelTagText,
									children: routeLabel(displayRoute)
								}), displayRoute.effort ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.effortTag,
									children: ["思考 ", effortLabel(displayRoute.effort)]
								}) : null]
							}) : null]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.hudTopRight,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.tokenStat,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmtCompact(stats.tokens ?? 0) }), " Token"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.costStat,
									title: costTitle,
									"aria-label": `${COST_COPY.estimatedCost}: ${costText}`,
									children: [
										COST_COPY.estimatedCost,
										" ",
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: costText })
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: Insights_module_css_default.detailsToggleBtn,
									"aria-expanded": detailsOpen,
									onClick: toggleDetails,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "明细" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.collapseChevron,
										"aria-hidden": "true",
										children: "▾"
									})]
								})
							]
						})]
					}),
					level !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.ctxRow,
						title: `${levelTitle}。● 为厂商或日志精确值，○ 为估算`,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.ctxLabel,
								children: "水面"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.ctxGauge,
								"aria-hidden": "true",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
									style: { width: `${ctxPct ?? 0}%` },
									"data-hot": ctxPct !== null && ctxPct >= 85 ? "" : void 0
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.ctxNums,
								children: [ctxPct === null ? "—" : `${ctxPct}%`, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", { children: [
									" · ",
									fmtCompact(level.tokens),
									level.window ? ` / ${fmtCompact(level.window)}` : "",
									" ",
									levelMark
								] })]
							}),
							totalIn > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.ctxCache,
								title: cacheKnown ? "已上报前缀缓存命中率" : "厂商未上报缓存桶，命中率未知",
								children: cacheKnown ? `缓存 ${cachePct}%` : "缓存 未上报"
							}) : null,
							level.partial ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.ctxPartial,
								children: "· 部分历史未载入"
							}) : null
						]
					}) : null,
					alerts.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.alertSection,
						"aria-live": "polite",
						children: alerts.map((a) => {
							const isRepeat = a.kind === "repeated-failure" || a.id.startsWith("repeat");
							const isSilence = a.id === "silence";
							const isReason = a.id === "reasoning-span";
							const tag = isRepeat ? "连续报错" : isSilence ? "等待模型输出" : isReason ? "可见推理较长" : "异常";
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${Insights_module_css_default.alertCard} ${isRepeat ? Insights_module_css_default.alertCardDanger : Insights_module_css_default.alertCardWarn}`,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.alertLeft,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `${Insights_module_css_default.alertTag} ${isRepeat ? Insights_module_css_default.tagDanger : Insights_module_css_default.tagWarn}`,
										children: tag
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.alertTexts,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
											className: Insights_module_css_default.alertMainText,
											children: a.title
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Insights_module_css_default.alertSubText,
											children: a.detail
										})]
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.alertActionBtn,
									onClick: () => onEvidence(a),
									children: "定位现场"
								})]
							}, a.id);
						})
					}) : null,
					detailsOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.hudDetails,
						children: [scope === "session" && isMultiModel ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.modelTabBar,
							role: "group",
							"aria-label": "多模型筛选",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: Insights_module_css_default.modelTabBtn,
								"aria-pressed": modelFilter === "all",
								"data-active": modelFilter === "all" ? "" : void 0,
								onClick: () => setModelFilter("all"),
								children: [
									"全部模型汇总 (",
									value.models.length,
									")"
								]
							}), value.models.map((m, idx) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: Insights_module_css_default.modelTabBtn,
								"aria-pressed": modelFilter === idx,
								"data-active": modelFilter === idx ? "" : void 0,
								onClick: () => setModelFilter(idx),
								title: routeLabel(m),
								children: [
									routeLabel(m),
									" (",
									m.calls,
									"次)"
								]
							}, `${routeLabel(m)}-${idx}`))]
						}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.hudBody,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TimingPanel, {
								stats,
								scope
							}), ctx === void 0 || surface === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.compBlock,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.compHead,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Insights_module_css_default.compTitle,
											children: "提示词里装着什么"
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Insights_module_css_default.compNote,
											children: hostSurface ? `Harness 会话水面的比例，不含会话外压缩${surface.partial ? " · 可能不准" : ""}` : `~按内容长度估算${surface.partial ? " · 部分历史未载入，可能不准" : ""}`
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SurfaceBar, { surface }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Insights_module_css_default.compLegend,
										children: SURFACE_BUCKETS$1.map((b) => {
											const v = surface[b.key];
											if (v <= 0) return null;
											const amount = hostSurface ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmtCompact(v) });
											return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Insights_module_css_default.compItem,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
														style: { background: b.color },
														"aria-hidden": "true"
													}),
													b.label,
													" ",
													amount,
													" ",
													Math.round(v / surfaceTotal * 100),
													"%"
												]
											}, b.key);
										})
									}),
									compHint === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Insights_module_css_default.compHint,
										children: compHint
									})
								]
							})]
						})]
					}) : null
				]
			});
		}
		const MODEL_COLUMNS = [
			{
				key: "model",
				label: "模型",
				align: "left",
				defaultDir: "asc"
			},
			{
				key: "calls",
				label: "调用数",
				align: "right",
				defaultDir: "desc"
			},
			{
				key: "tokens",
				label: "Token",
				align: "right",
				defaultDir: "desc"
			},
			{
				key: "cost",
				label: "估算费用",
				align: "right",
				defaultDir: "desc"
			},
			{
				key: "costShare",
				label: "费用占比",
				align: "right",
				defaultDir: "desc"
			},
			{
				key: "avgFirstMs",
				label: "平均首响应",
				align: "right",
				defaultDir: "asc"
			},
			{
				key: "cacheHitPct",
				label: "缓存命中",
				align: "right",
				defaultDir: "desc"
			},
			{
				key: "reasoningPct",
				label: "推理占比",
				align: "right",
				defaultDir: "desc"
			}
		];
		function ModelComparisonTable({ rows }) {
			const titleId = (0, react.useId)();
			const [sortKey, setSortKey] = (0, react.useState)("cost");
			const [sortDir, setSortDir] = (0, react.useState)("desc");
			const [announcement, setAnnouncement] = (0, react.useState)("");
			const sorted = (0, react.useMemo)(() => sortModelRows(rows, sortKey, sortDir), [
				rows,
				sortKey,
				sortDir
			]);
			const handleSort = (col) => {
				const nextDir = sortKey === col.key ? sortDir === "asc" ? "desc" : "asc" : col.defaultDir;
				setSortKey(col.key);
				setSortDir(nextDir);
				setAnnouncement(`模型对比表已按${col.label}${nextDir === "asc" ? "升序" : "降序"}排列`);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.vizHead,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tableTitleGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								id: titleId,
								className: Insights_module_css_default.vizTitle,
								children: "模型对比"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.vizSub,
								children: [
									"共 ",
									rows.length,
									" 个模型 · 点击列标题切换排序，未标价或未上报项固定排在末尾"
								]
							})]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.srOnly,
						role: "status",
						children: announcement
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.tableScrollRegion,
						role: "region",
						"aria-labelledby": titleId,
						tabIndex: 0,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: Insights_module_css_default.modelTable,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("caption", {
									className: Insights_module_css_default.srOnly,
									children: "模型调用量、估算费用、首响应延迟、缓存命中与推理占比对比表"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: MODEL_COLUMNS.map((col) => {
									const isCurrent = sortKey === col.key;
									const arrow = isCurrent ? sortDir === "asc" ? "↑" : "↓" : "·";
									return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
										scope: "col",
										className: col.align === "right" ? Insights_module_css_default.numCol : void 0,
										"aria-sort": isCurrent ? sortDir === "asc" ? "ascending" : "descending" : void 0,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: `${Insights_module_css_default.thSortBtn} ${col.align === "right" ? Insights_module_css_default.thSortBtnRight : ""}`,
											...SORT_BTN_ARIA,
											onClick: () => handleSort(col),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: col.label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: `${Insights_module_css_default.sortArrow} ${isCurrent ? Insights_module_css_default.sortArrowActive : ""}`,
												"aria-hidden": "true",
												children: arrow
											})]
										})
									}, col.key);
								}) }) }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tbody", { children: [sorted.map((row) => {
									const costText = formatEstimate(row.cost, "zh");
									const costNote = estimateMetaNote(row.cost);
									const shareText = row.costSharePct === null ? "—" : row.costSharePct < .1 && row.costSharePct > 0 ? "<0.1%" : `${row.costSharePct.toFixed(1)}%`;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.modelNameCell,
											title: row.model,
											children: row.model
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: fmt(row.calls)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: fmtCompact(row.tokens)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", {
											className: Insights_module_css_default.numCol,
											title: costNote || void 0,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: costText }), costNote ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("em", {
												className: Insights_module_css_default.partialMark,
												children: "*"
											}) : null]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: shareText
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: row.avgFirstMs === null ? "—" : `${(row.avgFirstMs / 1e3).toFixed(2)} 秒`
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: row.cacheHitPct === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.mutedCell,
												children: "未上报"
											}) : `${row.cacheHitPct}%`
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: Insights_module_css_default.numCol,
											children: row.reasoningPct === null ? "—" : `${row.reasoningPct}%`
										})
									] }, row.key);
								}), sorted.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									colSpan: 8,
									className: Insights_module_css_default.emptyCell,
									children: "当前时间范围内暂无模型调用记录。"
								}) }) : null] })
							]
						})
					})
				]
			});
		}
		function ReliabilityToolBar({ analytics }) {
			const [faultOpen, setFaultOpen] = (0, react.useState)(false);
			const { reliability, totalBashMs, totalFileMs, totalTools, errorSessions } = analytics;
			const pillClass = reliability.status === "error" ? Insights_module_css_default.reliabilityError : reliability.status === "warn" ? Insights_module_css_default.reliabilityWarn : Insights_module_css_default.reliabilityOk;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				"aria-label": "异常与本地工具摘要",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Insights_module_css_default.reliabilityBar,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.reliabilityLeft,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `${Insights_module_css_default.reliabilityPill} ${pillClass}`,
								children: reliability.label
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.toolMetricItem,
								children: ["Bash 累计 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmtDuration(totalBashMs) })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.toolMetricItem,
								children: ["其他工具 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmtDuration(totalFileMs) })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.toolMetricMeta,
								children: [
									"共 ",
									fmt(totalTools),
									" 次本地调用（与模型耗时分开计）"
								]
							})
						]
					}), errorSessions.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: Insights_module_css_default.faultToggleBtn,
						"aria-expanded": faultOpen,
						onClick: () => setFaultOpen((o) => !o),
						children: faultOpen ? "收起故障会话" : `排查故障会话 (${errorSessions.length})`
					}) : null]
				}), faultOpen && errorSessions.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Insights_module_css_default.faultList,
					children: errorSessions.map((s) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.faultRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.faultIdentity,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.faultTitle,
								title: s.title ? `${s.title} (${s.sessionId})` : s.sessionId,
								children: [s.title ? `${s.title} · ` : "", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
									className: Insights_module_css_default.sessionIdCode,
									children: s.shortId
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.faultModel,
								title: s.primaryModel,
								children: s.primaryModel
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.faultRight,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: s.toolErrors > 0 ? Insights_module_css_default.statusBad : Insights_module_css_default.statusOk,
									children: [s.toolErrors, " 次报错"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: s.retries > 0 ? Insights_module_css_default.statusWarn : Insights_module_css_default.statusOk,
									children: [s.retries, " 次重试"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyIdButton, { sessionId: s.sessionId })
							]
						})]
					}, s.sessionId))
				}) : null]
			});
		}
		function ModelShareChart({ costDonut, tokenDonut }) {
			const [metric, setMetric] = (0, react.useState)("cost");
			const [hoveredIdx, setHoveredIdx] = (0, react.useState)(null);
			const donut = metric === "cost" ? costDonut : tokenDonut;
			const activeSeg = hoveredIdx !== null && donut.segments[hoveredIdx] ? donut.segments[hoveredIdx] : null;
			const topSeg = donut.segments[0] ?? null;
			const inspectSeg = activeSeg ?? topSeg;
			const formatMetricValue = (seg) => {
				if (metric === "cost") return formatUsd(seg.value) ?? "$0.00";
				return `${fmtCompact(seg.tokens)} Token`;
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.vizHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tableTitleGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: Insights_module_css_default.vizTitle,
								children: "模型支出份额"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.vizSub,
								children: metric === "cost" ? "按美元估算费用占比降序排列" : "按消耗 Token 占比降序排列"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.viewSwitchGroup,
							role: "group",
							"aria-label": "模型份额统计口径",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.viewSwitchBtn,
								"aria-pressed": metric === "cost",
								"data-active": metric === "cost" ? "" : void 0,
								onClick: () => {
									setMetric("cost");
									setHoveredIdx(null);
								},
								children: "按费用"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.viewSwitchBtn,
								"aria-pressed": metric === "tokens",
								"data-active": metric === "tokens" ? "" : void 0,
								onClick: () => {
									setMetric("tokens");
									setHoveredIdx(null);
								},
								children: "按 Token"
							})]
						})]
					}),
					metric === "cost" && costDonut.hasUnpriced ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.unpricedBanner,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "含未标价模型（未计入费用占比）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: Insights_module_css_default.inlineLinkBtn,
							onClick: () => {
								setMetric("tokens");
								setHoveredIdx(null);
							},
							children: "切到按 Token 视图"
						})]
					}) : null,
					donut.segments.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.emptyScan,
						children: metric === "cost" && tokenDonut.segments.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [costDonut.pricedZeroCount > 0 && !costDonut.hasUnpriced ? "当前范围内已标价模型的估算费用均为 $0.00。" : costDonut.pricedZeroCount > 0 && costDonut.hasUnpriced ? "当前范围内已标价模型估算费用为 $0.00，另含未标价模型。" : "当前范围内已消耗模型均未标价，无法计算费用占比。", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: Insights_module_css_default.inlineLinkBtn,
							onClick: () => {
								setMetric("tokens");
								setHoveredIdx(null);
							},
							children: "查看按 Token 份额"
						})] }) : "当前时间范围内暂无模型消耗记录。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.donutWrap,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.donutSvgBox,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
								viewBox: "0 0 100 100",
								className: Insights_module_css_default.donutSvg,
								role: "img",
								"aria-label": "模型支出份额环形图",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
									cx: "50",
									cy: "50",
									r: "38",
									fill: "none",
									stroke: "var(--dsw-alias-bg-layer-2)",
									strokeWidth: "12"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("g", {
									transform: "rotate(-90 50 50)",
									children: donut.segments.length === 1 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx: "50",
										cy: "50",
										r: "38",
										fill: "none",
										stroke: donut.segments[0].color,
										strokeWidth: "12"
									}) : donut.segments.map((seg) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx: "50",
										cy: "50",
										r: "38",
										fill: "none",
										stroke: seg.color,
										strokeWidth: "12",
										strokeDasharray: seg.dasharray,
										strokeDashoffset: seg.dashoffset
									}, seg.key))
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.donutCenterText,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.donutCenterNum,
									children: inspectSeg ? `${inspectSeg.pct}%` : "0%"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.donutCenterSub,
									children: activeSeg ? "选中占比" : "主力占比"
								})]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Insights_module_css_default.donutLegendList,
							children: donut.segments.map((seg, idx) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `${Insights_module_css_default.donutLegendRow} ${hoveredIdx === idx ? Insights_module_css_default.donutLegendRowActive : ""}`,
								"aria-pressed": hoveredIdx === idx,
								onClick: () => setHoveredIdx((prev) => prev === idx ? null : idx),
								onMouseEnter: () => setHoveredIdx(idx),
								onMouseLeave: () => setHoveredIdx(null),
								onFocus: () => setHoveredIdx(idx),
								onBlur: () => setHoveredIdx((prev) => prev === idx ? null : prev),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.dlLeft,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
										className: Insights_module_css_default.dlDot,
										style: { background: seg.color }
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.dlName,
										title: seg.model,
										children: seg.model
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.dlRight,
									children: [
										metric === "cost" ? formatUsd(seg.value) ?? "$0.00" : fmtCompact(seg.tokens),
										" · ",
										seg.pct,
										"%"
									]
								})]
							}, seg.key))
						})]
					}), inspectSeg ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.donutInspectBar,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
								className: Insights_module_css_default.dlDot,
								style: { background: inspectSeg.color }
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.donutInspectName,
								title: inspectSeg.model,
								children: inspectSeg.model
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.donutInspectTag,
								children: activeSeg ? "当前高亮" : "主力模型"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Insights_module_css_default.donutInspectVal,
								children: [
									formatMetricValue(inspectSeg),
									" (",
									inspectSeg.pct,
									"%)"
								]
							})
						]
					}) : null] })
				]
			});
		}
		function DailyActivityChart({ range, daySeries, dayMax, chartCoverage, activeRangeModels, activeViewMode, onSelectViewMode }) {
			const [hoveredDayIdx, setHoveredDayIdx] = (0, react.useState)(null);
			const [hoveredDayAnchor, setHoveredDayAnchor] = (0, react.useState)(null);
			const [hoveredLineIdx, setHoveredLineIdx] = (0, react.useState)(null);
			const [hoveredLineAnchor, setHoveredLineAnchor] = (0, react.useState)(null);
			const lineData = (0, react.useMemo)(() => activeViewMode === "line" && daySeries.length > 0 ? computeStackedLineChart(daySeries, activeRangeModels, 560, 180) : null, [
				activeViewMode,
				daySeries,
				activeRangeModels
			]);
			const hoveredBarDay = hoveredDayIdx !== null ? daySeries[hoveredDayIdx] ?? null : null;
			const hoveredLinePoint = lineData && hoveredLineIdx !== null ? lineData.stackLevels[hoveredLineIdx] ?? null : null;
			const handleLineMove = (e) => {
				if (!lineData || lineData.stackLevels.length === 0) return;
				const svg = e.currentTarget;
				const rect = svg.getBoundingClientRect();
				let svgX = (e.clientX - rect.left) / Math.max(1, rect.width) * 560;
				const ctm = svg.getScreenCTM?.();
				if (ctm && typeof DOMPoint !== "undefined") svgX = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()).x;
				let nearestIdx = 0;
				let minDiff = Infinity;
				lineData.stackLevels.forEach((sl, idx) => {
					const diff = Math.abs(sl.x - svgX);
					if (diff < minDiff) {
						minDiff = diff;
						nearestIdx = idx;
					}
				});
				setHoveredLineIdx(nearestIdx);
				const level = lineData.stackLevels[nearestIdx];
				const stacks = level?.modelStacks ?? [];
				const topY = stacks[stacks.length - 1]?.topY ?? 70;
				setHoveredLineAnchor({
					el: svg,
					ratioX: (level?.x ?? 0) / 560,
					ratioY: topY / 180,
					side: "above"
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.vizHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tableTitleGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: Insights_module_css_default.vizTitle,
								children: range === "1" ? "今日活动" : range === "7" ? "近 7 日活动分布" : range === "30" ? "近 30 日走势" : range === "all" ? "全部记录走势" : "近 6 个月趋势"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.vizSub,
								children: activeViewMode === "bar" ? "柱状堆叠图 · 按本地日历日结算桶分色" : "平滑折线图 · 按本地日历日结算桶趋势"
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.viewSwitchGroup,
							role: "group",
							"aria-label": "图表类型切换",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.viewSwitchBtn,
								"aria-pressed": activeViewMode === "bar",
								"data-active": activeViewMode === "bar" ? "" : void 0,
								onClick: () => onSelectViewMode("bar"),
								children: "柱状图"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.viewSwitchBtn,
								"aria-pressed": activeViewMode === "line",
								"data-active": activeViewMode === "line" ? "" : void 0,
								onClick: () => onSelectViewMode("line"),
								children: "折线图"
							})]
						})]
					}),
					activeRangeModels.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.chartLegend,
						"aria-label": "模型颜色图例",
						children: activeRangeModels.map((m) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.chartLegendItem,
							title: `${m.model}: ${fmtCompact(m.tokens)} Token (${m.pct}%)`,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
									className: Insights_module_css_default.chartLegendDot,
									style: { background: m.color }
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Insights_module_css_default.chartLegendName,
									children: m.model
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.chartLegendVal,
									children: [
										fmtCompact(m.tokens),
										" (",
										m.pct,
										"%)"
									]
								})
							]
						}, m.key))
					}) : null,
					activeViewMode === "bar" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.chartInteractiveWrap,
						onMouseLeave: () => {
							setHoveredDayIdx(null);
							setHoveredDayAnchor(null);
						},
						children: [hoveredBarDay ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChartTooltip, {
							anchor: hoveredDayAnchor,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DayTooltipContent, {
								dateKey: hoveredBarDay.key,
								badge: `${hoveredBarDay.isToday ? "今天 · " : hoveredBarDay.isYesterday ? "昨天 · " : ""}${hoveredBarDay.weekday}`,
								total: hoveredBarDay.total,
								sessions: hoveredBarDay.sessions,
								segments: hoveredBarDay.segments
							})
						}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${Insights_module_css_default.dayStack} ${range === "7" ? Insights_module_css_default.dayStackWeek : ""}`,
							"aria-label": "按日活跃柱图",
							children: daySeries.map((day, idx) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.dayCol,
								onMouseEnter: (e) => {
									setHoveredDayIdx(idx);
									setHoveredDayAnchor({
										el: e.currentTarget,
										ratioX: .5,
										ratioY: 0,
										side: "below"
									});
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Insights_module_css_default.dayBarTopLabel,
										children: day.total > 0 ? fmtCompact(day.total) : ""
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${Insights_module_css_default.dayColFill} ${hoveredDayIdx === idx ? Insights_module_css_default.dayColFillActive : ""}`,
										children: day.total > 0 ? day.segments.map((seg) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: Insights_module_css_default.daySeg,
											style: {
												height: `${seg.tokens / dayMax * 100}%`,
												background: seg.color
											}
										}, seg.key)) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { className: Insights_module_css_default.dayEmptyDot })
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `${Insights_module_css_default.dayLabel} ${day.isToday ? Insights_module_css_default.dayLabelToday : ""}`,
										children: day.label
									})
								]
							}, day.key))
						})]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.chartInteractiveWrap,
						onMouseLeave: () => {
							setHoveredLineIdx(null);
							setHoveredLineAnchor(null);
						},
						children: lineData ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.lineChartWrap,
							children: [hoveredLinePoint ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChartTooltip, {
								anchor: hoveredLineAnchor,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DayTooltipContent, {
									dateKey: hoveredLinePoint.data.key,
									badge: `${hoveredLinePoint.data.isToday ? "今天 · " : hoveredLinePoint.data.isYesterday ? "昨天 · " : ""}${hoveredLinePoint.data.weekday}`,
									total: hoveredLinePoint.data.total,
									sessions: hoveredLinePoint.data.sessions,
									segments: hoveredLinePoint.data.segments
								})
							}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
								className: Insights_module_css_default.lineChartSvg,
								viewBox: "0 0 560 180",
								preserveAspectRatio: "xMidYMid meet",
								onMouseMove: handleLineMove,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("defs", { children: lineData.layers.map((layer, mIdx) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("linearGradient", {
										id: `dshWatcherLayerGrad_${mIdx}`,
										x1: "0",
										y1: "0",
										x2: "0",
										y2: "1",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("stop", {
											offset: "0%",
											stopColor: layer.color,
											stopOpacity: "0.48"
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("stop", {
											offset: "100%",
											stopColor: layer.color,
											stopOpacity: "0.14"
										})]
									}, layer.key)) }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										x1: lineData.padding.left,
										y1: lineData.padding.top,
										x2: 560 - lineData.padding.right,
										y2: lineData.padding.top,
										className: Insights_module_css_default.lineGrid
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										x: lineData.padding.left - 6,
										y: lineData.padding.top + 3,
										textAnchor: "end",
										className: Insights_module_css_default.lineAxisText,
										children: fmtCompact(lineData.yMax)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										x1: lineData.padding.left,
										y1: lineData.padding.top + lineData.plotH / 2,
										x2: 560 - lineData.padding.right,
										y2: lineData.padding.top + lineData.plotH / 2,
										className: Insights_module_css_default.lineGrid
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										x: lineData.padding.left - 6,
										y: lineData.padding.top + lineData.plotH / 2 + 3,
										textAnchor: "end",
										className: Insights_module_css_default.lineAxisText,
										children: fmtCompact(Math.round(lineData.yMax / 2))
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										x1: lineData.padding.left,
										y1: lineData.bottomY,
										x2: 560 - lineData.padding.right,
										y2: lineData.bottomY,
										stroke: "var(--dsw-alias-border-l2)",
										strokeWidth: "1"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										x: lineData.padding.left - 6,
										y: lineData.bottomY + 3,
										textAnchor: "end",
										className: Insights_module_css_default.lineAxisText,
										children: "0"
									}),
									lineData.stackLevels.map((sl, idx) => {
										if (!(lineData.stackLevels.length <= 10 ? true : idx === 0 || idx === lineData.stackLevels.length - 1 || idx % Math.max(1, Math.floor(lineData.stackLevels.length / 5)) === 0)) return null;
										const text = sl.data.isToday ? "今天" : sl.data.label || dayLabel(sl.data.key);
										return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
											x: sl.x,
											y: lineData.bottomY + 18,
											textAnchor: "middle",
											className: Insights_module_css_default.lineAxisText,
											fill: sl.data.isToday ? "var(--dsw-static-deepseek-450, #5686fe)" : void 0,
											fontWeight: sl.data.isToday ? "700" : void 0,
											children: text
										}, sl.data.key);
									}),
									lineData.layers.map((layer, mIdx) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: layer.areaD,
										fill: `url(#dshWatcherLayerGrad_${mIdx})`
									}, `area_${layer.key}`)),
									lineData.layers.map((layer) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: layer.lineD,
										fill: "none",
										stroke: layer.color,
										strokeWidth: "2",
										strokeLinecap: "round",
										strokeLinejoin: "round"
									}, `line_${layer.key}`)),
									lineData.stackLevels.map((sl) => sl.modelStacks.map((ms) => ms.tokens > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx: sl.x,
										cy: ms.topY,
										r: "2.2",
										fill: ms.color
									}, `dot_${ms.key}_${sl.index}`) : null)),
									hoveredLinePoint ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
										x1: hoveredLinePoint.x,
										y1: lineData.padding.top,
										x2: hoveredLinePoint.x,
										y2: lineData.bottomY,
										className: Insights_module_css_default.lineCursor
									}), hoveredLinePoint.modelStacks.map((ms) => ms.tokens > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx: hoveredLinePoint.x,
										cy: ms.topY,
										r: "5.5",
										fill: ms.color,
										fillOpacity: "0.32"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx: hoveredLinePoint.x,
										cy: ms.topY,
										r: "3.2",
										fill: ms.color,
										stroke: "#ffffff",
										strokeWidth: "1.5"
									})] }, `hover_${ms.key}`) : null)] }) : null
								]
							})]
						}) : null
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.chartFoot,
						children: chartCoverage.truncated ? `日图覆盖 ${chartCoverage.startKey} 至 ${chartCoverage.endKey}（共 ${chartCoverage.coveredDays} 天），范围外更早记录 ${fmtCompact(chartCoverage.omittedTokens)} Token 已计入顶部全部汇总。` : "每日数值与顶部汇总使用同一结算桶口径（旧版缓存回退轮次时间或更新时间）。"
					})
				]
			});
		}
		function ActivityHeatmap({ analytics }) {
			const [hoveredDay, setHoveredDay] = (0, react.useState)(null);
			const [hoveredAnchor, setHoveredAnchor] = (0, react.useState)(null);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.heatmapPanel,
				onMouseLeave: () => {
					setHoveredDay(null);
					setHoveredAnchor(null);
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.heatmapHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.heatmapTitleGroup,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: Insights_module_css_default.heatmapTitle,
								children: "近 6 个月长期活跃热力图"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Insights_module_css_default.heatmapSub,
								children: "固定展示近 26 周，不受顶部时间范围影响 · 按结算桶汇总每日 Token"
							})]
						}), hoveredDay ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.heatmapLiveHud,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.heatmapLiveDate,
									children: [
										hoveredDay.date,
										" ",
										hoveredDay.isToday ? "(今天)" : "",
										" · ",
										hoveredDay.weekday
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Insights_module_css_default.heatmapLiveTokens,
									children: hoveredDay.tokens > 0 ? `${fmtCompact(hoveredDay.tokens)} Token · ${hoveredDay.sessions} 个会话` : "无调用活动"
								}),
								hoveredDay.models[0] ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.heatmapLiveModel,
									children: [
										"主力：",
										hoveredDay.models[0].model,
										" (",
										hoveredDay.models[0].pct,
										"%)"
									]
								}) : null
							]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.heatmapStatsRow,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["活跃天数 ", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [analytics.heatmapStats.activeDays, " 天"] })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["涉及会话 ", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [analytics.heatmapStats.totalHeatmapSessions, " 个"] })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["累计消耗 ", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [fmtCompact(analytics.heatmapStats.totalHeatmapTokens), " Token"] })] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["峰值单日 ", /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [fmtCompact(analytics.heatmapStats.maxHeatmapDayTokens), " Token"] })] })
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.chartInteractiveWrap,
						children: [hoveredDay ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ChartTooltip, {
							anchor: hoveredAnchor,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DayTooltipContent, {
								dateKey: hoveredDay.date,
								badge: `${hoveredDay.isToday ? "今天 · " : ""}${hoveredDay.weekday}`,
								total: hoveredDay.tokens,
								sessions: hoveredDay.sessions,
								segments: hoveredDay.models,
								emptyLabel: "当日未产生模型调用"
							})
						}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Insights_module_css_default.heatmapScrollArea,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.heatmapContainer,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapMonthsRow,
									children: analytics.heatmapMonthLabels.map((m) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.heatmapMonthLabel,
										style: { left: `${m.colIndex * 16}px` },
										children: m.label
									}, `${m.colIndex}-${m.label}`))
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.heatmapGrid,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.heatmapWeekdaysCol,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "周一" }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "周三" }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "周五" }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "周日" })
										]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Insights_module_css_default.heatmapWeeksRow,
										children: analytics.heatmapWeeks.map((w) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: Insights_module_css_default.heatmapWeekCol,
											children: w.days.map((d) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: `${Insights_module_css_default.heatmapCell} ${d.isToday ? Insights_module_css_default.heatmapCellToday : ""} ${hoveredDay?.date === d.date ? Insights_module_css_default.heatmapCellActive : ""}`,
												"data-level": d.level,
												"data-future": d.isFuture ? "true" : void 0,
												onMouseEnter: (e) => {
													if (!d.isFuture) {
														setHoveredDay(d);
														setHoveredAnchor({
															el: e.currentTarget,
															ratioX: .5,
															ratioY: .5,
															side: d.dayOfWeek <= 3 ? "below" : "above"
														});
													}
												}
											}, d.date))
										}, w.weekIndex))
									})]
								})]
							})
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.heatmapFoot,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "方块深浅按非零活跃日四分位数分阶，与日图使用同一结算桶数据源。" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.heatmapLegend,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "少" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapLegendCell,
									"data-level": "0"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapLegendCell,
									"data-level": "1"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapLegendCell,
									"data-level": "2"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapLegendCell,
									"data-level": "3"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapLegendCell,
									"data-level": "4"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "多" })
							]
						})]
					})
				]
			});
		}
		function ConsumptionDetailsTab({ analytics, sessionSort, onSessionSortChange }) {
			const [openSessionId, setOpenSessionId] = (0, react.useState)(null);
			const sortedSessions = (0, react.useMemo)(() => sortSessionRows(analytics.scopedSessions, sessionSort), [analytics.scopedSessions, sessionSort]);
			const medianShapeLabel = (0, react.useMemo)(() => {
				if (analytics.scopedTurns <= 0) return "";
				let acc = 0;
				const mid = analytics.scopedTurns / 2;
				const labels = [
					"纯对话",
					"1–2 次",
					"3–5 次",
					"6–10 次",
					"11–20 次",
					"21+ 次"
				];
				for (let i = 0; i < 6; i++) {
					acc += analytics.shapeBuckets[i];
					if (acc >= mid) return labels[i];
				}
				return "-";
			}, [analytics.scopedTurns, analytics.shapeBuckets]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Insights_module_css_default.tabStack,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: Insights_module_css_default.vizPanel,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Insights_module_css_default.vizHead,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.tableTitleGroup,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
										className: Insights_module_css_default.vizTitle,
										children: "消耗明细排行"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.vizSub,
										children: "Token 口径为产出调用的那一次模型请求消耗；Skill 另计手动唤起与注入体量"
									})]
								})
							}),
							analytics.highlights.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.rankHighlights,
								children: ["看点：", analytics.highlights.join(" · ")]
							}) : null,
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.rankBoard,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.rankCol,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankColHead,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.rankColTitle,
												children: "工具消耗榜"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Insights_module_css_default.rankColSub,
												children: [
													"按关联 Token 降序 · 共 ",
													analytics.toolRank.length,
													" 款"
												]
											})]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankList,
											children: [analytics.toolRank.map((t, idx) => {
												const max = analytics.toolRank[0]?.stepTokens || 1;
												const pct = Math.max(4, Math.round(t.stepTokens / max * 100));
												return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: Insights_module_css_default.rankItem,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankItemTop,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
																className: Insights_module_css_default.rankItemLeft,
																children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
																	className: `${Insights_module_css_default.rankBadge} ${idx === 0 ? Insights_module_css_default.rankBadgeGold : ""}`,
																	children: ["#", idx + 1]
																}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																	className: Insights_module_css_default.rankName,
																	title: t.name,
																	children: t.name
																})]
															}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
																className: Insights_module_css_default.rankValMain,
																children: [fmtCompact(t.stepTokens), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", {
																	className: Insights_module_css_default.rankPct,
																	children: [Math.round(t.stepTokens / analytics.toolTokensSum * 100), "%"]
																})]
															})]
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
															className: Insights_module_css_default.rankTrack,
															children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
																className: Insights_module_css_default.rankBar,
																style: {
																	width: `${pct}%`,
																	background: "#3b82f6"
																}
															})
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankSubText,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
																"调用 ",
																/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t.calls }),
																" 次",
																t.errors > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", {
																	className: Insights_module_css_default.rankWarn,
																	children: [
																		" · 报错 ",
																		t.errors,
																		" 次"
																	]
																}) : ""
															] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
																"耗时 ",
																Math.round(t.toolMs / 1e3),
																"s · 回传 ",
																fmtCompact(Math.round(t.resultChars / 1024)),
																"KB"
															] })]
														})
													]
												}, t.name);
											}), analytics.toolRank.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: Insights_module_css_default.drilldownEmpty,
												children: "暂无可统计的工具调用记录。"
											}) : null]
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.rankCol,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankColHead,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.rankColTitle,
												children: "Skill 榜"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Insights_module_css_default.rankColSub,
												children: [
													"模型调用与手动 /唤起 分开计 · 共 ",
													analytics.skillRank.length,
													" 款"
												]
											})]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankList,
											children: [analytics.skillRank.map((t, idx) => {
												const max = analytics.skillRank[0]?.stepTokens || 1;
												const pct = Math.max(4, Math.round(t.stepTokens / max * 100));
												const callsText = [t.modelCalls > 0 ? `模型调 ${t.modelCalls} 次` : "", t.userCalls > 0 ? `/唤起 ${t.userCalls} 次` : ""].filter(Boolean).join(" · ") || "未调用";
												const totalCalls = t.modelCalls + t.userCalls;
												return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: Insights_module_css_default.rankItem,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankItemTop,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
																className: Insights_module_css_default.rankItemLeft,
																children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
																	className: `${Insights_module_css_default.rankBadge} ${idx === 0 ? Insights_module_css_default.rankBadgeGold : ""}`,
																	children: ["#", idx + 1]
																}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																	className: Insights_module_css_default.rankName,
																	title: t.name,
																	children: t.name
																})]
															}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: Insights_module_css_default.rankValMain,
																children: t.stepTokens > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [fmtCompact(t.stepTokens), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", {
																	className: Insights_module_css_default.rankPct,
																	children: [Math.round(t.stepTokens / analytics.skillTokensSum * 100), "%"]
																})] }) : "—"
															})]
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
															className: Insights_module_css_default.rankTrack,
															children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
																className: Insights_module_css_default.rankBar,
																style: {
																	width: `${pct}%`,
																	background: "#8b5cf6"
																}
															})
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankSubText,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [callsText, t.errors > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", {
																className: Insights_module_css_default.rankWarn,
																children: [" · 报错 ", t.errors]
															}) : ""] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
																"注入 ",
																fmtCompact(t.injectedChars),
																" 字",
																totalCalls > 1 ? ` · 每次 ~${fmtCompact(Math.round(t.injectedChars / totalCalls))} 字` : ""
															] })]
														})
													]
												}, t.name);
											}), analytics.skillRank.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: Insights_module_css_default.drilldownEmpty,
												children: "暂无 Skill 调用记录。"
											}) : null]
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.rankCol,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankColHead,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.rankColTitle,
												children: "工作区榜"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Insights_module_css_default.rankColSub,
												children: [
													"按会话工作目录归组 · 共 ",
													analytics.workspaceRank.length,
													" 个"
												]
											})]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.rankList,
											children: [analytics.workspaceRank.map((w, idx) => {
												const max = analytics.workspaceRank[0]?.tokens || 1;
												const pct = Math.max(4, Math.round(w.tokens / max * 100));
												const est = analytics.workspaceCosts.get(w.cwd);
												const costText = est ? formatEstimate(est, "zh") : "未知";
												return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: Insights_module_css_default.rankItem,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankItemTop,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
																className: Insights_module_css_default.rankItemLeft,
																children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
																	className: `${Insights_module_css_default.rankBadge} ${idx === 0 ? Insights_module_css_default.rankBadgeGold : ""}`,
																	children: ["#", idx + 1]
																}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																	className: Insights_module_css_default.rankName,
																	title: w.cwd || "未记录目录",
																	children: w.label
																})]
															}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
																className: Insights_module_css_default.rankValMain,
																children: [fmtCompact(w.tokens), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("em", {
																	className: Insights_module_css_default.rankPct,
																	children: [Math.round(w.tokens / analytics.workspaceTokensSum * 100), "%"]
																})]
															})]
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
															className: Insights_module_css_default.rankTrack,
															children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
																className: Insights_module_css_default.rankBar,
																style: {
																	width: `${pct}%`,
																	background: "#f59e0b"
																}
															})
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: Insights_module_css_default.rankSubText,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
																/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: w.sessions }),
																" 个会话 · 提问 ",
																w.prompts,
																" 次"
															] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
																costText,
																" · 模型 ",
																fmtDuration(w.modelMs),
																" / 工具 ",
																fmtDuration(w.toolMs),
																w.errors > 0 ? ` · 异常 ${w.errors}` : ""
															] })]
														})
													]
												}, w.cwd || "unknown");
											}), analytics.workspaceRank.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: Insights_module_css_default.drilldownEmpty,
												children: "暂无工作区记录。"
											}) : null]
										})]
									})
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: Insights_module_css_default.vizPanel,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.vizHead,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.tableTitleGroup,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
										className: Insights_module_css_default.vizTitle,
										children: "会话形态分布"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.vizSub,
										children: "每轮提问中 Agent 调用工具的次数分布"
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.heatmapStatsRow,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["覆盖轮次 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmt(analytics.scopedTurns) })] })
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Insights_module_css_default.shapeList,
								children: [
									"0 次（纯对话）",
									"1–2 次",
									"3–5 次",
									"6–10 次",
									"11–20 次",
									"21+ 次"
								].map((label, idx) => {
									const n = analytics.shapeBuckets[idx];
									const pct = Math.round(n / analytics.shapeMax * 100);
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.shapeRow,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.shapeLabel,
												children: label
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: Insights_module_css_default.shapeTrack,
												children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
													className: Insights_module_css_default.shapeFill,
													style: { width: `${pct}%` }
												})
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.shapeCount,
												children: fmt(n)
											})
										]
									}, label);
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Insights_module_css_default.chartFoot,
								children: analytics.scopedTurns > 0 ? `中位形态：${medianShapeLabel}；单轮工具调用次数越多，代表单轮自动化链路越深。` : "当前范围内暂无可统计的轮次记录。"
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: Insights_module_css_default.vizPanel,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.vizHead,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.tableTitleGroup,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
									className: Insights_module_css_default.vizTitle,
									children: "重点对话账单"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.vizSub,
									children: [
										sessionSort === "cost" && "按窗口估算费用由高到低排序（未标价排在末尾）",
										sessionSort === "tokens" && "按窗口 Token 消耗由高到低排序",
										sessionSort === "time" && "按模型与工具累计耗时由长到短排序",
										sessionSort === "errors" && "按报错与重试次数由高到低排序"
									]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Insights_module_css_default.tableSortGroup,
								role: "group",
								"aria-label": "对话账单排序切换",
								children: [
									{
										key: "cost",
										label: "估算费用"
									},
									{
										key: "tokens",
										label: "Token"
									},
									{
										key: "time",
										label: "耗时"
									},
									{
										key: "errors",
										label: "故障数"
									}
								].map((opt) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.sortBtn,
									"aria-pressed": sessionSort === opt.key,
									"data-active": sessionSort === opt.key ? "" : void 0,
									onClick: () => onSessionSortChange(opt.key),
									children: opt.label
								}, opt.key))
							})]
						}), sortedSessions.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.sessionTableBox,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Insights_module_css_default.sessionTableHeader,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "会话" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "主用模型" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.numCol,
										children: "估算费用"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.numCol,
										children: "Token"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.numCol,
										children: "耗时"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.centerCol,
										children: "状态"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Insights_module_css_default.actionCol,
										children: "ID"
									})
								]
							}), sortedSessions.slice(0, 15).map((item, idx) => {
								const isOpen = openSessionId === item.sessionId;
								const costText = formatEstimate(item.windowCost, "zh");
								const costNote = estimateMetaNote(item.windowCost);
								const status = item.toolErrors > 0 ? `${item.toolErrors} 报错` : item.retries > 0 ? `${item.retries} 重试` : "正常";
								const tokenBarPct = Math.max(4, Math.round(item.windowTokens / analytics.maxSessionTokens * 100));
								const modelPct = item.totalMs > 0 ? Math.round(item.modelMs / item.totalMs * 100) : 50;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: `${Insights_module_css_default.sessionItemRow} ${isOpen ? Insights_module_css_default.sessionItemOpen : ""}`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.sessionItemHeadWrap,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: Insights_module_css_default.sessionItemHead,
											"aria-expanded": isOpen,
											onClick: () => setOpenSessionId(isOpen ? null : item.sessionId),
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: Insights_module_css_default.sessionIdCell,
													title: `${item.title ? `${item.title} · ` : ""}${item.sessionId}${item.cwd ? ` · ${item.cwd}` : ""}`,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", {
															className: Insights_module_css_default.tableRankNum,
															children: ["#", idx + 1]
														}),
														item.title ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: Insights_module_css_default.sessionTitleText,
															children: item.title
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
															className: Insights_module_css_default.sessionIdSub,
															children: item.shortId
														})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
															className: Insights_module_css_default.sessionIdTag,
															children: item.shortId
														}),
														item.cwd ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("em", {
															className: Insights_module_css_default.sessionCwd,
															children: workspaceLabel(item.cwd)
														}) : null
													]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.sessionModelCell,
													title: item.primaryModel,
													children: item.primaryModel
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: Insights_module_css_default.numCol,
													title: costNote || void 0,
													children: [costText, costNote ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("em", {
														className: Insights_module_css_default.partialMark,
														children: "*"
													}) : null]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: Insights_module_css_default.sessionTokenCell,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: fmtCompact(item.windowTokens) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
														className: Insights_module_css_default.sessionTokenBar,
														style: { width: `${tokenBarPct}%` }
													})]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.numCol,
													children: fmtDuration(item.totalMs)
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: `${Insights_module_css_default.centerCol} ${item.toolErrors > 0 ? Insights_module_css_default.statusBad : item.retries > 0 ? Insights_module_css_default.statusWarn : Insights_module_css_default.statusOk}`,
													children: status
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.arrowIcon,
													"aria-hidden": "true",
													children: "›"
												})
											]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: Insights_module_css_default.sessionCopyCell,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyIdButton, { sessionId: item.sessionId })
										})]
									}), isOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.sessionItemDrawer,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: Insights_module_css_default.drawerTitle,
												children: "全会话耗时分布参考：模型响应与本地工具（全会话累计，分开统计）"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: Insights_module_css_default.drawerBarTrack,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
													className: Insights_module_css_default.drawerSliceModel,
													style: { width: `${modelPct}%` }
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
													className: Insights_module_css_default.drawerSliceTool,
													style: { width: `${100 - modelPct}%` }
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: Insights_module_css_default.drawerMetaRow,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
														"全会话模型 ",
														fmtDuration(item.modelMs),
														item.firstSamples > 0 ? `（首响应均值 ${(item.firstMs / item.firstSamples / 1e3).toFixed(1)} 秒）` : ""
													] }),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
														"全会话本地工具 ",
														fmtDuration(item.toolMs),
														" · ",
														item.tools,
														" 次执行"
													] }),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["窗口缓存命中率 ", item.cacheHitPct === null ? "未上报" : `${item.cacheHitPct}%`] })
												]
											})
										]
									}) : null]
								}, item.sessionId);
							})]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Insights_module_css_default.emptyScan,
							children: "当前时间范围内暂无已缓存的对话统计。"
						})]
					})
				]
			});
		}
		function AlertSettingsCard({ limits }) {
			const uid = (0, react.useId)();
			const [silence, setSilence] = (0, react.useState)(limits.silenceSeconds);
			const [reasoning, setReasoning] = (0, react.useState)(limits.reasoningSeconds);
			const [saved, setSaved] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				setSilence(limits.silenceSeconds);
				setReasoning(limits.reasoningSeconds);
			}, [limits.silenceSeconds, limits.reasoningSeconds]);
			const save = () => {
				const normalized = limitsOf({
					silenceSeconds: silence,
					reasoningSeconds: reasoning
				});
				setSilence(normalized.silenceSeconds);
				setReasoning(normalized.reasoningSeconds);
				try {
					safeLocalStorage$1()?.setItem(STORAGE, JSON.stringify(normalized));
				} catch {}
				window.dispatchEvent(new CustomEvent("watcher-insights-settings"));
				setSaved(true);
				setTimeout(() => setSaved(false), 2e3);
			};
			const silenceId = `${uid}-silence-seconds`;
			const reasoningId = `${uid}-reasoning-seconds`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Insights_module_css_default.vizPanel,
				"aria-label": "告警阈值设置",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Insights_module_css_default.vizHead,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.tableTitleGroup,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: Insights_module_css_default.vizTitle,
							children: "会话内嵌告警阈值"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Insights_module_css_default.vizSub,
							children: "仅控制会话内实时提醒的触发门槛，只存于本机浏览器。"
						})]
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Insights_module_css_default.alertConfigForm,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.alertConfigField,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									htmlFor: silenceId,
									className: Insights_module_css_default.alertConfigLabel,
									children: "等待模型输出超时提醒（秒）"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									id: silenceId,
									type: "number",
									min: 5,
									max: 3600,
									className: Insights_module_css_default.settingsMiniInput,
									value: silence,
									onChange: (e) => setSilence(Number(e.target.value))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.alertConfigHint,
									children: [
										"建议 5–300 秒，默认 ",
										DEFAULT_LIMITS.silenceSeconds,
										" 秒"
									]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.alertConfigField,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									htmlFor: reasoningId,
									className: Insights_module_css_default.alertConfigLabel,
									children: "可见推理采样跨度提醒（秒）"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									id: reasoningId,
									type: "number",
									min: 5,
									max: 3600,
									className: Insights_module_css_default.settingsMiniInput,
									value: reasoning,
									onChange: (e) => setReasoning(Number(e.target.value))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Insights_module_css_default.alertConfigHint,
									children: [
										"建议 10–600 秒，默认 ",
										DEFAULT_LIMITS.reasoningSeconds,
										" 秒"
									]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Insights_module_css_default.alertConfigActions,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.settingsMiniSaveBtn,
								onClick: save,
								children: saved ? "已保存" : "保存阈值"
							})
						})
					]
				})]
			});
		}
		/** 界面 6：设置页全局看板与配置（3 Tab 信息架构 + 口径对齐统计 + 模型对比表 + 结构化价格表）。 */
		function InsightsSettings(props) {
			const uid = (0, react.useId)();
			const limits = useLimits();
			const pricing = usePricingTable();
			const [activeTab, setActiveTab] = (0, react.useState)("overview");
			const tabRefs = (0, react.useRef)([]);
			const userPickedRange = (0, react.useRef)(false);
			const [range, setRange] = (0, react.useState)("7");
			const [customViewMode, setCustomViewMode] = (0, react.useState)(null);
			const activeViewMode = customViewMode ?? (range === "30" || range === "180" || range === "all" ? "line" : "bar");
			const [sessionSort, setSessionSort] = (0, react.useState)("cost");
			const [loading, setLoading] = (0, react.useState)(false);
			const [sessions, setSessions] = (0, react.useState)(null);
			const mountedRef = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mountedRef.current = true;
				return () => {
					mountedRef.current = false;
				};
			}, []);
			(0, react.useEffect)(() => {
				if (!props.remote) return;
				let active = true;
				setLoading(true);
				scanSessions(props.remote, { limit: 300 }).then((res) => {
					if (active) {
						setSessions(res);
						if (!userPickedRange.current) {
							const times = (res?.rows ?? []).map((r) => r.updatedAt).filter((t) => typeof t === "number" && t > 0);
							if (times.length >= 2 && calendarSpanDays(Math.min(...times), Math.max(...times), 8) > 7) setRange("30");
						}
					}
				}).catch(logError).finally(() => {
					if (active) setLoading(false);
				});
				return () => {
					active = false;
				};
			}, [props.remote]);
			const refresh = () => {
				if (!props.remote || loading) return;
				setLoading(true);
				scanSessions(props.remote, { limit: 300 }).then((res) => {
					if (mountedRef.current) setSessions(res);
				}).catch(logError).finally(() => {
					if (mountedRef.current) setLoading(false);
				});
			};
			const analytics = (0, react.useMemo)(() => sessions ? computeInsightsAnalytics(sessions, range, pricing) : null, [
				sessions,
				range,
				pricing
			]);
			const handleTabKeyDown = (e, idx) => {
				let nextIdx = null;
				if (e.key === "ArrowRight") nextIdx = (idx + 1) % SETTINGS_TABS.length;
				else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
				else if (e.key === "Home") nextIdx = 0;
				else if (e.key === "End") nextIdx = SETTINGS_TABS.length - 1;
				if (nextIdx === null) return;
				e.preventDefault();
				setActiveTab(SETTINGS_TABS[nextIdx].key);
				tabRefs.current[nextIdx]?.focus();
			};
			const heroCostText = analytics ? formatEstimate(analytics.estimatedCost, "zh") : "-";
			const heroCostNote = analytics ? estimateMetaNote(analytics.estimatedCost) : "";
			const heroCostTitle = [COST_COPY.estimateNotBill, heroCostNote].filter(Boolean).join(" · ");
			const rangeLabelText = RANGE_OPTIONS.find((r) => r.key === range)?.label ?? "全部";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Insights_module_css_default.settingsContainer,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Insights_module_css_default.cockpitHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.cockpitTitleArea,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: Insights_module_css_default.cockpitMainTitle,
								children: "Watcher 全局洞察与配置"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: Insights_module_css_default.cockpitSubTitle,
								children: "只读汇总本地已缓存会话，按本地日历日结算桶统计，无额外后台开销。"
							})]
						}), activeTab !== "config" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.headerRightControls,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Insights_module_css_default.rangeSwitchGroup,
								role: "group",
								"aria-label": "统计时间范围",
								children: RANGE_OPTIONS.map((opt) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: Insights_module_css_default.rangeBtn,
									"aria-pressed": range === opt.key,
									"data-active": range === opt.key ? "" : void 0,
									onClick: () => {
										userPickedRange.current = true;
										setRange(opt.key);
										setCustomViewMode(null);
									},
									children: opt.label
								}, opt.key))
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Insights_module_css_default.settingsScanBtn,
								onClick: refresh,
								disabled: loading || !props.remote,
								children: loading ? "正在刷新" : "刷新"
							})]
						}) : null]
					}),
					analytics?.truncationNotice ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.truncationBanner,
						role: "note",
						children: analytics.truncationNotice
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Insights_module_css_default.tabList,
						role: "tablist",
						"aria-label": "洞察功能分区",
						children: SETTINGS_TABS.map((tab, idx) => {
							const selected = activeTab === tab.key;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								ref: (el) => {
									tabRefs.current[idx] = el;
								},
								id: `${uid}-tab-${tab.key}`,
								type: "button",
								role: "tab",
								"aria-selected": selected,
								tabIndex: selected ? 0 : -1,
								className: Insights_module_css_default.tabBtn,
								onClick: () => setActiveTab(tab.key),
								onKeyDown: (e) => handleTabKeyDown(e, idx),
								children: tab.label
							}, tab.key);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "tabpanel",
						"aria-labelledby": `${uid}-tab-overview`,
						hidden: activeTab !== "overview",
						className: Insights_module_css_default.tabPanel,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tabStack,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.heroStatsRow,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.heroPair,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.heroMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Insights_module_css_default.heroCaption,
												children: "Token"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
												className: Insights_module_css_default.heroValue,
												children: analytics ? fmtCompact(analytics.totalTokens) : "-"
											})]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Insights_module_css_default.heroMetric,
											title: heroCostTitle,
											"aria-label": `${COST_COPY.estimatedCost}: ${heroCostText}`,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.heroCaption,
													children: COST_COPY.estimatedCost
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
													className: Insights_module_css_default.heroValue,
													children: heroCostText
												}),
												heroCostNote ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Insights_module_css_default.heroFootnote,
													children: heroCostNote
												}) : null
											]
										})]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.heroMetaCol,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["全会话模型耗时 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: analytics ? fmtDuration(analytics.totalModelMs) : "-" })] }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["全会话本地工具 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: analytics ? fmtDuration(analytics.totalToolMs) : "-" })] }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["缓存命中 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: analytics ? analytics.cacheHitPct === null ? "未上报" : `${analytics.cacheHitPct}%` : "-" })] }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["全会话提问 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: analytics ? `${fmt(analytics.totalPrompts)} 次` : "-" })] }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["活跃会话 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: analytics ? `${analytics.validCount} / ${analytics.selectedCount}` : "-" })] })
										]
									})]
								}),
								analytics ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Insights_module_css_default.heroSummaryBlock,
									children: [analytics.validCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
										className: Insights_module_css_default.heroSummary,
										children: [
											rangeLabelText,
											"：",
											fmtCompact(analytics.totalTokens),
											" Token，估算费用 ",
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: heroCostText }),
											"，",
											fmt(analytics.totalPrompts),
											" 次提问分布在 ",
											analytics.workspaceCount,
											" 个工作区",
											analytics.topWorkspace ? `；最费工作区「${analytics.topWorkspace.label}」占 ${analytics.topWorkspacePct}%` : "",
											"。"
										]
									}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: Insights_module_css_default.scopeBoundaryNote,
										children: "口径说明：Token、估算费用与缓存命中率按日结算桶裁切至所选时间范围（历史桶缺少分项时标注近似且缓存显示未上报）；模型耗时、本地工具耗时、异常计数与排行按窗口内活跃会话全量汇总。"
									})]
								}) : null,
								analytics ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelComparisonTable, { rows: analytics.modelRows }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReliabilityToolBar, { analytics }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Insights_module_css_default.vizSplitGrid,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelShareChart, {
											costDonut: analytics.costDonut,
											tokenDonut: analytics.tokenDonut
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DailyActivityChart, {
											range,
											daySeries: analytics.daySeries,
											dayMax: analytics.dayMax,
											chartCoverage: analytics.chartCoverage,
											activeRangeModels: analytics.activeRangeModels,
											activeViewMode,
											onSelectViewMode: (mode) => setCustomViewMode(mode)
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ActivityHeatmap, { analytics })
								] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Insights_module_css_default.emptyScan,
									children: loading ? "正在扫描本地会话统计…" : "暂无已缓存的对话统计。"
								})
							]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "tabpanel",
						"aria-labelledby": `${uid}-tab-details`,
						hidden: activeTab !== "details",
						className: Insights_module_css_default.tabPanel,
						children: analytics ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConsumptionDetailsTab, {
							analytics,
							sessionSort,
							onSessionSortChange: setSessionSort
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Insights_module_css_default.emptyScan,
							children: loading ? "正在扫描本地会话统计…" : "暂无已缓存的对话统计。"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "tabpanel",
						"aria-labelledby": `${uid}-tab-config`,
						hidden: activeTab !== "config",
						className: Insights_module_css_default.tabPanel,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Insights_module_css_default.tabStack,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(AlertSettingsCard, { limits }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PricingEditor, {})]
						})
					})
				]
			});
		}
		// src/client/context-reading.ts
		const count = (value) => Number.isSafeInteger(value) && value >= 0;
		/**
		* Pick the most faithful context reading available.
		* @param context - Watcher's own folded context view, if any.
		* @param pressure - raw `useProjection('contextPressure')` value; validated here because Watcher does not depend on token-meter types.
		* @returns the reading, or null when neither source has a value.
		*/
		function contextReadingOf(context, pressure) {
			const host = pressure !== null && typeof pressure === "object" ? pressure : null;
			const reported = count(host?.["pressureTokens"]) ? host["pressureTokens"] : null;
			const projected = count(host?.["projectedTokens"]) ? host["projectedTokens"] : null;
			const hostWindow = count(host?.["contextWindow"]) && host["contextWindow"] > 0 ? host["contextWindow"] : null;
			if (reported !== null || projected !== null) {
				const tokens = projected ?? reported ?? 0;
				return {
					tokens,
					window: hostWindow,
					exact: tokens === reported,
					source: "host",
					partial: false
				};
			}
			if (context === null || context === void 0) return null;
			return {
				tokens: context.projected,
				window: context.window,
				exact: false,
				source: "estimate",
				partial: context.surface.partial
			};
		}
		// src/hub/overview.ts
		const OVERVIEW_STATE_LABEL = Object.freeze({
			active: "进行中",
			current: "当前",
			waiting: "等待你",
			failure: "有失败记录",
			interrupted: "已中断",
			settled: "已结束",
			partial: "数据不完整"
		});
		/** Project evidence status into the one question overview markers answer: where should the user look? */
		function overviewStateOf(status, isLatest) {
			if (status === "waiting") return "waiting";
			if (status === "failure") return "failure";
			if (status === "interrupted") return "interrupted";
			if (status === "running") return "active";
			if (status === "unknown") return "partial";
			return isLatest ? "current" : "settled";
		}
		function turnOverviewSummary(turn) {
			const executionCount = turn.groups.reduce((sum, group) => sum + group.executionCount, 0);
			return [`${turn.groups.length} 个阶段`, executionCount > 0 ? `${executionCount} 次执行` : null].filter((part) => part !== null).join(" · ");
		}
		function turnNeedsDefaultDisclosure(state, isLatest) {
			return isLatest || state === "active" || state === "waiting" || state === "partial";
		}
		// src/observation/performance.ts
		function outputTokensOf(usage) {
			if (typeof usage !== "object" || usage === null || !("outputTokens" in usage)) return null;
			const value = usage.outputTokens;
			return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
		}
		function toolDurationOf(turn) {
			let durationMs = 0;
			let sampled = false;
			for (const group of turn.groups) for (const item of group.items) {
				if (item.source !== "tool" || item.durationMs === null) continue;
				durationMs += item.durationMs;
				sampled = true;
			}
			return sampled ? durationMs : null;
		}
		function foldAssistantNodes(nodes) {
			const folds = /* @__PURE__ */ new Map();
			for (const node of nodes) {
				if (node.kind !== "assistant") continue;
				const timing = node.timing;
				const ttftMs = timing !== void 0 && timing.stepStartTime !== null && timing.firstTokenTime !== null ? Math.max(0, timing.firstTokenTime - timing.stepStartTime) : null;
				const modelMs = timing !== void 0 && timing.stepStartTime !== null ? Math.max(0, timing.completedTime - timing.stepStartTime) : null;
				const decodeMs = timing !== void 0 && timing.firstTokenTime !== null ? Math.max(0, timing.completedTime - timing.firstTokenTime) : null;
				const outputTokens = outputTokensOf(node.usage);
				let fold = folds.get(node.turn);
				if (fold === void 0) {
					fold = {
						firstStep: node.step,
						firstStepTtftMs: ttftMs,
						modelMs: 0,
						modelSampled: false,
						decodeMs: 0,
						outputTokens: 0,
						decodeSampled: false
					};
					folds.set(node.turn, fold);
				} else if (node.step < fold.firstStep) {
					fold.firstStep = node.step;
					fold.firstStepTtftMs = ttftMs;
				}
				if (modelMs !== null) {
					fold.modelMs += modelMs;
					fold.modelSampled = true;
				}
				if (decodeMs !== null && outputTokens !== null) {
					fold.decodeMs += decodeMs;
					fold.outputTokens += outputTokens;
					fold.decodeSampled = true;
				}
			}
			return folds;
		}
		/**
		* Correlate durable assistant timing/usage with Watcher's occurrence-preserving Turns.
		* Missing timing or provider usage stays unavailable; this function never estimates it.
		*/
		function deriveTurnPerformance(nodes, turns) {
			const assistantFolds = foldAssistantNodes(nodes);
			const performance = /* @__PURE__ */ new Map();
			for (const turn of turns) {
				const fold = assistantFolds.get(turn.turn);
				const throughput = fold !== void 0 && fold.decodeSampled && fold.decodeMs > 0 ? {
					kind: "measured",
					decodeMs: fold.decodeMs,
					outputTokens: fold.outputTokens,
					tokensPerSecond: fold.outputTokens / (fold.decodeMs / 1e3)
				} : { kind: "unavailable" };
				performance.set(turn.turn, {
					modelMs: fold?.modelSampled === true ? fold.modelMs : null,
					toolMs: toolDurationOf(turn),
					ttftMs: fold?.firstStepTtftMs ?? null,
					throughput
				});
			}
			return performance;
		}
		function itemEndTime(item) {
			return item.resultTime ?? item.time;
		}
		function observedTurnRange(turn, live, now) {
			const items = turn.groups.flatMap((group) => group.items);
			const observedStarts = [...turn.groups.flatMap((group) => group.startTime === null ? [] : [group.startTime]), ...items.map((item) => item.time)];
			const observedEnds = [...turn.groups.flatMap((group) => group.endTime === null ? [] : [group.endTime]), ...items.map(itemEndTime)];
			const fallbackStart = observedStarts.length === 0 ? null : Math.min(...observedStarts);
			const fallbackEnd = observedEnds.length === 0 ? null : Math.max(...observedEnds);
			const startTime = turn.startTime ?? fallbackStart;
			const endTime = turn.endTime ?? (live ? now : fallbackEnd);
			if (startTime === null || endTime === null) return null;
			return {
				startTime,
				endTime: Math.max(startTime, endTime),
				exactBounds: turn.startTime !== null && (turn.endTime !== null || live)
			};
		}
		/** Settled Turn duration, live current duration, or a lower bound for a clipped Turn start. */
		function turnElapsedReading(turn, live, now) {
			const range = observedTurnRange(turn, live, now);
			if (range === null) return { kind: "unavailable" };
			return {
				kind: range.exactBounds ? "exact" : "lower-bound",
				durationMs: range.endTime - range.startTime
			};
		}
		function boundedElapsed(startTime, endTime, live, now) {
			if (startTime === null) return null;
			const end = endTime ?? (live ? now : null);
			return end === null ? null : Math.max(0, end - startTime);
		}
		/** One phase's wall-clock span from its first Step start to its last Step end. */
		function groupElapsedMs(group, live, now) {
			return boundedElapsed(group.startTime, group.endTime, live, now);
		}
		/** One Step's wall-clock span, including model, tools, and in-step waits. */
		function stepElapsedMs(step, live, now) {
			return boundedElapsed(step.startTime, step.endTime, live, now);
		}
		/** One execution's settled duration or live elapsed interval. */
		function itemElapsedMs(item, live, now) {
			return item.durationMs ?? (live ? Math.max(0, now - item.time) : null);
		}
		function unionDuration(intervals) {
			const sorted = [...intervals].sort((left, right) => left.startTime - right.startTime || left.endTime - right.endTime);
			const first = sorted[0];
			if (first === void 0) return 0;
			let startTime = first.startTime;
			let endTime = first.endTime;
			let durationMs = 0;
			for (const interval of sorted.slice(1)) {
				if (interval.startTime <= endTime) {
					endTime = Math.max(endTime, interval.endTime);
					continue;
				}
				durationMs += Math.max(0, endTime - startTime);
				startTime = interval.startTime;
				endTime = interval.endTime;
			}
			return durationMs + Math.max(0, endTime - startTime);
		}
		/**
		* Decompose the loaded session span into DSH Turn intervals and time between Turns.
		* Partial history is labelled as a window; missing Turn starts use observed work only.
		*/
		function deriveSessionTiming(picture, now) {
			const latestTurn = picture.turns.at(-1)?.turn ?? null;
			const ranges = picture.turns.flatMap((turn) => {
				const range = observedTurnRange(turn, picture.running && turn.turn === latestTurn, now);
				return range === null ? [] : [range];
			});
			if (ranges.length === 0) return { kind: "unavailable" };
			const startTime = Math.min(...ranges.map((range) => range.startTime));
			const endTime = picture.running ? Math.max(startTime, now) : Math.max(...ranges.map((range) => range.endTime));
			const elapsedMs = Math.max(0, endTime - startTime);
			const activeTurnMs = Math.min(elapsedMs, unionDuration(ranges));
			return {
				kind: "measured",
				coverage: picture.partialHistory || ranges.some((range) => !range.exactBounds) ? "partial" : "complete",
				startTime,
				endTime,
				elapsedMs,
				activeTurnMs,
				betweenTurnMs: Math.max(0, elapsedMs - activeTurnMs)
			};
		}
		/** Whole tokens from ten up, one decimal below, matching DSH's RC8 chat chrome. */
		function formatTokensPerSecond(tokensPerSecond) {
			const clamped = Math.max(0, tokensPerSecond);
			return clamped >= 10 ? String(Math.round(clamped)) : String(Math.round(clamped * 10) / 10);
		}
		// src/client/step-timeline.ts
		/** Compose the visible rows owned by one authoritative DSH Step. */
		function stepTimelineEntries(step) {
			const occurrences = step.items.filter((item) => item.source !== "model").map((item, occurrenceIndex) => ({
				kind: "occurrence",
				item,
				occurrenceIndex
			}));
			if (step.model === null) return occurrences;
			const firstAgentOccurrence = occurrences.findIndex((entry) => entry.item.source !== "user");
			const modelIndex = firstAgentOccurrence < 0 ? occurrences.length : firstAgentOccurrence;
			return [
				...occurrences.slice(0, modelIndex),
				{
					kind: "model",
					trace: step.model
				},
				...occurrences.slice(modelIndex)
			];
		}
		// src/client/disclosure-depth.ts
		function emptyLayerOverrides() {
			return {
				phase: {},
				step: {},
				cluster: {},
				model: {},
				reasoning: {}
			};
		}
		function createDisclosureState(depth = "overview") {
			return {
				depth,
				turns: {},
				layers: emptyLayerOverrides()
			};
		}
		/** Overview keeps the automatic Turn policy; detail opens every Turn by default. */
		function turnDisclosureOpen(state, turn, overviewDefaultOpen) {
			return state.turns[turn] ?? (state.depth === "detail" || overviewDefaultOpen);
		}
		/** Overview stops at phase headers; detail opens every nested level by default. */
		function layerDisclosureOpen(state, layer, key) {
			return state.layers[layer][key] ?? state.depth === "detail";
		}
		function setLayerDisclosure(state, layer, key, open) {
			return {
				...state,
				layers: {
					...state.layers,
					[layer]: {
						...state.layers[layer],
						[key]: open
					}
				}
			};
		}
		function toggleTurnDisclosure(state, turn, overviewDefaultOpen) {
			return {
				...state,
				turns: {
					...state.turns,
					[turn]: !turnDisclosureOpen(state, turn, overviewDefaultOpen)
				}
			};
		}
		function toggleLayerDisclosure(state, layer, key) {
			return setLayerDisclosure(state, layer, key, !layerDisclosureOpen(state, layer, key));
		}
		/** Choosing a depth applies it immediately instead of inheriting stale manual folds. */
		function chooseDisclosureDepth(depth) {
			return createDisclosureState(depth);
		}
		/** Session-specific ids may change, while the user's chosen depth remains useful. */
		function resetDisclosureOverrides(state) {
			return createDisclosureState(state.depth);
		}
		// src/client/Watcher.tsx
		const PANEL_GAP = 8;
		const PANEL_MARGIN = 12;
		const INSPECTOR_EXIT_FALLBACK_MS = 570;
		const UNPLACED_PANEL_STYLE = {
			visibility: "hidden",
			left: 0,
			top: 0
		};
		const CODE_TOOLBAR_LABELS = Object.freeze({
			codeLabel: "代码块",
			wrapLabel: "自动换行",
			unwrapLabel: "取消自动换行"
		});
		const MARKDOWN_LABELS = Object.freeze({
			code: Object.freeze({
				copyLabel: "复制",
				copiedLabel: "已复制",
				toolbarLabels: CODE_TOOLBAR_LABELS
			}),
			footnotes: "脚注"
		});
		const TERMINAL_LABELS = Object.freeze({
			commandLine: (line) => `命令行 ${line}`,
			signal: (signal) => `信号 ${signal}`,
			exitCode: (exitCode) => `退出码 ${exitCode}`,
			noExitCode: "未正常退出",
			running: "运行中",
			failed: "失败",
			done: "完成",
			copy: "复制",
			copied: "已复制",
			noOutput: "没有输出",
			collapseAria: "收起终端输出",
			collapse: "收起",
			expandAria: (hidden) => `展开其余 ${hidden} 行终端输出`,
			expand: (hidden) => `展开 ${hidden} 行`
		});
		const READ_LABELS = Object.freeze({
			...CODE_TOOLBAR_LABELS,
			window: (shown, total) => `显示 ${shown}/${total} 行`,
			copy: "复制",
			copied: "已复制",
			collapseAria: "收起文件内容",
			expandAria: (hidden) => `展开其余 ${hidden} 行文件内容`,
			collapse: "收起",
			expand: (hidden) => `展开 ${hidden} 行`
		});
		const DIFF_LABELS = Object.freeze({
			...CODE_TOOLBAR_LABELS,
			copy: "复制",
			copied: "已复制",
			collapseAria: "收起变更内容",
			expandAria: (hidden) => `展开其余 ${hidden} 行变更`,
			collapse: "收起",
			expand: (hidden) => `展开 ${hidden} 行`
		});
		const JSON_LABELS = Object.freeze({
			copyValue: "复制值",
			copyJson: "复制 JSON",
			copyPath: "复制路径",
			copyPrettyJson: "复制格式化 JSON",
			copyCompactJson: "复制紧凑 JSON",
			copied: "已复制",
			copyFailed: "复制失败",
			collapseNode: "收起节点",
			expandNode: "展开节点",
			copyButtonTitle: (action) => action
		});
		const STATUS_LABEL = {
			running: "进行中",
			waiting: "等待你",
			success: "成功",
			failure: "失败",
			returned: "已返回",
			interrupted: "已中断",
			unknown: "未知"
		};
		function dotState(status) {
			if (status === "running") return "ongoing";
			if (status === "waiting") return "warning";
			if (status === "failure" || status === "interrupted") return "error";
			if (status === "success") return "done";
			return null;
		}
		/** True when the work picture carries an alert the header trigger must echo. */
		function edgeAlertOf(picture) {
			return picture.pendingCount > 0 || picture.now.status === "failure" || picture.now.status === "interrupted";
		}
		/** One-word health summary for the header trigger's aria state. */
		function summaryStateOf(picture) {
			return picture.pendingCount > 0 ? "等待确认" : picture.running ? "正在执行" : picture.now.status === "failure" ? "执行失败" : picture.now.status === "interrupted" ? "已中断" : picture.nodes.length > 0 ? "就绪" : "待命";
		}
		function StatusMark({ status, className }) {
			const state = dotState(status);
			return state === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: `${Watcher_module_css_default.neutralDot}${className === void 0 ? "" : ` ${className}`}`,
				"data-status": status,
				"aria-hidden": "true"
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.StateDot, {
				state,
				size: 10,
				className
			});
		}
		function formatDuration(durationMs) {
			if (durationMs === null) return null;
			if (durationMs < 1e3) return `${Math.round(durationMs)} ms`;
			const secondsWithDecimal = Math.round(durationMs / 100) / 10;
			if (secondsWithDecimal < 60) return `${secondsWithDecimal < 10 ? secondsWithDecimal.toFixed(1) : Math.round(secondsWithDecimal)} s`;
			const totalSeconds = Math.round(durationMs / 1e3);
			const minutes = Math.floor(totalSeconds / 60);
			const seconds = totalSeconds % 60;
			if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
			return `${minutes}m ${seconds}s`;
		}
		function turnDuration(turn, live, now) {
			const reading = turnElapsedReading(turn, live, now);
			if (reading.kind === "unavailable") return null;
			const duration = formatDuration(reading.durationMs);
			if (duration === null) return null;
			return {
				kind: reading.kind === "exact" ? "exact" : "partial",
				value: duration
			};
		}
		function useLiveClock(enabled) {
			const [now, setNow] = (0, react.useState)(() => Date.now());
			(0, react.useEffect)(() => {
				if (!enabled) return;
				setNow(Date.now());
				const timer = setInterval(() => setNow(Date.now()), 1e3);
				return () => clearInterval(timer);
			}, [enabled]);
			return now;
		}
		function rawOf(item) {
			if (item.rawText.trim() !== "") return item.rawText;
			try {
				return JSON.stringify(item.rawValue, null, 2) ?? String(item.rawValue);
			} catch {
				return String(item.rawValue);
			}
		}
		function isJsonValue(value) {
			return typeof value === "object" && value !== null;
		}
		function CopyRawButton({ text }) {
			const [copied, setCopied] = (0, react.useState)(false);
			const timerRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => () => {
				if (timerRef.current !== null) clearTimeout(timerRef.current);
			}, []);
			const copy = () => {
				(0, _deepseek_ai_dsh_client_ui_primitives.writeClipboard)(text).then((ok) => {
					if (!ok) return;
					setCopied(true);
					if (timerRef.current !== null) clearTimeout(timerRef.current);
					timerRef.current = setTimeout(() => setCopied(false), 1500);
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: Watcher_module_css_default.copyRaw,
				onClick: copy,
				"aria-label": copied ? "原始数据已复制" : "复制原始数据",
				children: [copied ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconCheckOutlineRegular, { size: 14 }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconCopyOutlineRegular, { size: 14 }), copied ? "已复制" : "复制"]
			});
		}
		function ResultPresentation({ presentation }) {
			switch (presentation.kind) {
				case "terminal": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.TerminalBlock, {
					command: presentation.command,
					cwd: presentation.cwd ?? void 0,
					output: presentation.output,
					exitCode: presentation.exitCode ?? void 0,
					signal: presentation.signal ?? void 0,
					running: presentation.running,
					maxLines: 18,
					labels: TERMINAL_LABELS
				});
				case "read": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.ReadBlock, {
					label: presentation.label,
					lang: presentation.lang ?? void 0,
					lines: presentation.lines,
					totalLines: presentation.totalLines,
					maxLines: 18,
					labels: READ_LABELS
				});
				case "diff": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.DiffBlock, {
					diffs: presentation.diffs,
					maxLines: 18,
					labels: DIFF_LABELS
				});
				case "json": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Watcher_module_css_default.jsonSurface,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.JsonTree, {
						data: presentation.data,
						label: "结构化结果",
						labels: JSON_LABELS
					})
				});
				case "text": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("article", {
					className: Watcher_module_css_default.documentResult,
					"data-watcher-document": "",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {
						text: presentation.text,
						labels: MARKDOWN_LABELS
					})
				});
				case "image": return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Watcher_module_css_default.artifactResult,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.artifactGlyph,
							"aria-hidden": "true",
							children: "▧"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "图片附件" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "附件已保留在本次会话记录中" }),
						isJsonValue(presentation.attachment) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.jsonSurface,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.JsonTree, {
								data: presentation.attachment,
								label: "图片附件信息",
								labels: JSON_LABELS
							})
						}) : null
					]
				});
				case "empty": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: Watcher_module_css_default.detailEmpty,
					children: "这次执行还没有可显示的结果"
				});
			}
		}
		function preferredItem(group) {
			return group.items.find((item) => item.status === "failure" && item.recoveredBy === null) ?? group.items.find((item) => item.status === "waiting" || item.status === "running") ?? group.items.at(-1) ?? null;
		}
		function itemPattern(item) {
			if (item.retryIndex > 0) return `重试 ${item.retryIndex} 次`;
			if (item.iterationIndex > 0) return `迭代第 ${item.iterationIndex + 1} 版`;
			if (item.recoveredBy !== null) return "后续已恢复";
			return null;
		}
		function safeLocalStorage() {
			try {
				return globalThis.localStorage;
			} catch {
				return;
			}
		}
		/** 订阅本地价格表变更事件，使单发请求费用估算随设置页保存实时刷新。 */
		function useRequestPricingTable() {
			const [table, setTable] = (0, react.useState)(() => mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())));
			(0, react.useEffect)(() => {
				const update = () => setTable(mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())));
				window.addEventListener("watcher-pricing-settings", update);
				return () => window.removeEventListener("watcher-pricing-settings", update);
			}, []);
			return table;
		}
		function ExecutionInspector({ group, selectedItemId, live, now, closing, onSelectItem, onBack, onExited }) {
			const [tab, setTab] = (0, react.useState)("result");
			const backBtnRef = (0, react.useRef)(null);
			const prevBtnRef = (0, react.useRef)(null);
			const nextBtnRef = (0, react.useRef)(null);
			const pendingStepFocus = (0, react.useRef)(null);
			const fallback = preferredItem(group);
			const selected = group.items.find((item) => item.id === selectedItemId) ?? fallback;
			const currentIndex = selected === null ? -1 : group.items.findIndex((item) => item.id === selected.id);
			const totalItems = group.items.length;
			const prevItem = currentIndex > 0 ? group.items[currentIndex - 1] : null;
			const nextItem = currentIndex >= 0 && currentIndex < totalItems - 1 ? group.items[currentIndex + 1] : null;
			(0, react.useEffect)(() => {
				backBtnRef.current?.focus({ preventScroll: true });
			}, []);
			(0, react.useEffect)(() => setTab("result"), [group.id, selected?.id]);
			(0, react.useLayoutEffect)(() => {
				const dir = pendingStepFocus.current;
				if (dir === null) return;
				pendingStepFocus.current = null;
				if (dir === "next" && nextItem === null) (prevItem !== null ? prevBtnRef.current : backBtnRef.current)?.focus({ preventScroll: true });
				else if (dir === "prev" && prevItem === null) (nextItem !== null ? nextBtnRef.current : backBtnRef.current)?.focus({ preventScroll: true });
			}, [
				selected?.id,
				prevItem,
				nextItem
			]);
			if (selected === null) return null;
			const duration = formatDuration(itemElapsedMs(selected, live && selected.status === "running", now));
			const raw = rawOf(selected);
			const hasInput = Object.keys(selected.args).length > 0;
			const pattern = itemPattern(selected);
			const displayIndex = currentIndex >= 0 ? currentIndex + 1 : 1;
			const hasGroupSignals = group.parallelStepCount > 0 || group.retryCount > 0 || group.iterationCount > 0 || group.unconfirmedFailureCount > 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
				className: Watcher_module_css_default.inspector,
				"aria-label": `${selected.title} 的执行详情`,
				"data-ud-check": "watcher-inspector",
				"data-ud-role": "panel",
				"data-closing": closing ? "" : void 0,
				onAnimationEnd: closing ? (event) => {
					if (event.target === event.currentTarget) onExited();
				} : void 0,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: Watcher_module_css_default.inspectorHeader,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.inspectorTopBar,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									ref: backBtnRef,
									type: "button",
									className: Watcher_module_css_default.inspectorBack,
									onClick: onBack,
									"aria-label": "返回工作路径",
									title: "返回工作路径",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
										size: 13,
										"aria-hidden": "true"
									}), "工作路径"]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("nav", {
									className: Watcher_module_css_default.inspectorStepper,
									"aria-label": "切换阶段内执行记录",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											ref: prevBtnRef,
											type: "button",
											className: Watcher_module_css_default.stepperBtn,
											disabled: prevItem === null,
											"aria-label": "上一条执行",
											title: "上一条执行",
											onClick: () => {
												if (prevItem !== null) {
													pendingStepFocus.current = "prev";
													onSelectItem(prevItem.id);
												}
											},
											children: "上一条"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: Watcher_module_css_default.stepperCount,
											"aria-live": "polite",
											children: [
												displayIndex,
												" / ",
												totalItems
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											ref: nextBtnRef,
											type: "button",
											className: Watcher_module_css_default.stepperBtn,
											disabled: nextItem === null,
											"aria-label": "下一条执行",
											title: "下一条执行",
											onClick: () => {
												if (nextItem !== null) {
													pendingStepFocus.current = "next";
													onSelectItem(nextItem.id);
												}
											},
											children: "下一条"
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.inspectorBreadcrumb,
								children: [
									"对话轮次 ",
									group.turn || "—",
									" · ",
									group.title,
									" · 步骤 ",
									selected.step || "—"
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: Watcher_module_css_default.inspectorTitle,
								id: `detail-title-${selected.id}`,
								children: selected.title
							}),
							selected.subtitle ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: Watcher_module_css_default.inspectorSubtitle,
								title: selected.subtitle,
								children: selected.subtitle
							}) : null,
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.statusLine,
								"data-status": selected.status,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusMark, { status: selected.status }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: STATUS_LABEL[selected.status] }),
									pattern === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Watcher_module_css_default.patternLabel,
										children: pattern
									}),
									duration !== null || selected.exitCode !== null || selected.signal !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: Watcher_module_css_default.location,
										children: [
											duration === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["耗时 ", duration] }),
											selected.exitCode === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												"data-error": selected.exitCode === 0 ? void 0 : "",
												children: ["退出码 ", selected.exitCode]
											}),
											selected.signal === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												"data-error": "",
												children: ["信号 ", selected.signal]
											})
										]
									}) : null
								]
							}),
							hasGroupSignals ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.groupSignals,
								"aria-label": "工作模式",
								children: [
									group.parallelStepCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
										"并行 ",
										group.parallelStepCount,
										" 次"
									] }) : null,
									group.retryCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										"data-retry": "",
										children: [
											"重试 ",
											group.retryCount,
											" 次"
										]
									}) : null,
									group.iterationCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
										"有 ",
										group.iterationCount,
										" 次迭代"
									] }) : null,
									group.unconfirmedFailureCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										"data-error": "",
										children: [group.unconfirmedFailureCount, " 条失败后未见成功证据"]
									}) : null
								]
							}) : null
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Watcher_module_css_default.inspectorBody,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: Watcher_module_css_default.detailSection,
							"aria-labelledby": `detail-title-${selected.id}`,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Watcher_module_css_default.tabs,
								role: "tablist",
								"aria-label": "执行数据",
								children: [
									["result", "结果"],
									["input", "输入"],
									["raw", "原始"]
								].map(([id, label]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									role: "tab",
									"aria-selected": tab === id,
									className: Watcher_module_css_default.tab,
									"data-active": tab === id ? "" : void 0,
									onClick: () => setTab(id),
									children: label
								}, id))
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.tabPanel,
								role: "tabpanel",
								children: [
									tab === "result" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ResultPresentation, { presentation: selected.presentation }) : null,
									tab === "input" ? hasInput ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Watcher_module_css_default.jsonSurface,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.JsonTree, {
											data: selected.args,
											label: "执行输入",
											labels: JSON_LABELS
										})
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Watcher_module_css_default.detailEmpty,
										children: "这条记录没有工具输入"
									}) : null,
									tab === "raw" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Watcher_module_css_default.rawPanel,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.rawToolbar,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "完整原始数据 · 不截断" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyRawButton, { text: raw })]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", { children: raw || "没有原始数据" })]
									}) : null
								]
							})]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("footer", {
						className: Watcher_module_css_default.inspectorFooter,
						children: "只读观察 · 不会改变 Agent"
					})
				]
			});
		}
		const SURFACE_BUCKETS = [
			{
				key: "system",
				label: "系统",
				color: "#8b5cf6"
			},
			{
				key: "tools",
				label: "工具",
				color: "#0ea5e9"
			},
			{
				key: "memory",
				label: "记忆",
				color: "#f59e0b"
			},
			{
				key: "files",
				label: "文件",
				color: "#22c55e"
			},
			{
				key: "results",
				label: "工具结果",
				color: "#ec4899"
			},
			{
				key: "conversation",
				label: "对话",
				color: "#6366f1"
			}
		];
		const fmtK = (n) => {
			if (!Number.isFinite(n)) return "0";
			const abs = Math.abs(n);
			if (abs >= 1e4) return `${(n / 1e3).toFixed(0)}K`;
			if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
			return String(Math.round(n));
		};
		const fmtSignedK = (n) => `${n < 0 ? "−" : "+"}${fmtK(Math.abs(n))}`;
		/**
		* Per-request detail column: the settled usage ledger plus the estimated
		* prompt composition/delta the engine snapshots at each settlement.
		* Shares the docked inspector frame so it swaps in place of ExecutionInspector.
		*/
		function RequestInspector({ request, trace, now, closing, hostSurface = false, onBack, onExited }) {
			const backBtnRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				backBtnRef.current?.focus({ preventScroll: true });
			}, []);
			const u = request.usage;
			const pricingTable = useRequestPricingTable();
			const costEstimate = (0, react.useMemo)(() => {
				if (u === null) return null;
				return estimateModelUsage({
					model: request.route?.model,
					input: u.input,
					output: u.output,
					cacheRead: u.cacheRead,
					cacheWrite: u.cacheWrite,
					tokens: u.tokens
				}, pricingTable);
			}, [
				u,
				request.route?.model,
				pricingTable
			]);
			const costText = costEstimate === null ? "未知" : formatEstimate(costEstimate, "zh");
			const costTitle = costEstimate?.status === "unknown" ? "当前模型或分项缺少本地单价，无法估算" : costEstimate?.status === "partial" ? "部分分项缺少本地单价，仅为已标价部分估算，非账单" : "按本地价格表估算，非账单";
			const stageMetrics = trace === null ? null : modelStageMetrics(trace, now);
			const prompt = u === null ? 0 : u.input + u.cacheRead + u.cacheWrite;
			const cachePct = u !== null && prompt > 0 ? Math.round(u.cacheRead / prompt * 100) : null;
			const surfaceTotal = Math.max(1, request.surface.total);
			const deltaRows = SURFACE_BUCKETS.map((b) => ({
				...b,
				value: request.delta[b.key]
			})).filter((row) => row.value !== 0).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
			const routeText = `${request.route?.provider ?? "未标注提供方"}/${request.route?.model ?? "未标注模型"}`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
				className: Watcher_module_css_default.inspector,
				"aria-label": `对话轮次 ${request.turn || "—"} 步骤 ${request.step || "—"} 的请求用量`,
				"data-ud-check": "watcher-inspector",
				"data-ud-role": "panel",
				"data-closing": closing ? "" : void 0,
				onAnimationEnd: closing ? (event) => {
					if (event.target === event.currentTarget) onExited();
				} : void 0,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: Watcher_module_css_default.inspectorHeader,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								ref: backBtnRef,
								type: "button",
								className: Watcher_module_css_default.inspectorBack,
								onClick: onBack,
								"aria-label": "返回工作路径",
								title: "返回工作路径",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
									size: 13,
									"aria-hidden": "true"
								}), "工作路径"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: Watcher_module_css_default.inspectorTitle,
								children: "请求透视"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
								className: Watcher_module_css_default.inspectorSummary,
								children: [
									"对话轮次 ",
									request.turn || "—",
									" · 步骤 ",
									request.step || "—",
									" · ",
									routeText
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.inspectorBody,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reqSection,
								"aria-label": "这一发用量",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sectionHeading,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "这一发用量" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: u === null ? "未上报" : "● 厂商上报" })]
								}), u === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: Watcher_module_css_default.reqNote,
									children: "这一发没有上报用量（可能被取消或失败）。"
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
									className: Watcher_module_css_default.reqMetrics,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "输入" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: u.input.toLocaleString("zh-CN") })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "缓存命中" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: u.cacheReported === false ? "未上报" : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [u.cacheRead.toLocaleString("zh-CN"), cachePct === null ? "" : ` · ${cachePct}%`] }) })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "缓存写入" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: u.cacheWrite.toLocaleString("zh-CN") })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "输出" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: u.output.toLocaleString("zh-CN") })]
										}),
										u.reasoning === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "推理" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: u.reasoning.toLocaleString("zh-CN") })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											title: costTitle,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "估算费用" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: costText })]
										})
									]
								}), u.cacheReported !== false && cachePct !== null && cachePct < 60 && prompt > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: Watcher_module_css_default.reqNote,
									children: "缓存命中偏低 — 前缀可能被注入、文件变更或压缩打断。"
								}) : null] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reqSection,
								"aria-label": "这发装了什么",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Watcher_module_css_default.sectionHeading,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "这发装了什么" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "~按内容长度估算" })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Watcher_module_css_default.reqBar,
										role: "img",
										"aria-label": "提示词构成",
										children: SURFACE_BUCKETS.filter((b) => request.surface[b.key] > 0).map((b) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
											style: {
												flexGrow: request.surface[b.key],
												background: b.color
											},
											title: `${b.label} ~${fmtK(request.surface[b.key])}`
										}, b.key))
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: Watcher_module_css_default.reqLegend,
										children: SURFACE_BUCKETS.map((b) => {
											const value = request.surface[b.key];
											if (value <= 0) return null;
											return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Watcher_module_css_default.reqLegendItem,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
														style: { background: b.color },
														"aria-hidden": "true"
													}),
													b.label,
													" ",
													Math.round(value / surfaceTotal * 100),
													"%"
												]
											}, b.key);
										})
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reqSection,
								"aria-label": "这发新增",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sectionHeading,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "这发新增" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: hostSurface ? "会话外压缩不会出现在这里" : "相对上一发 · ~估算" })]
								}), hostSurface ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: Watcher_module_css_default.reqNote,
									children: "较上一发只比较 Harness 会话水面，会话外压缩不会出现在这条差值里。"
								}) : deltaRows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: Watcher_module_css_default.reqNote,
									children: "与上一发相比提示词没有变化。"
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.reqDeltas,
									children: [deltaRows.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Watcher_module_css_default.reqDelta,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
												style: { background: row.color },
												"aria-hidden": "true"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Watcher_module_css_default.reqDeltaLabel,
												children: row.label
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Watcher_module_css_default.reqDeltaValue,
												"data-negative": row.value < 0 ? "" : void 0,
												children: fmtSignedK(row.value)
											})
										]
									}, row.key)), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: Watcher_module_css_default.reqDelta,
										"data-total": "",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.reqDeltaLabel,
											children: "合计"
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.reqDeltaValue,
											"data-negative": request.delta.total < 0 ? "" : void 0,
											children: fmtSignedK(request.delta.total)
										})]
									})]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reqSection,
								"aria-label": "耗时",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sectionHeading,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "耗时" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "● 日志计时" })]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
									className: Watcher_module_css_default.reqMetrics,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "首个响应" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(request.firstMs) ?? "未记录" })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "可见推理" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(request.reasoningMs) ?? "未记录" })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "输出 / 工具意图" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: stageMetrics === null ? "未记录" : formatDuration(stageMetrics.outputMs) ?? "时间戳不可用" })]
										}),
										stageMetrics !== null && stageMetrics.unattributedMs !== null && stageMetrics.unattributedMs > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "重试 / 未归因" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(stageMetrics.unattributedMs) })]
										}) : null,
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.reqMetric,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "模型总耗时" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(request.modelMs) ?? "未记录" })]
										})
									]
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("footer", {
						className: Watcher_module_css_default.inspectorFooter,
						children: "只读观察 · 不会改变 Agent"
					})
				]
			});
		}
		function IconLivingEye({ size = 17 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				className: Watcher_module_css_default.eye,
				"data-ud-motion": "watcher-eye-scan",
				width: size,
				height: size,
				viewBox: "0 0 18 18",
				fill: "none",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
					className: Watcher_module_css_default.eyeBlink,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						className: Watcher_module_css_default.eyeOutline,
						fill: "currentColor",
						fillRule: "evenodd",
						d: "M9 3.25c-3.93 0-7.03 2.88-7.9 5.75.87 2.87 3.97 5.75 7.9 5.75s7.03-2.88 7.9-5.75C16.03 6.13 12.93 3.25 9 3.25Zm0 9.95A4.2 4.2 0 1 1 9 4.8a4.2 4.2 0 0 1 0 8.4Z"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
						className: Watcher_module_css_default.eyePupil,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
							cx: "9",
							cy: "9",
							r: "2.05",
							fill: "currentColor"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
							cx: "9.65",
							cy: "8.35",
							r: "0.45",
							fill: "var(--dsw-specific-menu)",
							opacity: "0.9"
						})]
					})]
				})
			});
		}
		function groupBadges(group) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: Watcher_module_css_default.groupBadges,
				"aria-hidden": "true",
				children: [
					group.parallelStepCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						"data-kind": "parallel",
						children: group.parallelStepCount === 1 ? "并行" : `并行 ${group.parallelStepCount} 组`
					}) : null,
					group.retryCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						"data-kind": "retry",
						children: ["重试 ", group.retryCount]
					}) : null,
					group.iterationCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						"data-kind": "iteration",
						children: ["迭代 ", group.iterationCount]
					}) : null
				]
			});
		}
		function showOverviewTag(state) {
			return state === "waiting" || state === "failure" || state === "interrupted" || state === "partial";
		}
		function itemMeta(item, { branch, step }) {
			return [
				step === null ? null : `步骤 ${step || "—"}`,
				item.toolName ?? item.source,
				branch === null ? null : `分支 ${branch}`,
				itemPattern(item)
			].filter((part) => part !== null && part !== "").join(" · ");
		}
		function branchNumberOf(step, item) {
			if (!step.parallel) return null;
			const index = step.items.findIndex((candidate) => candidate.id === item.id);
			return index < 0 ? null : index + 1;
		}
		function clusterBasisLabel(cluster) {
			if (cluster.executionCount < 2) return null;
			if (cluster.basis === "mutable-target" || cluster.basis === "shared-target") return "同一目标";
			if (cluster.basis === "exact-call") return "同一指令";
			return null;
		}
		function reasoningAttemptDuration(attempt, now) {
			if (attempt.firstReasoningTime === null || attempt.lastReasoningTime === null) return null;
			const end = attempt.kind === "running" && attempt.firstOutputTime === null ? now : attempt.lastReasoningTime;
			return Math.max(0, end - attempt.firstReasoningTime);
		}
		function reasoningAttemptState(attempt) {
			if (attempt.kind === "running") return "生成中";
			if (attempt.kind === "retried") return "已重试";
			if (attempt.kind === "interrupted") return "已中断";
			return "已完成";
		}
		function reasoningAttemptMeta(attempt, now) {
			const duration = formatDuration(reasoningAttemptDuration(attempt, now));
			return [
				reasoningAttemptState(attempt),
				duration ?? "分段耗时不可用",
				`${attempt.fragments.length} 个流片段`,
				attempt.kind === "retried" ? `等待重试 ${formatDuration(attempt.retryDelayMs) ?? "—"}` : null
			].filter((value) => value !== null).join(" · ");
		}
		function ModelStage({ trace, stepId, anchorId, now, open, disclosure, request, pendingEstimate, hostSurface = false, onToggle, onToggleReasoning, onOpenRequest }) {
			const metrics = modelStageMetrics(trace, now);
			const hasReasoning = hasReasoningEvidence(trace);
			const total = formatDuration(metrics.totalMs);
			const visibleReasoning = formatDuration(metrics.visibleReasoningMs);
			const reasoningAttempts = trace.attempts.filter((attempt) => attempt.reasoningText.trim() !== "");
			const summary = [
				total === null ? "时间不完整" : `模型 ${total}`,
				hasReasoning ? visibleReasoning === null ? "可见推理已记录" : `可见推理 ${visibleReasoning}` : null,
				trace.reasoningTokens === null ? null : `${trace.reasoningTokens.toLocaleString("zh-CN")} 推理 token`,
				metrics.live ? "进行中" : null
			].filter((value) => value !== null).join(" · ");
			const bodyId = `watcher-model-stage-${stepId}`;
			const requestChip = (() => {
				if (request !== void 0) {
					const u = request.usage;
					if (u === null) return null;
					const prompt = u.input + u.cacheRead + u.cacheWrite;
					const cacheUnknown = u.cacheReported === false;
					const pct = cacheUnknown || prompt <= 0 ? null : Math.round(u.cacheRead / prompt * 100);
					const delta = request.delta.total;
					const deltaNote = hostSurface ? "较上一发不含会话外压缩，不把水面差值当作提示词真实增减" : `提示词较上一发 ${fmtSignedK(delta)}（~估算）`;
					const label = hostSurface ? `${fmtK(prompt)} · ${pct === null ? "—" : `${pct}%`}` : `${fmtK(prompt)} · ${pct === null ? "—" : `${pct}%`} · ${fmtSignedK(delta)}`;
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: Watcher_module_css_default.requestChip,
						title: `请求用量 ${prompt.toLocaleString("zh-CN")} token（● 厂商上报）· 缓存命中 ${cacheUnknown ? "未上报" : `${pct ?? "—"}%`} · ${deltaNote} · 点击查看请求透视`,
						"aria-label": `查看请求透视：${label}`,
						onClick: (event) => {
							event.stopPropagation();
							onOpenRequest?.(request);
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
							size: 10,
							className: Watcher_module_css_default.requestChipChevron,
							"aria-hidden": "true"
						})]
					});
				}
				if (pendingEstimate !== null && pendingEstimate !== void 0 && pendingEstimate > 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: Watcher_module_css_default.requestChip,
					"data-live": "",
					title: "本发请求正在进行；精确用量在模型结算后显示，当前为下一发提示词估算 ○",
					children: [
						"~",
						fmtK(pendingEstimate),
						" ○"
					]
				});
				return null;
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				id: anchorId,
				className: Watcher_module_css_default.modelStage,
				"data-live": metrics.live ? "" : void 0,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Watcher_module_css_default.modelStageHead,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: Watcher_module_css_default.modelStageToggle,
						"aria-expanded": open,
						"aria-controls": bodyId,
						title: "模型阶段只使用 DSH 会话中供应商公开写入的事件",
						onClick: onToggle,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
								size: 11,
								className: Watcher_module_css_default.modelStageChevron
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Watcher_module_css_default.modelStageGlyph,
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Watcher_module_css_default.modelStageCopy,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Watcher_module_css_default.modelStageTitle,
									children: "模型阶段"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Watcher_module_css_default.modelStageSummary,
									children: summary
								})]
							})
						]
					}), requestChip]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					id: bodyId,
					className: Watcher_module_css_default.modelStageBody,
					hidden: !open,
					children: reasoningAttempts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Watcher_module_css_default.modelStageNote,
						children: "本 Step 没有供应商可见推理记录"
					}) : reasoningAttempts.length === 1 ? (() => {
						const attempt = reasoningAttempts[0];
						const meta = reasoningAttemptMeta(attempt, now);
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Watcher_module_css_default.reasoningAttempts,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: Watcher_module_css_default.modelStageNote,
								children: "仅展示供应商写入 DSH 会话的可见 reasoning；不补写未记录内容。"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reasoningInline,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.reasoningInlineHeader,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Watcher_module_css_default.reasoningLabel,
										children: "推理记录"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: Watcher_module_css_default.reasoningInlineMeta,
										children: meta
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("article", {
									className: Watcher_module_css_default.reasoningBody,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {
										text: attempt.reasoningText,
										labels: MARKDOWN_LABELS
									})
								})]
							})]
						});
					})() : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.reasoningAttempts,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: Watcher_module_css_default.modelStageNote,
							children: "仅展示供应商写入 DSH 会话的可见 reasoning；不补写未记录内容。"
						}), reasoningAttempts.map((attempt) => {
							const key = `${stepId}:attempt:${attempt.attempt}`;
							const reasoningOpen = layerDisclosureOpen(disclosure, "reasoning", key);
							const meta = reasoningAttemptMeta(attempt, now);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.reasoningDisclosure,
								"data-open": reasoningOpen ? "" : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: Watcher_module_css_default.reasoningToggle,
									"aria-expanded": reasoningOpen,
									"aria-controls": `watcher-reasoning-${key}`,
									onClick: () => onToggleReasoning(key),
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
											size: 11,
											className: Watcher_module_css_default.reasoningChevron
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.reasoningLabel,
											children: `尝试 ${attempt.attempt}`
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.reasoningMeta,
											children: meta
										})
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("article", {
									id: `watcher-reasoning-${key}`,
									className: Watcher_module_css_default.reasoningBody,
									hidden: !reasoningOpen,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {
										text: attempt.reasoningText,
										labels: MARKDOWN_LABELS
									})
								})]
							}, key);
						})]
					})
				})]
			});
		}
		function OverviewOccurrenceButton({ item, occurrenceNumber, branch, step, live, selected, now, onSelect }) {
			const duration = formatDuration(itemElapsedMs(item, live, now));
			const meta = itemMeta(item, {
				branch,
				step
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: Watcher_module_css_default.overviewOccurrence,
				"data-selected": selected ? "" : void 0,
				"data-current": live ? "" : void 0,
				"data-status": item.status,
				"data-watcher-step": item.step === null ? void 0 : `${item.turn}:${item.step}`,
				"data-ud-motion": "watcher-live-append",
				"aria-current": live ? "step" : void 0,
				"aria-pressed": selected,
				"aria-label": `记录 ${occurrenceNumber}，${item.title}，${meta}${duration === null ? "" : `，耗时 ${duration}`}，${STATUS_LABEL[item.status]}`,
				onClick: onSelect,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Watcher_module_css_default.overviewOccurrenceIndex,
						children: String(occurrenceNumber).padStart(2, "0")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Watcher_module_css_default.overviewOccurrenceDotSlot,
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusMark, {
							status: item.status,
							className: Watcher_module_css_default.overviewOccurrenceDot
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: Watcher_module_css_default.overviewOccurrenceCopy,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Watcher_module_css_default.overviewOccurrenceTitle,
							children: item.title
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Watcher_module_css_default.overviewOccurrenceMeta,
							children: meta
						})]
					}),
					duration === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: Watcher_module_css_default.overviewOccurrenceDuration,
						children: duration
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
						size: 12,
						className: Watcher_module_css_default.overviewOccurrenceChevron
					})
				]
			});
		}
		function PhaseOverview({ group, domPrefix, isNow, running, now, selectedGroup, selectedItemId, observationMode, open, disclosure, requestForStep, pendingForStep, hostSurface = false, onToggle, onToggleLayer, onToggleReasoning, onSelectItem, onOpenRequest }) {
			const phaseState = overviewStateOf(group.status, isNow);
			const phaseDuration = formatDuration(groupElapsedMs(group, isNow && running, now));
			const phaseSummary = [
				`${group.steps.length} 个步骤`,
				`${group.executionCount} 次执行`,
				phaseDuration
			].filter((part) => part !== null).join(" · ");
			const latestItemId = group.items.at(-1)?.id ?? null;
			const clusters = clusterWorkItems(group.items.filter((item) => item.source !== "model"));
			const modelSteps = group.steps.filter((step) => step.model !== null);
			const groupedModelsKey = `${group.id}:model-list`;
			const groupedModelsOpen = layerDisclosureOpen(disclosure, "model", groupedModelsKey);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: Watcher_module_css_default.phase,
				"data-selected": selectedGroup ? "" : void 0,
				"data-now": isNow ? "" : void 0,
				"data-overview-state": phaseState,
				"aria-label": `${group.title}，${phaseSummary}，${OVERVIEW_STATE_LABEL[phaseState]}`,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("header", {
					className: Watcher_module_css_default.phaseHeader,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: Watcher_module_css_default.phaseToggle,
						"aria-expanded": open,
						"aria-controls": `watcher-phase-body-${group.id}`,
						"aria-label": `${group.title}，${phaseSummary}，${open ? "收起阶段" : "展开阶段"}`,
						onClick: onToggle,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Watcher_module_css_default.phaseMarker,
								"data-state": phaseState,
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
								size: 12,
								className: Watcher_module_css_default.phaseChevron
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: Watcher_module_css_default.phaseCopy,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: Watcher_module_css_default.phaseTitleLine,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.phaseTitle,
											"data-watcher-group-title": "",
											children: group.title
										}),
										groupBadges(group),
										showOverviewTag(phaseState) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.overviewTag,
											"data-state": phaseState,
											children: OVERVIEW_STATE_LABEL[phaseState]
										}) : null
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: Watcher_module_css_default.phaseMeta,
									children: phaseSummary
								})]
							})
						]
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					id: `watcher-phase-body-${group.id}`,
					hidden: !open,
					children: observationMode === "itemized" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Watcher_module_css_default.stepTimeline,
						"data-observation-mode": "itemized",
						children: group.steps.map((step) => {
							const stepLive = isNow && running && step.items.some((item) => item.id === latestItemId && item.status === "running");
							const stepDuration = formatDuration(stepElapsedMs(step, stepLive, now));
							const stepOpen = layerDisclosureOpen(disclosure, "step", step.id);
							const modelDuration = formatDuration((step.model === null ? null : modelStageMetrics(step.model, now))?.totalMs ?? null);
							const showStepTotal = stepDuration !== null && stepDuration !== modelDuration;
							const modelOpen = layerDisclosureOpen(disclosure, "model", step.id);
							const timelineEntries = stepTimelineEntries(step);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								id: `${domPrefix}-${step.turn}-step-${step.step}`,
								className: Watcher_module_css_default.overviewStep,
								"data-current": stepLive ? "" : void 0,
								"data-parallel": step.parallel ? "" : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("header", {
									className: Watcher_module_css_default.overviewStepHeader,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										className: Watcher_module_css_default.stepToggle,
										"aria-expanded": stepOpen,
										"aria-controls": `watcher-step-body-${step.id}`,
										"aria-label": `步骤 ${step.step || "—"}，${step.executionCount} 次执行${stepDuration === null ? "" : `，耗时 ${stepDuration}`}，${stepOpen ? "收起步骤" : "展开步骤"}`,
										onClick: () => onToggleLayer("step", step.id),
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
												size: 11,
												className: Watcher_module_css_default.stepChevron
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Watcher_module_css_default.overviewStepLabel,
												children: ["步骤 ", step.step || "—"]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Watcher_module_css_default.overviewStepSignals,
												children: [
													step.parallel ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: Watcher_module_css_default.parallelLabel,
														children: [step.executionCount, " 项并行"]
													}) : step.executionCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [step.executionCount, " 次"] }) : null,
													modelDuration === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["模型 ", modelDuration] }),
													showStepTotal ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["总 ", stepDuration] }) : null
												]
											})
										]
									})
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									id: `watcher-step-body-${step.id}`,
									className: Watcher_module_css_default.overviewOccurrences,
									hidden: !stepOpen,
									children: timelineEntries.map((entry) => {
										if (entry.kind === "model") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelStage, {
											trace: entry.trace,
											stepId: step.id,
											anchorId: `${domPrefix}-${step.turn}-step-${step.step}-model`,
											now,
											open: modelOpen,
											disclosure,
											request: requestForStep(step.turn, step.step),
											pendingEstimate: pendingForStep(step.turn, step.step),
											hostSurface,
											onToggle: () => onToggleLayer("model", step.id),
											onToggleReasoning: (key) => onToggleReasoning(key, step.id),
											onOpenRequest
										}, `model:${step.id}`);
										const item = entry.item;
										return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewOccurrenceButton, {
											item,
											occurrenceNumber: group.items.findIndex((candidate) => candidate.id === item.id) + 1,
											branch: step.parallel ? entry.occurrenceIndex + 1 : null,
											step: null,
											live: stepLive && item.id === latestItemId && item.status === "running",
											selected: selectedGroup && selectedItemId === item.id,
											now,
											onSelect: () => onSelectItem(item)
										}, item.id);
									})
								})]
							}, step.id);
						})
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.analysisClusters,
						"data-observation-mode": "grouped",
						children: [modelSteps.length === 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: Watcher_module_css_default.groupedModelStages,
							"data-open": groupedModelsOpen ? "" : void 0,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: Watcher_module_css_default.groupedModelToggle,
								"aria-expanded": groupedModelsOpen,
								"aria-controls": `watcher-grouped-models-${group.id}`,
								onClick: () => onToggleLayer("model", groupedModelsKey),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
									size: 11,
									className: Watcher_module_css_default.groupedModelChevron
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "模型阶段汇总" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [modelSteps.length, " 个 Step · 按 Step 保留，不合并推理"] })] })]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								id: `watcher-grouped-models-${group.id}`,
								className: Watcher_module_css_default.groupedModelList,
								hidden: !groupedModelsOpen,
								children: modelSteps.map((step) => {
									const modelOpen = layerDisclosureOpen(disclosure, "model", step.id);
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										id: `${domPrefix}-${step.turn}-step-${step.step}-model`,
										"data-watcher-step": `${step.turn}:${step.step}`,
										className: Watcher_module_css_default.groupedModelStep,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: Watcher_module_css_default.groupedModelStepLabel,
											children: ["步骤 ", step.step || "—"]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelStage, {
											trace: step.model,
											stepId: `${step.id}:grouped`,
											now,
											open: modelOpen,
											disclosure,
											request: requestForStep(step.turn, step.step),
											pendingEstimate: pendingForStep(step.turn, step.step),
											hostSurface,
											onToggle: () => onToggleLayer("model", step.id),
											onToggleReasoning: (key) => onToggleReasoning(key, step.id),
											onOpenRequest
										})]
									}, step.id);
								})
							})]
						}), clusters.map((cluster) => {
							if (cluster.executionCount === 1) {
								const item = cluster.items[0];
								const sourceStep = group.steps.find((step) => step.items.some((candidate) => candidate.id === item.id));
								const branch = sourceStep === void 0 ? null : branchNumberOf(sourceStep, item);
								return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Watcher_module_css_default.analysisSingleton,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewOccurrenceButton, {
										item,
										occurrenceNumber: group.items.findIndex((candidate) => candidate.id === item.id) + 1,
										branch,
										step: item.step,
										live: isNow && running && item.id === latestItemId && item.status === "running",
										selected: selectedGroup && selectedItemId === item.id,
										now,
										onSelect: () => onSelectItem(item)
									})
								}, cluster.id);
							}
							const clusterOpen = layerDisclosureOpen(disclosure, "cluster", cluster.id);
							const basisLabel = clusterBasisLabel(cluster);
							const outcome = clusterOutcomeSummary(cluster);
							const clusterMeta = [
								basisLabel,
								`${cluster.executionCount} 次执行`,
								`${cluster.stepCount} 个步骤`,
								outcome
							].filter((part) => part !== null && part !== "").join(" · ");
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
								className: Watcher_module_css_default.analysisCluster,
								"data-open": clusterOpen ? "" : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: Watcher_module_css_default.analysisClusterToggle,
									"aria-expanded": clusterOpen,
									"aria-controls": `watcher-cluster-body-${cluster.id}`,
									"aria-label": `${cluster.title}，${clusterMeta}，${clusterOpen ? "收起同类执行" : "展开同类执行"}`,
									onClick: () => onToggleLayer("cluster", cluster.id),
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
											size: 11,
											className: Watcher_module_css_default.analysisClusterChevron
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Watcher_module_css_default.analysisClusterDotSlot,
											"aria-hidden": "true",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StatusMark, {
												status: cluster.latestStatus,
												className: Watcher_module_css_default.analysisClusterDot
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: Watcher_module_css_default.analysisClusterCopy,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Watcher_module_css_default.analysisClusterTitle,
												children: cluster.title
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Watcher_module_css_default.analysisClusterMeta,
												children: clusterMeta
											})]
										}),
										cluster.executionCount > 1 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: Watcher_module_css_default.analysisClusterCount,
											children: ["×", cluster.executionCount]
										}) : null
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									id: `watcher-cluster-body-${cluster.id}`,
									className: Watcher_module_css_default.analysisClusterItems,
									hidden: !clusterOpen,
									children: cluster.items.map((item) => {
										const sourceStep = group.steps.find((step) => step.items.some((candidate) => candidate.id === item.id));
										const branch = sourceStep === void 0 ? null : branchNumberOf(sourceStep, item);
										return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewOccurrenceButton, {
											item,
											occurrenceNumber: group.items.findIndex((candidate) => candidate.id === item.id) + 1,
											branch,
											step: item.step,
											live: isNow && running && item.id === latestItemId && item.status === "running",
											selected: selectedGroup && selectedItemId === item.id,
											now,
											onSelect: () => onSelectItem(item)
										}, item.id);
									})
								})]
							}, cluster.id);
						})]
					})
				})]
			});
		}
		/**
		* The header slot passes `useSessionStatus`. A host that has not mounted the
		* status table omits the prop; calling it would throw.
		*/
		function pendingInteractionOf(useSessionStatus, sessionId) {
			if (typeof useSessionStatus !== "function") return void 0;
			return useSessionStatus((state) => state.get(sessionId)?.pendingInteraction);
		}
		/** Native session-header utility: exact work picture, typed evidence, no steering. */
		function Watcher(props) {
			const conversation = props.useConversation((state) => state);
			const chat = conversation?.views?.get("chat");
			if (chat === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: Watcher_module_css_default.root,
				"data-dsh-watcher": "header",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: Watcher_module_css_default.trigger,
					"data-waiting": "",
					"aria-disabled": "true",
					title: "Watcher 正在等待会话记录…",
					"aria-label": "Watcher 正在等待会话记录…",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconLivingEye, {})
				})
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ReadyWatcher, {
				...props,
				chat,
				views: conversation.views
			});
		}
		function ReadyWatcher({ useSession, useSessionStatus, useProjection, sessionId, loadAllHistory, chat, views }) {
			const sessionSnapshot = useSession((state) => state);
			const pending = pendingInteractionOf(useSessionStatus, sessionId);
			const snapshot = (0, react.useMemo)(() => ({
				views,
				chat,
				nodes: chat.legacy.nodes,
				turnTimings: chat.legacy.turnTimings,
				runningCalls: chat.legacy.runningCalls,
				pending: pending === void 0 ? [] : [pending],
				blank: sessionSnapshot.blank,
				running: sessionSnapshot.running,
				hasMore: sessionSnapshot.hasMore
			}), [
				chat,
				views,
				pending,
				sessionSnapshot.blank,
				sessionSnapshot.hasMore,
				sessionSnapshot.running
			]);
			const wholeSessionStats = useProjection("sessionStats");
			const wholeSessionInsights = useProjection("watcherInsights");
			const hostContextPressure = useProjection("contextPressure");
			const { picture, performanceByTurn } = useObservedPicture(sessionId, snapshot);
			const [open, setOpen] = (0, react.useState)(false);
			const [panelPin, setPanelPin] = (0, react.useState)(null);
			const panelPinTimer = (0, react.useRef)(null);
			/** 拖拽缩放后固定右上角锚点（right/top），首次缩放前为 null。 */
			const [panelPos, setPanelPos] = (0, react.useState)(null);
			/** User-chosen panel size; unset falls back to the CSS auto/max-height layout. */
			const [panelSize, setPanelSize] = (0, react.useState)(null);
			const [resizing, setResizing] = (0, react.useState)(false);
			const [viewport, setViewport] = (0, react.useState)(() => ({
				width: typeof window === "undefined" ? 1280 : window.innerWidth,
				height: typeof window === "undefined" ? 800 : window.innerHeight
			}));
			const resizeStart = (0, react.useRef)(null);
			/** The natural size the panel opened at — the floor; resize can only grow. */
			const resizeMin = (0, react.useRef)(null);
			const rootRef = (0, react.useRef)(null);
			const triggerRef = (0, react.useRef)(null);
			const panelRef = (0, react.useRef)(null);
			const panelPosition = useAnchoredPosition({
				open,
				anchorRef: triggerRef,
				panelRef,
				gap: PANEL_GAP,
				margin: PANEL_MARGIN
			});
			(0, react.useEffect)(() => {
				if (!open) return;
				const syncViewport = () => setViewport({
					width: window.innerWidth,
					height: window.innerHeight
				});
				syncViewport();
				window.addEventListener("resize", syncViewport);
				return () => window.removeEventListener("resize", syncViewport);
			}, [open]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const closeOutside = (event) => {
					if (!(event.target instanceof Node)) return;
					if (rootRef.current?.contains(event.target) === true) return;
					if (panelRef.current?.contains(event.target) === true) return;
					setOpen(false);
				};
				const closeOnEscape = (event) => {
					if (event.key !== "Escape") return;
					event.preventDefault();
					setOpen(false);
					triggerRef.current?.focus();
				};
				document.addEventListener("pointerdown", closeOutside);
				document.addEventListener("keydown", closeOnEscape);
				return () => {
					document.removeEventListener("pointerdown", closeOutside);
					document.removeEventListener("keydown", closeOnEscape);
				};
			}, [open]);
			(0, react.useEffect)(() => () => {
				if (panelPinTimer.current !== null) window.clearTimeout(panelPinTimer.current);
			}, []);
			const hasEdgeAlert = edgeAlertOf(picture);
			const summaryState = summaryStateOf(picture);
			const clearPanelPin = () => {
				if (panelPinTimer.current !== null) {
					window.clearTimeout(panelPinTimer.current);
					panelPinTimer.current = null;
				}
				setPanelPin(null);
			};
			/**
			* Opening and closing the docked inspector both change the panel's own width,
			* and a clamped panel derives its inline `left` from that width. The
			* ResizeObserver re-derives it a frame after layout, so mid-animation the
			* frame flicked left and right on every tick. Freezing the measured frame for
			* the transition lets the left edge follow layout instead of a measurement;
			* an unclamped panel needs no pin, because its `left` does not depend on the
			* width.
			*/
			const pinPanelFrame = () => {
				const panel = panelRef.current;
				if (panel === null) return;
				if (panelPos !== null) {
					const currentPos = panelPos;
					requestAnimationFrame(() => {
						const frame = panelRef.current;
						if (frame === null) return;
						const vp = {
							width: window.innerWidth,
							height: window.innerHeight
						};
						setViewport(vp);
						const measured = {
							width: frame.offsetWidth,
							height: frame.offsetHeight
						};
						const clamped = clampOverlayFrame(currentPos, panelSize ?? measured, vp, PANEL_MARGIN);
						setPanelPos((current) => current === null ? current : {
							right: clamped.right,
							top: clamped.top
						});
						setPanelSize((current) => {
							if (current === null) return current;
							if (current.width <= clamped.width && current.height <= clamped.height) return current;
							return {
								width: clamped.width,
								height: clamped.height
							};
						});
					});
					return;
				}
				if (panelPosition === null) return;
				const { left, top } = panelPosition;
				if (typeof left !== "number" || typeof top !== "number") return;
				const right = window.innerWidth - (left + panel.offsetWidth);
				if (Math.abs(right - PANEL_MARGIN) > 1) return;
				setPanelPin({
					top,
					right
				});
				if (panelPinTimer.current !== null) window.clearTimeout(panelPinTimer.current);
				panelPinTimer.current = window.setTimeout(clearPanelPin, INSPECTOR_EXIT_FALLBACK_MS);
			};
			/**
			* 从左边缘 / 下边缘 / 左下角拖拽缩放，固定右上角锚点（right/top，left: auto）。
			* 向左拖动增加宽度，向下拖动增加高度，不低于首次展开的自然尺寸且不超出视口边距。
			*/
			const onResizeStart = (event, axes) => {
				if (event.button !== 0) return;
				const panel = panelRef.current;
				if (panel === null) return;
				event.preventDefault();
				event.stopPropagation();
				const rect = panel.getBoundingClientRect();
				const vp = {
					width: window.innerWidth,
					height: window.innerHeight
				};
				setViewport(vp);
				const anchored = clampOverlayFrame({
					right: vp.width - rect.right,
					top: rect.top
				}, {
					width: rect.width,
					height: rect.height
				}, vp, PANEL_MARGIN);
				setPanelPos({
					right: anchored.right,
					top: anchored.top
				});
				setPanelPin(null);
				if (resizeMin.current === null) resizeMin.current = {
					w: anchored.width,
					h: anchored.height
				};
				resizeStart.current = {
					x: event.clientX,
					y: event.clientY,
					w: anchored.width,
					h: anchored.height
				};
				setResizing(true);
				const maxW = Math.max(1, vp.width - anchored.right - PANEL_MARGIN);
				const maxH = Math.max(1, vp.height - anchored.top - PANEL_MARGIN);
				const minW = Math.min(resizeMin.current.w, maxW);
				const minH = Math.min(resizeMin.current.h, maxH);
				const move = (e) => {
					const s = resizeStart.current;
					if (s === null) return;
					setPanelSize((current) => ({
						width: axes === "y" ? Math.min(current?.width ?? s.w, maxW) : Math.min(Math.max(s.w + (s.x - e.clientX), minW), maxW),
						height: axes === "x" ? Math.min(current?.height ?? s.h, maxH) : Math.min(Math.max(s.h + (e.clientY - s.y), minH), maxH)
					}));
				};
				const up = () => {
					window.removeEventListener("pointermove", move);
					window.removeEventListener("pointerup", up);
					resizeStart.current = null;
					setResizing(false);
				};
				window.addEventListener("pointermove", move);
				window.addEventListener("pointerup", up);
			};
			const effectiveFrame = panelPos !== null && panelSize !== null ? clampOverlayFrame(panelPos, panelSize, viewport, PANEL_MARGIN) : null;
			const drilldown = effectiveFrame !== null ? effectiveFrame.width < 780 : viewport.width <= 860;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: Watcher_module_css_default.root,
				"data-dsh-watcher": "header",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					ref: triggerRef,
					type: "button",
					className: Watcher_module_css_default.trigger,
					"data-open": open ? "" : void 0,
					"data-live": picture.running && picture.nodes.length > 0 ? "" : void 0,
					"data-alert": hasEdgeAlert ? "" : void 0,
					"aria-expanded": open,
					"aria-label": `Watcher，${summaryState}`,
					title: "Watcher",
					onClick: () => setOpen((value) => !value),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconLivingEye, {})
				}), open ? (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					ref: panelRef,
					className: Watcher_module_css_default.menu,
					style: (() => {
						if (effectiveFrame !== null) return {
							top: effectiveFrame.top,
							right: effectiveFrame.right,
							left: "auto",
							width: effectiveFrame.width,
							height: effectiveFrame.height,
							maxHeight: "calc(100vh - 24px)"
						};
						return panelPin === null ? panelPosition ?? UNPLACED_PANEL_STYLE : {
							top: panelPin.top,
							right: panelPin.right,
							left: "auto"
						};
					})(),
					"data-sized": effectiveFrame !== null ? "" : void 0,
					"data-drilldown": drilldown ? "" : void 0,
					"data-resizing": resizing ? "" : void 0,
					role: "dialog",
					"aria-modal": "false",
					"aria-label": "Watcher 工作图",
					"data-dsh-watcher-panel": "",
					"data-ud-motion": "watcher-panel-enter",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(WorkPicturePanel, {
							sessionId,
							picture,
							performanceByTurn,
							hasMore: snapshot.hasMore,
							stats: wholeSessionStats,
							insights: wholeSessionInsights,
							contextPressure: hostContextPressure,
							loadAllHistory,
							live: open,
							onInspectorFrameChange: pinPanelFrame
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.resizeEdgeLeft,
							"aria-hidden": "true",
							onPointerDown: (e) => onResizeStart(e, "x")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.resizeEdgeBottom,
							"aria-hidden": "true",
							onPointerDown: (e) => onResizeStart(e, "y")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.resizeGripLeft,
							"aria-hidden": "true",
							title: "拖动调整大小",
							onPointerDown: (e) => onResizeStart(e, "both")
						})
					]
				}), document.body) : null]
			});
		}
		/**
		* Folds one Session snapshot into the work picture, merging observations that
		* outlive the loaded window. Shared by the session-header overlay and the
		* Better Sidebar tab so both surfaces read the same projection.
		*/
		function useObservedPicture(sessionId, snapshot) {
			const running = snapshot.running;
			const snapshotPicture = (0, react.useMemo)(() => foldSnapshot(snapshot, { running }), [snapshot, running]);
			const observedRef = (0, react.useRef)(null);
			const picture = (0, react.useMemo)(() => {
				const previous = observedRef.current?.sessionId === sessionId ? observedRef.current.picture : null;
				const next = previous === null ? snapshotPicture : mergeObservedPictures(previous, snapshotPicture);
				observedRef.current = {
					sessionId,
					picture: next
				};
				return next;
			}, [sessionId, snapshotPicture]);
			return {
				picture,
				performanceByTurn: (0, react.useMemo)(() => deriveTurnPerformance(snapshot.nodes, picture.turns), [snapshot.nodes, picture.turns])
			};
		}
		/**
		* The work picture itself: the docked inspector column plus the turns rail.
		* Extracted from the session-header overlay so the Better Sidebar tab can
		* render the same picture without the portal, the trigger, or the drag frame.
		* Owns every picture-local concern (follow, disclosure, observation mode,
		* history load, inspector lifecycle); positioning stays with the host.
		*/
		function WorkPicturePanel({ sessionId, picture, performanceByTurn, hasMore, stats, insights, contextPressure, loadAllHistory, live, onInspectorFrameChange, domIdPrefix }) {
			const [ui, setUi] = (0, react.useState)(() => ({
				follow: true,
				unread: 0,
				selectedId: null
			}));
			const [selectedItemId, setSelectedItemId] = (0, react.useState)(null);
			const [selectedRequestKey, setSelectedRequestKey] = (0, react.useState)(null);
			const [inspectorClosing, setInspectorClosing] = (0, react.useState)(false);
			const inspectorExitTimer = (0, react.useRef)(null);
			const inspectorExitToLatest = (0, react.useRef)(false);
			const [observationMode, setObservationMode] = (0, react.useState)("itemized");
			const [disclosure, setDisclosure] = (0, react.useState)(createDisclosureState);
			const [historyLoad, setHistoryLoad] = (0, react.useState)({ kind: "idle" });
			const now = useLiveClock(live && picture.running);
			const followRef = (0, react.useRef)(createFollow());
			const workPictureRef = (0, react.useRef)(null);
			const railRef = (0, react.useRef)(null);
			const inspectorOpenerRef = (0, react.useRef)(null);
			const restoreFocusAfterExitRef = (0, react.useRef)(false);
			const pendingScrollRef = (0, react.useRef)(null);
			const programmaticScrollRef = (0, react.useRef)(false);
			const historyAbortRef = (0, react.useRef)(null);
			/** Coexisting surfaces (header overlay + sidebar tab) must not share DOM ids. */
			const domPrefix = domIdPrefix ?? "watcher-turn";
			const selected = ui.selectedId === null ? void 0 : picture.nodes.find((group) => group.id === ui.selectedId);
			const lastGroup = picture.nodes.at(-1);
			const lastGroupId = lastGroup?.id ?? null;
			const lastItem = lastGroup?.items.at(-1);
			const latestActivityKey = lastItem === void 0 ? lastGroupId : `${lastGroupId}:${lastItem.id}:${lastItem.seq}:${lastItem.status}:${lastItem.resultSeq ?? "open"}:${lastItem.resultTime ?? "open"}`;
			const latestTurnNumber = picture.turns.at(-1)?.turn ?? null;
			const totalTurnCount = Math.max(picture.turnCount, stats?.turns ?? 0);
			const totalStepCount = Math.max(picture.stepCount, stats?.steps ?? 0);
			const historyProgress = totalStepCount > picture.stepCount ? `${picture.stepCount}/${totalStepCount} 个步骤` : totalTurnCount > picture.turnCount ? `${picture.turnCount}/${totalTurnCount} 个对话轮次` : `${picture.stepCount} 个步骤已载入`;
			const hasEdgeAlert = edgeAlertOf(picture);
			const summaryState = summaryStateOf(picture);
			const nowLabel = picture.now.label || (picture.nodes.length > 0 ? "执行路径已就绪" : "等待指令");
			const eyebrowText = !picture.running && picture.nodes.length > 0 ? `${summaryState} · ${nowLabel}` : summaryState;
			const sessionTiming = (0, react.useMemo)(() => deriveSessionTiming(picture, now), [picture, now]);
			const requestByStep = (0, react.useMemo)(() => new Map((insights?.requests ?? []).map((row) => [`${row.turn}:${row.step}`, row])), [insights?.requests]);
			const pendingRequest = insights?.pending ?? null;
			const contextReading = contextReadingOf(insights?.context, contextPressure);
			const projectedTokens = contextReading?.tokens ?? null;
			const requestForStep = (turn, step) => requestByStep.get(`${turn}:${step}`);
			const pendingForStep = (turn, step) => pendingRequest !== null && pendingRequest.turn === turn && pendingRequest.step === step ? projectedTokens : null;
			const selectedRequest = selectedRequestKey === null ? void 0 : requestByStep.get(selectedRequestKey);
			const inspectorOpen = selected !== void 0 || selectedRequest !== void 0;
			const traceByStep = (0, react.useMemo)(() => {
				const map = /* @__PURE__ */ new Map();
				for (const turn of picture.turns) for (const group of turn.groups) for (const step of group.steps) if (step.model !== null) map.set(`${step.turn}:${step.step}`, step.model);
				return map;
			}, [picture.turns]);
			const selectedTrace = selectedRequestKey === null ? null : traceByStep.get(selectedRequestKey) ?? null;
			(0, react.useLayoutEffect)(() => {
				historyAbortRef.current?.abort();
				historyAbortRef.current = null;
				setHistoryLoad({ kind: "idle" });
				followRef.current.reset();
				setUi(followRef.current.snapshot());
				setSelectedItemId(null);
				setSelectedRequestKey(null);
				setDisclosure(resetDisclosureOverrides);
			}, [sessionId]);
			(0, react.useEffect)(() => () => {
				historyAbortRef.current?.abort();
				clearInspectorExit();
			}, []);
			(0, react.useLayoutEffect)(() => {
				setUi(followRef.current.onPicture(picture));
			}, [latestActivityKey]);
			(0, react.useLayoutEffect)(() => {
				const rail = railRef.current;
				if (!rail || !live || !ui.follow) return;
				programmaticScrollRef.current = true;
				rail.scrollTop = rail.scrollHeight;
				const frame = requestAnimationFrame(() => {
					programmaticScrollRef.current = false;
				});
				return () => {
					cancelAnimationFrame(frame);
					programmaticScrollRef.current = false;
				};
			}, [
				ui.follow,
				latestActivityKey,
				observationMode,
				live
			]);
			const captureInspectorOpener = () => {
				const active = document.activeElement;
				if (active instanceof HTMLElement && workPictureRef.current?.contains(active)) inspectorOpenerRef.current = active;
			};
			const selectItem = (group, item) => {
				captureInspectorOpener();
				clearInspectorExit();
				onInspectorFrameChange?.();
				setInspectorClosing(false);
				setUi(followRef.current.onSelect(group.id));
				setSelectedItemId(item.id);
				setSelectedRequestKey(null);
			};
			const selectRequest = (request) => {
				captureInspectorOpener();
				clearInspectorExit();
				onInspectorFrameChange?.();
				setInspectorClosing(false);
				setUi(followRef.current.clearSelection());
				setSelectedItemId(null);
				setSelectedRequestKey(`${request.turn}:${request.step}`);
			};
			const scrollWorkPictureTo = (target) => {
				const workEl = workPictureRef.current;
				if (workEl === null || workEl.offsetParent === null) {
					pendingScrollRef.current = target;
					return;
				}
				pendingScrollRef.current = null;
				const { turn: turnNum, step: stepNum, preferModel } = target;
				const modelEl = stepNum !== null && preferModel ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}-model`) : null;
				const stepEl = stepNum !== null ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}`) : null;
				const groupedEl = stepNum !== null ? railRef.current?.querySelector(`[data-watcher-step="${turnNum}:${stepNum}"]`) ?? null : null;
				const fallbackModelEl = stepNum !== null && !preferModel ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}-model`) : null;
				const turnEl = document.getElementById(`${domPrefix}-${turnNum}`);
				(modelEl ?? stepEl ?? groupedEl ?? fallbackModelEl ?? turnEl)?.scrollIntoView({ block: "nearest" });
			};
			/**
			* 定位现场：
			* - 实时模型告警（silence / reasoning-span）直接展开至详情并落在对应模型阶段（兼容逐项与归类视图）；
			* - 重复失败或步骤告警优先落在对应失败项/步骤，单栏隐藏态下延后至返回工作路径后补滚。
			*/
			const locateEvidence = (e) => {
				pinForDisclosure();
				setDisclosure(chooseDisclosureDepth("detail"));
				const scheduleScroll = (turnNum, stepNum, preferModel) => {
					requestAnimationFrame(() => scrollWorkPictureTo({
						turn: turnNum,
						step: stepNum,
						preferModel
					}));
				};
				if (e.id === "silence" || e.id === "reasoning-span") {
					clearInspectorExit();
					setUi(followRef.current.clearSelection());
					setSelectedItemId(null);
					setSelectedRequestKey(null);
					setInspectorClosing(false);
					const stepNum = e.steps.at(-1) ?? null;
					scheduleScroll(e.turn, stepNum, true);
					return;
				}
				const turn = picture.turns.find((t) => t.turn === e.turn);
				const failureGroup = turn?.groups.find((g) => g.items.some((i) => i.status === "failure" && e.steps.includes(i.step ?? -1)));
				const failureItem = failureGroup?.items.find((i) => i.status === "failure" && e.steps.includes(i.step ?? -1));
				if (turn && failureGroup && failureItem) {
					selectItem(failureGroup, failureItem);
					scheduleScroll(turn.turn, failureItem.step, false);
					return;
				}
				const matchedGroup = turn?.groups.find((g) => g.steps.some((s) => e.steps.includes(s.step)));
				const matchedStep = matchedGroup?.steps.find((s) => e.steps.includes(s.step));
				if (turn && matchedGroup && matchedStep) {
					const settledRequest = requestForStep(turn.turn, matchedStep.step);
					const nonModelItem = matchedStep.items.filter((item) => item.source !== "model").at(-1);
					const fallbackItem = matchedStep.items.at(-1);
					if (nonModelItem !== void 0) selectItem(matchedGroup, nonModelItem);
					else if (settledRequest !== void 0) selectRequest(settledRequest);
					else if (fallbackItem !== void 0) selectItem(matchedGroup, fallbackItem);
					scheduleScroll(turn.turn, matchedStep.step, nonModelItem === void 0);
					return;
				}
				const fallbackStep = e.steps.at(-1) ?? null;
				if (fallbackStep !== null) {
					const settledRequest = requestForStep(e.turn, fallbackStep);
					if (settledRequest !== void 0) selectRequest(settledRequest);
				}
				scheduleScroll(e.turn, fallbackStep, false);
			};
			const onRailScroll = () => {
				if (programmaticScrollRef.current) return;
				const rail = railRef.current;
				if (rail === null) return;
				const atBottom = rail.scrollHeight - rail.scrollTop - rail.clientHeight < 24;
				setUi(followRef.current.onScroll({ atBottom }));
			};
			const backToLatest = () => {
				programmaticScrollRef.current = true;
				setUi(followRef.current.backToLatest());
			};
			const clearInspectorExit = () => {
				if (inspectorExitTimer.current === null) return;
				window.clearTimeout(inspectorExitTimer.current);
				inspectorExitTimer.current = null;
			};
			/**
			* Closing the inspector is one continuous motion: the column narrows while
			* the detail content slides right and disappears under the work-path card.
			* The collapse animation already ends at the closed width, so the unmount
			* that finishes it cannot flash or jump.
			* `toLatest` is for the "查看最新" affordance only; the plain back control
			* just closes the detail and keeps the rail pinned where the user left it.
			*/
			const finishInspectorExit = () => {
				clearInspectorExit();
				restoreFocusAfterExitRef.current = true;
				setUi(inspectorExitToLatest.current ? followRef.current.backToLatest() : followRef.current.clearSelection());
				setSelectedItemId(null);
				setSelectedRequestKey(null);
				setInspectorClosing(false);
			};
			(0, react.useLayoutEffect)(() => {
				if (inspectorOpen || !restoreFocusAfterExitRef.current) return;
				restoreFocusAfterExitRef.current = false;
				if (pendingScrollRef.current !== null) scrollWorkPictureTo(pendingScrollRef.current);
				const opener = inspectorOpenerRef.current;
				inspectorOpenerRef.current = null;
				if (opener !== null && opener.isConnected && opener.offsetParent !== null) opener.focus({ preventScroll: true });
				else workPictureRef.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
			}, [inspectorOpen]);
			const closeInspector = (toLatest = false) => {
				if (inspectorClosing) return;
				inspectorExitToLatest.current = toLatest;
				onInspectorFrameChange?.();
				setInspectorClosing(true);
				inspectorExitTimer.current = window.setTimeout(finishInspectorExit, INSPECTOR_EXIT_FALLBACK_MS);
			};
			const pinForDisclosure = () => {
				if (ui.follow) setUi(followRef.current.setFollow(false));
			};
			const chooseObservationMode = (mode) => {
				if (mode === observationMode) return;
				if (ui.follow) programmaticScrollRef.current = true;
				setObservationMode(mode);
			};
			const chooseDepth = (depth) => {
				if (depth === disclosure.depth) return;
				pinForDisclosure();
				setDisclosure(chooseDisclosureDepth(depth));
			};
			const startHistoryLoad = () => {
				if (historyLoad.kind === "loading" || historyLoad.kind === "complete") return;
				if (loadAllHistory === void 0) return;
				historyAbortRef.current?.abort();
				const controller = new AbortController();
				historyAbortRef.current = controller;
				setHistoryLoad({ kind: "loading" });
				loadAllHistory(controller.signal).then((result) => {
					if (historyAbortRef.current !== controller) return;
					if (result.kind === "blocked") {
						const message = result.reason === "busy" ? "主会话正在载入历史，请稍后重试" : result.reason === "page-limit" ? "历史页数超出安全上限，请分次重试" : "历史分页没有继续前进，请重试";
						setHistoryLoad({
							kind: "error",
							message
						});
					} else if (result.kind === "complete") setHistoryLoad({ kind: "complete" });
					else setHistoryLoad({ kind: "idle" });
				}).catch((error) => {
					if (historyAbortRef.current !== controller || controller.signal.aborted) return;
					setHistoryLoad({
						kind: "error",
						message: error instanceof Error ? error.message : String(error)
					});
				}).finally(() => {
					if (historyAbortRef.current === controller) historyAbortRef.current = null;
				});
			};
			(0, react.useEffect)(() => {
				if (historyLoad.kind !== "complete" || hasMore) return;
				setHistoryLoad({ kind: "idle" });
			}, [historyLoad.kind, hasMore]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [selected === void 0 ? selectedRequest === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RequestInspector, {
				request: selectedRequest,
				trace: selectedTrace,
				now,
				closing: inspectorClosing,
				hostSurface: contextReading?.source === "host",
				onBack: () => closeInspector(),
				onExited: finishInspectorExit
			}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExecutionInspector, {
				group: selected,
				selectedItemId,
				live: picture.running && selected.id === lastGroupId,
				now,
				closing: inspectorClosing,
				onSelectItem: setSelectedItemId,
				onBack: () => closeInspector(),
				onExited: finishInspectorExit
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				ref: workPictureRef,
				className: Watcher_module_css_default.workPicture,
				"aria-label": "Agent 工作路径",
				"data-ud-check": "watcher-work-picture",
				"data-ud-role": "panel",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: Watcher_module_css_default.pictureHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Watcher_module_css_default.nowBlock,
							"aria-live": "polite",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Watcher_module_css_default.eyebrow,
									"data-alert": hasEdgeAlert ? "" : void 0,
									title: eyebrowText,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: eyebrowText })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Watcher_module_css_default.now,
									title: picture.running ? nowLabel : "DSH-Watcher",
									children: picture.running ? nowLabel : "DSH-Watcher"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.summary,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: hasMore && totalTurnCount > picture.turnCount ? `已载入 ${picture.turnCount}/${totalTurnCount} 轮` : `${picture.turnCount} 轮` }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: hasMore && totalStepCount > picture.stepCount ? `${picture.stepCount}/${totalStepCount} 步` : `${picture.stepCount} 步` }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [picture.actionCount, " 次执行"] }),
										hasMore || historyLoad.kind === "loading" || historyLoad.kind === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: Watcher_module_css_default.loadAllInlineBtn,
											onClick: startHistoryLoad,
											disabled: historyLoad.kind === "loading",
											children: historyLoad.kind === "loading" ? "正在补齐历史…" : historyLoad.kind === "error" ? "重试载入" : "载入全部历史 →"
										}) : null,
										historyLoad.kind === "loading" || historyLoad.kind === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "status",
											children: historyLoad.kind === "error" ? historyLoad.message : `已载入 ${historyProgress}`
										}) : null
									]
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives.Pill, {
							className: Watcher_module_css_default.follow,
							active: ui.follow,
							"aria-pressed": ui.follow,
							"aria-label": ui.follow ? "停止跟随最新工作" : "跟随最新工作",
							onClick: () => {
								if (!ui.follow) programmaticScrollRef.current = true;
								setUi(followRef.current.setFollow(!ui.follow));
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutlineRegular, { size: 12 }), ui.follow ? "自动跟随" : "浏览历史"]
						})]
					}),
					sessionTiming.kind === "measured" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.sessionTimingBar,
						"data-partial": sessionTiming.coverage === "partial" ? "" : void 0,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
							className: Watcher_module_css_default.sessionTiming,
							"aria-label": sessionTiming.coverage === "partial" ? "已加载会话耗时分布（历史未完整加载）" : "会话墙钟耗时分布",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sessionTimingMetric,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: sessionTiming.coverage === "partial" ? "已加载跨度" : "会话总跨度" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(sessionTiming.elapsedMs) ?? "—" })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sessionTimingMetric,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "轮次内耗时" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(sessionTiming.activeTurnMs) ?? "—" })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Watcher_module_css_default.sessionTimingMetric,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "轮次间隔" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: formatDuration(sessionTiming.betweenTurnMs) ?? "—" })]
								})
							]
						}), sessionTiming.coverage === "partial" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: Watcher_module_css_default.sessionTimingNote,
							children: "历史未完整加载"
						}) : null]
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SessionInsights, {
						value: insights,
						reading: contextReading,
						now,
						running: picture.running,
						waiting: picture.pendingCount > 0,
						onEvidence: locateEvidence
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.viewToolbar,
						"aria-label": "路径视图设置",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Watcher_module_css_default.viewControl,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Watcher_module_css_default.viewToolbarLabel,
								children: "组织"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.viewMode,
								role: "group",
								"aria-label": "路径组织方式",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-active": observationMode === "itemized" ? "" : void 0,
									"aria-pressed": observationMode === "itemized",
									title: "按时间顺序展示每个步骤和每次执行",
									onClick: () => chooseObservationMode("itemized"),
									children: "逐项"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-active": observationMode === "grouped" ? "" : void 0,
									"aria-pressed": observationMode === "grouped",
									title: "按同一目标或完全相同的指令归类，展开仍可查看原始执行",
									onClick: () => chooseObservationMode("grouped"),
									children: "归类"
								})]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Watcher_module_css_default.viewControl,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Watcher_module_css_default.viewToolbarLabel,
								children: "层级"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: Watcher_module_css_default.viewMode,
								role: "group",
								"aria-label": "路径展开深度",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-active": disclosure.depth === "overview" ? "" : void 0,
									"aria-pressed": disclosure.depth === "overview",
									title: "展开当前轮次，展示阶段概览；阶段内部保持收起",
									onClick: () => chooseDepth("overview"),
									children: "概览"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									"data-active": disclosure.depth === "detail" ? "" : void 0,
									"aria-pressed": disclosure.depth === "detail",
									title: "展开所有轮次、阶段、步骤、模型与推理记录",
									onClick: () => chooseDepth("detail"),
									children: "详情"
								})]
							})]
						})]
					}),
					!ui.follow && ui.unread > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: Watcher_module_css_default.unread,
						onClick: selected === void 0 ? backToLatest : () => closeInspector(true),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutlineRegular, { size: 12 }),
							ui.unread,
							" 条新进展 · 查看最新"
						]
					}) : null,
					picture.nodes.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Watcher_module_css_default.empty,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Watcher_module_css_default.emptyEye,
								"aria-hidden": "true",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconLivingEye, { size: 22 })
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "还没有工作记录" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "第一轮对话开始后，路径会从这里生长" })
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						ref: railRef,
						className: Watcher_module_css_default.railViewport,
						onScroll: onRailScroll,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Watcher_module_css_default.turns,
							children: picture.turns.map((turn) => {
								const isLatestTurn = turn.turn === latestTurnNumber;
								const turnState = overviewStateOf(turn.status, isLatestTurn);
								const automaticDefaultOpen = turnNeedsDefaultDisclosure(turnState, isLatestTurn);
								const turnOpen = turnDisclosureOpen(disclosure, turn.turn, automaticDefaultOpen);
								const turnTitle = turn.turn === 0 ? "会话准备" : `对话轮次 ${turn.turn}`;
								const turnSummary = turnOverviewSummary(turn);
								const performance = performanceByTurn.get(turn.turn);
								const duration = turnDuration(turn, isLatestTurn && picture.running, now);
								const tokenSpeed = performance?.throughput.kind === "measured" ? `${formatTokensPerSecond(performance.throughput.tokensPerSecond)} tok/s` : null;
								const durationAria = duration === null ? "" : duration.kind === "exact" ? `，总耗时 ${duration.value}` : `，已记录 ${duration.value}，开头未载入`;
								const secondaryPerformance = [duration?.kind === "partial" ? "开头未载入" : null, tokenSpeed].filter((value) => value !== null).join(" · ");
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
									className: Watcher_module_css_default.turn,
									"aria-labelledby": `${domPrefix}-${turn.turn}`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("header", {
										className: Watcher_module_css_default.turnHeader,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
											id: `${domPrefix}-${turn.turn}`,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
												type: "button",
												className: Watcher_module_css_default.turnToggle,
												"aria-expanded": turnOpen,
												"aria-controls": `${domPrefix}-body-${turn.turn}`,
												"aria-label": `${turnTitle}，${OVERVIEW_STATE_LABEL[turnState]}，${turnSummary}${durationAria}${tokenSpeed === null ? "" : `，生成速度 ${tokenSpeed}`}，${turnOpen ? "收起轮次" : "展开轮次"}`,
												title: turnOpen ? "收起此轮次；新进展仍会继续更新" : "展开此轮次",
												onClick: () => {
													pinForDisclosure();
													setDisclosure((current) => toggleTurnDisclosure(current, turn.turn, automaticDefaultOpen));
												},
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutlineRegular, {
														size: 13,
														className: Watcher_module_css_default.turnChevron
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: Watcher_module_css_default.turnCopy,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
															className: Watcher_module_css_default.turnTitleLine,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: Watcher_module_css_default.turnTitle,
																children: turnTitle
															}), showOverviewTag(turnState) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: Watcher_module_css_default.overviewTag,
																"data-state": turnState,
																children: OVERVIEW_STATE_LABEL[turnState]
															}) : null]
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: Watcher_module_css_default.turnSummary,
															children: turnSummary
														})]
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: Watcher_module_css_default.turnPerformance,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: Watcher_module_css_default.turnDuration,
															children: duration === null ? OVERVIEW_STATE_LABEL[turnState] : duration.kind === "exact" ? `总 ${duration.value}` : `已记录 ${duration.value}`
														}), secondaryPerformance === "" ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: Watcher_module_css_default.turnSpeed,
															children: secondaryPerformance
														})]
													})
												]
											})
										})
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										id: `${domPrefix}-body-${turn.turn}`,
										className: Watcher_module_css_default.turnBody,
										hidden: !turnOpen,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: Watcher_module_css_default.groupRail,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Watcher_module_css_default.railLine,
												"aria-hidden": "true"
											}), turn.groups.map((group) => {
												const isNow = group.id === lastGroupId;
												const selectedGroup = ui.selectedId === group.id;
												const phaseOpen = layerDisclosureOpen(disclosure, "phase", group.id);
												return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PhaseOverview, {
													group,
													domPrefix,
													isNow,
													running: picture.running,
													now,
													selectedGroup,
													selectedItemId,
													observationMode,
													open: phaseOpen,
													disclosure,
													requestForStep,
													pendingForStep,
													hostSurface: contextReading?.source === "host",
													onToggle: () => {
														pinForDisclosure();
														setDisclosure((current) => toggleLayerDisclosure(current, "phase", group.id));
													},
													onToggleLayer: (layer, key) => {
														pinForDisclosure();
														setDisclosure((current) => toggleLayerDisclosure(current, layer, key));
													},
													onToggleReasoning: (key, modelKey) => {
														pinForDisclosure();
														setDisclosure((current) => {
															return toggleLayerDisclosure(layerDisclosureOpen(current, "reasoning", key) ? current : setLayerDisclosure(current, "model", modelKey, true), "reasoning", key);
														});
													},
													onSelectItem: (item) => selectItem(group, item),
													onOpenRequest: selectRequest
												}, group.id);
											})]
										})
									})]
								}, turn.turn);
							})
						})
					})
				]
			})] });
		}
		// src/client/model-trace-definition.ts
		const modelTraceDefinition = {
			kind: "dsh-watcher-model-stage",
			match: (event) => {
				const first = modelTraceEventsOf(event)[0];
				if (first === void 0) return null;
				return {
					id: `${first.turn}:${first.step}`,
					role: first.kind === "step-start" ? "start" : "update"
				};
			},
			start: (_context, match) => {
				const event = modelTraceEventOf(match.event);
				if (event === null || event.kind !== "step-start") throw new Error("dsh-watcher-model-stage start requires step/start");
				return startModelStepTrace(event);
			},
			update: (context, match) => {
				let state = context.state;
				for (const event of modelTraceEventsOf(match.event)) state = updateModelStepTrace(state, event);
				return state;
			},
			publication: (match) => {
				if (match.event.type === "step/start") return "none";
				if (match.event.type === "assistant/live-chunk") return match.event.data.chunk.type === "usage" ? "none" : "animation-frame";
				return "immediate";
			},
			buildLocationData: (context, scope) => {
				if (scope !== "step" || context.state === void 0) return null;
				return {
					kind: "step",
					turn: context.state.turn,
					step: context.state.step,
					key: "dsh-watcher-model-stage",
					value: context.state
				};
			}
		};
		/** Register the Step-scoped, read-only model-stage projection. */
		function registerModelTraceDefinition(ctx) {
			ctx.uiConversation.events.register(modelTraceDefinition);
		}
		// src/client/SidebarTab.tsx
		/** Read the optional service off a context without importing the peer. */
		function betterSidebarServiceOf(ctx) {
			const service = ctx.betterSidebar;
			return typeof service === "object" && service !== null ? service : void 0;
		}
		/** The Watcher tab descriptor registered into dsh-better-sidebar. */
		function watcherSidebarDescriptor(ownCtx, sessionStatusScope) {
			return {
				id: "dsh-watcher:picture",
				title: "Watcher",
				single: true,
				order: 80,
				component: ({ ctx, scope, visible }) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WatcherSidebarTab, {
					ctx,
					ownCtx,
					sessionStatusCtx: sessionStatusScope?.current,
					sessionId: scope.sessionId,
					visible
				})
			};
		}
		/**
		* Read one session service from Watcher's context, then from the host ctx.
		* Cordis throws `cannot get property "<name>" without inject` when the
		* receiver did not declare the service. Better Sidebar's context does not
		* declare these three; Watcher's child context inherits them from this plugin.
		*/
		function sidebarService(ownCtx, hostCtx, key) {
			if (ownCtx !== void 0) try {
				const value = ownCtx[key];
				if (value !== void 0) return value;
			} catch {}
			return hostCtx[key];
		}
		function isMissingInject(error, name) {
			return typeof error === "object" && error !== null && error.message === `cannot get property "${name}" without inject`;
		}
		function isStatusSnapshot(value) {
			if (typeof value !== "object" || value === null) return false;
			const source = value;
			return typeof source.getSnapshot === "function" && typeof source.subscribe === "function";
		}
		/**
		* Read the session-status table from one context.
		* On DSH 0.3 the property access is the service `uiSession.sessionStatus`.
		* Cordis throws when this fiber did not inject that name. `ctx.get` reads a
		* provided service without an inject declaration. On DSH 0.2 the dotted
		* service is not registered, so the property on `uiSession` is the table and
		* `ctx.get` is undefined.
		*/
		function sessionStatusOf(ctx) {
			if (ctx === void 0) return void 0;
			let uiSession;
			try {
				uiSession = ctx.uiSession;
			} catch (error) {
				if (!isMissingInject(error, "uiSession")) throw error;
			}
			if (uiSession !== void 0) try {
				if (isStatusSnapshot(uiSession.sessionStatus)) return uiSession.sessionStatus;
			} catch (error) {
				if (!isMissingInject(error, "uiSession.sessionStatus")) throw error;
			}
			let get;
			try {
				get = ctx.get;
			} catch (error) {
				if (isMissingInject(error, "get")) return void 0;
				throw error;
			}
			if (typeof get !== "function") return void 0;
			const viaService = get.call(ctx, "uiSession.sessionStatus");
			return isStatusSnapshot(viaService) ? viaService : void 0;
		}
		let sidebarSourceFailureLogged = false;
		function reportSidebarSourceFailure(error) {
			if (sidebarSourceFailureLogged) return;
			sidebarSourceFailureLogged = true;
			logDebug(`dsh-watcher sidebar tab could not read session sources: ${error instanceof Error ? error.message : String(error)}`);
		}
		function subscribeNone() {
			return () => {};
		}
		function getSnapshotUndefined() {}
		/** Subscribe to one snapshot source; tolerate an absent source at rest. */
		function useObservableValue(source) {
			const subscribe = (0, react.useMemo)(() => source === void 0 ? void 0 : (listener) => source.subscribe(listener), [source]);
			const getSnapshot = (0, react.useMemo)(() => source === void 0 ? void 0 : () => source.getSnapshot(), [source]);
			return (0, react.useSyncExternalStore)(subscribe ?? subscribeNone, getSnapshot ?? getSnapshotUndefined, getSnapshotUndefined);
		}
		/**
		* Resolve the Watcher's data sources for one Session through the same doors the
		* session-header overlay uses: `sessions.binding` for the Session face and
		* `uiConversation.binding` for the Conversation snapshot. Returns undefined
		* while the Session has no retained binding (the tab shows its waiting state).
		*/
		function resolveSidebarSources(ownCtx, hostCtx, sessionId, sessionStatusCtx) {
			try {
				const face = sidebarService(ownCtx, hostCtx, "sessions")?.binding?.(sessionId)?.session;
				if (face === void 0) return void 0;
				const uiConversation = sidebarService(ownCtx, hostCtx, "uiConversation");
				return {
					conversation: uiConversation.binding(sessionId).snapshot,
					session: face,
					status: sessionStatusOf(sessionStatusCtx) ?? sessionStatusOf(ownCtx) ?? sessionStatusOf(hostCtx),
					stats: face.projections?.faceOf?.("sessionStats"),
					insights: face.projections?.faceOf?.("watcherInsights"),
					contextPressure: face.projections?.faceOf?.("contextPressure"),
					face,
					uiConversation
				};
			} catch (error) {
				reportSidebarSourceFailure(error);
				return;
			}
		}
		function waitingRoot() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: Watcher_module_css_default.sidebarHost,
				"data-watcher-sidebar": "waiting",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					role: "status",
					children: "Watcher 正在等待会话记录…"
				})
			});
		}
		/**
		* Better Sidebar 侧边栏页主体：复用会话头浮窗的工作路径与遥测 HUD，
		* 不挂载 Portal、触发按钮或拖拽外框。保持 visible=false 不启动时钟且不自动翻页。
		*/
		function WatcherSidebarTab({ ctx, ownCtx, sessionStatusCtx, sessionId, visible }) {
			const sources = (0, react.useMemo)(() => resolveSidebarSources(ownCtx, ctx, sessionId, sessionStatusCtx), [
				ownCtx,
				ctx,
				sessionId,
				sessionStatusCtx
			]);
			const conversation = useObservableValue(sources?.conversation);
			const sessionSnapshot = useObservableValue(sources?.session);
			const statusMap = useObservableValue(sources?.status);
			const statsValue = useObservableValue(sources?.stats);
			const insightsValue = useObservableValue(sources?.insights);
			const contextPressure = useObservableValue(sources?.contextPressure);
			const stats = statsValue;
			const insights = insightsValue;
			const pendingInteraction = statusMap?.get(sessionId)?.pendingInteraction;
			const chat = conversation?.views?.get("chat");
			const snapshot = (0, react.useMemo)(() => {
				if (conversation === void 0 || chat === void 0 || sessionSnapshot === void 0) return void 0;
				return {
					views: conversation.views,
					chat,
					nodes: chat.legacy.nodes,
					turnTimings: chat.legacy.turnTimings,
					runningCalls: chat.legacy.runningCalls,
					pending: pendingInteraction === void 0 ? [] : [pendingInteraction],
					blank: sessionSnapshot.blank,
					running: sessionSnapshot.running,
					hasMore: sessionSnapshot.hasMore
				};
			}, [
				conversation,
				chat,
				pendingInteraction,
				sessionSnapshot
			]);
			if (snapshot === void 0 || sources === void 0) return waitingRoot();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WatcherSidebarReady, {
				uiConversation: sources.uiConversation,
				sessionId,
				visible,
				snapshot,
				stats,
				insights,
				contextPressure,
				face: sources.face
			});
		}
		function WatcherSidebarReady({ uiConversation, sessionId, visible, snapshot, stats, insights, contextPressure, face }) {
			const { picture, performanceByTurn } = useObservedPicture(sessionId, snapshot);
			const loadAllHistory = (0, react.useMemo)(() => face === void 0 ? void 0 : createCompleteHistoryLoader(uiConversation, sessionId, face), [
				uiConversation,
				sessionId,
				face
			]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: Watcher_module_css_default.sidebarHost,
				"data-watcher-sidebar": "picture",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WorkPicturePanel, {
					sessionId,
					picture,
					performanceByTurn,
					hasMore: snapshot.hasMore,
					stats,
					insights,
					contextPressure,
					loadAllHistory,
					live: visible,
					domIdPrefix: "watcher-side-turn"
				})
			});
		}
		// src/client/index.tsx
		const name = "dsh-watcher-client";
		const inject = [
			"slots",
			"sessions",
			"uiConversation",
			"uiSession"
		];
		/**
		* Native session-header utility. Order 50 sits after Session log (0)
		* and before the files-panel toggle (110). No overlay glyph.
		*/
		function apply(ctx) {
			registerModelTraceDefinition(ctx);
			ctx.inject(["remote", "remote.session"], (c) => {
				c.slots.inject("settings.section", () => c.slots.register({
					name: "settings.section",
					id: "watcher-insights",
					order: 85,
					label: "Watcher",
					inject: () => ({ remote: c.remote })
				}, InsightsSettings));
			});
			ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
				name: "conversation.session.header.utilities",
				id: "dsh-watcher",
				order: 50,
				label: "Watcher",
				inject: (sessionId) => {
					const session = ctx.sessions.binding?.(sessionId)?.session;
					if (session === void 0) throw new Error(`dsh-watcher: session "${sessionId}" is unavailable`);
					return { loadAllHistory: (signal) => createCompleteHistoryLoader(ctx.uiConversation, sessionId, session)(signal) };
				}
			}, Watcher));
			const sessionStatusScope = { current: void 0 };
			ctx.inject(["uiSession.sessionStatus"], (scope) => {
				sessionStatusScope.current = scope;
				return () => {
					sessionStatusScope.current = void 0;
				};
			});
			ctx.inject(["betterSidebar"], (c) => {
				const { registerTab } = betterSidebarServiceOf(c) ?? {};
				if (typeof registerTab !== "function") return;
				c.effect(() => registerTab(watcherSidebarDescriptor(c, sessionStatusScope)));
			});
		}
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map