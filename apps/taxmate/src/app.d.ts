declare module '@fontsource-variable/*';

declare namespace App {
	interface PageState {
		vatListingFeedback?: { key: string; message: string };
		taxpayerListProfile?: string;
		returnListHistory?: { href?: string; steps: number; suspendedReturn?: string };
		replacedReturnEditor?: boolean;
	}
}
