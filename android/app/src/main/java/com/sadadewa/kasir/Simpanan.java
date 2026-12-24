package com.sadadewa.kasir;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;

/** Penyimpanan kunci-nilai yang langsung ditulis ke disk, supaya transaksi selamat saat tablet mati mendadak. */
final class Simpanan extends SQLiteOpenHelper {
    Simpanan(Context c) {
        super(c, "kasir.db", null, 1);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        db.execSQL("PRAGMA synchronous = FULL");
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE data (kunci TEXT PRIMARY KEY, nilai TEXT NOT NULL) WITHOUT ROWID");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int lama, int baru) {
    }

    String baca(String kunci) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT nilai FROM data WHERE kunci = ?", new String[]{kunci})) {
            return c.moveToFirst() ? c.getString(0) : null;
        }
    }

    boolean simpan(String kunci, String nilai) {
        ContentValues v = new ContentValues();
        v.put("kunci", kunci);
        v.put("nilai", nilai);
        return getWritableDatabase().insertWithOnConflict("data", null, v, SQLiteDatabase.CONFLICT_REPLACE) != -1;
    }

    void hapus(String kunci) {
        getWritableDatabase().delete("data", "kunci = ?", new String[]{kunci});
    }

    /** Semua nilai yang kuncinya berawalan tertentu, sebagai larik JSON berisi teks. */
    String semua(String awalan) {
        JSONArray hasil = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT nilai FROM data WHERE substr(kunci, 1, ?) = ?", new String[]{String.valueOf(awalan.length()), awalan})) {
            while (c.moveToNext()) hasil.put(c.getString(0));
        }
        return hasil.toString();
    }
}
