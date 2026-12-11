import { shouldCloseForPointerTarget, type PointerContainer } from '../select/helpers';

type PointerContainers = {
	container: PointerContainer | null;
	popover: PointerContainer | null;
};

export function shouldCloseForAutocompletePointerTarget(
	target: Node | null,
	containers: PointerContainers
) {
	return shouldCloseForPointerTarget(target, [containers.container, containers.popover]);
}

export function shouldShowAutocompleteDropdown(value: string) {
	return value.trim().length > 0;
}
