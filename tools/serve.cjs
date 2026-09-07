#!/usr/bin/env node
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

function createStaticServer(root = path.resolve(__dirname, '..')) {
    const resolvedRoot = fs.realpathSync(root);
    const withinRoot = target => {
        const relative = path.relative(resolvedRoot, target);
        return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
    };
    return http.createServer(async (request, response) => {
        const fail = (status, message) => {
            response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
            response.end(message);
        };
        if (!['GET', 'HEAD'].includes(request.method)) {
            response.setHeader('Allow', 'GET, HEAD');
            return fail(405, 'Method not allowed');
        }
        let pathname;
        try { pathname = decodeURIComponent(request.url.split('?')[0]); }
        catch { return fail(400, 'Invalid URL'); }
        if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some(part => part.startsWith('.'))) {
            return fail(403, 'Forbidden');
        }
        const target = path.resolve(resolvedRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
        if (!withinRoot(target)) return fail(403, 'Forbidden');
        try {
            const realTarget = await fs.promises.realpath(target);
            if (!withinRoot(realTarget)) return fail(403, 'Forbidden');
            const stat = await fs.promises.stat(realTarget);
            if (!stat.isFile()) return fail(404, 'Not found');
            response.writeHead(200, {
                'Content-Type': MIME_TYPES[path.extname(realTarget).toLowerCase()] || 'application/octet-stream',
                'Content-Length': stat.size,
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff'
            });
            if (request.method === 'HEAD') return response.end();
            fs.createReadStream(realTarget).on('error', () => response.destroy()).pipe(response);
        } catch (error) {
            fail(error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 500, 'File unavailable');
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.PORT || process.argv[2] || 4173);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
    const server = createStaticServer();
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(port, '127.0.0.1', () => console.log(`Game running at http://127.0.0.1:${server.address().port}`));
}

module.exports = { createStaticServer };
