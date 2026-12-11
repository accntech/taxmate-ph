import { defineConfig } from 'astro/config';

const base = '/taxmate-ph';

export default defineConfig({
	site: 'https://accntech.github.io',
	base,
	output: 'static',
	outDir: './build',
	vite: {
		plugins: [
			{
				name: 'redirect-root-favicon',
				configureServer(server) {
					return () => {
						server.middlewares.stack.unshift({
							route: '',
							handle(req, res, next) {
								if ((req.originalUrl ?? req.url)?.split('?')[0] === '/favicon.ico') {
									res.statusCode = 302;
									res.setHeader('Location', `${base}/favicon.ico`);
									res.end();
									return;
								}
								next();
							},
						});
					};
				},
			},
		],
	},
});
