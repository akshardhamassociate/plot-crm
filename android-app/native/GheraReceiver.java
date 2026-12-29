package com.akshardham.plotcrm;

// Ghere se bahar / andar (ya location band) — Android khud yahan bulata hai, app band ho tab bhi.
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofenceStatusCodes;
import com.google.android.gms.location.GeofencingEvent;

import java.util.Calendar;
import java.util.TimeZone;

public class GheraReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        GeofencingEvent ev = GeofencingEvent.fromIntent(i);
        if (ev == null) return;
        long ms = System.currentTimeMillis();
        String e;
        if (ev.hasError()) {
            if (ev.getErrorCode() != GeofenceStatusCodes.GEOFENCE_NOT_AVAILABLE) return;
            e = "off";   // location band kar di — Android ghera hata deta hai; app khulne par wapas lagta hai
        } else {
            int t = ev.getGeofenceTransition();
            e = t == Geofence.GEOFENCE_TRANSITION_EXIT ? "exit" : t == Geofence.GEOFENCE_TRANSITION_ENTER ? "enter" : null;
            if (e == null) return;
            Location l = ev.getTriggeringLocation();
            if (l != null && l.getTime() > 0) ms = l.getTime();
        }
        GheraPlugin.push(c, ms, e);
        if ("exit".equals(e) && workHours()) notifyExit(c);
    }

    static boolean workHours() {
        Calendar k = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"));
        int h = k.get(Calendar.HOUR_OF_DAY);
        return k.get(Calendar.DAY_OF_WEEK) != Calendar.SUNDAY && h >= 9 && h < 19;
    }

    static void notifyExit(Context c) {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationManager nm = c.getSystemService(NotificationManager.class);
                if (nm != null) nm.createNotificationChannel(new NotificationChannel("ghera", "Office se bahar", NotificationManager.IMPORTANCE_DEFAULT));
            }
            Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            PendingIntent tap = open == null ? null : PendingIntent.getActivity(c, 8, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder b = new NotificationCompat.Builder(c, "ghera")
                .setSmallIcon(c.getApplicationInfo().icon)
                .setContentTitle("📍 Office se bahar gaye?")
                .setContentText("Lunch / Site Visit ho to app khol ke break lagao — warna bina break gina jayega.")
                .setAutoCancel(true);
            if (tap != null) b.setContentIntent(tap);
            NotificationManagerCompat.from(c).notify(4207, b.build());
        } catch (SecurityException ignored) { }   // notification permission nahi — time to phir bhi likh gaya
    }
}
