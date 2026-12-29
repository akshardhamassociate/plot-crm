package com.akshardham.plotcrm;

// Ghera: office ke chaaron taraf geofence. Phone bahar/andar jaane ka time khud yahan jama karta hai (app band ho tab bhi);
// web app (index.html gheraSync) read() se uthata hai, Firestore me daalta hai, phir clear().
import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Ghera", permissions = {
    @Permission(alias = "bg", strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION })
})
public class GheraPlugin extends Plugin {
    static final String PREFS = "ghera";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static boolean hasFine(Context c) {
        return ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean hasBg(Context c) {
        return Build.VERSION.SDK_INT < 29
            || ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static PendingIntent pi(Context c) {
        int f = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(c, 7, new Intent(c, GheraReceiver.class), f);
    }

    interface Done { void run(String err); }

    // saved lat/lng/radius se ghera lagao (app, boot aur update ke baad)
    @SuppressLint("MissingPermission")
    static void register(Context c, Done done) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("on", false)) { if (done != null) done.run("off"); return; }
        if (!hasFine(c) || !hasBg(c)) { if (done != null) done.run("perm"); return; }
        Geofence g = new Geofence.Builder().setRequestId("office")
            .setCircularRegion(Double.parseDouble(p.getString("lat", "0")), Double.parseDouble(p.getString("lng", "0")), p.getFloat("r", 250f))
            .setExpirationDuration(Geofence.NEVER_EXPIRE)
            .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER | Geofence.GEOFENCE_TRANSITION_EXIT)
            .setNotificationResponsiveness(60000)
            .build();
        GeofencingRequest req = new GeofencingRequest.Builder().setInitialTrigger(0).addGeofence(g).build();   // lagate waqt koi event nahi
        LocationServices.getGeofencingClient(c).addGeofences(req, pi(c))
            .addOnSuccessListener(v -> { if (done != null) done.run(null); })
            .addOnFailureListener(e -> { if (done != null) done.run(String.valueOf(e.getMessage())); });
    }

    static synchronized void push(Context c, long ms, String e) {
        SharedPreferences p = prefs(c);
        try {
            JSONArray q = new JSONArray(p.getString("q", "[]"));
            JSONObject o = new JSONObject(); o.put("ms", ms); o.put("e", e); q.put(o);
            while (q.length() > 300) q.remove(0);   // ponytail: purane hata do, mahino tak app na khule tab bhi phone na bhare
            p.edit().putString("q", q.toString()).apply();
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void check(PluginCall call) {
        JSObject r = new JSObject();
        r.put("fine", hasFine(getContext()) ? "granted" : "denied");
        r.put("bg", hasBg(getContext()) ? "granted" : "denied");
        call.resolve(r);
    }

    @PluginMethod
    public void requestBg(PluginCall call) {
        if (hasBg(getContext())) { check(call); return; }
        requestPermissionForAlias("bg", call, "bgDone");   // Android 11+: settings page khulta hai ("Allow all the time")
    }

    @PermissionCallback
    private void bgDone(PluginCall call) { check(call); }

    @PluginMethod
    public void start(PluginCall call) {
        Double lat = call.getDouble("lat"), lng = call.getDouble("lng");
        if (lat == null || lng == null) { call.reject("lat/lng chahiye"); return; }
        prefs(getContext()).edit().putString("lat", String.valueOf(lat)).putString("lng", String.valueOf(lng))
            .putFloat("r", call.getFloat("radius", 250f)).putBoolean("on", true).apply();
        register(getContext(), err -> { if (err == null) call.resolve(); else call.reject(err, err.equals("perm") ? "perm" : "err"); });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        prefs(getContext()).edit().putBoolean("on", false).apply();
        LocationServices.getGeofencingClient(getContext()).removeGeofences(pi(getContext()));
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSObject r = new JSObject();
        try { r.put("events", new JSArray(prefs(getContext()).getString("q", "[]"))); }
        catch (Exception e) { r.put("events", new JSArray()); }
        call.resolve(r);
    }

    // sirf pehle n hatao — beech me naya event aaya ho to bacha rahe
    @PluginMethod
    public void clear(PluginCall call) {
        int n = call.getInt("n", 0);
        synchronized (GheraPlugin.class) {
            SharedPreferences p = prefs(getContext());
            try {
                JSONArray q = new JSONArray(p.getString("q", "[]")), keep = new JSONArray();
                for (int i = n; i < q.length(); i++) keep.put(q.get(i));
                p.edit().putString("q", keep.toString()).apply();
            } catch (Exception ignored) { }
        }
        call.resolve();
    }
}
