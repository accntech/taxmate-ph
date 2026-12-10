export type ScrollFadeMetrics = {
	scrollTop: number;
	scrollHeight: number;
	clientHeight: number;
};

export type ScrollFadeState = {
	top: 'off' | 'on';
	bottom: 'off' | 'on';
};

function fadeState(active: boolean): ScrollFadeState['top'] {
	return active ? 'on' : 'off';
}

export function getScrollFadeState({
	scrollTop,
	scrollHeight,
	clientHeight
}: ScrollFadeMetrics): ScrollFadeState {
	const max = scrollHeight - clientHeight;
	const canScroll = max > 1;

	return {
		top: fadeState(canScroll && scrollTop > 1),
		bottom: fadeState(canScroll && scrollTop < max - 1)
	};
}
