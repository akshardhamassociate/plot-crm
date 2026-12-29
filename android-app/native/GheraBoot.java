package com.akshardham.plotcrm;

// Phone restart / app update ke baad Android ghera bhool jaata hai — chalu tha to wapas lagao.
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class GheraBoot extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) { GheraPlugin.register(c, null); }
}
