const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const puerto = Number(process.env.BOOKSHELF_PORT || 8787);
const directorio = process.env.BOOKSHELF_DATA_DIR || path.join(__dirname, 'datos');
const archivo = path.join(directorio, 'sincronizacion.json');
const acciones = {
  favoritos: ['agregar', 'quitar'],
  prestamos: ['registrar', 'devolver'],
  descargas: ['guardar', 'quitar']
};

function cargarEstado() {
  if (!fs.existsSync(archivo)) {
    return { favoritos: [], prestamos: [], descargas: [], operaciones: [] };
  }

  const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));

  if (!datos || !['favoritos', 'prestamos', 'descargas', 'operaciones']
    .every(clave => Array.isArray(datos[clave]))) {
    throw new Error('Formato de almacenamiento no reconocido. No se sobrescribirán los datos.');
  }

  return datos;
}

let estado = cargarEstado();

function guardarEstado(nuevoEstado) {
  fs.mkdirSync(directorio, { recursive: true });
  const temporal = archivo + '.tmp';
  const descriptor = fs.openSync(temporal, 'w');

  try {
    fs.writeFileSync(descriptor, JSON.stringify(nuevoEstado, null, 2) + '\n', 'utf8');
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }

  fs.renameSync(temporal, archivo);
  estado = nuevoEstado;
}

function responder(res, status, datos) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(datos));
}

class ErrorHttp extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

async function leerOperacion(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    req.resume();
    throw new ErrorHttp(415, 'Se requiere contenido JSON.');
  }

  const fragmentos = [];
  let longitud = 0;
  const limite = 1024 * 1024;

  for await (const fragmento of req) {
    longitud += fragmento.length;
    if (longitud <= limite) {
      fragmentos.push(fragmento);
    }
  }

  if (longitud > limite) {
    throw new ErrorHttp(413, 'La operación supera el tamaño permitido.');
  }

  let dato;
  try {
    dato = JSON.parse(Buffer.concat(fragmentos).toString('utf8'));
  } catch {
    throw new ErrorHttp(400, 'JSON no válido.');
  }

  if (!dato || typeof dato !== 'object' || Array.isArray(dato) ||
    typeof dato.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(dato.id) ||
    !Object.hasOwn(acciones, dato.tipo) || !acciones[dato.tipo].includes(dato.accion) ||
    typeof dato.fecha !== 'string' || !Number.isFinite(Date.parse(dato.fecha)) ||
    !Array.isArray(dato.datos) || !dato.datos.every(item =>
      item !== null && typeof item === 'object' && !Array.isArray(item) &&
      typeof item.titulo === 'string' && typeof item.autor === 'string')) {
    throw new ErrorHttp(400, 'La operación no tiene el formato esperado.');
  }

  return {
    id: dato.id,
    tipo: dato.tipo,
    accion: dato.accion,
    fecha: dato.fecha,
    datos: dato.datos
  };
}

const servidor = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/salud') {
      return responder(res, 200, { servicio: 'BookShelf AP4', estado: 'activo' });
    }

    if (req.method === 'GET' && req.url === '/api/estado') {
      return responder(res, 200, {
        favoritos: estado.favoritos,
        prestamos: estado.prestamos,
        descargas: estado.descargas,
        totalOperaciones: estado.operaciones.length,
        operaciones: estado.operaciones.map(({ huella, ...registro }) => registro)
      });
    }

    if (req.method === 'POST' && req.url === '/api/sincronizacion') {
      const operacion = await leerOperacion(req);
      const huella = createHash('sha256').update(JSON.stringify(operacion)).digest('hex');
      const anterior = estado.operaciones.find(item => item.id === operacion.id);

      if (anterior) {
        if (anterior.huella !== huella) {
          throw new ErrorHttp(409, 'El identificador pertenece a otra operación.');
        }

        return responder(res, 200, {
          confirmado: true,
          id: anterior.id,
          recibidoEn: anterior.recibidoEn,
          duplicado: true
        });
      }

      const registro = {
        id: operacion.id,
        tipo: operacion.tipo,
        accion: operacion.accion,
        fecha: operacion.fecha,
        recibidoEn: new Date().toISOString(),
        huella
      };

      guardarEstado({
        ...estado,
        [operacion.tipo]: operacion.datos,
        operaciones: [...estado.operaciones, registro]
      });

      console.log(`[${registro.recibidoEn}] Confirmada: ${registro.tipo}/${registro.accion} (${registro.id})`);

      return responder(res, 201, {
        confirmado: true,
        id: registro.id,
        recibidoEn: registro.recibidoEn,
        duplicado: false
      });
    }

    responder(res, 404, { error: 'Ruta no encontrada.' });
  } catch (error) {
    if (!(error instanceof ErrorHttp)) {
      console.error('Error de sincronización:', error);
    }

    if (!res.headersSent) {
      responder(res, error instanceof ErrorHttp ? error.status : 500, {
        error: error instanceof ErrorHttp ? error.message : 'No se pudo guardar la operación.'
      });
    }
  }
});

servidor.requestTimeout = 15000;
servidor.headersTimeout = 10000;
servidor.on('error', error => {
  console.error('No se pudo iniciar la API:', error.message);
  process.exitCode = 1;
});

servidor.listen(puerto, '127.0.0.1', () => {
  console.log('BookShelf AP4 - API de pruebas');
  console.log(`PC: http://127.0.0.1:${puerto}/api/salud`);
  console.log(`Emulador: http://10.0.2.2:${puerto}/api/salud`);
  console.log(`Datos: ${archivo}`);
});
