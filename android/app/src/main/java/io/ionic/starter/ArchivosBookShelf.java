package io.ionic.starter;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Locale;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

final class ArchivosBookShelf {
    static final long LIMITE = 64L * 1024 * 1024;
    static final String FIRMA = "BOOKSHELF-ARCHIVO/1";
    private final File carpeta;

    ArchivosBookShelf(File archivos) { carpeta = new File(archivos, "libros-directos"); }

    private void preparar() throws IOException {
        if (!carpeta.isDirectory() && !carpeta.mkdirs()) throw new IOException("No se pudo abrir la biblioteca local.");
    }

    static String mime(String nombre) throws IOException {
        String lower = nombre.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".epub")) return "application/epub+zip";
        throw new IOException("Selecciona un archivo PDF o EPUB.");
    }

    static String nombreSeguro(String nombre) throws IOException {
        if (nombre == null) throw new IOException("No se pudo leer el nombre del archivo.");
        String limpio = nombre.trim();
        if (limpio.length() < 5 || limpio.length() > 140 || limpio.startsWith(".") ||
            limpio.contains("/") || limpio.contains("\\") || limpio.chars().anyMatch(Character::isISOControl)) {
            throw new IOException("El nombre del archivo no es válido.");
        }
        mime(limpio);
        return limpio;
    }

    static void comprobarTamano(long bytes) throws IOException {
        if (bytes < 1 || bytes > LIMITE) throw new IOException("Solo se admiten archivos no vacíos de hasta 64 MB.");
    }

    static String nombre(File archivo) { return archivo.getName().substring(38); }
    private static String id(File archivo) { return archivo.getName().substring(0, 36); }

    JSObject datos(File archivo) throws IOException {
        return new JSObject().put("id", id(archivo)).put("nombre", nombre(archivo))
            .put("bytes", archivo.length()).put("tipo", mime(nombre(archivo)));
    }

    JSArray listar() throws IOException {
        preparar();
        File[] archivos = carpeta.listFiles(x -> x.isFile() && x.getName().matches("[0-9a-f-]{36}--.+"));
        JSArray salida = new JSArray();
        if (archivos != null) {
            Arrays.sort(archivos, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
            for (File archivo : archivos) salida.put(datos(archivo));
        }
        return salida;
    }

    File buscar(String id) throws IOException {
        if (id == null || !id.matches("[0-9a-f-]{36}")) throw new IOException("No se encontró el libro.");
        File[] lista = carpeta.listFiles(f -> f.isFile() && f.getName().startsWith(id + "--"));
        if (lista == null || lista.length != 1) throw new IOException("No se encontró el libro.");
        return lista[0];
    }

    File importar(ContentResolver resolver, Uri uri) throws IOException {
        String nombre = null;
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) nombre = c.getString(0);
        }
        nombre = nombreSeguro(nombre);
        preparar();
        File temporal = File.createTempFile(".importacion-", ".tmp", carpeta);
        try {
            try (InputStream entrada = resolver.openInputStream(uri);
             FileOutputStream salida = new FileOutputStream(temporal)) {
            if (entrada == null) throw new IOException("No se pudo abrir el archivo seleccionado.");
            byte[] buffer = new byte[32768];
            long total = 0;
            for (int leidos; (leidos = entrada.read(buffer)) != -1;) {
                total += leidos;
                comprobarTamano(total);
                salida.write(buffer, 0, leidos);
            }
            salida.flush();
            comprobarTamano(total);
            }
            return guardar(temporal, nombre);
        } finally {
            if (temporal.exists()) temporal.delete();
        }
    }

    File recibir(DataInputStream entrada, String nombre, long bytes) throws IOException {
        preparar();
        File temporal = File.createTempFile(".transferencia-", ".tmp", carpeta);
        try {
            try (FileOutputStream salida = new FileOutputStream(temporal)) {
            MessageDigest suma = digest();
            byte[] buffer = new byte[32768];
            for (long quedan = bytes; quedan > 0;) {
                int leidos = (int) Math.min(buffer.length, quedan);
                entrada.readFully(buffer, 0, leidos);
                salida.write(buffer, 0, leidos);
                suma.update(buffer, 0, leidos);
                quedan -= leidos;
            }
            byte[] firma = new byte[32];
            entrada.readFully(firma);
            if (!MessageDigest.isEqual(firma, suma.digest())) throw new IOException("El archivo recibido está incompleto o dañado.");
            salida.flush();
            }
            return guardar(temporal, nombre);
        } finally {
            if (temporal.exists()) temporal.delete();
        }
    }

    static void enviar(File archivo, DataOutputStream salida) throws IOException {
        MessageDigest suma = digest();
        try (InputStream fuente = new BufferedInputStream(new FileInputStream(archivo))) {
            byte[] buffer = new byte[32768];
            for (int leidos; (leidos = fuente.read(buffer)) != -1;) {
                salida.write(buffer, 0, leidos);
                suma.update(buffer, 0, leidos);
            }
        }
        salida.write(suma.digest());
        salida.flush();
    }

    private File guardar(File temporal, String nombre) throws IOException {
        if ("application/pdf".equals(mime(nombre))) {
            try (InputStream entrada = new FileInputStream(temporal)) {
                byte[] inicio = new byte[1024];
                int leidos = entrada.read(inicio);
                if (leidos < 5 || !new String(inicio, 0, leidos, StandardCharsets.ISO_8859_1).contains("%PDF-")) {
                    throw new IOException("El archivo no tiene un encabezado PDF válido.");
                }
            }
        } else {
            try (ZipFile epub = new ZipFile(temporal)) {
                ZipEntry tipo = epub.getEntry("mimetype");
                if (tipo == null || tipo.getSize() != 20 || epub.getEntry("META-INF/container.xml") == null) {
                    throw new IOException("El archivo no tiene una estructura EPUB válida.");
                }
                try (DataInputStream entrada = new DataInputStream(epub.getInputStream(tipo))) {
                    byte[] texto = new byte[20];
                    entrada.readFully(texto);
                    if (!"application/epub+zip".equals(new String(texto, StandardCharsets.US_ASCII))) {
                        throw new IOException("El archivo no tiene el tipo de un EPUB.");
                    }
                }
            }
        }
        File finalizado = new File(carpeta, UUID.randomUUID() + "--" + nombre);
        if (!temporal.renameTo(finalizado)) throw new IOException("No se pudo guardar el libro.");
        return finalizado;
    }

    private static MessageDigest digest() {
        try { return MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
