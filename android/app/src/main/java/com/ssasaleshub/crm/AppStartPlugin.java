package com.ssasaleshub.crm;

import android.app.Activity;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Covers the page with the same logo as the phone's start screen while the page loads behind it.
 * The page calls ready() when its first screen is there.
 */
@CapacitorPlugin(name = "AppStart")
public class AppStartPlugin extends Plugin {

    private static final int LOGO_DP = 160;
    private static final long MAX_COVER_MS = 8000;
    private View cover;

    @Override
    public void load() {
        Activity activity = getActivity();
        FrameLayout logoScreen = new FrameLayout(activity);
        logoScreen.setBackgroundColor(Color.WHITE);
        logoScreen.setClickable(true);
        ImageView logo = new ImageView(activity);
        logo.setImageResource(R.mipmap.ic_launcher_round);
        int size = Math.round(LOGO_DP * activity.getResources().getDisplayMetrics().density);
        logoScreen.addView(logo, new FrameLayout.LayoutParams(size, size, Gravity.CENTER));
        ((ViewGroup) activity.getWindow().getDecorView()).addView(
            logoScreen,
            new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        );
        cover = logoScreen;
        // Never leave the logo there if the page fails to start
        new Handler(Looper.getMainLooper()).postDelayed(this::removeCover, MAX_COVER_MS);
    }

    @PluginMethod
    public void ready(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() ->
            getBridge().getWebView().postVisualStateCallback(
                0,
                new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) {
                        removeCover();
                    }
                }
            )
        );
    }

    private void removeCover() {
        View view = cover;
        if (view == null) return;
        cover = null;
        view.animate().alpha(0f).setDuration(150).withEndAction(() -> {
            ViewGroup parent = (ViewGroup) view.getParent();
            if (parent != null) parent.removeView(view);
        });
    }
}
