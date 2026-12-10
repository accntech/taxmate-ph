import { mount } from 'svelte';
import OverlayStateFixture from './overlay-state-fixture.svelte';

export function mountOverlayState() {
	const target = document.createElement('div');
	document.querySelector('#main-content')!.append(target);
	mount(OverlayStateFixture, { target });
}
