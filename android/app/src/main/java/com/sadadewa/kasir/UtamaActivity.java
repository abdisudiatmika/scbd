package com.sadadewa.kasir;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Menampilkan layar kasir dari dalam APK dan menyediakan penyimpanan serta printer untuknya. */
public final class UtamaActivity extends Activity {
    private static final String HOST = "kasir.aplikasi.internal";
    private static final int MINTA_BLUETOOTH = 1;

    private final ExecutorService antreanCetak = Executors.newSingleThreadExecutor();
    private Simpanan simpanan;
    private WebView web;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle keadaan) {
        super.onCreate(keadaan);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        simpanan = new Simpanan(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.coklat));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // Diperlukan hanya untuk server uji coba http di jaringan lokal.
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebViewClient(new Halaman());
        web.addJavascriptInterface(new Jembatan(), "Android");
        setContentView(web);

        if (Build.VERSION.SDK_INT >= 30) {
            web.setOnApplyWindowInsetsListener((v, tepi) -> {
                Insets i = tepi.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                ((android.view.ViewGroup.MarginLayoutParams) v.getLayoutParams()).setMargins(i.left, i.top, i.right, i.bottom);
                v.requestLayout();
                return WindowInsets.CONSUMED;
            });
            getWindow().setDecorFitsSystemWindows(false);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::kembali);
        }
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onDestroy() {
        antreanCetak.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        kembali();
    }

    private void kembali() {
        jalankan("window.tombolKembali && window.tombolKembali()");
    }

    private void jalankan(String js) {
        runOnUiThread(() -> {
            if (!isDestroyed()) web.evaluateJavascript(js, null);
        });
    }

    private boolean punyaIzin() {
        return Build.VERSION.SDK_INT < 31 || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private BluetoothAdapter adaptor() {
        return getSystemService(BluetoothManager.class).getAdapter();
    }

    @Override
    public void onRequestPermissionsResult(int kode, String[] izin, int[] hasil) {
        if (kode == MINTA_BLUETOOTH && punyaIzin()) jalankan("window.izinDiberikan()");
    }

    /** Menyajikan berkas dari assets/www, dan menolak halaman lain dibuka di dalam aplikasi. */
    private final class Halaman extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String nama = u.getLastPathSegment();
            try {
                return new WebResourceResponse(jenis(nama), "utf-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open("www/" + nama));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Tidak ada", null, new ByteArrayInputStream(new byte[0]));
            }
        }

        private String jenis(String nama) {
            if (nama == null) return "text/plain";
            if (nama.endsWith(".js")) return "text/javascript";
            return nama.endsWith(".css") ? "text/css" : "text/html";
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost());
        }
    }

    /** Dipanggil dari JavaScript lewat window.Android. */
    private final class Jembatan {
        @JavascriptInterface
        public String baca(String kunci) {
            return simpanan.baca(kunci);
        }

        @JavascriptInterface
        public boolean simpan(String kunci, String nilai) {
            try {
                return simpanan.simpan(kunci, nilai);
            } catch (RuntimeException e) {
                Log.e("Kasir", "Gagal menyimpan", e);
                return false;
            }
        }

        @JavascriptInterface
        public void hapus(String kunci) {
            simpanan.hapus(kunci);
        }

        @JavascriptInterface
        public String semua(String awalan) {
            return simpanan.semua(awalan);
        }

        @JavascriptInterface
        @SuppressLint("MissingPermission")
        public String daftarPrinter() throws JSONException {
            JSONObject hasil = new JSONObject();
            BluetoothAdapter a = adaptor();
            if (a == null) return hasil.put("pesan", "Tablet ini tidak punya Bluetooth.").toString();
            if (!punyaIzin()) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, MINTA_BLUETOOTH));
                return hasil.put("perluIzin", true).toString();
            }
            if (!a.isEnabled()) return hasil.put("pesan", "Bluetooth masih mati. Nyalakan dulu di tablet.").toString();
            JSONArray daftar = new JSONArray();
            for (BluetoothDevice d : a.getBondedDevices()) {
                daftar.put(new JSONObject().put("nama", d.getName() == null ? d.getAddress() : d.getName()).put("alamat", d.getAddress()));
            }
            return hasil.put("daftar", daftar).toString();
        }

        @JavascriptInterface
        public void cetak(int id, String alamat, String base64) {
            antreanCetak.execute(() -> {
                String galat = null;
                BluetoothAdapter a = adaptor();
                if (a == null) galat = "Tablet ini tidak punya Bluetooth.";
                else if (!punyaIzin()) galat = "Izin Bluetooth belum diberikan. Pilih printer lagi di menu Lainnya.";
                else if (!a.isEnabled()) galat = "Bluetooth masih mati.";
                else {
                    try {
                        Printer.cetak(a, alamat, Base64.decode(base64, Base64.DEFAULT));
                    } catch (IOException | RuntimeException e) {
                        Log.w("Kasir", "Gagal mencetak", e);
                        galat = "Printer tidak menjawab. Pastikan printer menyala dan dekat dengan tablet.";
                    }
                }
                jalankan("window.hasilCetak(" + id + "," + (galat == null) + "," + JSONObject.quote(galat == null ? "" : galat) + ")");
            });
        }

        @JavascriptInterface
        public void bukaBluetooth() {
            startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
        }

        @JavascriptInterface
        public void bukaTautan(String url) {
            Uri u = Uri.parse(url);
            if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException e) {
                Log.w("Kasir", "Tidak ada browser", e);
            }
        }
    }
}
