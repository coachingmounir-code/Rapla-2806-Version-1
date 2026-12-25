import type { RequestHandler } from './$types';
import { subscribeCloudStateEvents, type CloudStateChangeEvent } from '$lib/server/cloudStateEvents';

const SSE_HEADERS: Record<string, string> = {
	'Content-Type': 'text/event-stream; charset=utf-8',
	'Cache-Control': 'private, no-cache, no-store, no-transform',
	'CDN-Cache-Control': 'no-store',
	Pragma: 'no-cache',
	Connection: 'keep-alive',
	'X-Accel-Buffering': 'no'
};

export const GET: RequestHandler = ({ request }) => {
	const encoder = new TextEncoder();
	let cleanup: (() => void) | null = null;

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			let closed = false;

			const safeEnqueue = (chunk: string) => {
				if (closed) return false;
				try {
					controller.enqueue(encoder.encode(chunk));
					return true;
				} catch {
					doCleanup();
					return false;
				}
			};

			const onEvent = (evt: CloudStateChangeEvent) => {
				const payload = JSON.stringify(evt);
				safeEnqueue(`event: state-updated\ndata: ${payload}\n\n`);
			};

			const unsubscribe = subscribeCloudStateEvents(onEvent);
			// Send named 'ping' events (not just SSE comments) every 15s so browsers/Safari
			// can reliably measure liveness and auto-reconnect zombie mobile connections.
			const keepAliveTimer = setInterval(() => {
				safeEnqueue(`event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
			}, 15000);

			const doCleanup = () => {
				if (closed) return;
				closed = true;
				clearInterval(keepAliveTimer);
				unsubscribe();
				request.signal.removeEventListener('abort', doCleanup);
				try {
					controller.close();
				} catch {}
			};

			cleanup = doCleanup;
			request.signal.addEventListener('abort', doCleanup, { once: true });

			// Immediately flush initial SSE handshake so proxies open the stream without buffering
			safeEnqueue(
				`retry: 2500\nevent: ready\ndata: ${JSON.stringify({
					ok: true,
					serverTime: new Date().toISOString()
				})}\n\n`
			);
		},
		cancel() {
			if (cleanup) cleanup();
		}
	});

	return new Response(stream, {
		status: 200,
		headers: SSE_HEADERS
	});
};
