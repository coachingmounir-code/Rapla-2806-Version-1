export interface CloudStateChangeEvent {
	key: string;
	hash: string;
	serverTime: string;
	value?: string;
}

type Subscriber = (event: CloudStateChangeEvent) => void;

const GLOBAL_SUBSCRIBERS_KEY = '__rapla_cloud_state_subscribers__';

function getSubscribers(): Set<Subscriber> {
	const g = globalThis as Record<string, unknown>;
	if (!(g[GLOBAL_SUBSCRIBERS_KEY] instanceof Set)) {
		g[GLOBAL_SUBSCRIBERS_KEY] = new Set<Subscriber>();
	}
	return g[GLOBAL_SUBSCRIBERS_KEY] as Set<Subscriber>;
}

export function subscribeCloudStateEvents(listener: Subscriber): () => void {
	const subscribers = getSubscribers();
	subscribers.add(listener);
	return () => {
		subscribers.delete(listener);
	};
}

export function publishCloudStateEvent(event: CloudStateChangeEvent): void {
	const subscribers = getSubscribers();
	for (const listener of Array.from(subscribers)) {
		try {
			listener(event);
		} catch {
			subscribers.delete(listener);
		}
	}
}
