import http from 'http';
import fs from 'fs';
import path from 'path';

class TestServer {
  constructor() {
    this.server = null;
    this.port = null;
  }

  async start() {
    const projectRoot = process.cwd();

    this.server = http.createServer((req, res) => {
      let filePath;
      const url = req.url.split('?')[0];

      if (url === '/' || url === '/test-js.html') {
        filePath = path.join(process.cwd(), 'test/visual/test-js.html');
      } else if (url === '/test-wasm.html') {
        filePath = path.join(process.cwd(), 'test/visual/test-wasm.html');
      } else if (url.startsWith('/')) {
        filePath = path.join(projectRoot, decodeURIComponent(url));
      } else {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const ext = path.extname(filePath);
        const contentTypes = {
          '.html': 'text/html',
          '.js': 'application/javascript',
          '.json': 'application/json',
          '.css': 'text/css',
          '.png': 'image/png',
          '.svg': 'image/svg+xml',
          '.webmanifest': 'application/manifest+json'
        };
        const contentType = contentTypes[ext] || 'text/html';

        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      });
    });

    return new Promise((resolve) => {
      this.server.listen(0, 'localhost', () => {
        this.port = this.server.address().port;
        resolve(this.port);
      });
    });
  }

  async stop() {
    if (this.server) {
      return new Promise((resolve) => {
        this.server.close(resolve);
      });
    }
  }

  getUrl() {
    return `http://localhost:${this.port}`;
  }
}

export default TestServer;
