type ShellState = {
	restartBlocked: (returnEditor: boolean) => boolean;
	taxpayerLabel: (id: string) => string | undefined;
	formLabel: (code: string) => string | undefined;
};

let state = $state.raw<ShellState>();

export function registerEbirformsShellState(next: ShellState) {
	state = next;
}

export function getEbirformsShellState() {
	return state;
}
