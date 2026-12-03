const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const express = require('express');

const marketplace = require('../services/marketplace');
const openvsx = require('../services/openvsx');
const galleryRoutes = require('../routes/gallery');

const app = express();
app.use(express.json());
app.use('/gallery', galleryRoutes);

function request(path, body) {
    return new Promise((resolve, reject) => {
        const server = app.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            const payload = JSON.stringify(body);
            const req = http.request({
                hostname: '127.0.0.1',
                port,
                path,
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    'content-length': Buffer.byteLength(payload),
                },
            }, (res) => {
                let data = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    server.close(() => resolve({ status: res.statusCode, body: JSON.parse(data) }));
                });
            });
            req.on('error', reject);
            req.write(payload);
            req.end();
        });
        server.on('error', reject);
    });
}

function criteria(filterType, value) {
    return { filters: [{ criteria: [{ filterType, value }] }] };
}

test('search returns normalized Marketplace-compatible Open VSX entries', async (t) => {
    const originalMarketplace = marketplace.searchExtensions;
    const originalOpenVSX = openvsx.searchExtensions;
    t.after(() => {
        marketplace.searchExtensions = originalMarketplace;
        openvsx.searchExtensions = originalOpenVSX;
    });

    marketplace.searchExtensions = async () => [];
    openvsx.searchExtensions = async () => [{
        namespace: 'publisher',
        name: 'extension',
        uuid: 'uuid-1',
        version: '1.2.3',
        timestamp: '2026-01-01T00:00:00.000Z',
        displayName: 'Extension',
        description: 'An extension',
        downloadCount: 42,
    }];

    const response = await request('/gallery/search', criteria(10, 'extension'));
    assert.equal(response.status, 200);
    const extension = response.body.results[0].extensions[0];
    assert.equal(extension.extensionName, 'extension');
    assert.equal(extension.publisher.publisherName, 'publisher');
    assert.equal(extension.downloadUrl, '/gallery/download/publisher/extension/1.2.3');
});

test('extensionquery delegates search-shaped requests to the search handler', async (t) => {
    const originalMarketplace = marketplace.searchExtensions;
    const originalOpenVSX = openvsx.searchExtensions;
    t.after(() => {
        marketplace.searchExtensions = originalMarketplace;
        openvsx.searchExtensions = originalOpenVSX;
    });

    marketplace.searchExtensions = async () => [];
    openvsx.searchExtensions = async () => [{
        namespace: 'publisher',
        name: 'search-result',
        uuid: 'uuid-2',
        version: '2.0.0',
        timestamp: '2026-01-02T00:00:00.000Z',
        displayName: 'Search result',
        description: 'A search result',
        downloadCount: 7,
    }];

    const response = await request('/gallery/extensionquery', criteria(10, 'search-result'));
    assert.equal(response.status, 200);
    assert.equal(response.body.results[0].extensions[0].extensionName, 'search-result');
});

test('extensionquery fallback returns a normalized Open VSX detail', async (t) => {
    const originalMarketplace = marketplace.getExtensionDetails;
    const originalOpenVSX = openvsx.getExtensionDetails;
    t.after(() => {
        marketplace.getExtensionDetails = originalMarketplace;
        openvsx.getExtensionDetails = originalOpenVSX;
    });

    marketplace.getExtensionDetails = async () => null;
    openvsx.getExtensionDetails = async () => ({
        namespace: 'publisher',
        name: 'extension',
        uuid: 'uuid-1',
        version: '1.2.3',
        timestamp: '2026-01-01T00:00:00.000Z',
        displayName: 'Extension',
        description: 'An extension',
        downloadCount: 42,
    });

    const response = await request('/gallery/extensionquery', criteria(7, 'publisher.extension'));
    assert.equal(response.status, 200);
    const extension = response.body.results[0].extensions[0];
    assert.equal(extension.extensionName, 'extension');
    assert.equal(extension.publisher.publisherName, 'publisher');
    assert.equal(extension.downloadUrl, '/gallery/download/publisher/extension/1.2.3');
});
