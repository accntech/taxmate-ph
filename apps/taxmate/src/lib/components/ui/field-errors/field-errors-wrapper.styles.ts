import * as stylex from '@stylexjs/stylex';

export const wrapperStyles = stylex.create({
	root: {
		display: 'grid',
		gap: '0.25rem',
		fontSize: '0.8125rem',
		lineHeight: 1.45,
		fontWeight: 'var(--font-weight-medium)',
		color: 'var(--danger)',
		overflowWrap: 'anywhere'
	},
	message: {
		display: 'grid',
		gridTemplateColumns: 'auto minmax(0, 1fr)',
		gap: '0.375rem',
		alignItems: 'start',
		'::before': {
			content: '""',
			width: '0.25rem',
			height: '0.25rem',
			marginBlockStart: '0.45rem',
			borderRadius: '50%',
			backgroundColor: 'currentColor'
		}
	}
});
