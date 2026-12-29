package com.akshardham.plotcrm;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

// Build me `npx cap add android` wali MainActivity ki jagah ye jaati hai — apna Ghera plugin jodne ke liye.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GheraPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
