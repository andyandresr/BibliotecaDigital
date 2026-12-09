package io.ionic.starter;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.net.wifi.WpsInfo;
import android.net.wifi.p2p.WifiP2pConfig;
import android.net.wifi.p2p.WifiP2pDevice;
import android.net.wifi.p2p.WifiP2pDeviceList;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pInfo;
import android.net.wifi.p2p.WifiP2pManager;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

@CapacitorPlugin(name = "BookShelfDirect", permissions = {
    @Permission(alias = "cercanos", strings = { Manifest.permission.NEARBY_WIFI_DEVICES }),
    @Permission(alias = "ubicacionAnterior", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
})
public class BookShelfDirectPlugin extends Plugin {
    private static final int PUERTO = 39351;
    private final AtomicReference<Sesion> activa = new AtomicReference<>();
    private final AtomicInteger versionBusqueda = new AtomicInteger();
    private WifiP2pManager wifiDirect;
    private WifiP2pManager.Channel canal;

    private static final class Sesion {
        final String id = UUID.randomUUID().toString();
        final CompletableFuture<Boolean> decision = new CompletableFuture<>();
        private Closeable conexion;
        private boolean cancelada;
        boolean inicioGrupo;

        synchronized void registrar(Closeable c) throws IOException {
            if (cancelada) {
                cerrar(c);
                throw new IOException("Transferencia cancelada.");
            }
            conexion = c;
        }

        synchronized void comprobar() throws IOException {
            if (cancelada) throw new IOException("Transferencia cancelada.");
        }

        synchronized boolean cancelada() { return cancelada; }

        synchronized void cancelar() {
            cancelada = true;
            decision.complete(false);
            cerrar(conexion);
        }
    }

    private static void cerrar(Closeable c) {
        if (c != null) try { c.close(); } catch (IOException ignored) {}
    }

    @Override
    public void load() {
        wifiDirect = (WifiP2pManager) getContext().getSystemService(Context.WIFI_P2P_SERVICE);
        if (wifiDirect != null) {
            canal = wifiDirect.initialize(getContext(), getContext().getMainLooper(), () -> {
                canal = null;
                cancelarActiva();
            });
        }
    }

    private ArchivosBookShelf archivos() { return new ArchivosBookShelf(getContext().getFilesDir()); }

    private String permiso() {
        return Build.VERSION.SDK_INT >= 33 ? "cercanos" : "ubicacionAnterior";
    }

    private boolean listo(PluginCall call) {
        if (canal == null || !getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT)) {
            call.reject("Este Android no tiene Wi-Fi Direct disponible.");
            return false;
        }
        if (getPermissionState(permiso()) != PermissionState.GRANTED) {
            call.reject("Concede el permiso de dispositivos cercanos para usar Wi-Fi Direct.");
            return false;
        }
        WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifi == null || !wifi.isWifiEnabled()) {
            call.reject("Activa el Wi-Fi de ambos Android. No hace falta conectarlos a internet.");
            return false;
        }
        LocationManager ubicacion = getContext().getSystemService(LocationManager.class);
        if (Build.VERSION.SDK_INT >= 28 && ubicacion != null && !ubicacion.isLocationEnabled()) {
            call.reject("Activa la ubicación del sistema para que Android pueda buscar equipos cercanos. BookShelf no guarda tu ubicación.");
            return false;
        }
        return true;
    }

    @PluginMethod
    public void preparar(PluginCall call) {
        if (canal == null) { call.reject("Este Android no tiene Wi-Fi Direct disponible."); return; }
        if (getPermissionState(permiso()) != PermissionState.GRANTED) {
            requestPermissionForAlias(permiso(), call, "permisoRecibido");
        } else permisoRecibido(call);
    }

    @PermissionCallback
    private void permisoRecibido(PluginCall call) {
        if (listo(call)) call.resolve();
    }

    @PluginMethod
    public void ajustes(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
            call.resolve();
        } catch (RuntimeException e) { call.reject("Abre los ajustes de Wi-Fi de Android."); }
    }

    @PluginMethod
    public void importar(PluginCall call) {
        Intent selector = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/pdf", "application/epub+zip" });
        try { startActivityForResult(call, selector, "archivoSeleccionado"); }
        catch (RuntimeException e) { call.reject("No se pudo abrir el selector de archivos."); }
    }

    @ActivityCallback
    private void archivoSeleccionado(PluginCall call, ActivityResult resultado) {
        if (call == null) return;
        Intent intent = resultado.getData();
        Uri url = intent == null ? null : intent.getData();
        if (resultado.getResultCode() != Activity.RESULT_OK || url == null) {
            call.resolve(new JSObject().put("cancelado", true));
            return;
        }
        new Thread(() -> {
            try {
                ArchivosBookShelf libros = archivos();
                File nuevo = libros.importar(getContext().getContentResolver(), url);
                call.resolve(new JSObject().put("archivo", libros.datos(nuevo)));
            } catch (Exception e) { call.reject(mensaje(e, "No se pudo importar el libro.")); }
        }, "BookShelf-Importar").start();
    }

    @PluginMethod
    public void listar(PluginCall call) {
        try { call.resolve(new JSObject().put("archivos", archivos().listar())); }
        catch (Exception e) { call.reject("No se pudieron cargar tus libros locales."); }
    }

    @PluginMethod
    public void abrir(PluginCall call) {
        try {
            File archivo = archivos().buscar(call.getString("id"));
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", archivo);
            Intent vista = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, ArchivosBookShelf.mime(ArchivosBookShelf.nombre(archivo)))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(vista);
            call.resolve();
        } catch (Exception e) { call.reject("No se pudo abrir. Instala un lector compatible con el formato."); }
    }

    private interface AccionWifi { void ejecutar(WifiP2pManager.ActionListener callback); }

    private void accion(AccionWifi operacion, String error) throws Exception {
        solicitarAccion(operacion, error).get(8, TimeUnit.SECONDS);
    }

    private CompletableFuture<Void> solicitarAccion(AccionWifi operacion, String error) {
        CompletableFuture<Void> hecho = new CompletableFuture<>();
        operacion.ejecutar(new WifiP2pManager.ActionListener() {
            @Override public void onSuccess() { hecho.complete(null); }
            @Override public void onFailure(int code) { hecho.completeExceptionally(new IOException(error + " (" + code + ").")); }
        });
        return hecho;
    }

    private synchronized CompletableFuture<Void> iniciarBusqueda(int numero) throws IOException {
        comprobarBusqueda(numero);
        return solicitarAccion(cb -> wifiDirect.discoverPeers(canal, cb), "Android no pudo iniciar la búsqueda");
    }

    private void comprobarBusqueda(int numero) throws IOException {
        if (numero != versionBusqueda.get()) throw new IOException("Búsqueda cancelada.");
    }

    private synchronized void detenerBusqueda() {
        versionBusqueda.incrementAndGet();
        if (canal != null) wifiDirect.stopPeerDiscovery(canal, null);
    }

    private WifiP2pInfo conexion() throws Exception {
        CompletableFuture<WifiP2pInfo> p = new CompletableFuture<>();
        wifiDirect.requestConnectionInfo(canal, p::complete);
        return p.get(5, TimeUnit.SECONDS);
    }

    private WifiP2pGroup grupo() throws Exception {
        CompletableFuture<WifiP2pGroup> p = new CompletableFuture<>();
        wifiDirect.requestGroupInfo(canal, p::complete);
        return p.get(5, TimeUnit.SECONDS);
    }

    private WifiP2pDeviceList pares() throws Exception {
        CompletableFuture<WifiP2pDeviceList> p = new CompletableFuture<>();
        wifiDirect.requestPeers(canal, p::complete);
        return p.get(5, TimeUnit.SECONDS);
    }

    @PluginMethod
    public void buscar(PluginCall call) {
        if (!listo(call)) return;
        if (activa.get() != null) { call.reject("Ya hay una transferencia en curso."); return; }
        int numero = versionBusqueda.incrementAndGet();
        new Thread(() -> {
            try {
                iniciarBusqueda(numero).get(8, TimeUnit.SECONDS);
                WifiP2pDeviceList lista;
                long limite = android.os.SystemClock.elapsedRealtime() + 8500;
                do {
                    Thread.sleep(750);
                    comprobarBusqueda(numero);
                    lista = pares();
                    comprobarBusqueda(numero);
                } while (lista.getDeviceList().isEmpty() && android.os.SystemClock.elapsedRealtime() < limite);
                JSArray dispositivos = new JSArray();
                for (WifiP2pDevice equipo : lista.getDeviceList()) {
                    String nombre = equipo.deviceName == null || equipo.deviceName.isEmpty() ? "Android cercano" : equipo.deviceName;
                    dispositivos.put(new JSObject().put("id", equipo.deviceAddress).put("nombre", nombre));
                }
                call.resolve(new JSObject().put("dispositivos", dispositivos));
            } catch (Exception e) { call.reject(mensaje(e, "No se pudo buscar dispositivos cercanos.")); }
        }, "BookShelf-Buscar").start();
    }

    private WifiP2pInfo esperarGrupo(Sesion sesion) throws Exception {
        long limite = android.os.SystemClock.elapsedRealtime() + 45000;
        do {
            sesion.comprobar();
            WifiP2pInfo info = conexion();
            if (info != null && info.groupFormed && (info.isGroupOwner || info.groupOwnerAddress != null)) return info;
            Thread.sleep(450);
        } while (android.os.SystemClock.elapsedRealtime() < limite);
        throw new IOException("No se conectaron los equipos. Acércalos y acepta la invitación de Android.");
    }

    private InetAddress ipLocalP2p() throws Exception {
        for (int i = 0; i < 15; i++) {
            WifiP2pGroup grupoActual = grupo();
            if (grupoActual != null && grupoActual.getInterface() != null) {
                NetworkInterface net = NetworkInterface.getByName(grupoActual.getInterface());
                if (net != null) {
                    for (InetAddress ip : Collections.list(net.getInetAddresses())) {
                        if (ip instanceof Inet4Address && !ip.isLoopbackAddress() && !ip.isLinkLocalAddress()) return ip;
                    }
                }
            }
            Thread.sleep(350);
        }
        throw new IOException("Android no asignó una dirección para el grupo Wi-Fi Direct.");
    }

    private Socket abrirConexion(WifiP2pInfo info, Sesion sesion) throws Exception {
        if (info.isGroupOwner) {
            try (ServerSocket servidor = new ServerSocket()) {
                sesion.registrar(servidor);
                servidor.setReuseAddress(true);
                servidor.bind(new InetSocketAddress(ipLocalP2p(), PUERTO));
                servidor.setSoTimeout(65000);
                Socket socket = servidor.accept();
                sesion.registrar(socket);
                return socket;
            }
        }
        InetSocketAddress destino = new InetSocketAddress(info.groupOwnerAddress, PUERTO);
        for (int i = 0; i < 12; i++) {
            Socket socket = new Socket();
            sesion.registrar(socket);
            try { socket.connect(destino, 1200); return socket; }
            catch (IOException e) {
                cerrar(socket);
                sesion.comprobar();
                Thread.sleep(400);
            }
        }
        throw new IOException("No se abrió el canal. Verifica que ambos teléfonos estén en BookShelf.");
    }

    private interface Trabajo { JSObject ejecutar(Sesion sesion) throws Exception; }

    private void transferir(PluginCall call, Trabajo trabajo, String error) {
        Sesion sesion = new Sesion();
        if (!activa.compareAndSet(null, sesion)) {
            call.reject("Ya hay una transferencia en curso.");
            return;
        }
        new Thread(() -> {
            JSObject salida = null;
            Exception fallo = null;
            try {
                WifiP2pInfo inicial = conexion();
                if (inicial != null && inicial.groupFormed) {
                    throw new IOException("Ya existe una conexión Wi-Fi Direct. Desconéctala en Ajustes e inténtalo de nuevo.");
                }
                sesion.comprobar();
                salida = trabajo.ejecutar(sesion);
            } catch (Exception e) {
                fallo = e;
            } finally {
                activa.compareAndSet(sesion, null);
                if (sesion.inicioGrupo && canal != null) {
                    try {
                        wifiDirect.stopPeerDiscovery(canal, null);
                        wifiDirect.cancelConnect(canal, null);
                        wifiDirect.removeGroup(canal, null);
                    } catch (RuntimeException ignored) {}
                }
            }
            if (sesion.cancelada()) call.reject("Transferencia cancelada.");
            else if (fallo != null) call.reject(mensaje(fallo, error));
            else call.resolve(salida);
        }, "BookShelf-WiFiDirect").start();
    }

    @PluginMethod
    public void enviar(PluginCall call) {
        if (!listo(call)) return;
        String id = call.getString("id");
        String dispositivo = call.getString("dispositivo", "");
        if (!dispositivo.matches("(?i)[0-9a-f]{2}(:[0-9a-f]{2}){5}")) {
            call.reject("Selecciona un dispositivo cercano.");
            return;
        }
        transferir(call, sesion -> {
            File archivo = archivos().buscar(id);
            ArchivosBookShelf.comprobarTamano(archivo.length());
            WifiP2pConfig config = new WifiP2pConfig();
            config.deviceAddress = dispositivo;
            config.groupOwnerIntent = 0;
            config.wps.setup = WpsInfo.PBC;
            sesion.inicioGrupo = true;
            accion(cb -> wifiDirect.connect(canal, config, cb), "Android no pudo iniciar la conexión");
            try (Socket socket = abrirConexion(esperarGrupo(sesion), sesion)) {
                socket.setSoTimeout(38000);
                DataOutputStream salida = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                DataInputStream entrada = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
                salida.writeUTF(ArchivosBookShelf.FIRMA);
                salida.writeUTF(ArchivosBookShelf.nombre(archivo));
                salida.writeLong(archivo.length());
                salida.flush();
                if (entrada.readUnsignedByte() != 1) throw new IOException("El otro Android no aceptó el libro.");
                ArchivosBookShelf.enviar(archivo, salida);
                if (entrada.readUnsignedByte() != 1) throw new IOException("El otro Android no confirmó que guardó el libro.");
                return new JSObject();
            }
        }, "No se pudo completar el envío del libro. Comprueba ambos Android.");
    }

    @PluginMethod
    public void recibir(PluginCall call) {
        if (!listo(call)) return;
        transferir(call, sesion -> {
            sesion.inicioGrupo = true;
            accion(cb -> wifiDirect.createGroup(canal, cb), "Android no pudo preparar el grupo receptor");
            try (Socket socket = abrirConexion(esperarGrupo(sesion), sesion)) {
                socket.setSoTimeout(22000);
                DataInputStream entrada = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
                DataOutputStream salida = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                if (!ArchivosBookShelf.FIRMA.equals(entrada.readUTF())) throw new IOException("El otro dispositivo no envía un libro de BookShelf.");
                String nombre = ArchivosBookShelf.nombreSeguro(entrada.readUTF());
                long bytes = entrada.readLong();
                ArchivosBookShelf.comprobarTamano(bytes);
                notifyListeners("oferta", new JSObject().put("sesion", sesion.id).put("nombre", nombre).put("bytes", bytes));
                boolean acepta;
                try { acepta = sesion.decision.get(30, TimeUnit.SECONDS); }
                catch (java.util.concurrent.TimeoutException e) { acepta = false; }
                salida.writeByte(acepta ? 1 : 0);
                salida.flush();
                if (!acepta) throw new IOException("No se guardó el libro porque no se aceptó el envío.");
                ArchivosBookShelf libros = archivos();
                File recibido;
                try { recibido = libros.recibir(entrada, nombre, bytes); }
                catch (IOException e) {
                    try { salida.writeByte(0); salida.flush(); } catch (IOException ignored) {}
                    throw e;
                }
                salida.writeByte(1);
                salida.flush();
                return new JSObject().put("archivo", libros.datos(recibido));
            }
        }, "No se pudo recibir el libro. Vuelve a intentarlo.");
    }

    @PluginMethod
    public void responder(PluginCall call) {
        Sesion sesion = activa.get();
        if (sesion == null || !sesion.id.equals(call.getString("sesion"))) {
            call.reject("El envío ya no está disponible.");
            return;
        }
        sesion.decision.complete(Boolean.TRUE.equals(call.getBoolean("aceptar")));
        call.resolve();
    }

    @PluginMethod
    public void cancelar(PluginCall call) {
        cancelarActiva();
        try {
            detenerBusqueda();
            call.resolve();
        } catch (RuntimeException e) {
            call.reject(mensaje(e, "No se pudo detener la búsqueda de dispositivos."));
        }
    }

    private void cancelarActiva() {
        Sesion sesion = activa.get();
        if (sesion != null) sesion.cancelar();
    }

    @Override
    protected void handleOnStop() { cancelarActiva(); }

    @Override
    protected void handleOnDestroy() {
        cancelarActiva();
        if (canal != null) canal.close();
    }

    private String mensaje(Exception e, String alternativo) {
        Throwable causa = e instanceof java.util.concurrent.ExecutionException && e.getCause() != null ? e.getCause() : e;
        if (causa instanceof SecurityException) return "Android quitó el permiso de dispositivos cercanos.";
        if (causa instanceof IOException && !(causa instanceof java.net.SocketException) &&
            !(causa instanceof java.net.SocketTimeoutException) && !(causa instanceof java.io.EOFException) &&
            causa.getMessage() != null && !causa.getMessage().isBlank()) return causa.getMessage();
        return alternativo;
    }
}
