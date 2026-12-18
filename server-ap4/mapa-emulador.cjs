const http = require('node:http');

const host = '127.0.0.1';
const port = 8791;
const cache = new Map();
const requests = new Map();

function guardar(clave, contenido) {
  if (!/\b(no-cache|no-store|private)\b/i.test(contenido.control)) {
    if (cache.size >= 384) cache.delete(cache.keys().next().value);
    cache.set(clave, contenido);
  }
}

function solicitar(clave) {
  const anterior = cache.get(clave);
  if (anterior && anterior.vence > Date.now()) return Promise.resolve(anterior);
  if (requests.has(clave)) return requests.get(clave);
  const headers = { 'User-Agent': 'BookShelf-UnitVI-LocalPreview/1.0', Accept: 'image/png' };
  if (anterior?.etag) headers['If-None-Match'] = anterior.etag;
  const solicitud = (async () => {
    const respuesta = await fetch('https://tile.openstreetmap.org/' + clave, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
    const control = respuesta.headers.get('cache-control') ?? anterior?.control ?? '';
    const maxAge = control.match(/(?:^|,)\s*max-age=(\d+)/i)?.[1];
    const expira = Date.parse(respuesta.headers.get('expires') ?? '');
    const ahora = Date.now();
    const vence = maxAge !== undefined ? ahora + Number(maxAge) * 1000 :
      Number.isNaN(expira) ? ahora + 604800000 : expira;
    if (respuesta.status === 304 && anterior) {
      const renovada = { ...anterior, control, vence };
      guardar(clave, renovada);
      return renovada;
    }
    if (!respuesta.ok || respuesta.headers.get('content-type')?.split(';')[0] !== 'image/png') {
      throw new Error('Tesela no disponible.');
    }
    const imagen = Buffer.from(await respuesta.arrayBuffer());
    if (imagen.length < 8 || imagen.length > 512000 || imagen.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
      throw new Error('Imagen de mapa no válida.');
    }
    const contenido = { png: imagen.toString('base64'), etag: respuesta.headers.get('etag'), control, vence };
    guardar(clave, contenido);
    return contenido;
  })().finally(() => requests.delete(clave));
  requests.set(clave, solicitud);
  return solicitud;
}

const servidor = http.createServer(async (peticion, respuesta) => {
  const ruta = peticion.url ?? '';
  if (peticion.method === 'GET' && ruta === '/health') {
    respuesta.writeHead(200, { 'Content-Type': 'text/plain' }).end('BookShelf mapa local');
    return;
  }

  const r = ruta.match(/^\/tiles\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/);
  if (peticion.method !== 'GET' || !r) {
    respuesta.writeHead(404).end();
    return;
  }
  const [z, x, y] = r.slice(1).map(Number);
  if (z > 19 || x >= 2 ** z || y >= 2 ** z) {
    respuesta.writeHead(400).end();
    return;
  }
  if (requests.size >= 24 && !requests.has(z + '/' + x + '/' + y + '.png')) {
    respuesta.writeHead(503).end();
    return;
  }
  try {
    const tesela = await solicitar(z + '/' + x + '/' + y + '.png');
    const maxAge = Math.max(0, Math.floor((tesela.vence - Date.now()) / 1000));
    respuesta.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': /\b(no-cache|no-store|private)\b/i.test(tesela.control) ? tesela.control : 'max-age=' + maxAge
    }).end(JSON.stringify({ png: tesela.png }));
  } catch {
    respuesta.writeHead(502).end();
  }
});

servidor.listen(port, host, () => console.log('Mapa local de BookShelf: http://' + host + ':' + port));
