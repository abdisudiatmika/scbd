package com.sadadewa.kasir;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;

import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;

/** Mengirim perintah ESC/POS ke printer Bluetooth yang sudah dipasangkan. */
final class Printer {
    private static final UUID SERIAL = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final int POTONGAN = 256;

    private Printer() {
    }

    @SuppressLint("MissingPermission") // Izin diperiksa oleh pemanggil.
    static void cetak(BluetoothAdapter adaptor, String alamat, byte[] isi) throws IOException {
        BluetoothDevice alat = adaptor.getRemoteDevice(alamat);
        try (BluetoothSocket soket = sambung(alat)) {
            OutputStream keluar = soket.getOutputStream();
            // Printer kecil punya penyangga terbatas, jadi data dikirim bertahap.
            for (int i = 0; i < isi.length; i += POTONGAN) {
                keluar.write(isi, i, Math.min(POTONGAN, isi.length - i));
                keluar.flush();
                Thread.sleep(40);
            }
            // Menutup sambungan terlalu cepat bisa memotong bagian akhir struk.
            Thread.sleep(600);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException(e);
        }
    }

    @SuppressLint("MissingPermission")
    private static BluetoothSocket sambung(BluetoothDevice alat) throws IOException {
        BluetoothSocket aman = alat.createRfcommSocketToServiceRecord(SERIAL);
        try {
            aman.connect();
            return aman;
        } catch (IOException e) {
            aman.close();
        }
        // Sebagian printer murah menolak sambungan terenkripsi.
        BluetoothSocket biasa = alat.createInsecureRfcommSocketToServiceRecord(SERIAL);
        try {
            biasa.connect();
            return biasa;
        } catch (IOException e) {
            biasa.close();
            throw e;
        }
    }
}
