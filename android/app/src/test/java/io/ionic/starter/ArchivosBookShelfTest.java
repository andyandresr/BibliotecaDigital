package io.ionic.starter;

import static org.junit.Assert.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.zip.*;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ArchivosBookShelfTest {
    @Rule public TemporaryFolder temp = new TemporaryFolder();

    @Test public void limitaNombresExtensionesYTamanos() throws Exception {
        assertEquals("Lectura.pdf", ArchivosBookShelf.nombreSeguro(" Lectura.pdf "));
        assertThrows(IOException.class, () -> ArchivosBookShelf.nombreSeguro("../libro.pdf"));
        assertThrows(IOException.class, () -> ArchivosBookShelf.nombreSeguro("libro.exe"));
        assertThrows(IOException.class, () -> ArchivosBookShelf.comprobarTamano(ArchivosBookShelf.LIMITE + 1));
    }

    @Test public void guardaPdfIntactoYRechazaUnHashAlterado() throws Exception {
        byte[] datos = "%PDF-1.4\nBookShelf".getBytes(StandardCharsets.US_ASCII);
        File origen = temp.newFile("origen.pdf");
        Files.write(origen.toPath(), datos);
        ByteArrayOutputStream trama = new ByteArrayOutputStream();
        ArchivosBookShelf.enviar(origen, new DataOutputStream(trama));
        File destino = temp.newFolder();
        ArchivosBookShelf libros = new ArchivosBookShelf(destino);
        File copia = libros.recibir(entrada(trama.toByteArray()), "Lectura.pdf", datos.length);
        assertArrayEquals(datos, Files.readAllBytes(copia.toPath()));
        byte[] alterado = trama.toByteArray();
        alterado[datos.length] ^= 1;
        assertThrows(IOException.class, () -> libros.recibir(entrada(alterado), "Alterado.pdf", datos.length));
        assertEquals(1, new File(destino, "libros-directos").list().length);
    }

    @Test public void guardaEpubConSuTipoYContenedor() throws Exception {
        ByteArrayOutputStream zip = new ByteArrayOutputStream();
        try (ZipOutputStream s = new ZipOutputStream(zip)) {
            s.putNextEntry(new ZipEntry("mimetype"));
            s.write("application/epub+zip".getBytes(StandardCharsets.US_ASCII));
            s.closeEntry();
            s.putNextEntry(new ZipEntry("META-INF/container.xml"));
            s.write("<container/>".getBytes(StandardCharsets.UTF_8));
            s.closeEntry();
        }
        byte[] datos = zip.toByteArray();
        ByteArrayOutputStream trama = new ByteArrayOutputStream();
        trama.write(datos);
        trama.write(MessageDigest.getInstance("SHA-256").digest(datos));
        File archivo = new ArchivosBookShelf(temp.newFolder()).recibir(entrada(trama.toByteArray()), "Lectura.epub", datos.length);
        assertArrayEquals(datos, Files.readAllBytes(archivo.toPath()));
    }

    private DataInputStream entrada(byte[] bytes) { return new DataInputStream(new ByteArrayInputStream(bytes)); }
}
